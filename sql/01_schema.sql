create extension if not exists pgcrypto;

drop table if exists
  public.post_likes,
  public.posts,
  public.match_reads,
  public.messages,
  public.matches,
  public.swipes,
  public.achievements,
  public.user_competitions,
  public.competitions,
  public.user_skills,
  public.profiles,
  public.users,
  public.skills,
  public.majors,
  public.campuses
  cascade;

drop type if exists public.availability_level;
drop type if exists public.commitment_level;
drop type if exists public.skill_category;

create type public.availability_level as enum ('low', 'medium', 'high');
create type public.commitment_level as enum ('for_experience', 'to_win');
create type public.skill_category as enum ('tech', 'design', 'business', 'other');

create table public.campuses (
  campus_id serial primary key,
  name      text not null,
  constraint campuses_name_key unique (name)
);

create table public.majors (
  major_id serial primary key,
  name     text not null,
  constraint majors_name_key unique (name)
);

create table public.skills (
  skill_id serial primary key,
  name     text not null,
  category public.skill_category not null,
  constraint skills_name_key unique (name)
);

create table public.users (
  user_id       uuid primary key default gen_random_uuid(),
  email         text not null,
  password_hash text not null,
  is_seed       boolean not null default false,
  created_at    timestamptz not null default now(),
  constraint users_email_key unique (email),
  constraint users_email_binus_chk check (email ilike '%@binus.ac.id')
);

create table public.profiles (
  user_id      uuid primary key references public.users (user_id) on delete cascade,
  email        text not null,
  full_name    text not null,
  bio          text,
  photo_path   text,
  campus_id    int not null references public.campuses (campus_id) on delete restrict,
  major_id     int not null references public.majors (major_id) on delete restrict,
  batch_year   smallint not null,
  availability public.availability_level not null,
  commitment   public.commitment_level not null,
  created_at   timestamptz not null default now(),
  constraint profiles_email_key unique (email),
  constraint profiles_email_binus_chk check (email ilike '%@binus.ac.id'),
  constraint profiles_full_name_len_chk
    check (btrim(full_name, E' \t\r\n') <> '' and char_length(full_name) <= 100),
  constraint profiles_bio_len_chk check (char_length(bio) <= 300),
  constraint profiles_photo_path_chk check (
    photo_path is null
    or (
      char_length(photo_path) <= 200
      and (photo_path like 'seed:%' or photo_path like user_id::text || '/%')
    )
  ),
  constraint profiles_batch_year_chk check (batch_year between 2015 and 2035)
);

create table public.user_skills (
  user_id  uuid not null references public.profiles (user_id) on delete cascade,
  skill_id int  not null references public.skills (skill_id) on delete cascade,
  primary key (user_id, skill_id)
);

create table public.achievements (
  achievement_id bigserial primary key,
  user_id        uuid not null references public.profiles (user_id) on delete cascade,
  title          text not null,
  year           smallint not null,
  result         text,
  photo_paths    text[] not null default '{}',
  constraint achievements_title_len_chk
    check (btrim(title, E' \t\r\n') <> '' and char_length(title) <= 120),
  constraint achievements_result_len_chk check (char_length(result) <= 60),
  constraint achievements_year_chk check (year between 2010 and 2035),
  constraint achievements_photo_count_chk check (cardinality(photo_paths) <= 3)
);

create table public.competitions (
  competition_id        serial primary key,
  name                  text not null,
  organizer             text not null,
  category              public.skill_category not null,
  description           text,
  registration_deadline date not null,
  event_date            date not null,
  max_team_size         smallint not null,
  link                  text,
  constraint competitions_name_key unique (name),
  constraint competitions_dates_chk check (registration_deadline <= event_date),
  constraint competitions_team_size_chk check (max_team_size >= 2)
);

create table public.user_competitions (
  user_id        uuid not null references public.profiles (user_id) on delete cascade,
  competition_id int  not null references public.competitions (competition_id) on delete cascade,
  joined_at      timestamptz not null default now(),
  primary key (user_id, competition_id)
);

create table public.swipes (
  swiper_id  uuid not null references public.profiles (user_id) on delete cascade,
  swiped_id  uuid not null references public.profiles (user_id) on delete cascade,
  is_like    boolean not null,
  created_at timestamptz not null default now(),
  primary key (swiper_id, swiped_id),
  constraint swipes_not_self_chk check (swiper_id <> swiped_id)
);

create table public.matches (
  match_id   bigserial primary key,
  user1_id   uuid not null references public.profiles (user_id) on delete cascade,
  user2_id   uuid not null references public.profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint matches_ordered_chk check (user1_id < user2_id),
  constraint matches_pair_key unique (user1_id, user2_id)
);

create table public.messages (
  message_id bigserial primary key,
  match_id   bigint not null references public.matches (match_id) on delete cascade,
  sender_id  uuid not null references public.profiles (user_id) on delete cascade,
  body       text not null,
  sent_at    timestamptz not null default now(),
  constraint messages_body_len_chk
    check (btrim(body, E' \t\r\n') <> '' and char_length(body) <= 1000)
);

create table public.match_reads (
  match_id             bigint not null references public.matches (match_id) on delete cascade,
  user_id              uuid not null references public.profiles (user_id) on delete cascade,
  last_read_message_id bigint not null,
  updated_at           timestamptz not null default now(),
  primary key (match_id, user_id)
);

create table public.posts (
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

create table public.post_likes (
  post_id    bigint not null references public.posts (post_id) on delete cascade,
  user_id    uuid not null references public.profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create index profiles_campus_id_idx on public.profiles (campus_id);
create index profiles_major_id_idx on public.profiles (major_id);
create index user_skills_skill_id_idx on public.user_skills (skill_id);
create index user_competitions_competition_id_idx on public.user_competitions (competition_id);
create index achievements_user_id_idx on public.achievements (user_id);
create index swipes_swiped_id_idx on public.swipes (swiped_id);
create index matches_user2_id_idx on public.matches (user2_id);
create index messages_match_id_sent_at_idx on public.messages (match_id, sent_at);
create index messages_sender_id_idx on public.messages (sender_id);
create index posts_user_newest_idx on public.posts (user_id, post_id desc);

create or replace function public.guard_profile_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id or new.email is distinct from old.email then
    raise exception 'user_id and email cannot be changed';
  end if;
  return new;
end;
$$;

create trigger profiles_identity_guard
  before update on public.profiles
  for each row execute function public.guard_profile_identity();

create or replace function public.guard_user_email()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'The account email cannot be changed';
end;
$$;

create trigger users_email_guard
  before update of email on public.users
  for each row
  when (old.email is distinct from new.email)
  execute function public.guard_user_email();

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

create trigger posts_touch_edited
  before update on public.posts
  for each row execute function public.touch_post_edited();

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

create trigger achievements_check_photos
  before insert or update on public.achievements
  for each row execute function public.check_achievement_photos();
