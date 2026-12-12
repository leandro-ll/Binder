# Binder: Competition Partner Matchmaking for Binusians (Design)

Date: 2026-12-09
Status: Draft, awaiting approval

## 1. Intent

A course lab project (data/database course). It's a website where Binus University students find
partners for competitions (hackathons, business plan, UI/UX, data, etc.) using a
dating-app style flow: swipe through student cards, and when two students both swipe
right they **match** and can chat.

The lecturer grades mainly on:
1. **ERD / schema design**: normalized tables, keys, relationships, constraints.
2. **A working app demo**: the site runs and actually reads/writes the database.

So the database design is the core deliverable. The website exists to show the
schema working end to end. The lecturer accepts any SQL database, so PostgreSQL (Supabase) is fine.

## 2. Goals

- Students register with an `@binus.ac.id` email, verify it, and build a profile.
- Swipe deck of other students (like / pass), one card at a time.
- Mutual like creates a match. Matches list. Chat per match, updating live.
- Competition listings: users mark competitions they're aiming for.
- Filters on the swipe deck: campus, major, skill/role, competition.
- A clean, normalized, well-constrained schema with an ERD and seed data
  that makes the demo look alive.

## 3. Non-goals

- Report/block users, moderation, admin panel.
- Multiple photos / galleries (one profile photo per user only).
- Team formation larger than pairs, recommendation algorithms, push notifications.
- Students adding competitions (seed data only).
- DB extras the rubric doesn't ask for (views, materialized views). The SQL functions
  and triggers below are there for security and correctness, not for show.

## 4. Anti-goals (failure even if it "works")

- Schema that isn't normalized (e.g. skills as a comma-separated string, duplicated
  campus/major text). The grade depends on this.
- A match created when only one side liked, or two match rows for the same pair.
- **A user able to forge data from the browser console**: insert a match directly,
  read other people's chats, swipe as someone else, edit someone else's profile.
  With supabase-js the browser talks to the DB directly, so this is the main risk
  and row-level security (RLS) must close it.
- The Supabase `service_role` key anywhere in front-end code.
- Swipe deck showing yourself, people you've already swiped on, or existing matches.

## 5. Constraints

- **Database/backend:** Supabase (PostgreSQL + Supabase Auth + Realtime), free tier, one project.
- **Front end:** static HTML + CSS + vanilla JS using `supabase-js` v2 (loaded from a CDN as an
  ES module). No framework, no build step, no npm, no PHP/XAMPP.
- Only the public **anon key** + project URL in front-end code. All authorization is done by RLS
  policies and SQL functions.
- Runs locally by opening the folder with any static server (e.g. VS Code Live Server). Optional
  free hosting on Netlify / GitHub Pages for the demo *(my call)*.
- **Timeline:** solo builder, due in under 2 weeks. Build in phases (section 13).
- **Rubric:** no known DB extras required. ERD in crow's-foot notation, logical/physical level
  *(my call)*.

## 6. Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| **Static HTML/CSS/JS + supabase-js** | No server code. Built-in auth with real email verification, live chat. Security must live in the DB (RLS + functions), which means more SQL, and that's good for a DB course. | **Chosen** by the user |
| PHP (XAMPP) + Supabase Postgres via PDO | Same as the original MySQL design but loses Supabase Auth/Realtime, and still needs XAMPP | Rejected |
| PHP native + MySQL (XAMPP) | Original plan. Replaced when the user chose Supabase | Superseded |

Login: Supabase Auth, email + password, `@binus.ac.id` only, email confirmation on. **Chosen** by the user.
Matching: classic mutual swipe → match. **Chosen** by the user.

## 7. Data model (the graded part), all in schema `public`

### Enum types
- `availability_level`: 'low','medium','high' (hours per week they can give)
- `commitment_level`: 'for_experience','to_win'
- `skill_category`: 'tech','design','business','other'

### Tables

**campuses**: `campus_id` serial PK, `name` text UNIQUE NOT NULL (Kemanggisan, Alam Sutera, Bekasi, Bandung, Malang, Semarang, Medan…)

**majors**: `major_id` serial PK, `name` text UNIQUE NOT NULL (Computer Science, Information Systems, DKV, Management…)

