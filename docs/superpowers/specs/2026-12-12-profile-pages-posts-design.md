# Profile pages, posts and achievement photos — design

Date: 2026-12-12 · Size: project

## Intent

Binder helps Binus students find competition teammates. Today a student only sees someone as a
swipe card or a pop-up sheet. The user wants a LinkedIn-like **profile page** for every student,
where people can show what they've done (**achievements with pictures**) and share updates
(**posts**), so others can judge them as a teammate.

## Goals

- **Profile page per student** at `profile.html?user=<uuid>`; `profile.html` with no `user`
  shows your own page. One long scrolling page, in this order:
  1. Header: photo, full name, campus · major · batch, availability/commitment, and an action
     button (own page: **Edit profile**; someone you've matched with: **Message**; others: none).
  2. About (bio), Skills, Competitions they're aiming for (with shared ones marked as today).
  3. Achievements, each with up to **3 pictures** as thumbnails; tap a thumbnail to view it large.
  4. Posts, newest first.
  5. Own page only: a **gear button** in the header (next to Edit profile) opens a settings sheet
     with the existing Appearance, Sound and Log out controls (user's choice).
- **Posts**: text plus **one optional photo**. Shown only on the author's profile page (no feed).
  - Authors can **edit** (text and/or photo) and **delete** their posts. An edited post shows
    "edited".
  - Any logged-in student can **like** / unlike a post; the post shows a heart and the like count.
- **Getting to a page**:
  - Discover: the profile sheet opened from a swipe card gets a **View full profile** link.
  - Chat: tapping the header name/photo opens the other person's **page** (replaces today's
    pop-up sheet there).
  - Profile tab: becomes your own page.
- **Achievement pictures**: added/removed in the existing profile editor's Achievements section.

## Non-goals

- No feed or "home" timeline; no following.
- No comments, shares, reposts, mentions, hashtags or notifications for likes.
- No video, no more than one photo per post, no more than three per achievement.
- No changes to who can see a profile: every logged-in student can already view any profile.

## Anti-goals

- A student must never be able to create, edit or delete another student's posts, likes,
  achievements or pictures, or upload into another student's storage folder.
- A like must count once per person per post.
- Posts must not make swiping slower: Discover keeps loading what it loads today.

## Constraints

- Static vanilla-JS ES modules, no build step; Supabase (Postgres + RLS, Storage, Realtime) —
  same as the rest of the app.
- New database objects go in a new idempotent file `supabase/06_profile_pages.sql`, applied to
  the live project alone with `npm run db:apply supabase/06_profile_pages.sql`; `scripts/db-apply.mjs`
  picks up `06_*` for fresh setups. Don't re-apply 01–05.
- Photos follow the existing avatar rules: max 2 MB, JPEG/PNG/WebP
  (`binder/js/lib/validation.js` `validatePhoto`), public bucket, owner-only folder writes.
- Demo mode (`binder/js/dev/*`, used when `config.js` is unset) must keep working with the new calls.
- Posts text: 1–1000 characters after trimming (a post needs text; the photo is optional).
- Existing behaviour (swiping, matching, chats, read receipts) must not regress.

## Approaches

- **New page per person (picked).** A real page at `profile.html?user=<id>`, loaded by one new
  database call; posts, likes and pictures get their own tables and storage folder. Linkable,
  room for a long list of posts, same page serves your own profile.
- **Grow the pop-up sheet.** Add posts and pictures into the existing sheet. Less code, but no
  linkable page and a cramped long list inside a pop-up. Rejected.

## Design

### Data (`06_profile_pages.sql`)

- `public.posts (post_id bigserial pk, user_id → profiles on delete cascade, body text not null
  (1–1000 trimmed), photo_path text null, created_at timestamptz default now(),
  edited_at timestamptz null)`.
  - RLS: select for authenticated; insert/update/delete only where `user_id = auth.uid()`.
  - Column grants: insert `(user_id, body, photo_path)`, update `(body, photo_path)`.
  - A trigger sets `edited_at = now()` when `body` or `photo_path` changes.
- `public.post_likes (post_id → posts on delete cascade, user_id → profiles on delete cascade,
  created_at, primary key (post_id, user_id))`. RLS: select for authenticated; insert/delete only
  own row.
- `public.achievements` gains `photo_paths text[] not null default '{}'` with a check of at most 3
  entries. The existing own-row update policy covers it (add the column to the update grant).
- `photo_path` / `photo_paths` values must start with the owner's `user_id/` (check or trigger), so
  nobody points their post at someone else's file.
- Storage bucket `media` (public, 2 MB, JPEG/PNG/WebP). Paths: `<uid>/posts/<random>.<ext>` and
  `<uid>/achievements/<random>.<ext>`. Insert/update/delete only in your own `<uid>/` folder (same
  shape as the `avatars` policies in `03_policies.sql`).
- RPC `get_profile_page(p_user uuid) returns jsonb` (security definer, `search_path = ''`,
  `'not authenticated'` check, standard revoke/grant): today's `_candidate_json(viewer, user)`
  plus `photo_paths` on each achievement, `is_me boolean`, and `match_id` (the viewer's match
  with this person, or null).
- RPC `get_posts(p_user uuid, p_before_id bigint default null, p_limit int default 20)
  returns setof jsonb`: posts newest first with `like_count`, `liked_by_me`, `edited`
  (edited_at not null). "Load more" passes the last `post_id`.
- Likes are toggled with plain inserts/deletes on `post_likes` (RLS-guarded), not an RPC.

### Page (`binder/profile.html`, `binder/js/pages/profile.js` and new render modules)

- Reads `?user=`; missing or equal to me → own page. Unknown/invalid id → "Profile not found"
  with a link back.
- Renders the sections above. Own page: Edit profile opens today's editor; a **New post**
  composer (textarea + optional photo + Post button) sits at the top of Posts; each own post has
  Edit and Delete. Others' pages: posts are read-only apart from the like button.
- Profile tab in the tab bar is "active" only on your own page.
- Post and achievement pictures load lazily; tapping opens a simple full-screen viewer.
- Deleting a post or removing an achievement picture also removes the storage file (best
  effort; a failure leaves an orphan file but never blocks the delete).

### Editor (`binder/js/pages/profile-edit.js`)

- Each achievement row gets an "Add picture" button (hidden at 3) and removable thumbnails.

### Links

- `binder/js/card.js` `renderProfileSheet` (Discover) gets a "View full profile" link to
  `profile.html?user=<id>`.
- `binder/js/pages/chat.js`: the header avatar/name links to `profile.html?user=<other>` instead of
  opening the sheet.

## Tests

- DB: RLS for posts, likes, achievements `photo_paths` and the `media` bucket (own vs other,
  anon), body length limits, one like per person, `edited_at` trigger, `get_profile_page`
  (`is_me`, `match_id`, photo paths), `get_posts` ordering, paging, `like_count`, `liked_by_me`.
- Unit: rendering of header actions (own / matched / other), posts (edited label, like state,
  own-post controls), achievement thumbnails (0–3), URL parsing of `?user=`.

## Calls made after the builder check (designer's calls, not the user's)

- **Bucket access:** `media` copies `avatars` exactly — public bucket, public URLs via
  `getPublicUrl`, select policy for authenticated, insert/update/delete only in your own folder.
- **Orphan files:** files of deleted accounts / cascade-deleted rows are not cleaned up; accepted
  for a class project.
- **Achievement pictures flow:** pictures are added to an achievement that already exists (new
  achievement → save it first, then "Add picture"). Upload the file, then `update photo_paths`;
  if the update fails, remove the just-uploaded file. Deleting an achievement removes its files
  (best effort). The 3-picture limit is enforced by the DB check and by hiding "Add picture".
  `photo_paths` joins the achievements update grant in `06_profile_pages.sql`.
- **Message button:** `match_id` comes from `public.matches` where the pair is
  `(least(viewer, user), greatest(viewer, user))` (rows are stored `user1_id < user2_id`); the
  button links to `chat.html?match=<match_id>`.
- **Visibility:** `_candidate_json` exposes nothing beyond what any logged-in student can already
  read (`profiles` select policy is open to authenticated), so `get_profile_page` needs no extra
  guards.
- **Editing a post's photo:** an edit may replace or remove the photo (`photo_path = null`); the
  replaced/removed file is deleted best effort. Any change to text or photo shows "edited".
- **Demo mode:** text posts, edit/delete and likes work in memory; photo uploads in demo mode show
  a "Photos need a real Supabase project" message instead of uploading. `get_profile_page` and
  `get_posts` are mocked.
- **Seed data:** no changes to `04_seed.sql`/`gen-seed.mjs`; pages without posts show
  "No posts yet".

## Left to the builder

Exact CSS, the full-screen viewer's look, file naming inside the folders, the composer's
character counter, and how the editor lays out thumbnails.
