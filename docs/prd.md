# Binder: Product Requirements Document (PRD)

| | |
|---|---|
| Product | Binder: competition-partner matchmaking for Binusians |
| Type | Course lab project (data / database course) |
| Owner | Solo developer |
| Date | 2026-12-09 |
| Status | Draft v1 |
| Related | [requirement.md](requirement.md) · [design.md](design.md) · [design spec](superpowers/specs/2026-12-09-binder-design.md) |

---

## 1. Problem

Binus students who want to join a competition (hackathons, business plan, UI/UX, data, case
competitions) often can't find teammates with the right skills. Partners are usually found
through friends or random group chats, so:

- people with complementary skills (e.g. a backend dev and a UI/UX designer) rarely meet across
  majors and campuses;
- there's no easy way to see someone's skills, track record and commitment before teaming up;
- asking a stranger directly feels awkward, and nobody knows whether they're interested.

## 2. Solution

A dating-app style web app that only Binusians can use. Students build a profile (major, campus, batch,
skills/roles, past competitions, availability, commitment, photo), swipe through other students,
and **match only when both sides like each other**. Matched students can chat to plan their team.
Students can also mark which competitions they're aiming for and filter the deck by them.

The mutual-like rule takes away the awkwardness: you only talk to people who already said yes.

## 3. Target users

| Persona | Description | Main need |
|---|---|---|
| **The skilled seeker** | CS student, B27, strong in backend, wants to join a hackathon | Find a designer / pitcher to complete the team |
| **The first-timer** | Management student, B28, never joined a competition | Find a relaxed partner "for experience" |
| **The competitor** | DKV student with past wins | Find serious, high-commitment partners "to win" |

All users are Binus University students with an `@binus.ac.id` email.

## 4. Goals & success criteria

### Product goals
1. A student can go from sign-up to their first match in under 5 minutes.
2. Matches only happen on mutual interest. No one-sided contact.
3. A card shows enough at a glance (skills, commitment, competitions) to decide in seconds.

### Course goals (what is graded)
1. **ERD / schema design:** a normalized (3NF) relational schema with correct keys,
   relationships and constraints.
2. **Working demo:** a live site that reads and writes the database end to end.

### Demo success criteria
- Register with a Binus email → confirm → log in → complete profile with photo.
- Swipe through seeded students and get an **"It's a match!"** live during the demo.
- Chat with the match, with messages showing up live.
- Filter the deck by a competition and by a skill.
- Show that a non-Binus email is rejected and that a match can't be forged from the browser.

## 5. Scope

### In scope (v1)
| # | Feature | Priority |
|---|---|---|
| F1 | Register / login / logout with `@binus.ac.id` email + email confirmation | Must |
| F2 | Profile: campus, major, batch, bio, availability, commitment, photo | Must |
| F3 | Profile: skills/roles, past achievements, target competitions | Must |
| F4 | Discover deck: one card at a time, like / pass | Must |
| F5 | Mutual like → match + "It's a match!" screen | Must |
| F6 | Matches list with last message | Must |
| F7 | Live chat per match | Must |
| F8 | Competition listings + "I'm aiming for this" | Should |
| F9 | Deck filters: campus, major, skill, competition | Should |
| F10 | Full profile view from a card | Should |
| F11 | Empty deck → "Show passed profiles again" | Should |
| F12 | Landing page | Should |
| F12b | Light / dark theme toggle | Should |
| F13 | Smart deck ordering, keyboard swipes, card animations | Could |

### Out of scope (v1)
- Report/block, moderation, admin panel
- Teams larger than pairs, group chat
- Multiple photos per profile
- Students creating competitions (seeded only)
- Push / email notifications
- Recommendation / ML matching
- Native mobile apps (it's a mobile-first website)

## 6. Key user stories

1. *As a student*, I register with my Binus email so that only real Binusians are on the platform.
2. *As a student*, I add my skills, past competitions and commitment level so others know what I bring.
3. *As a student*, I swipe through other students' cards so I can quickly find potential partners.
4. *As a student*, I only match with people who also liked me, so every conversation is wanted.
5. *As a student*, I chat with my matches to plan which competition to join together.
6. *As a student*, I mark competitions I'm aiming for and filter the deck by them, so I find people
   aiming for the same event.
7. *As a student*, I filter by skill (e.g. UI/UX) to find exactly the role my team is missing.

## 7. User flow

```
Landing ─► Register (Binus email + basic profile) ─► Confirm email ─► Login
   │                                                                   │
   └──────────────────────── Login ◄───────────────────────────────────┘
                                │
                                ▼
                       Discover (swipe deck) ◄──── Filters (campus/major/skill/competition)
                        │   ✕ pass   ♥ like
                        │            │ mutual?
                        │            ▼
                        │     "It's a match!" ─► Chat
                        ▼
                    Matches list ─► Chat (live)
                    Competitions ─► "Aiming for this" ─► Discover filtered
                    Profile ─► edit info / skills / achievements / photo
```

## 8. Technical summary

- **Front end:** static HTML + CSS + vanilla JS, `supabase-js` v2. No build step.
- **Backend:** Supabase (PostgreSQL, Auth, Storage, Realtime).
- **Security:** row-level security on every table. Matches only through the `swipe()` SQL function.
- **Design:** user palette (indigo `#4335A7`, light blue `#80C4E9`, cream `#FFF6E9`, orange `#FF7F3E`), light + dark themes with a toggle, indigo → orange brand gradient, mobile-first phone frame (see [design.md](design.md)).

## 9. Timeline (solo, under 2 weeks)

| Phase | Deliverable | Target |
|---|---|---|
| 1 | SQL schema + seed + ERD (graded core) | Days 1–3 |
| 2 | Design tokens, app shell, landing, auth, profile + photo upload | Days 4–6 |
| 3 | Discover deck, swipe, match overlay, empty-deck reset | Days 7–8 |
| 4 | Matches list + live chat | Days 9–10 |
| 5 | Competitions page + filters | Day 11 |
| 6 | Polish & extras, demo rehearsal | Days 12–13 |

## 10. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Browser talks to DB directly → data could be forged | High | RLS on every table. Matches only via a `SECURITY DEFINER` function using `auth.uid()` |
| Supabase email confirmation rate limits during demo | Medium | Seeded demo accounts are pre-confirmed. Register a real account before demo day |
| Deck runs out during rehearsals | Low | "Show passed profiles again" + re-runnable seed |
| Running out of time | Medium | Phase order puts the graded schema first. Phase 6 is optional |
| Free-tier Supabase project pauses after inactivity | Medium | Open the project the day before the demo |
