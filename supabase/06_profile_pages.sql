-- Profile pages: posts with likes, pictures on achievements, the media bucket, two read RPCs.
-- Safe to run more than once.

-- ---------------------------------------------------------------- posts
create table if not exists public.posts (
  post_id    bigserial primary key,
  user_id    uuid not null references public.profiles (user_id) on delete cascade,
  body       text not null,
  photo_path text,
  created_at timestamptz not null default now(),
  edited_at  timestamptz,
  constraint posts_body_len_chk
    check (btrim(body, E' \t\r\n') <> '' and char_length(body) <= 1000),
  constraint posts_photo_folder_chk
    check (photo_path is null or photo_path like user_id::text || '/%')
);

create index if not exists posts_user_newest_idx on public.posts (user_id, post_id desc);

alter table public.posts enable row level security;

revoke all on public.posts from anon, authenticated;
grant select, delete on public.posts to authenticated;
grant insert (user_id, body, photo_path), update (body, photo_path) on public.posts to authenticated;
grant usage on sequence public.posts_post_id_seq to authenticated;

drop policy if exists posts_select_authenticated on public.posts;
create policy posts_select_authenticated on public.posts
  for select to authenticated using (true);

drop policy if exists posts_insert_own on public.posts;
create policy posts_insert_own on public.posts
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists posts_update_own on public.posts;
create policy posts_update_own on public.posts
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists posts_delete_own on public.posts;
create policy posts_delete_own on public.posts
  for delete to authenticated using (user_id = (select auth.uid()));

-- Marks a post as edited only when its content really changed.
create or replace function public.touch_post_edited()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.body is distinct from old.body or new.photo_path is distinct from old.photo_path then
    new.edited_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists posts_touch_edited on public.posts;
create trigger posts_touch_edited
  before update on public.posts
  for each row execute function public.touch_post_edited();

-- ---------------------------------------------------------------- post_likes
create table if not exists public.post_likes (
  post_id    bigint not null references public.posts (post_id) on delete cascade,
  user_id    uuid not null references public.profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

alter table public.post_likes enable row level security;

revoke all on public.post_likes from anon, authenticated;
grant select, delete on public.post_likes to authenticated;
grant insert (post_id, user_id) on public.post_likes to authenticated;

drop policy if exists post_likes_select_authenticated on public.post_likes;
create policy post_likes_select_authenticated on public.post_likes
  for select to authenticated using (true);

drop policy if exists post_likes_insert_own on public.post_likes;
create policy post_likes_insert_own on public.post_likes
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists post_likes_delete_own on public.post_likes;
create policy post_likes_delete_own on public.post_likes
  for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- achievement photos
alter table public.achievements
  add column if not exists photo_paths text[] not null default '{}';

alter table public.achievements drop constraint if exists achievements_photo_count_chk;
alter table public.achievements
  add constraint achievements_photo_count_chk check (cardinality(photo_paths) <= 3);

-- A CHECK cannot look at every array entry against the row's owner, so a trigger does it.
create or replace function public.check_achievement_photos()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from unnest(new.photo_paths) as p
    where p is null or p not like new.user_id::text || '/%'
  ) then
    raise exception 'achievement photos must be in the owner''s folder'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists achievements_check_photos on public.achievements;
create trigger achievements_check_photos
  before insert or update on public.achievements
  for each row execute function public.check_achievement_photos();

grant insert (user_id, title, year, result, photo_paths), update (title, year, result, photo_paths)
  on public.achievements to authenticated;

-- ---------------------------------------------------------------- media bucket
-- Same rules as avatars; files live in "<user id>/<anything>".
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists media_select_authenticated on storage.objects;
create policy media_select_authenticated on storage.objects
  for select to authenticated using (bucket_id = 'media');

drop policy if exists media_insert_own on storage.objects;
create policy media_insert_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists media_update_own on storage.objects;
create policy media_update_own on storage.objects
  for update to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists media_delete_own on storage.objects;
create policy media_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------- get_profile_page
-- The profile card plus achievement pictures, whether it is the caller's own page,
-- and the match row between the caller and p_user (null when not matched).
create or replace function public.get_profile_page(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me     uuid := auth.uid();
  v_result jsonb;
begin
  if v_me is null then
    raise exception 'not authenticated';
  end if;

  v_result := public._candidate_json(v_me, p_user);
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
    'is_me', (p_user = v_me),
    'match_id', (
      select m.match_id from public.matches m
      where m.user1_id = least(v_me, p_user) and m.user2_id = greatest(v_me, p_user)
    )
  );
end;
$$;

-- ---------------------------------------------------------------- get_posts
-- One page of a person's posts, newest first. p_before_id continues after the last id seen.
create or replace function public.get_posts(
  p_user      uuid,
  p_before_id bigint default null,
  p_limit     int default 20
)
returns setof jsonb
language plpgsql
stable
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
  select jsonb_build_object(
    'post_id', p.post_id,
    'user_id', p.user_id,
    'body', p.body,
    'photo_path', p.photo_path,
    'created_at', p.created_at,
    'edited', p.edited_at is not null,
    'like_count', (select count(*)::int from public.post_likes l where l.post_id = p.post_id),
    'liked_by_me', exists (
      select 1 from public.post_likes l where l.post_id = p.post_id and l.user_id = v_me
    )
  )
  from public.posts p
  where p.user_id = p_user
    and (p_before_id is null or p.post_id < p_before_id)
  order by p.post_id desc
  limit v_limit;
end;
$$;

-- ---------------------------------------------------------------- who may call what
revoke execute on function
  public.get_profile_page(uuid),
  public.get_posts(uuid, bigint, int)
from public, anon, authenticated;

grant execute on function
  public.get_profile_page(uuid),
  public.get_posts(uuid, bigint, int)
to authenticated;