**profiles** (one per auth user)
- `user_id` uuid PK, FK → `auth.users(id)` ON DELETE CASCADE
- `email` text UNIQUE NOT NULL, `CHECK (email ILIKE '%@binus.ac.id')`
- `full_name` text NOT NULL, `bio` text NULL (length-limited CHECK)
- `photo_path` text NULL: object path in the `avatars` Storage bucket (`<user_id>/avatar.<ext>`),
  or a bundled seed-avatar path for demo students. NULL falls back to an initials avatar.
- `campus_id` FK → campuses NOT NULL
- `major_id` FK → majors NOT NULL
- `batch_year` smallint NOT NULL, `CHECK (batch_year BETWEEN 2015 AND 2035)` (shown as "B27")
- `availability` availability_level NOT NULL
- `commitment` commitment_level NOT NULL
- `created_at` timestamptz default now()

**skills**: `skill_id` serial PK, `name` UNIQUE, `category` skill_category
(Frontend, Backend, Mobile, UI/UX, Data Analysis, ML, Pitching, Copywriting, Business Analysis…)

**user_skills** (M:N): PK(`user_id`,`skill_id`), FKs ON DELETE CASCADE

**competitions**: `competition_id` serial PK, `name`, `organizer`, `category` skill_category,
`description`, `registration_deadline` date, `event_date` date
(`CHECK registration_deadline <= event_date`), `max_team_size` smallint `CHECK >= 2`, `link` NULL

**user_competitions** (M:N, "I'm aiming for this"): PK(`user_id`,`competition_id`), `joined_at`

**achievements** (past competitions, 1:N)
- `achievement_id` PK, `user_id` FK, `title` text (free text, since past competitions may not be in
  `competitions`), `year` smallint, `result` text (e.g. "Winner", "Finalist")

**swipes**
- PK(`swiper_id`,`swiped_id`), both FK → profiles ON DELETE CASCADE
- `is_like` boolean NOT NULL, `created_at`
- `CHECK (swiper_id <> swiped_id)`

**matches**
- `match_id` bigserial PK
- `user1_id`, `user2_id` FK → profiles ON DELETE CASCADE
- `CHECK (user1_id < user2_id)` + `UNIQUE (user1_id, user2_id)`, so each pair can only match once
- `created_at`

**messages**
- `message_id` bigserial PK, `match_id` FK → matches ON DELETE CASCADE, `sender_id` FK → profiles,
  `body` text `CHECK (char_length(trim(body)) BETWEEN 1 AND 1000)`, `sent_at`

Indexes: on every FK not already the first column of a PK, plus `messages(match_id, sent_at)`.

### Relationships (for the ERD)
- auth.users 1–1 profiles
- campus 1–N profiles; major 1–N profiles
- profiles N–M skills (user_skills); profiles N–M competitions (user_competitions)
- profiles 1–N achievements
- profiles N–M profiles via swipes (directed) and via matches (undirected, ordered pair)
- matches 1–N messages; profiles 1–N messages (sender)

Normal form target: 3NF. (Email is copied from `auth.users` into `profiles` for the domain CHECK
and display. This is a documented, deliberate exception, kept in sync by the signup trigger.)

## 8. Database logic (functions, triggers, RLS)

### Signup
- The front end calls `supabase.auth.signUp` with email, password, and profile fields
  (full_name, campus_id, major_id, batch_year, availability, commitment) in `options.data`.
- Front end rejects non-`@binus.ac.id` emails with a friendly message.
- **Trigger `on_auth_user_created`** (AFTER INSERT on `auth.users`, SECURITY DEFINER):
  raises an exception if the email isn't `@binus.ac.id` (the real enforcement), otherwise
  inserts the `profiles` row from `raw_user_meta_data`.
- Email confirmation stays ON (Supabase default). Users must click the link before logging in.

### RPC functions (SECURITY DEFINER, `search_path` pinned, always use `auth.uid()`, never a caller-supplied user id)
- **`swipe(target uuid, like boolean) returns json`**: inserts the swipe (`ON CONFLICT DO NOTHING`).
  If `like` and the target already liked the caller, inserts the ordered pair into `matches`
  (`ON CONFLICT DO NOTHING`). Returns `{matched: bool, match_id}`. **This is the only way a
  match can be created.**
