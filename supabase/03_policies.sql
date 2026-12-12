-- Binder access rules: grants, row-level security, photo storage and realtime
-- (docs/design.md sections 4.4 to 4.6). Safe to run again.
--
-- Two layers protect each table: a GRANT says which actions and columns a role may use at all,
-- and a policy says which rows. Matches and swipes have no write grant: only the swipe() and
-- reset_passes() functions can change them.

-- ---------------------------------------------------------------- grants
-- 01_schema.sql already locked every table (RLS on, nothing granted); this file opens what is needed.

-- The register form needs these three lists before an account exists.
grant select on public.campuses, public.majors, public.skills to anon;

-- Everything on a profile except the email address.
grant select (user_id, full_name, bio, photo_path, campus_id, major_id, batch_year, availability, commitment, created_at)
  on public.profiles to authenticated;

grant select on
  public.campuses, public.majors, public.skills, public.user_skills,
  public.competitions, public.user_competitions, public.achievements, public.swipes,
  public.matches, public.messages
to authenticated;

-- Column lists keep clients from changing identity fields or choosing ids and timestamps.
grant update (full_name, bio, photo_path, campus_id, major_id, batch_year, availability, commitment)
  on public.profiles to authenticated;
grant insert (user_id, skill_id), delete on public.user_skills to authenticated;
grant insert (user_id, competition_id), delete on public.user_competitions to authenticated;
grant insert (user_id, title, year, result), update (title, year, result), delete
  on public.achievements to authenticated;
grant insert (match_id, sender_id, body) on public.messages to authenticated;

grant usage on sequence public.achievements_achievement_id_seq, public.messages_message_id_seq
  to authenticated;

-- ---------------------------------------------------------------- lookups and competitions
drop policy if exists campuses_select_all on public.campuses;
create policy campuses_select_all on public.campuses
  for select to anon, authenticated using (true);

drop policy if exists majors_select_all on public.majors;
create policy majors_select_all on public.majors
  for select to anon, authenticated using (true);

drop policy if exists skills_select_all on public.skills;
create policy skills_select_all on public.skills
  for select to anon, authenticated using (true);

drop policy if exists competitions_select_authenticated on public.competitions;
create policy competitions_select_authenticated on public.competitions
  for select to authenticated using (true);

-- ---------------------------------------------------------------- profiles
-- (select auth.uid()) is evaluated once per query instead of once per row.
drop policy if exists profiles_select_authenticated on public.profiles;
create policy profiles_select_authenticated on public.profiles
  for select to authenticated using (true);

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- user_skills
drop policy if exists user_skills_select_authenticated on public.user_skills;
create policy user_skills_select_authenticated on public.user_skills
  for select to authenticated using (true);

drop policy if exists user_skills_insert_own on public.user_skills;
create policy user_skills_insert_own on public.user_skills
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists user_skills_delete_own on public.user_skills;
create policy user_skills_delete_own on public.user_skills
  for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- user_competitions
drop policy if exists user_competitions_select_authenticated on public.user_competitions;
create policy user_competitions_select_authenticated on public.user_competitions
  for select to authenticated using (true);

drop policy if exists user_competitions_insert_own on public.user_competitions;
create policy user_competitions_insert_own on public.user_competitions
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists user_competitions_delete_own on public.user_competitions;
create policy user_competitions_delete_own on public.user_competitions
  for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- achievements
drop policy if exists achievements_select_authenticated on public.achievements;
create policy achievements_select_authenticated on public.achievements
  for select to authenticated using (true);

drop policy if exists achievements_insert_own on public.achievements;
create policy achievements_insert_own on public.achievements
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists achievements_update_own on public.achievements;
create policy achievements_update_own on public.achievements
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists achievements_delete_own on public.achievements;
create policy achievements_delete_own on public.achievements
  for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- swipes, matches, messages
-- People can see their own swipes only: who liked you stays secret until you match.
drop policy if exists swipes_select_own on public.swipes;
create policy swipes_select_own on public.swipes
  for select to authenticated using (swiper_id = (select auth.uid()));

drop policy if exists matches_select_member on public.matches;
create policy matches_select_member on public.matches
  for select to authenticated using ((select auth.uid()) in (user1_id, user2_id));

drop policy if exists messages_select_member on public.messages;
create policy messages_select_member on public.messages
  for select to authenticated
  using (exists (
    select 1 from public.matches m
    where m.match_id = messages.match_id and (select auth.uid()) in (m.user1_id, m.user2_id)
  ));

drop policy if exists messages_insert_member on public.messages;
create policy messages_insert_member on public.messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.matches m
      where m.match_id = messages.match_id and (select auth.uid()) in (m.user1_id, m.user2_id)
    )
  );

-- ---------------------------------------------------------------- photo storage
-- Public bucket: anyone with a photo's URL can view it. Files live in "<user id>/avatar.<ext>".
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Replacing a photo (upsert) needs SELECT as well as INSERT and UPDATE. Viewing by public URL
-- does not use this policy, so visitors who are not signed in cannot list the files.
drop policy if exists avatars_select_authenticated on storage.objects;
create policy avatars_select_authenticated on storage.objects
  for select to authenticated using (bucket_id = 'avatars');

drop policy if exists avatars_insert_own on storage.objects;
create policy avatars_insert_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists avatars_update_own on storage.objects;
create policy avatars_update_own on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists avatars_delete_own on storage.objects;
create policy avatars_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------- realtime chat
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end;
$$;
