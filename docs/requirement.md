# Binder: Requirements Specification

Related: [prd.md](prd.md) · [design.md](design.md)

Priority: **M** = Must, **S** = Should, **C** = Could.
Each requirement has acceptance criteria (AC) that can be checked during testing or the demo.

---

## 1. Functional requirements

### 1.1 Authentication (FR-AUTH)

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-AUTH-01 | Users can register with email, password, full name, campus, major, batch year, availability and commitment. | M | Form shows visible labels and errors next to each field. On success, a "check your email" screen is shown. |
| FR-AUTH-02 | Only emails ending in `@binus.ac.id` are accepted. | M | Front end blocks other domains with a clear message. A direct API sign-up with another domain is rejected by the DB trigger. |
| FR-AUTH-03 | Users must confirm their email before logging in. | M | Logging in before confirming shows "Please confirm your email first". |
| FR-AUTH-04 | Password must be at least 8 characters. | M | Shorter passwords are rejected with an inline error. |
| FR-AUTH-05 | Users can log in and log out. | M | Wrong credentials show a generic error. Logout clears the session and returns to landing. |
| FR-AUTH-06 | Protected pages need a session. | M | Opening any app page while logged out redirects to `login.html`, except Discover (`index.html`, the site root), which redirects to `landing.html`. |
| FR-AUTH-07 | A profile row is created automatically on sign-up. | M | After sign-up, `profiles` has exactly one row with the given data. |

### 1.2 Profile (FR-PROF)

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-PROF-01 | Users can edit bio, campus, major, batch, availability and commitment. | M | Changes are saved and show up on their card. |
| FR-PROF-02 | Users can upload one profile photo (JPG/PNG/WebP, max 2 MB). | M | Preview before upload. Wrong type or size is rejected with a message. The new photo replaces the old one. |
| FR-PROF-03 | Users without a photo show an initials avatar. | M | Card and chat show initials on an accent gradient. |
| FR-PROF-04 | Users can pick skills/roles from a predefined list. | M | Selected skills are saved in `user_skills` and shown as chips. |
| FR-PROF-05 | Users can add/remove past achievements (title, year, result). | M | Achievements show on the full profile view. |
| FR-PROF-06 | Users can only modify their own profile data and photo. | M | Trying to update another user's row or storage folder fails (RLS). |
| FR-PROF-07 | Users can view anyone's full profile from a card. | S | Shows photo, about, skills, competitions and achievements. |

### 1.3 Discover & swiping (FR-DISC)

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-DISC-01 | The deck shows one student card at a time. | M | Card shows photo, name, batch, major, campus, availability and commitment badges. |
| FR-DISC-02 | The deck never shows yourself, people you've already swiped on, or existing matches. | M | Verified by a SQL test and in the UI. |
| FR-DISC-03 | Users can like (♥) or pass (✕) the current card. | M | The swipe is saved and the next card appears. Double-clicking doesn't create duplicate swipes. |
| FR-DISC-04 | Users can filter the deck by campus, major, skill and competition (combinable). | S | Only matching candidates are shown. Clearing filters restores the full deck. |
| FR-DISC-05 | When the deck is empty, show "You've seen everyone" with a "Show passed profiles again" action. | S | The action removes only the user's passes (likes are kept) and reloads the deck. |
| FR-DISC-06 | Show a "Shared: <competition>" pill when the candidate aims for a competition the user also aims for. | C | Pill appears on matching cards. |
| FR-DISC-07 | Keyboard ← / → for pass / like, and card swipe animation. | C | Works on desktop. Animation is turned off with `prefers-reduced-motion`. |