- **`get_deck(p_campus int, p_major int, p_skill int, p_competition int, p_limit int default 20)`**:
  returns candidate profiles (with aggregated skills, achievements, target competitions as JSON)
  excluding self, already swiped, and already matched. Filters are optional (NULL = any).
  Ordering: random. *(Phase 6 extra: people who liked you and share a competition first.)*
- **`reset_passes()`**: deletes the caller's `is_like = false` swipes, so passed profiles come back
  when the deck runs out ("Show passed profiles again" button).

### Row-level security (enabled on every public table)
| Table | SELECT | INSERT / UPDATE / DELETE |
|---|---|---|
| campuses, majors, skills, competitions | any authenticated user | none (seed only) |
| profiles | any authenticated user | UPDATE own row only; insert only via trigger |
| user_skills, user_competitions, achievements | any authenticated user | own rows only (`user_id = auth.uid()`) |
| swipes | own swipes only (`swiper_id = auth.uid()`) | none directly; only via `swipe()` / `reset_passes()` |
| matches | only if caller is user1 or user2 | none directly; only via `swipe()` |
| messages | only members of the match | INSERT only if member of the match and `sender_id = auth.uid()`; no update/delete |

### Storage (profile photos), chosen by the user
- Public-read bucket `avatars`, limited to 2 MB and `image/jpeg`, `image/png`, `image/webp` (bucket settings).
- Storage RLS: authenticated users may insert/update/delete only objects under their own
  folder (`(storage.foldername(name))[1] = auth.uid()::text`). Anyone can read.
- Profile page: pick a photo, preview it, upload with `upsert`, then save `photo_path` on the profile.
  The front end also checks type/size before uploading.

