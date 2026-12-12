-- Binder triggers and RPC functions (docs/design.md sections 4.1 and 4.2).
-- Every function is SECURITY DEFINER with an empty search_path, so all names are fully qualified,
-- and the caller is always auth.uid(), never an id sent by the client.

-- ---------------------------------------------------------------- signup trigger
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := new.raw_user_meta_data;
begin
  if new.email is null or new.email not ilike '%@binus.ac.id' then
    raise exception 'Only @binus.ac.id emails are allowed';
  end if;

  insert into public.profiles
    (user_id, email, full_name, photo_path, campus_id, major_id, batch_year, availability, commitment)
  values (
    new.id,
    new.email,
    meta ->> 'full_name',
    meta ->> 'photo_path',
    (meta ->> 'campus_id')::int,
    (meta ->> 'major_id')::int,
    (meta ->> 'batch_year')::smallint,
    (meta ->> 'availability')::public.availability_level,
    (meta ->> 'commitment')::public.commitment_level
  );
  return new;
end;
$$;

create or replace trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- profile identity guard
create or replace function public.guard_profile_identity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id or new.email is distinct from old.email then
    raise exception 'user_id and email cannot be changed';
  end if;
  return new;
end;
$$;

create or replace trigger profiles_identity_guard
  before update on public.profiles
  for each row execute function public.guard_profile_identity();

-- The same rule on the login itself: otherwise someone could sign up with a Binus address and then
-- switch to any other one, leaving profiles.email out of date.
create or replace function public.guard_auth_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'The account email cannot be changed';
end;
$$;

create or replace trigger on_auth_user_email_change
  before update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function public.guard_auth_email();

-- ---------------------------------------------------------------- swipe
-- Records a like or pass. The first swipe on a person counts; repeats change nothing.
-- Returns {"matched": bool, "match_id": bigint | null}.
create or replace function public.swipe(p_target uuid, p_like boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me       uuid := auth.uid();
  v_match_id bigint;
begin
  if v_me is null then
    raise exception 'not authenticated';
  end if;
  if p_target = v_me then
    raise exception 'cannot swipe yourself';
  end if;

  -- One pair at a time: without this lock, two people liking each other at the same moment
  -- would each miss the other's uncommitted like and the match would never be created.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(least(v_me, p_target)::text || greatest(v_me, p_target)::text, 0)
  );

  insert into public.swipes (swiper_id, swiped_id, is_like)
  values (v_me, p_target, p_like)
  on conflict (swiper_id, swiped_id) do nothing;

  -- Both stored swipes must be likes, so an earlier pass by the caller still counts as a pass.
  if p_like and (
    select count(*)
    from public.swipes s
    where s.is_like
      and ((s.swiper_id = v_me and s.swiped_id = p_target)
        or (s.swiper_id = p_target and s.swiped_id = v_me))
  ) = 2 then
    insert into public.matches (user1_id, user2_id)
    values (least(v_me, p_target), greatest(v_me, p_target))
    on conflict (user1_id, user2_id) do nothing;

    select m.match_id into v_match_id
    from public.matches m
    where m.user1_id = least(v_me, p_target) and m.user2_id = greatest(v_me, p_target);
  end if;

  return jsonb_build_object('matched', v_match_id is not null, 'match_id', v_match_id);
end;
$$;