### 1.4 Matching (FR-MATCH)

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-MATCH-01 | A match is created when both users have liked each other. | M | A second, reciprocal like creates exactly one `matches` row. |
| FR-MATCH-02 | No match on a one-sided like or a pass. | M | SQL test: like + pass → no match. |
| FR-MATCH-03 | A pair can only match once. | M | `UNIQUE(user1_id,user2_id)` + ordered pair. Repeated calls don't duplicate it. |
| FR-MATCH-04 | Matches can only be created through the `swipe()` function. | M | A direct `insert into matches` from the client is denied by RLS. |
| FR-MATCH-05 | Show an "It's a match!" overlay when a like creates a match. | M | Overlay shows both photos with "Send a message" and "Keep swiping" buttons. |
| FR-MATCH-06 | The Matches page shows everyone the user matched with (photo and name). The Chats page shows only matches with messages, with the last message and its time. | M | Matches: newest match first, people not messaged yet are marked "Say hi". Chats: latest activity first. Each page has an empty state. |

### 1.5 Chat (FR-CHAT)

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-CHAT-01 | Matched users can send text messages (1–1000 chars). | M | Empty or whitespace-only messages are blocked. Over-length messages are rejected. |
| FR-CHAT-02 | Messages show up live for the other user without a refresh. | M | Opening chat in two browsers shows a new message in under 2 seconds. |
| FR-CHAT-03 | Only the two members of a match can read or send in its chat. | M | Opening `chat.html?match=<other id>` shows "not found". A direct select returns no rows. |
| FR-CHAT-04 | Messages show sender side, text and time. | M | Own messages on the right (accent), theirs on the left (surface). |

### 1.6 Competitions (FR-COMP)

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-COMP-01 | List all competitions with name, organizer, category, deadline, event date and max team size. | S | Sorted by registration deadline. |
| FR-COMP-02 | Users can toggle "I'm aiming for this". | S | Saved in `user_competitions` and shown on their profile. |
| FR-COMP-03 | "Find partners" opens Discover filtered by that competition. | S | Deck filter is pre-set. |
| FR-COMP-04 | Competitions are seed data only (no create UI). | M | No insert/update policy for clients. |

### 1.7 Appearance (FR-THEME)

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-THEME-01 | The app has a light (cream) and a dark (deep indigo) theme. | S | Every screen looks right and passes the contrast checks in both themes. |
| FR-THEME-02 | The default follows the OS setting. Users can choose System / Light / Dark on the Profile page, and toggle it on the landing page. | S | The choice persists across pages and reloads (`localStorage`). |
| FR-THEME-03 | No wrong-theme flash on page load. | S | `data-theme` is set by an inline head script before first paint. |

### 1.7b Sound (FR-SOUND)

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-SOUND-01 | Short sounds play on like, pass, match and incoming chat message. Users can turn them off on the Profile page. | C | On by default. The choice persists (`localStorage`). Nothing breaks when the browser blocks audio, and no information is given by sound alone. |

### 1.8 Landing (FR-LAND)

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-LAND-01 | Logged-out visitors see a landing page with headline, illustration cards, "Get Started" and "Log in". | S | Logged-in visitors are redirected to Discover. |

---

## 2. Data requirements (DR), the graded part

| ID | Requirement |
|---|---|
| DR-01 | The schema is in 3NF. Campuses, majors and skills are lookup tables, never repeated free text. |
| DR-02 | Many-to-many relationships use junction tables: `user_skills`, `user_competitions`. |
| DR-03 | Every table has a primary key. Every relationship has a foreign key with an explicit `ON DELETE` action. |
| DR-04 | Business rules are enforced as constraints where possible: Binus email `CHECK`, `swiper_id <> swiped_id`, `user1_id < user2_id`, `UNIQUE` pair, batch year range, message length, `registration_deadline <= event_date`, `max_team_size >= 2`. |
| DR-05 | Fixed value sets use enum types: availability, commitment, skill category. |
| DR-06 | The one deliberate denormalization (`profiles.email` copied from `auth.users`) is documented with its reason. |
| DR-07 | Indexes exist on foreign keys used for lookups and on `messages(match_id, sent_at)`. |
| DR-08 | Deliverables: `01_schema.sql`, `02_functions.sql`, `03_policies.sql`, `04_seed.sql`, ERD image in crow's-foot notation. |
| DR-09 | Seed data: all lookups, ~10 competitions dated in 2027, ~25 confirmed demo students with skills, competitions, achievements and illustrated avatars, and likes aimed at the demo account. |