### Realtime
Enable Realtime on `messages`. The chat page subscribes to inserts filtered by `match_id`
(RLS applies to Realtime, so users only receive their own matches' messages).

## 9. App behaviour

### Pages (static `.html` + one JS module each)
| Page | Purpose |
|---|---|
| `register.html` | Email (`@binus.ac.id`), password, name, campus, major, batch, availability, commitment → "check your email" screen |
| `login.html` | Email + password. Logout button in the nav |
| `profile.html` | Edit own profile: bio, availability, commitment, skills (checkboxes), achievements (add/remove), competitions aimed for |
| `index.html` (Discover) | Swipe deck, one card at a time, plus a filter bar |
| `competitions.html` | List competitions, toggle "I'm aiming for this", "Find partners" link → Discover filtered by that competition |
| `matches.html` | List of matches with last message preview |
| `chat.html?match=<id>` | Live message thread for one match |

Every page except login/register redirects to `login.html` when there is no session.

### Swipe card shows
Large full-bleed profile photo (initials avatar if none) with a dark bottom gradient. Overlaid:
name, major · campus · batch ("B27"), availability + commitment badges. Tapping the card or an
info button opens the full profile view (like ref 2, right screen): photo, About (bio),
Skills/roles as chips, Past achievements, Competitions they're aiming for.
Buttons: ✕ Pass and ♥ Like. A like that matches shows an "It's a match!" overlay with a link to chat.
When the deck is empty: "You've seen everyone" + "Show passed profiles again".

### Output safety
All user content is inserted with `textContent` / DOM APIs, never `innerHTML` with user data (XSS).

## 10. Seed data
`supabase/seed.sql`: campuses, majors, skills, ~10 competitions with 2027 dates (so nothing looks
expired on demo day), ~25 demo students with skills/competitions/achievements, and a few existing
likes on the main demo account so a match can be shown live.
Demo students are created as confirmed `auth.users` rows with a shared demo password (the signup
trigger then makes their profiles). Their photos are **illustrated/AI-style avatar images bundled
in `assets/seed-avatars/`**, not photos of real people *(my call: avoids using real strangers'
faces)*; `photo_path` points at the bundled file and the front end resolves either kind of path. Re-running the seed after a truncate resets the demo *(my call)*.

## 11. Proposed structure
```
binder/
  landing.html  index.html  login.html  register.html  profile.html
  assets/seed-avatars/  assets/icons/
  competitions.html  matches.html  chat.html
  css/style.css
  js/supabaseClient.js   (URL + anon key)
  js/auth-guard.js  js/ui.js (card rendering, helpers)
  js/discover.js  js/profile.js  js/competitions.js  js/matches.js  js/chat.js  js/auth.js
supabase/
  01_schema.sql      types, tables, constraints, indexes
  02_functions.sql   signup trigger, swipe(), get_deck(), reset_passes()
  03_policies.sql    RLS
  04_seed.sql
docs/erd.png (crow's foot)
README.md            setup: create Supabase project, run SQL files in order, set keys, open site
```

## 12. Look & feel, from the user's reference images (dating-app UI)

> **Updated:** the palette is now the user's indigo `#4335A7` / light blue `#80C4E9` / cream `#FFF6E9` /
> orange `#FF7F3E`, with **light + dark themes** (toggle) and an **indigo → orange** gradient.
> The charcoal/orange-red colors below are superseded. docs/design.md §6 is the source of truth.
- **Theme:** dark only. Charcoal background (~`#0F0F10`), raised cards/surfaces (~`#1C1C1F`),
  near-white text, grey muted text. **Accent: warm orange → red** (~`#FF5A1F` → `#E11D48`) for
  primary buttons, active tab, highlights and a soft glow behind the hero. Like = green, Pass = red.
  **No blue gradients anywhere** (user's rule).
- **Layout:** mobile-first. On desktop the app sits in a centered phone-width frame
  (~420px) on a dark backdrop with a subtle grid + warm orange glow, as in ref 2. Bottom tab bar with
  4 icons: Discover, Matches, Chats, Profile.
- **Landing (logged out):** ref 2 left screen: stacked, tilted sample profile cards with floating
  icon badges, big headline "Find Your **Perfect Partner**" (accent on the key words), subtitle,
  pill "Get Started" button with a round accent icon → register; "Already have an account? Log in".
- **Discover:** ref 2 middle screen: header with own avatar + "Hello, <name>!" + filter button
  (opens a bottom sheet with campus/major/skill/competition selects); one large rounded photo card
  with a "Shared: <competition>" pill top-left when you share a target competition; three round
  buttons below: ✕ (red), ⓘ view profile (purple-ish neutral), ♥ (green).
- **Match overlay:** full-screen dark blur, both photos overlapping and tilted (ref 1 "Meet, Match,
  Connect" screen), "It's a match!", buttons "Send a message" / "Keep swiping".
- **Chats:** ref 1 chat screens: rounded bubbles (own = accent gradient, theirs = surface grey),
  avatar + name header, pill input with a round send button.
- **Profile view/edit:** ref 2 right screen: name + batch header with edit/settings icons, big
  rounded photo, ABOUT, SKILLS chips, COMPETITIONS chips, ACHIEVEMENTS list.
- **Style details:** large radii (cards ~28px, chips/pills full-round), soft shadows and glows,
  fonts chosen by the user, same role → same font on every page: Chango (display/H1), Rubik Iso (H2 section labels), Bubblegum Sans (body, buttons, small text, captions). See docs/design.md §6.2, simple line icons (inline SVG,
  e.g. Lucide). Subtle card swipe/tilt animation on like/pass. Respect `prefers-reduced-motion`.
- Plain CSS with custom properties (design tokens), no framework. Exact pixel values are left to
  the builder, who should use a UI/UX design skill to refine the tokens and components.
  UI text in English *(my call)*.

## 13. Build phases (solo, under 2 weeks)
1. SQL schema + seed + ERD: the graded core, done first.
2. Design tokens + app shell (phone frame, tab bar), landing page, signup trigger + RLS + auth
   pages + profile page with photo upload.
3. Discover deck (`get_deck`, `swipe`) + match overlay + empty-deck reset.
4. Matches list + live chat.
5. Competitions page + deck filters.
6. Extras if time allows: smart deck order, keyboard ←/→, card animation, hosting.

## 14. Left to the builder
- Exact CSS/visual design, card animation.
- Seed content (realistic Indonesian student names, real-sounding competitions).
- Testing: at least SQL-level checks that `swipe()` only matches on mutual likes and never
  duplicates, that RLS blocks direct inserts into `matches` and reading others' messages, and
  that non-Binus signups are rejected (a `tests.sql` script run in the SQL editor is enough).