-- ---------------------------------------------------------------- candidate object (internal)
-- Everything a card or profile sheet shows about p_user, as seen by p_viewer.
-- Takes ids as arguments, so clients must never be able to call it (see the grants below).
create or replace function public._candidate_json(p_viewer uuid, p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  select jsonb_build_object(
    'user_id', p.user_id,
    'full_name', p.full_name,
    'bio', p.bio,
    'photo_path', p.photo_path,
    'batch_year', p.batch_year,
    'availability', p.availability,
    'commitment', p.commitment,
    'campus', jsonb_build_object('campus_id', ca.campus_id, 'name', ca.name),
    'major', jsonb_build_object('major_id', ma.major_id, 'name', ma.name),
    'skills', (
      select coalesce(jsonb_agg(jsonb_build_object('skill_id', s.skill_id, 'name', s.name, 'category', s.category) order by s.name), '[]'::jsonb)
      from public.user_skills us
      join public.skills s using (skill_id)
      where us.user_id = p.user_id
    ),
    'competitions', (
      select coalesce(jsonb_agg(jsonb_build_object('competition_id', c.competition_id, 'name', c.name) order by c.registration_deadline, c.name), '[]'::jsonb)
      from public.user_competitions uc
      join public.competitions c using (competition_id)
      where uc.user_id = p.user_id
    ),
    'achievements', (
      select coalesce(jsonb_agg(jsonb_build_object('achievement_id', a.achievement_id, 'title', a.title, 'year', a.year, 'result', a.result) order by a.year desc, a.achievement_id), '[]'::jsonb)
      from public.achievements a
      where a.user_id = p.user_id
    ),
    'shared_competitions', (
      select coalesce(jsonb_agg(jsonb_build_object('competition_id', c.competition_id, 'name', c.name) order by c.registration_deadline, c.name), '[]'::jsonb)
      from public.user_competitions theirs
      join public.user_competitions mine
        on mine.competition_id = theirs.competition_id and mine.user_id = p_viewer
      join public.competitions c on c.competition_id = theirs.competition_id
      where theirs.user_id = p.user_id
    )
  )
  into v_result
  from public.profiles p
  join public.campuses ca using (campus_id)
  join public.majors ma using (major_id)
  where p.user_id = p_user;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------- get_profile
create or replace function public.get_profile(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  return public._candidate_json(auth.uid(), p_user);
end;
$$;

-- ---------------------------------------------------------------- get_deck
-- One batch of people to swipe on. A null filter means "any"; filters combine with AND.
create or replace function public.get_deck(
  p_campus      int default null,
  p_major       int default null,
  p_skill       int default null,
  p_competition int default null,
  p_limit       int default 20
)
returns setof jsonb
language plpgsql
volatile -- random() order: every call may return a different batch
security definer
set search_path = ''
as $$
declare
  v_me    uuid := auth.uid();
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 50);
begin
  if v_me is null then
    raise exception 'not authenticated';
  end if;

  return query
  select public._candidate_json(v_me, picked.user_id)
  from (
    select p.user_id
    from public.profiles p
    where p.user_id <> v_me
      -- Profiles exist from sign-up, so leave out people who have not proven they own the address.
      and exists (
        select 1 from auth.users u
        where u.id = p.user_id and u.email_confirmed_at is not null
      )
      and not exists (
        select 1 from public.swipes s
        where s.swiper_id = v_me and s.swiped_id = p.user_id
      )
      and not exists (
        select 1 from public.matches m
        where m.user1_id = least(v_me, p.user_id) and m.user2_id = greatest(v_me, p.user_id)
      )
      and (p_campus is null or p.campus_id = p_campus)
      and (p_major is null or p.major_id = p_major)
      and (p_skill is null or exists (
        select 1 from public.user_skills us
        where us.user_id = p.user_id and us.skill_id = p_skill
      ))
      and (p_competition is null or exists (
        select 1 from public.user_competitions uc
        where uc.user_id = p.user_id and uc.competition_id = p_competition
      ))
    order by random()
    limit v_limit
  ) picked;
end;
$$;

-- ---------------------------------------------------------------- reset_passes
-- Forgets the caller's passes (likes stay) and returns how many were removed.
create or replace function public.reset_passes()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me    uuid := auth.uid();
  v_count integer;
begin
  if v_me is null then
    raise exception 'not authenticated';
  end if;
  delete from public.swipes s where s.swiper_id = v_me and not s.is_like;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------- get_my_matches
-- The caller's matches with the other person and the last message, most recent activity first.
-- Superseded by 05_read_receipts.sql (adds "unread").
create or replace function public.get_my_matches()
returns setof jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'not authenticated';
  end if;

  return query
  select jsonb_build_object(
    'match_id', m.match_id,
    'created_at', m.created_at,
    'other', jsonb_build_object('user_id', p.user_id, 'full_name', p.full_name, 'photo_path', p.photo_path),
    'last_message', case when last_msg.message_id is null then null else
      jsonb_build_object('body', last_msg.body, 'sent_at', last_msg.sent_at, 'sender_id', last_msg.sender_id) end
  )
  from public.matches m
  join public.profiles p
    on p.user_id = case when m.user1_id = v_me then m.user2_id else m.user1_id end
  left join lateral (
    select g.message_id, g.body, g.sent_at, g.sender_id
    from public.messages g
    where g.match_id = m.match_id
    order by g.sent_at desc, g.message_id desc
    limit 1
  ) last_msg on true
  where v_me in (m.user1_id, m.user2_id)
  order by coalesce(last_msg.sent_at, m.created_at) desc, m.match_id desc;
end;
$$;

-- ---------------------------------------------------------------- who may call what
revoke execute on function
  public.handle_new_user(),
  public.guard_profile_identity(),
  public.guard_auth_email(),
  public._candidate_json(uuid, uuid),
  public.swipe(uuid, boolean),
  public.get_profile(uuid),
  public.get_deck(int, int, int, int, int),
  public.reset_passes(),
  public.get_my_matches()
from public, anon, authenticated;

grant execute on function
  public.swipe(uuid, boolean),
  public.get_profile(uuid),
  public.get_deck(int, int, int, int, int),
  public.reset_passes(),
  public.get_my_matches()
to authenticated;
