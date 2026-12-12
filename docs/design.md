# Binder: Design Document

Related: [prd.md](prd.md) · [requirement.md](requirement.md) · [design spec](superpowers/specs/2026-12-09-binder-design.md)

Contents: 1. Architecture · 2. Project structure · 3. Database design (ERD) · 4. Database logic
(functions, triggers, RLS, storage, realtime) · 5. Front-end design · 6. UI design system ·
7. Screens · 8. Accessibility & quality checklist

---

## 1. Architecture

```
┌──────────────────────────── Browser ────────────────────────────┐
│  Static pages (HTML + CSS + vanilla JS ES modules)                │
│  supabase-js v2 (CDN) ── anon key + project URL only               │
└───────────────┬───────────────────────────────────────────────────┘
                │ HTTPS (REST / RPC)      │ WebSocket (Realtime)
┌───────────────▼─────────────────────────▼─────────────────────────┐
│ Supabase                                                         │
│  Auth ── email+password, email confirmation, JWT (auth.uid())    │
│  PostgreSQL ── tables + constraints + RLS + SQL functions        │
│  Storage ── bucket "avatars" (public read, owner-only write)      │
│  Realtime ── INSERTs on public.messages (RLS-filtered)            │
└───────────────────────────────────────────────────────────────────┘
```

**Why this shape:** there is no server code. Every rule that would normally live in a backend
(who can see what, how a match is made) lives **in the database**, as constraints, RLS policies
and `SECURITY DEFINER` functions. This suits a database course: the business logic is SQL.

**Trust boundary:** the browser is untrusted. Anything it sends is checked by RLS/constraints. The
only privileged operations (making a match, creating a profile, resetting passes) run inside SQL
functions that read the caller's identity from `auth.uid()`.

---

## 2. Project structure

```
binder/
├── landing.html            logged-out home
├── login.html  register.html
├── index.html              Discover (swipe deck)
├── matches.html  chats.html  chat.html profile.html  competitions.html
├── css/
│   ├── tokens.css          design tokens (section 6)
│   ├── base.css            reset, typography, phone frame, utilities
│   └── components.css      card, buttons, chips, tab bar, sheet, bubbles, overlay
├── js/
│   ├── supabaseClient.js   createClient(URL, ANON_KEY)
│   ├── auth-guard.js       redirect if no session; exposes current user
│   ├── ui.js               shared render helpers (avatar, chips, toast, skeleton)
│   ├── landing.js  auth.js  discover.js  matches.js  chat.js  profile.js  competitions.js
├── assets/
│   ├── icons/              Lucide SVGs (inline-able)
│   └── seed-avatars/       illustrated avatars for demo students
supabase/
├── 01_schema.sql           types, tables, constraints, indexes
├── 02_functions.sql        triggers + RPC functions
├── 03_policies.sql         RLS + storage policies + realtime publication
├── 04_seed.sql             lookups, competitions, demo users, likes
└── tests.sql               SQL assertions (T-01 … T-05)
docs/  prd.md  requirement.md  design.md  erd.png
README.md
```

---

## 3. Database design

