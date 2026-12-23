create or replace function public.swipe(p_me uuid, p_target uuid, p_like boolean)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_match_id bigint;
begin
  if p_me is null then
    raise exception 'not authenticated';
  end if;
  if p_target = p_me then
    raise exception 'cannot swipe yourself';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(least(p_me, p_target)::text || greatest(p_me, p_target)::text, 0)
  );

  insert into public.swipes (swiper_id, swiped_id, is_like)
  values (p_me, p_target, p_like)
  on conflict (swiper_id, swiped_id) do nothing;

  if p_like and (
    select count(*)
    from public.swipes s
    where s.is_like
      and ((s.swiper_id = p_me and s.swiped_id = p_target)
        or (s.swiper_id = p_target and s.swiped_id = p_me))
  ) = 2 then
    insert into public.matches (user1_id, user2_id)
    values (least(p_me, p_target), greatest(p_me, p_target))
    on conflict (user1_id, user2_id) do nothing;

    select m.match_id into v_match_id
    from public.matches m
    where m.user1_id = least(p_me, p_target) and m.user2_id = greatest(p_me, p_target);
  end if;

  return jsonb_build_object('matched', v_match_id is not null, 'match_id', v_match_id);
end;
$$;

create or replace function public._candidate_json(p_viewer uuid, p_user uuid)
returns jsonb
language plpgsql
stable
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

create or replace function public.get_profile(p_me uuid, p_user uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_me is null then
    raise exception 'not authenticated';
  end if;
  return public._candidate_json(p_me, p_user);
end;
$$;

create or replace function public.get_profile_page(p_me uuid, p_user uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if p_me is null then
    raise exception 'not authenticated';
  end if;

  v_result := public._candidate_json(p_me, p_user);
  if v_result is null then
    return null;
  end if;

  return v_result || jsonb_build_object(
    'achievements', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'achievement_id', a.achievement_id, 'title', a.title, 'year', a.year,
        'result', a.result, 'photo_paths', to_jsonb(a.photo_paths)
      ) order by a.year desc, a.achievement_id), '[]'::jsonb)
      from public.achievements a
      where a.user_id = p_user
    ),
    'is_me', (p_user = p_me),
    'match_id', (
      select m.match_id from public.matches m
      where m.user1_id = least(p_me, p_user) and m.user2_id = greatest(p_me, p_user)
    )
  );
end;
$$;

create or replace function public.get_deck(
  p_me          uuid,
  p_campus      int default null,
  p_major       int default null,
  p_skill       int default null,
  p_competition int default null,
  p_limit       int default 20
)
returns setof jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 50);
begin
  if p_me is null then
    raise exception 'not authenticated';
  end if;

  return query
  select public._candidate_json(p_me, picked.user_id)
  from (
    select p.user_id
    from public.profiles p
    where p.user_id <> p_me
      and not exists (
        select 1 from public.swipes s
        where s.swiper_id = p_me and s.swiped_id = p.user_id
      )
      and not exists (
        select 1 from public.matches m
        where m.user1_id = least(p_me, p.user_id) and m.user2_id = greatest(p_me, p.user_id)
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

create or replace function public.reset_passes(p_me uuid)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_me is null then
    raise exception 'not authenticated';
  end if;
  delete from public.swipes s where s.swiper_id = p_me and not s.is_like;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.mark_read(p_me uuid, p_match_id bigint)
returns bigint
language plpgsql
set search_path = ''
as $$
declare
  v_newest bigint;
  v_marker bigint;
begin
  if p_me is null then
    raise exception 'not authenticated';
  end if;
  if not exists (
    select 1 from public.matches m
    where m.match_id = p_match_id and p_me in (m.user1_id, m.user2_id)
  ) then
    raise exception 'not a member' using errcode = '42501';
  end if;

  select max(g.message_id) into v_newest from public.messages g where g.match_id = p_match_id;
  if v_newest is null then
    return null;
  end if;

  insert into public.match_reads as r (match_id, user_id, last_read_message_id)
  values (p_match_id, p_me, v_newest)
  on conflict (match_id, user_id) do update
    set last_read_message_id = excluded.last_read_message_id,
        updated_at = now()
    where excluded.last_read_message_id > r.last_read_message_id;

  select r.last_read_message_id into v_marker
  from public.match_reads r
  where r.match_id = p_match_id and r.user_id = p_me;
  return v_marker;
end;
$$;

create or replace function public.get_my_matches(p_me uuid)
returns setof jsonb
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_me is null then
    raise exception 'not authenticated';
  end if;

  return query
  select jsonb_build_object(
    'match_id', m.match_id,
    'created_at', m.created_at,
    'other', jsonb_build_object('user_id', p.user_id, 'full_name', p.full_name, 'photo_path', p.photo_path),
    'last_message', case when last_msg.message_id is null then null else
      jsonb_build_object('body', last_msg.body, 'sent_at', last_msg.sent_at, 'sender_id', last_msg.sender_id) end,
    'unread', last_msg.message_id is not null
      and last_msg.sender_id <> p_me
      and last_msg.message_id > coalesce(r.last_read_message_id, 0)
  )
  from public.matches m
  join public.profiles p
    on p.user_id = case when m.user1_id = p_me then m.user2_id else m.user1_id end
  left join lateral (
    select g.message_id, g.body, g.sent_at, g.sender_id
    from public.messages g
    where g.match_id = m.match_id
    order by g.sent_at desc, g.message_id desc
    limit 1
  ) last_msg on true
  left join public.match_reads r on r.match_id = m.match_id and r.user_id = p_me
  where p_me in (m.user1_id, m.user2_id)
  order by coalesce(last_msg.sent_at, m.created_at) desc, m.match_id desc;
end;
$$;

create or replace function public.has_unread(p_me uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from public.get_my_matches(p_me) x where (x ->> 'unread')::boolean);
$$;

create or replace function public.get_posts(
  p_me        uuid,
  p_user      uuid,
  p_before_id bigint default null,
  p_limit     int default 20
)
returns setof jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 50);
begin
  if p_me is null then
    raise exception 'not authenticated';
  end if;

  return query
  select jsonb_build_object(
    'post_id', p.post_id,
    'user_id', p.user_id,
    'body', p.body,
    'photo_path', p.photo_path,
    'created_at', p.created_at,
    'edited', p.edited_at is not null,
    'like_count', (select count(*)::int from public.post_likes l where l.post_id = p.post_id),
    'liked_by_me', exists (
      select 1 from public.post_likes l where l.post_id = p.post_id and l.user_id = p_me
    )
  )
  from public.posts p
  where p.user_id = p_user
    and (p_before_id is null or p.post_id < p_before_id)
  order by p.post_id desc
  limit v_limit;
end;
$$;
