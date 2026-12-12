-- Binder schema: types, tables, constraints and indexes (docs/design.md section 3).
-- WARNING: this file starts by dropping every Binder table, so running it erases all app data.

-- ---------------------------------------------------------------- dev reset
-- Dropping these functions also drops their triggers on auth.users, a table we do not own.
drop function if exists public.handle_new_user() cascade;
drop function if exists public.guard_auth_email() cascade;

drop table if exists
  public.post_likes, public.posts, public.messages, public.matches, public.swipes, public.achievements,
  public.user_competitions, public.competitions, public.user_skills,
  public.profiles, public.skills, public.majors, public.campuses
  cascade;

drop type if exists public.availability_level;
drop type if exists public.commitment_level;
drop type if exists public.skill_category;

-- ---------------------------------------------------------------- types
create type public.availability_level as enum ('low', 'medium', 'high');
create type public.commitment_level as enum ('for_experience', 'to_win');
create type public.skill_category as enum ('tech', 'design', 'business', 'other');

-- ---------------------------------------------------------------- lookups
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

-- ---------------------------------------------------------------- people
create table public.profiles (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  -- Deliberate copy of auth.users.email: lets the Binus-only rule live here as a CHECK.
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
  -- A seeded illustration, or a file in the student's own storage folder.
  constraint profiles_photo_path_chk check (
    char_length(photo_path) <= 200
    and (photo_path like 'seed:%' or photo_path like user_id::text || '/%')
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
  constraint achievements_title_len_chk
    check (btrim(title, E' \t\r\n') <> '' and char_length(title) <= 120),
  constraint achievements_result_len_chk check (char_length(result) <= 60),
  constraint achievements_year_chk check (year between 2010 and 2035)
);

-- ---------------------------------------------------------------- competitions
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

-- ---------------------------------------------------------------- swiping, matches, chat
create table public.swipes (
  swiper_id  uuid not null references public.profiles (user_id) on delete cascade,
  swiped_id  uuid not null references public.profiles (user_id) on delete cascade,
  is_like    boolean not null,
  created_at timestamptz not null default now(),
  primary key (swiper_id, swiped_id),
  constraint swipes_not_self_chk check (swiper_id <> swiped_id)
);

-- A match is stored once, with the smaller id first, so (A, B) and (B, A) cannot both exist.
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

-- ---------------------------------------------------------------- indexes
-- Primary keys and unique constraints already cover lookups by their first column.
create index profiles_campus_id_idx on public.profiles (campus_id);
create index profiles_major_id_idx on public.profiles (major_id);
create index user_skills_skill_id_idx on public.user_skills (skill_id);
create index user_competitions_competition_id_idx on public.user_competitions (competition_id);
create index achievements_user_id_idx on public.achievements (user_id);
create index swipes_swiped_id_idx on public.swipes (swiped_id);
create index matches_user2_id_idx on public.matches (user2_id);
create index messages_match_id_sent_at_idx on public.messages (match_id, sent_at);
create index messages_sender_id_idx on public.messages (sender_id);

-- ---------------------------------------------------------------- locked by default
-- Done here, in the same file as the tables, so they are never reachable through the public API
-- without protection, even if a later file fails. 03_policies.sql then opens what the app needs.
alter table public.campuses enable row level security;
alter table public.majors enable row level security;
alter table public.skills enable row level security;
alter table public.profiles enable row level security;
alter table public.user_skills enable row level security;
alter table public.competitions enable row level security;
alter table public.user_competitions enable row level security;
alter table public.achievements enable row level security;
alter table public.swipes enable row level security;
alter table public.matches enable row level security;
alter table public.messages enable row level security;

revoke all on
  public.campuses, public.majors, public.skills, public.profiles, public.user_skills,
  public.competitions, public.user_competitions, public.achievements, public.swipes,
  public.matches, public.messages
from anon, authenticated;

revoke all on all sequences in schema public from anon, authenticated;