### 3.1 ERD (crow's foot)

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "has"
    CAMPUSES  ||--o{ PROFILES : "hosts"
    MAJORS    ||--o{ PROFILES : "studies"
    SKILLS    ||--o{ USER_SKILLS : "assigned"
    PROFILES  ||--o{ USER_SKILLS : "has"
    PROFILES  ||--o{ ACHIEVEMENTS : "earned"
    PROFILES  ||--o{ SWIPES : "swipes (swiper)"
    PROFILES  ||--o{ SWIPES : "is swiped (swiped)"
    PROFILES  ||--o{ MATCHES : "user1"
    PROFILES  ||--o{ MATCHES : "user2"
    MATCHES   ||--o{ MESSAGES : "contains"
    PROFILES  ||--o{ MESSAGES : "sends"
    PROFILES  ||--o{ USER_COMPETITIONS : "aims for"
    COMPETITIONS ||--o{ USER_COMPETITIONS : "targeted by"

    PROFILES {
        uuid user_id PK, FK
        text email UK "CHECK @binus.ac.id"
        text full_name
        text bio "nullable, <= 300"
        text photo_path "nullable"
        int campus_id FK
        int major_id FK
        smallint batch_year "2015-2035"
        availability_level availability
        commitment_level commitment
        timestamptz created_at
    }
    CAMPUSES { serial campus_id PK
        text name UK }
    MAJORS { serial major_id PK
        text name UK }
    SKILLS { serial skill_id PK
        text name UK
        skill_category category }
    USER_SKILLS { uuid user_id PK, FK
        int skill_id PK, FK }
    COMPETITIONS { serial competition_id PK
        text name UK
        text organizer
        skill_category category
        text description
        date registration_deadline
        date event_date
        smallint max_team_size ">= 2"
        text link }
    USER_COMPETITIONS { uuid user_id PK, FK
        int competition_id PK, FK
        timestamptz joined_at }
    ACHIEVEMENTS { bigserial achievement_id PK
        uuid user_id FK
        text title
        smallint year
        text result }
    SWIPES { uuid swiper_id PK, FK
        uuid swiped_id PK, FK
        boolean is_like
        timestamptz created_at }
    MATCHES { bigserial match_id PK
        uuid user1_id FK "user1 < user2"
        uuid user2_id FK
        timestamptz created_at }
    MESSAGES { bigserial message_id PK
        bigint match_id FK
        uuid sender_id FK
        text body "1-1000 chars"
        timestamptz sent_at }
```

The image version is `docs/erd.png`, exported from this diagram in crow's-foot notation.

### 3.2 Enum types

| Type | Values |
|---|---|
| `availability_level` | `low`, `medium`, `high` (hours/week they can commit) |
| `commitment_level` | `for_experience`, `to_win` |
| `skill_category` | `tech`, `design`, `business`, `other` |

### 3.3 Constraints & referential actions

| Table | Key constraints | ON DELETE |
|---|---|---|
| profiles | PK `user_id` → `auth.users(id)`; `UNIQUE email`; `CHECK email ILIKE '%@binus.ac.id'`; `CHECK batch_year BETWEEN 2015 AND 2035`; `CHECK char_length(bio) <= 300`; `full_name` not blank, <= 100; `photo_path` is `seed:…` or inside the user's own folder | CASCADE from auth.users; RESTRICT on campus/major |
| user_skills | PK (user_id, skill_id) | CASCADE both |
| user_competitions | PK (user_id, competition_id) | CASCADE both |
| achievements | `CHECK year BETWEEN 2010 AND 2035`; `title` not blank, <= 120; `result` <= 60 | CASCADE from profile |
| competitions | `UNIQUE name`; `CHECK registration_deadline <= event_date`; `CHECK max_team_size >= 2` | n/a |
| swipes | PK (swiper_id, swiped_id); `CHECK swiper_id <> swiped_id` | CASCADE both |
| matches | `UNIQUE (user1_id, user2_id)`; `CHECK user1_id < user2_id` | CASCADE both |
| messages | `body` not blank (spaces, tabs and newlines count as blank), `char_length(body) <= 1000` | CASCADE from match; CASCADE from sender |

**Indexes:** `profiles(campus_id)`, `profiles(major_id)`, `user_skills(skill_id)`,
`user_competitions(competition_id)`, `achievements(user_id)`, `swipes(swiped_id)`,
`matches(user2_id)`, `messages(match_id, sent_at)`, `messages(sender_id)`.

### 3.4 Normalization notes
- Every non-key column depends only on the whole key (2NF). Junction tables carry only their keys
  plus `joined_at`.
- Lookups stop transitive dependencies (3NF): campus/major/skill names are stored once.
- **Deliberate exception:** `profiles.email` duplicates `auth.users.email` so the Binus-domain
  `CHECK` and display live in `public`. It's written only by the signup trigger.
- Matches store an **ordered pair** (`user1 < user2`) so the symmetric relationship "A matched B"
  has exactly one representation, which a `UNIQUE` constraint can enforce.

---

## 4. Database logic

### 4.1 Signup trigger
`handle_new_user()`: `AFTER INSERT ON auth.users`, `SECURITY DEFINER`, `search_path = ''`.
1. If `new.email NOT ILIKE '%@binus.ac.id'`, `RAISE EXCEPTION 'Only @binus.ac.id emails are allowed'`
   (this rolls back the sign-up).
2. `INSERT INTO public.profiles (...)` from `new.raw_user_meta_data`
   (full_name, campus_id, major_id, batch_year, availability, commitment).

### 4.2 RPC functions
All are `SECURITY DEFINER`, `SET search_path = ''`, use `auth.uid()`, and raise an error if it's null.
`EXECUTE` is granted only to `authenticated`.

**`swipe(p_target uuid, p_like boolean) → json`**
```
take a transaction-level advisory lock on the pair (me, p_target);
insert into swipes(swiper_id, swiped_id, is_like) values (me, p_target, p_like)
  on conflict do nothing;
if p_like and both stored swipes (me -> target and target -> me) are likes then
  insert into matches(user1_id, user2_id)
    values (least(me, p_target), greatest(me, p_target))
    on conflict (user1_id, user2_id) do nothing;
  return json { matched: true, match_id };
end if;
return json { matched: false, match_id: null };
```
The lock matters when two people like each other at the same moment: without it, neither transaction
sees the other's uncommitted like, and the match is never created.

**`guard_auth_email()`**: `BEFORE UPDATE OF email ON auth.users`. Login emails are fixed after sign-up, so nobody can
register with a Binus address and then switch to another one.

**`get_deck(p_campus int, p_major int, p_skill int, p_competition int, p_limit int default 20)`**
returns `setof json`: one object per candidate with profile fields, campus/major names,
`skills[]`, `competitions[]`, `achievements[]`, and `shared_competitions[]` (aggregated with
`json_agg`, so **one round-trip per batch**). Excludes: `me`, anyone in
`swipes where swiper_id = me`, anyone in my matches, anyone whose email is not confirmed yet. NULL filters mean "any". Order: `random()`
(phase 6: people who liked me and share a competition first).

**`reset_passes() → int`**: `delete from swipes where swiper_id = me and not is_like`. Returns the count.

**`get_my_matches() → setof json`** *(design addition so the Matches list is one call)*: each
match with the other user's id, name and photo_path, plus the last message and its time, ordered
by latest activity.

### 4.3 Read paths that use plain table queries (RLS-filtered)
Profile page (own rows), competitions list, lookups, chat history
(`messages where match_id = ? order by sent_at`).

### 4.4 Row-level security

| Table | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| campuses, majors, skills | anon, authenticated (the register form lists them) | none | none | none |
| competitions | authenticated | none | none | none |
| profiles | authenticated, every column except `email` | none (trigger) | `user_id = auth.uid()` | none |
| user_skills, user_competitions, achievements | authenticated | own | own | own |
| swipes | `swiper_id = auth.uid()` | none (RPC) | none | none (RPC) |
| matches | `auth.uid() in (user1_id, user2_id)` | none (RPC) | none | none |
| messages | member of the match | member of the match **and** `sender_id = auth.uid()` | none | none |

"Member of the match" = `exists (select 1 from matches m where m.match_id = messages.match_id
and auth.uid() in (m.user1_id, m.user2_id))`.
`01_schema.sql` locks every table (RLS on, no grants) in the same file that creates it, and `db-apply` runs all files in
one transaction, so a failed run can never leave tables open. Table and column `GRANT`s back the policies up: clients cannot set `messages.sent_at`, any generated id, or the
profile identity columns, and have no write grant at all on swipes or matches.
Column protection: the profile UPDATE policy plus a `BEFORE UPDATE` check stop changes to `user_id`
and `email`.

### 4.5 Storage
- Bucket `avatars`: public, `file_size_limit = 2MB`, `allowed_mime_types = {image/jpeg,image/png,image/webp}`.
- Policies on `storage.objects` for `bucket_id = 'avatars'`: INSERT/UPDATE/DELETE when
  `(storage.foldername(name))[1] = auth.uid()::text`. The bucket is public, so anyone can view a photo by URL;
  the SELECT policy (listing files, needed for upsert) is for authenticated users only.
- Path: `<uid>/avatar.<ext>`, uploaded with `upsert: true`. The client adds `?v=<timestamp>` to bust the cache.
- `photo_path` resolution in `ui.js`: starts with `seed:` → `assets/seed-avatars/<file>`;
  otherwise `storage.from('avatars').getPublicUrl(path)`; null → initials avatar.

### 4.6 Realtime
`alter publication supabase_realtime add table public.messages;`. `chat.js` subscribes to
`postgres_changes` `INSERT` with `filter: match_id=eq.<id>`. RLS makes sure only members receive the events.

---

## 5. Front-end design

- **One HTML page per screen**, each loading `auth-guard.js` (except landing/login/register) and its
  own module. Navigation is plain links, so the browser back button and deep links work
  (`chat.html?match=12`, `index.html?competition=3`).
- **State** lives in the page module. There's no global store. Filters are kept in the URL query.
- **Rendering**: `document.createElement` + `textContent` only for user data. Small template
  helpers in `ui.js` (`renderCard`, `renderChip`, `renderAvatar`, `toast`, `skeleton`).
- **Swipe flow**: the deck holds a batch of ≤20 candidates. Like/pass calls `rpc('swipe')`, with
  optimistic advance to the next card. A `matched: true` response shows the overlay. When ≤3 remain,
  it fetches the next batch. Buttons are disabled while a call is in flight (no double swipes).
- **Errors**: every Supabase call goes through `ui.handle(error)`, which turns it into a friendly toast.
  Auth errors redirect to login.

---

## 6. UI design system

Started from the **ui-ux-pro-max** design skill ("Vibrant & Block-based" style), with the layout
taken from the user's reference images (dating-app UI). The **main palette is the user's choice**:

| Name | Hex | Role |
|---|---|---|
| Indigo | `#4335A7` | brand / primary identity, own chat bubbles, active states, light-theme headings |
| Light blue | `#80C4E9` | chips, tags, info button. **Flat fills only, never in a gradient** |
| Cream | `#FFF6E9` | light-theme background, dark-theme text |
| Orange | `#FF7F3E` | CTAs, like button, highlights, glow |

**Two themes, light and dark**, switched by the user (user's choice). The signature gradient is
**indigo → orange** (user's choice). There are no blue gradients.

### 6.1 Color tokens (`css/tokens.css`)

Themes are applied with `data-theme="light" | "dark"` on `<html>`. All contrast values below are measured.

```css
/* ---- Shared ---- */
:root {
  --brand-indigo: #4335A7;
  --brand-sky:    #80C4E9;
  --brand-cream:  #FFF6E9;
  --brand-orange: #FF7F3E;
  --ink:          #1E1848;   /* dark text on orange / sky */
}

/* ---- Light theme (cream) ---- */
:root, [data-theme="light"] {
  --color-backdrop:     #F4E9D8;  /* behind the phone frame */
  --color-background:   #FFF6E9;  /* cream */
  --color-surface:      #FFFFFF;  /* cards, sheets, tab bar */
  --color-surface-2:    #F6ECDD;  /* inputs, their chat bubbles */
  --color-border:       #E8DCCB;
  --color-foreground:   #1E1848;  /* ink on cream: 15.3:1 */
  --color-muted:        #5E5885;  /* 6.1:1 on cream */
  --color-heading:      #4335A7;  /* indigo on cream: 8.5:1 */
  --color-accent-text:  #4335A7;  /* links, active tab (orange text is only 2.35:1 on cream, so never) */
  --color-danger:       #C92F35;
  --color-focus:        #4335A7;
  --on-gradient:        #FFFFFF;
  --gradient-brand:     linear-gradient(120deg, #4335A7 0%, #C2410C 100%); /* text-safe on cream, ends 4.8:1 */
  --glow:               0 12px 36px -10px rgba(255,127,62,.55);
  --card-shade:         linear-gradient(180deg, transparent 45%, rgba(30,24,72,.88) 100%);
}

/* ---- Dark theme (deep indigo) ---- */
[data-theme="dark"] {
  --color-backdrop:     #0E0A22;
  --color-background:   #16112F;  /* deep indigo */
  --color-surface:      #231B4D;  /* cards, sheets, tab bar */
  --color-surface-2:    #2E2566;  /* inputs, their chat bubbles */
  --color-border:       #3A3070;
  --color-foreground:   #FFF6E9;  /* cream on deep: 17:1 */
  --color-muted:        #B8B0DC;  /* 8.9:1 */
  --color-heading:      #FFF6E9;
  --color-accent-text:  #FF7F3E;  /* orange on deep: 7.2:1 */
  --color-danger:       #FF8A8E;
  --color-focus:        #FF7F3E;
  --on-gradient:        #1E1848;
  --gradient-brand:     linear-gradient(120deg, #9D90FF 0%, #FF7F3E 100%); /* lavender start: indigo is only 2:1 on dark */
  --glow:               0 12px 40px -8px rgba(255,127,62,.6);
  --card-shade:         linear-gradient(180deg, transparent 45%, rgba(14,10,34,.92) 100%);
}

/* ---- Component roles (same in both themes) ---- */
:root {
  --cta-bg:        var(--brand-orange);  --cta-text:   var(--ink);   /* 6.5:1. White on orange is 2.5:1, so never */
  --bubble-own-bg: var(--brand-indigo);  --bubble-own-text: #FFFFFF; /* 9.1:1 */
  --chip-bg:       var(--brand-sky);     --chip-text:  var(--ink);   /* 8.6:1 */
  --btn-like-bg:   var(--brand-orange);  --btn-like-icon: var(--ink);
  --btn-info-bg:   var(--brand-sky);     --btn-info-icon: var(--ink);
  --btn-pass-bg:   var(--color-surface); --btn-pass-icon: var(--color-heading); /* + 2px border */
  --color-success: #15803D;
}
```

Rules:
- **Gradient (indigo → orange)** only on: the landing headline accent words, "It's a match!",
  the match-overlay heart badge, the active-tab dot, and decorative glows. Text set in the gradient must be
  ≥ 24px (large text), so the 3:1 large-text minimum holds at every stop.
- **Buttons are flat.** Primary CTA = orange with ink text. Secondary = surface with a border.
- **Light blue is never in a gradient** (keeps the "no blue gradient" rule) and never carries white text.
- **Orange never carries white text and never appears as text on cream.**
- Status colors (danger/success) are used only for form errors/toasts, always next to an icon.

### 6.1b Theme switching
- Default: follow the OS (`prefers-color-scheme`). The user can override it with **System / Light / Dark**
  on the Profile page and with a sun/moon icon button on the landing page.
- The choice is saved in `localStorage` (`bm-theme`). A tiny inline script in every page's `<head>`
  sets `data-theme` **before first paint**, so the page never flashes the wrong theme.
- Theme changes animate background/color with a 200ms transition (turned off with reduced motion).
- Both themes are checked against the accessibility checklist (section 8) and appear in the mockups.

### 6.2 Typography

All fonts are the **user's choices** and are used the same way on **every page** (same role → same
font). Mockup: [mockups/screens.png](mockups/screens.png).

| Role | Font | Size / line-height |
|---|---|---|
| Display (landing headline, "It's a match!") | **Chango** | 32–38px / 1.15 |
| H1 (screen title, card name, brand) | **Chango** | 20–24px / 1.2 |
| H2 (section labels: ABOUT, SKILLS, "Nadia brings") | **Bubblegum Sans** | 16px+ / letter-spacing .06em |
| Body (subtitles, bio, chat messages, form inputs, error/helper text) | **Bubblegum Sans** | 18–19px / 1.5 |
| Buttons (CTA pills, "Send a message", "Keep swiping") | **Bubblegum Sans** | 20px |
| Small / meta (greeting, campus, major · campus, badges, chips, "Shared:" pill, card captions, "Log in" line) | **Bubblegum Sans** | 15–17px / 1.4 |
| Caption (tab labels, chat time) | **Bubblegum Sans** | 13–14px |

**Rubik** is only a fallback (in case the Google fonts fail to load). It isn't a visible design font.

```html
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Bubblegum+Sans&family=Chango&family=Rubik:wght@400;500&display=swap" rel="stylesheet">
```
```css
--font-display: 'Chango', 'Rubik', system-ui, sans-serif;           /* Display, H1 */
--font-accent:  'Bubblegum Sans', 'Rubik', system-ui, sans-serif;         /* H2 section labels */
--font-body:    'Bubblegum Sans', 'Rubik', system-ui, sans-serif;    /* body, buttons, small, captions */
```

Usage rules:
- Chango and Bubblegum Sans each come in **one weight (400)**. Never set `font-weight`
  bold on them (browsers fake it and it looks smeared). Show emphasis with size or color instead.
- Bubblegum Sans looks small and narrow, so body sizes run about 2–3px larger than a normal sans
  (18–19px body, 15px minimum for meta). Never go below 13px.
- Chango is very wide, so truncate long names on cards with an ellipsis. Display text stays at ≤ 2 lines.
- H2 section labels use Bubblegum Sans (Rubik Iso was dropped on 2026-12-12): short, 16px+,
  letter-spaced, in foreground or accent color, never muted grey.
- The phone-frame status bar in mockups uses the system font. It isn't part of the app.

### 6.3 Spacing, radius, elevation, motion

```css
--space-1: 4px;  --space-2: 8px;  --space-3: 12px; --space-4: 16px;
--space-5: 24px; --space-6: 32px; --space-7: 48px;
--radius-sm: 12px;   /* inputs */
--radius-md: 20px;   /* sheets, list items */
--radius-lg: 28px;   /* swipe card, profile photo */
--radius-full: 999px;/* chips, pills, round buttons */
--shadow-card: 0 20px 50px -20px rgba(0,0,0,.8);
--dur-fast: 150ms; --dur-base: 220ms; --dur-slow: 300ms;
--ease-out: cubic-bezier(.2,.8,.2,1);
--frame-width: 420px;
```

### 6.4 Components

| Component | Spec |
|---|---|
| **Phone frame** | `max-width: var(--frame-width)`, full height, centered. Backdrop: `--color-backdrop` with a faint 48px grid + a soft orange glow at the bottom (`--glow`). On ≤480px the frame fills the screen. |
| **Swipe card** | Aspect ~3:4, `--radius-lg`, full-bleed `object-fit: cover` photo, bottom `--card-shade` (indigo-tinted). Overlay text (always cream/white, since it sits on the photo shade in both themes): name (H1) + "B27" in orange, "Computer Science · Kemanggisan" (small), badges row. Optional top-left pill "Shared: <competition>" (indigo @ 75% + blur, cream text, orange trophy icon). Tap opens the profile sheet. |
| **Initials avatar** | Indigo circle/rounded rect with cream initials (Chango). Seeds may vary between indigo and orange (orange uses ink initials). |
| **Action buttons** | Three circles under the card: ✕ 64px `--btn-pass-bg` (surface + 2px heading-colored border, heading-colored icon), ⓘ 52px `--btn-info-bg` (light blue, ink icon), ♥ 64px `--btn-like-bg` (orange, ink heart, `--glow`). Lucide icons (x, info, heart). `aria-label`s "Pass", "View profile", "Like". Press: `scale(.92)` for 150ms. |
| **Primary button** | Pill, 52–56px tall, flat `--cta-bg` (orange) with `--cta-text` (ink) in Bubblegum Sans 20px, `--glow`. "Get Started" variant: surface pill with a round orange heart button on the left and `»` on the right (ref 2). Disabled + spinner while loading. |
| **Secondary button** | Pill, `--color-surface`, 1px `--color-border`, foreground text. |
| **Chip** | Pill, 36px tall, `--chip-bg` (light blue) with `--chip-text` (ink), 15px, optional 16px icon. Unselected (in pickers): surface + border. Selected: light blue fill + check icon. |
| **Badge** | Small pill on cards: "To win" (orange fill, ink text), "For experience" (light blue fill, ink text), "High / Medium / Low availability" (translucent indigo, cream text on cards). |
| **Bottom tab bar** | 4 items (Discover · Matches · Chats · Profile), 64px tall + safe-area inset, `--color-surface`, icons 24px. Active: `--color-accent-text` icon/label + 5px gradient dot. Labels visible (accessibility). |
| **Header** | Discover: 40px avatar + "Hello, <name>!" + campus line (muted) on the left, 44px round filter button on the right (ref 2). |
| **Bottom sheet** | Filters and full profile. Slides up, `--radius-md` top corners, grab handle, dim backdrop. `Esc` / backdrop click closes it. Focus is trapped inside. |
| **Inputs** | 48px, `--color-surface-2`, `--radius-sm`, visible label above, helper/error text below (error = danger + icon). Focus ring 2px `--color-focus`. |
| **Chat bubbles** | Max-width 78%, `--radius-md` with one tighter corner on the sender side. Own: `--bubble-own-bg` (indigo), white text, right. Theirs: `--color-surface-2`, left, with a small avatar. Time caption below. Day separators "Today" (ref 1). |
| **Chat input** | Pill input + 44px round orange send button (ink icon). |
| **Match overlay** | Full-screen backdrop: blurred photo + `--color-background` at 85% (theme-aware). Two 140px photos overlapping and tilted ±8°, with a heart badge between them. "It's a match!" in Chango 36px+ with `--gradient-brand` text, heart badge also gradient. Buttons: primary "Send a message", secondary "Keep swiping". |
| **Empty states** | Centered Lucide illustration icon in an orange glow, title, one-line body, action button. |
| **Skeletons** | Surface-2 shimmer blocks matching card/list shapes (reserve space, no layout shift). |
| **Toast** | Bottom (above tab bar), surface + left orange bar, auto-dismiss after 4s, `role="status"`. |

### 6.5 Motion
- Card like/pass: translateX ±120% + rotate ±12°, 300ms ease-out. The next card scales 0.96 → 1.
- Overlay: fade + photos slide in from the sides, 300ms.
- Sheets: translateY 100% → 0, 220ms.
- `@media (prefers-reduced-motion: reduce)`: switch to instant opacity changes only.

### 6.5b Sound
Synthesized with the Web Audio API in `js/lib/sound.js` (no audio files): like = rising blip, pass = falling blip,
match = C major arpeggio (about 1.1s), incoming message = two-note chime. On/off on the Profile page (`bm-sound`).

### 6.6 Iconography
Lucide SVG icons, 24px, stroke 2: `flame` (Discover), `heart` (Matches), `message-circle` (Chats),
`user` (Profile), `sliders-horizontal` (filters), `x`, `info`, `heart`, `send`, `trophy`
(achievements/competitions), `map-pin` (campus), `graduation-cap` (major), `calendar`, `pencil`,
`log-out`. No emoji as icons.

---

## 7. Screens

### 7.1 Landing (`landing.html`), ref 2 left
```
┌──────────────────────────┐
│        Binder        │
│   ┌────┐  ┌─────┐  (✉)   │  two tilted sample cards
│   │ ☺  │  │  ☺  │        │  with floating round badges
│   └────┘  └─────┘  (♥)   │
│     Find Your            │
│   Perfect Partner        │  "Perfect Partner" in accent gradient
│ Meet Binusians, team up, │
│ win competitions.        │
│ [(♥)   Get Started    »] │  primary pill
│ Already have an account? │
│         Log in           │
└──────────────────────────┘
```

### 7.2 Register / Login
Single column, logo, title, labelled inputs. Register fields: full name, Binus email (helper
"Must end with @binus.ac.id"), password (show/hide), campus (select), major (select), batch year
(select B22–B30), availability (3-option segmented control), commitment (2-option segmented control).
After submit: a "Check your inbox" screen with a mail icon.

### 7.3 Discover (`index.html`), ref 2 middle
```
┌──────────────────────────┐
│ (o) Hello, Leandro!  (⚙) │
│     Kemanggisan          │
│ ┌──────────────────────┐ │
│ │[Shared: Hackathon X] │ │
│ │                      │ │
│ │       photo          │ │
│ │                      │ │
│ │ Nadia Putri  B27     │ │
│ │ CompSci · Kemanggisan│ │
│ │ [To win] [High]      │ │
│ └──────────────────────┘ │
│     (✕)   (ⓘ)   (♥)      │
│ [🔥]   [♥]   [💬]   [👤] │  tab bar (SVG icons)
└──────────────────────────┘
```
Filter sheet: Campus, Major, Skill, Competition selects + "Apply" / "Clear".
Empty: "You've seen everyone" + "Show passed profiles again" + "Change filters".

### 7.4 Profile sheet / page, ref 2 right
Header: name, batch, campus with edit (own) or close (others). Large rounded photo. Sections: ABOUT,
SKILLS (chips), AIMING FOR (competition chips), ACHIEVEMENTS (trophy list: title · year · result),
availability + commitment badges. Own profile page adds edit mode: photo picker with preview, form
fields, skill multi-select chips, achievement add/remove, and log out.

### 7.5 Match overlay: see components (6.4).

### 7.6 Matches (`matches.html`)
Two-column grid of photo tiles with names, newest match first. People without messages yet carry an orange "Say hi" badge.
Tapping a tile opens the chat. Empty: "No matches yet. Keep swiping!"

### 7.6b Chats (`chats.html`)
Conversation list, latest activity first: avatar, name, last message (1 line, muted), time. Empty: "No chats yet" with a
button to Matches. Shares `js/pages/matches.js` with Matches; `data-view` on `<main>` picks the list.

### 7.7 Chat (`chat.html`), ref 1
Header: back, avatar, name, ⓘ (opens profile sheet). Message list with day separators. Pill
input + send. It auto-scrolls to the newest message and live inserts are appended.

### 7.8 Competitions (`competitions.html`)
List of cards: category chip, name, organizer, calendar line "Register by 12 Mar 2027 · Event
20 Apr 2027", team size, toggle button "Aiming for this" (selected = gradient border + check), and
"Find partners →" link.

---

## 8. Accessibility & quality checklist (pre-delivery)

- [ ] Body text ≥ 4.5:1, large text/icons/focus ≥ 3:1 (token values above are verified)
- [ ] All icon-only buttons have `aria-label`. Images have `alt` (decorative ones `alt=""`)
- [ ] Visible focus ring (`outline: 2px solid var(--color-focus); outline-offset: 2px`)
- [ ] Touch targets ≥ 44px. Swipe buttons 52–64px
- [ ] Keyboard: tab order is logical, sheets trap focus, `Esc` closes, ← / → swipe
- [ ] Form labels are visible, errors next to their fields, submit disabled only while in flight
- [ ] `prefers-reduced-motion` respected
- [ ] Viewport meta set, no horizontal scroll at 360px, safe-area insets on the tab bar
- [ ] SVG icons only, `cursor: pointer` on clickable elements, hover/press transitions 150–300ms
- [ ] No blue gradients (light blue is flat only), no raw hex in components (tokens only)
- [ ] Both themes checked: contrast, focus rings, images, gradients. No theme flash on load
