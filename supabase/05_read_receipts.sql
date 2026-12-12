-- Read receipts: one marker per person per chat, the id of the newest message they have seen.
-- Safe to run more than once.

-- ---------------------------------------------------------------- match_reads
create table if not exists public.match_reads (
  match_id             bigint not null references public.matches (match_id) on delete cascade,
  user_id              uuid not null references public.profiles (user_id) on delete cascade,
  last_read_message_id bigint not null,
  updated_at           timestamptz not null default now(),
  primary key (match_id, user_id)
);

alter table public.match_reads enable row level security;

-- Clients read markers; only mark_read() writes them.
revoke all on public.match_reads from anon, authenticated;
grant select on public.match_reads to authenticated;

drop policy if exists match_reads_select_member on public.match_reads;
create policy match_reads_select_member on public.match_reads
  for select to authenticated
  using (exists (
    select 1 from public.matches m
    where m.match_id = match_reads.match_id and (select auth.uid()) in (m.user1_id, m.user2_id)
  ));

-- ---------------------------------------------------------------- mark_read
-- Moves the caller's marker to the newest message of the chat; never backwards.
-- Returns the marker, or null when the chat has no messages yet.
create or replace function public.mark_read(p_match_id bigint)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me     uuid := auth.uid();
  v_newest bigint;
  v_marker bigint;
begin
  if v_me is null then
    raise exception 'not authenticated';
  end if;
  if not exists (
    select 1 from public.matches m
    where m.match_id = p_match_id and v_me in (m.user1_id, m.user2_id)
  ) then
    raise exception 'not a member' using errcode = '42501';
  end if;

  select max(g.message_id) into v_newest from public.messages g where g.match_id = p_match_id;
  if v_newest is null then
    return null;
  end if;

  -- Only writes when the marker actually advances, so reopening a chat causes no WAL or realtime event.
  insert into public.match_reads as r (match_id, user_id, last_read_message_id)
  values (p_match_id, v_me, v_newest)
  on conflict (match_id, user_id) do update
    set last_read_message_id = excluded.last_read_message_id,
        updated_at = now()
    where excluded.last_read_message_id > r.last_read_message_id;

  select r.last_read_message_id into v_marker
  from public.match_reads r
  where r.match_id = p_match_id and r.user_id = v_me;
  return v_marker;
end;
$$;

-- ---------------------------------------------------------------- get_my_matches
-- Same as 02_functions.sql plus "unread": the last message is from the other person and newer
-- than the caller's marker.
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
      jsonb_build_object('body', last_msg.body, 'sent_at', last_msg.sent_at, 'sender_id', last_msg.sender_id) end,
    'unread', last_msg.message_id is not null
      and last_msg.sender_id <> v_me
      and last_msg.message_id > coalesce(r.last_read_message_id, 0)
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
  left join public.match_reads r on r.match_id = m.match_id and r.user_id = v_me
  where v_me in (m.user1_id, m.user2_id)
  order by coalesce(last_msg.sent_at, m.created_at) desc, m.match_id desc;
end;
$$;

-- ---------------------------------------------------------------- has_unread
create or replace function public.has_unread()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.get_my_matches() x where (x ->> 'unread')::boolean);
$$;

-- ---------------------------------------------------------------- who may call what
revoke execute on function
  public.mark_read(bigint),
  public.has_unread(),
  public.get_my_matches()
from public, anon, authenticated;

grant execute on function
  public.mark_read(bigint),
  public.has_unread(),
  public.get_my_matches()
to authenticated;

-- ---------------------------------------------------------------- realtime
-- Realtime DELETE events are not RLS-filtered: a cascade delete of a match_reads row exposes
-- (match_id, user_id) to subscribers. Accepted: rows are only deleted on account deletion, and
-- this reveals pair membership, not read state.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'match_reads'
  ) then
    alter publication supabase_realtime add table public.match_reads;
  end if;
end;
$$;