---

## 3. Non-functional requirements (NFR)

### Security
| ID | Requirement |
|---|---|
| NFR-SEC-01 | RLS is enabled on every `public` table, with policies as listed in design.md §4.4. |
| NFR-SEC-02 | Only the anon key is used in front-end code. The `service_role` key never leaves the Supabase dashboard. |
| NFR-SEC-03 | `SECURITY DEFINER` functions pin `search_path` and use `auth.uid()`, never a user id sent by the caller. |
| NFR-SEC-04 | User content is rendered with `textContent` / DOM APIs, never `innerHTML` with user data. |
| NFR-SEC-05 | Storage writes are allowed only into the user's own folder in the `avatars` bucket. Size and type limits are set on the bucket. |

### Usability & accessibility
| ID | Requirement |
|---|---|
| NFR-UX-01 | Mobile-first. Works from 360px wide. On desktop it's a centered phone frame (~420px). No horizontal scroll. |
| NFR-UX-02 | Text contrast ≥ 4.5:1 (body) and ≥ 3:1 (large text, icons, focus rings) on the dark theme. |
| NFR-UX-03 | Touch targets ≥ 44×44px. Swipe action buttons ≥ 56px. |
| NFR-UX-04 | Icon-only buttons have `aria-label`. Images have alt text. Visible focus rings. |
| NFR-UX-05 | Loading states (skeleton/spinner) for every network action. Errors are shown in plain language. |
| NFR-UX-06 | Animations are 150–300ms and turned off under `prefers-reduced-motion`. |
| NFR-UX-07 | SVG icons only (no emoji as icons). |
| NFR-UX-08 | **No blue gradients** anywhere in the UI. Light blue `#80C4E9` is used only as a flat fill. The brand gradient is indigo → orange. |
| NFR-UX-09 | Main palette: indigo `#4335A7`, light blue `#80C4E9`, cream `#FFF6E9`, orange `#FF7F3E` (design.md §6.1). No white text on orange or light blue. |

### Performance
| ID | Requirement |
|---|---|
| NFR-PERF-01 | The deck loads in a batch (≤ 20 cards) from a single RPC call, not one query per card. |
| NFR-PERF-02 | Photos are lazy-loaded and sized. Images reserve their space (no layout shift). |
| NFR-PERF-03 | Discover first render in under 2s on a normal connection. |

### Portability & operations
| ID | Requirement |
|---|---|
| NFR-OPS-01 | No build step. Runs from any static server (VS Code Live Server) and can be hosted on Netlify / GitHub Pages. |
| NFR-OPS-02 | README explains setup: create a Supabase project, run the SQL files in order, set up the bucket, paste URL + anon key, open the site. |
| NFR-OPS-03 | The demo can be reset by re-running the seed. |

---

## 4. Test requirements

| ID | Check | How |
|---|---|---|
| T-01 | Mutual like creates exactly one match. Repeat calls don't duplicate it | `tests.sql` |
| T-02 | Like + pass, or one-sided like → no match | `tests.sql` |
| T-03 | Deck excludes self, swiped and matched users. Filters work | `tests.sql` |
| T-04 | Non-Binus sign-up rejected by trigger | `tests.sql` + UI |
| T-05 | RLS: client can't insert into `matches`/`swipes`, read others' messages or edit others' profiles | `tests.sql` using `set local role authenticated` + `request.jwt.claims` |
| T-06 | Storage: can't upload to another user's folder | Manual test |
| T-07 | Full demo flow: register → confirm → profile → swipe → match → chat | Manual end-to-end checklist |
