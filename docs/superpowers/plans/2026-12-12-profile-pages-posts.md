# Profile Pages, Posts and Achievement Photos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every student a LinkedIn-style profile page with posts (text + one photo, likes, edit/delete) and achievements with up to 3 pictures.

**Architecture:** New idempotent SQL file adds `posts`, `post_likes`, `achievements.photo_paths`, a `media` storage bucket and two read RPCs (`get_profile_page`, `get_posts`). `profile.html?user=<id>` becomes the profile page; pure render helpers live in a new module, page wiring is split into small page modules (view, posts, settings, image viewer). Discover and chat link to the page; demo mode gets matching mocks.

**Tech Stack:** Supabase Postgres (RLS, Storage), vanilla ES modules (no build), `node:test` + `postgres` (DB tests) + `linkedom` (DOM unit tests).

**Spec:** `docs/superpowers/specs/2026-12-12-profile-pages-posts-design.md`

## Global Constraints

- New DB objects only in `supabase/06_profile_pages.sql`, idempotent; apply to live with `npm run db:apply supabase/06_profile_pages.sql`; never re-apply 01–05. `scripts/db-apply.mjs` regex → `/^0[1-6].*\.sql$/`.
- RPC pattern: `security definer`, `set search_path = ''`, raise `'not authenticated'` when `auth.uid()` is null, `revoke execute … from public, anon, authenticated`, `grant execute … to authenticated`.
- Post body: 1–1000 characters after trimming (`btrim(body, E' \t\r\n') <> '' and char_length(body) <= 1000`). One optional photo per post; at most 3 `photo_paths` per achievement.
- Photos: max 2 MB, `image/jpeg|png|webp` (reuse `validatePhoto` / `MAX_PHOTO_BYTES` / `ALLOWED_PHOTO_TYPES` from `binder/js/lib/validation.js`). Bucket `media`, public, same policy shape as `avatars` (`03_policies.sql:141-172`). Paths `<uid>/posts/<random>.<ext>`, `<uid>/achievements/<random>.<ext>`.
- Every stored `photo_path` / `photo_paths` entry must start with `<owner user_id>/`.
- Profile URL: `profile.html?user=<uuid>`; no `user` (or own id) → own page. Message button → `chat.html?match=<match_id>`.
- "edited" shows when `edited_at` is not null; any change to `body` or `photo_path` sets it.
- Demo mode (`binder/js/dev/*`) keeps working: text posts, edit/delete, likes in memory; photo uploads show `Photos need a real Supabase project`.
- Error toasts via `handleError` from `binder/js/ui.js`; no `console.log`. Existing swiping, matching, chats and read receipts must not regress.

## Review Focus

- **Double-tapping the like button** — the count changes by exactly one and never goes negative. Tests in Task 1 (PK rejects a 2nd like) and Task 2 (`applyLike`), Task 3 (button disabled while a toggle is pending).
- **Photo upload fails while posting** — no post is created, the user sees an error, the text stays in the composer. Test in Task 4.
- **`profile.html?user=garbage` or an unknown uuid** — "Profile not found" with a link back, no crash. Tests in Task 2 (`parseProfileTarget`) and Task 1 (`get_profile_page` → null).
- **1001-character or whitespace-only post** — blocked with a message before sending; DB also rejects. Tests in Task 1 and Task 4.
- **A 4th achievement picture** — "Add picture" hidden at 3; DB check rejects a 4th. Tests in Task 1 and Task 5.

---

### Task 1: Database — posts, likes, achievement photos, media bucket, RPCs

**Files:**
- Create: `supabase/06_profile_pages.sql`
- Modify: `scripts/db-apply.mjs` (regex `0[1-5]` → `0[1-6]`)
- Test: `tests/db/profile-pages.test.mjs` (create; helpers from `tests/db/helpers.mjs`, `after(() => sql.end())`; rejected statements inside `tx.savepoint` as in `tests/db/read-receipts.test.mjs`)

**Interfaces:**
- Produces:
  - `public.posts (post_id bigserial pk, user_id uuid → profiles on delete cascade, body text not null, photo_path text, created_at timestamptz not null default now(), edited_at timestamptz)`; RLS select authenticated; insert/update/delete where `user_id = (select auth.uid())`; grants `select`, `insert (user_id, body, photo_path)`, `update (body, photo_path)`, `delete` + sequence usage; checks: body rule above, `photo_path is null or photo_path like user_id::text || '/%'`. Before-update trigger sets `edited_at = now()` when body or photo_path is distinct from old.
  - `public.post_likes (post_id bigint → posts on delete cascade, user_id uuid → profiles on delete cascade, created_at timestamptz not null default now(), primary key (post_id, user_id))`; RLS select authenticated, insert/delete own; grants `select`, `insert (post_id, user_id)`, `delete`.
  - `public.achievements.photo_paths text[] not null default '{}'`: at most 3 entries, each starting with `user_id::text || '/'` (enforce in a before insert/update trigger raising `check_violation` / errcode `23514`); add `photo_paths` to the insert and update grants.
  - bucket `media` + policies `media_select_authenticated`, `media_insert_own`, `media_update_own`, `media_delete_own` (mirror avatars).
  - `public.get_profile_page(p_user uuid) returns jsonb` — `_candidate_json(auth.uid(), p_user)` with each achievement also carrying `photo_paths`, plus `is_me boolean` and `match_id bigint|null` (match row for the pair `least/greatest`); null for an unknown user.
  - `public.get_posts(p_user uuid, p_before_id bigint default null, p_limit int default 20) returns setof jsonb` — each `{ post_id, user_id, body, photo_path, created_at, edited: boolean, like_count: int, liked_by_me: boolean }`, ordered `post_id desc`, only `post_id < p_before_id` when given, `p_limit` clamped to 1..50.

- [ ] **Step 1: Failing tests** in `tests/db/profile-pages.test.mjs`:
  - `posts: own insert/update/delete allowed, others denied` → a inserts; b's update/delete affect 0 rows; b inserting with `user_id = a` rejects `42501`.
  - `posts: body must be 1-1000 chars` → `'   '` and `'x'.repeat(1001)` reject `23514`; `'x'.repeat(1000)` ok.
  - `posts: photo_path must be in the author's folder` → `${b}/posts/x.png` on a's post rejects `23514`.
  - `posts: edited_at set only when body or photo changes` → null after insert; not null after a body update.
  - `post_likes: one like per person; only own likes` → 2nd like by a rejects `23505`; a deleting b's like affects 0 rows; a inserting with `user_id = b` rejects `42501`.
  - `achievements: at most 3 photo_paths in own folder` → 3 ok; 4 rejects `23514`; a path in b's folder rejects `23514`.
  - `get_profile_page: is_me, match_id, photo_paths` → own: `is_me` true, `match_id` null; matched pair: `match_id` equals the match; unmatched: null; achievements carry `photo_paths`; unknown uuid → null.
  - `get_posts: newest first, paging, likes` → 3 posts; `p_limit 2` returns the 2 newest; `p_before_id` = 2nd id returns the 3rd; `like_count`/`liked_by_me` right for liker and non-liker; `edited` true after an edit.
  - anon / no-user loop (like `tests/db/functions.test.mjs:214-230`) for both RPCs.
  - `media bucket mirrors avatars` → `public = true`, `file_size_limit = 2097152`, same `allowed_mime_types` as avatars.
  - `media: write only into own folder` → mirror `tests/db/rls.test.mjs:138-165` (insert own ok; other's folder denied; update/delete of other's file affect 0 rows, with `set_config('storage.allow_delete_query','true',true)` before the delete).
- [ ] **Step 2: Run** `node --env-file=.env --test tests/db/profile-pages.test.mjs` — Expected: FAIL (`relation "public.posts" does not exist`).
- [ ] **Step 3: Write `06_profile_pages.sql`** (idempotent: `create table if not exists`, `add column if not exists`, `drop … if exists` + create for policies/triggers, `create or replace` functions, bucket upsert like `03_policies.sql:141-146`) and update `db-apply.mjs`.
- [ ] **Step 4: Apply twice** `npm run db:apply supabase/06_profile_pages.sql` — Expected: `done` both times.
- [ ] **Step 5: Run** the new test file, then `npm run test:db` — Expected: new tests pass; only the 3 known `seed.test.mjs` failures remain.
- [ ] **Step 6: Commit** `feat(db): posts, likes, achievement photos, media bucket and profile RPCs`

### Task 2: Pure helpers and the profile render module

**Files:**
- Create: `binder/js/lib/profile-url.js`, `binder/js/lib/media.js`, `binder/js/profile-render.js`
- Modify: `binder/js/lib/validation.js` (add `validatePostBody`), `binder/css/components.css`
- Test: `tests/unit/profile-url.test.mjs`, `tests/unit/media.test.mjs`, `tests/unit/profile-render.test.mjs`, `tests/unit/validation.test.mjs`

**Interfaces:**
- Consumes: shapes from Task 1 (`get_profile_page`, `get_posts`).
- Produces:
  - `profileHref(userId: string): string` → `profile.html?user=<encodeURIComponent(id)>`.
  - `parseProfileTarget(search: string, meId: string): { userId: string|null, own: boolean, valid: boolean }` — no `user` → `{ userId: meId, own: true, valid: true }`; a uuid ≠ me → `own: false`; uuid = me → `own: true`; not a uuid → `{ userId: null, own: false, valid: false }`.
  - `mediaPath(userId: string, kind: 'posts'|'achievements', file: { type: string }, rand?: () => string): string` → `<uid>/<kind>/<rand()>.<ext>`, ext `jpg|png|webp` from the MIME type; default `rand` = `crypto.randomUUID`.
  - `validatePostBody(body: string): string|null` → `'Write something first'` when blank after trim, `'Keep it under 1000 characters'` when trimmed length > 1000, else null.
  - `applyLike(post, liked: boolean): post` → new object with `liked_by_me = liked`, `like_count` +1 / −1 (never below 0); input unchanged.
  - `renderProfileHeader(p, { getPublicUrl, onEdit?, onSettings? }): Element` — `is_me` → `button.profile-head__edit` (text `Edit profile`) and `button.profile-head__settings` (aria-label `Settings`); else `match_id` → `a.btn` text `Message` href `chat.html?match=<id>`; else no action.
  - `renderAchievements(list, { getMediaUrl }): Element` — each item shows its `photo_paths` as up to 3 `img.achievement__thumb` (`loading="lazy"`, empty alt + accessible label on a wrapping button).
  - `renderPost(post, { own: boolean, getMediaUrl, onLike, onEdit?, onDelete?, onOpenImage? }): Element` — `article.post[data-post-id]`; body rendered as text; optional `img.post__photo`; `span.post__edited` text `edited` when `post.edited`; `button.post__like` with `aria-pressed` = `liked_by_me` and the count; Edit/Delete buttons only when `own`.

- [ ] **Step 1: Failing tests** — one or more per function above with the exact strings; `renderPost` renders body `<b>x</b>` as text, shows no Edit/Delete when `own: false`, shows `edited` only when edited; `applyLike({like_count:0, liked_by_me:true}, false).like_count === 0`; `parseProfileTarget('?user=abc', me).valid === false`; `renderProfileHeader` covers own / matched / other.
- [ ] **Step 2: Run** `npm run test:unit` — Expected: new tests FAIL (module not found).
- [ ] **Step 3: Implement** (reuse `el`, `icon`, `renderAvatar` from `ui.js`, labels from `lib/format.js`, and the `card.js` section/chip look; styles in `components.css`).
- [ ] **Step 4: Run** `npm run test:unit` — Expected: all pass.
- [ ] **Step 5: Commit** `feat(profile): render helpers for profile pages and posts`

### Task 3: The profile page — viewing, likes, settings sheet, not found

**Files:**
- Modify: `binder/profile.html`, `binder/js/pages/profile.js`
- Create: `binder/js/pages/profile-settings.js` (move `appearanceGroup`, `soundGroup`, `logoutButton` out of `profile.js`; export `openSettings(opener: Element): void` showing them in a sheet via `openSheet`/`closeSheet` from `motion.js`), `binder/js/pages/image-viewer.js` (export `openImage(src: string, opener: Element): void` — full-screen overlay, close button and Esc, focus returns to opener), `binder/js/pages/profile-posts.js` as a stub exporting `mountComposer() {}` and `postActions() { return {}; }` (Task 4 replaces it)
- Test: `tests/unit/profile-page.test.mjs`

**Interfaces:**
- Consumes: Task 1 RPCs; Task 2 `parseProfileTarget`, `renderProfileHeader`, `renderAchievements`, `renderPost`, `applyLike`.
- Produces: page shell with `section#posts` containing `#post-list` and button `#posts-more`; on the own page `profile.js` calls `mountComposer({ supabase, user, list, onPosted })` and passes `postActions(...)` handlers into `renderPost` for own posts. Pure helper `appendPostPage(existing: Post[], page: Post[]): Post[]` (dedupes by `post_id`, keeps `post_id` desc).

- [ ] **Step 1: Failing test** — `appendPostPage` dedupes and keeps order.
- [ ] **Step 2: Run** `node --test tests/unit/profile-page.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement** the page: `requireSession` → `parseProfileTarget(location.search, user.id)`; invalid, or `get_profile_page` returns null → "Profile not found" + link to `profile.html`; render header / about / skills / aiming for / achievements / posts (first page via `get_posts`, `#posts-more` loads older with `p_before_id`, hidden when a page returns fewer than 20); like button disabled while pending, optimistic `applyLike`, insert/delete on `post_likes`, revert and `handleError` on failure; pictures open `openImage`; tab bar Profile tab is `is-active` + `aria-current="page"` only when `own`; own page: Edit → existing `renderEditForm` flow (keep the refetch-after-save), gear → `openSettings`. Media URLs: `supabase.storage.from('media').getPublicUrl(path).data.publicUrl`; avatars stay as today.
- [ ] **Step 4: Run** `npm run test:unit` — Expected: all pass.
- [ ] **Step 5: Commit** `feat(profile): profile page with posts, likes and settings sheet`

### Task 4: Writing, editing and deleting posts

**Files:**
- Modify: `binder/js/pages/profile-posts.js` (replace the stub)
- Test: `tests/unit/profile-posts.test.mjs`

**Interfaces:**
- Consumes: Task 2 `validatePostBody`, `mediaPath`, `renderPost`; `validatePhoto`; Task 3 shell and call sites.
- Produces: `mountComposer(ctx: { supabase, user, list: Element, onPosted(post) }): void`; `postActions(ctx: { supabase, user, onChanged(post), onRemoved(postId) }): { onEdit(post, articleEl), onDelete(post, articleEl) }`; pure `buildPostWrite({ body, photoPath }): { body: string, photo_path: string|null }` (trims body, missing photo → null).

- [ ] **Step 1: Failing tests** — `buildPostWrite` trims and nulls a missing photo; composer with a fake client: (a) blank body shows `Write something first`, no insert; (b) upload returns an error → no insert, `handleError` called, textarea keeps its text; (c) success → insert payload `{ user_id, body, photo_path }`, `onPosted` called, composer cleared.
- [ ] **Step 2: Run** `node --test tests/unit/profile-posts.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement**: composer (textarea with live `n/1000`, optional photo input, Post button busy state); upload to `media` at `mediaPath(user.id, 'posts', file)`, then insert into `posts` with `.select().single()`; if the insert fails after an upload, remove the uploaded file. Edit: inline form prefilled, can replace or remove the photo; update `posts`; delete the old file best effort; re-render from the returned row (shows `edited`). Delete: confirm, delete row, remove file best effort, `onRemoved`. Demo mode (`IS_MOCK` from `supabaseClient.js`): choosing a photo shows `Photos need a real Supabase project`.
- [ ] **Step 4: Run** `npm run test:unit` — Expected: all pass.
- [ ] **Step 5: Commit** `feat(profile): write, edit and delete posts`

### Task 5: Achievement pictures in the editor

**Files:**
- Modify: `binder/js/pages/profile-edit.js` (`achievementsField`, ~lines 128-199)
- Create: `binder/js/lib/achievement-photos.js`
- Test: `tests/unit/achievement-photos.test.mjs`

**Interfaces:**
- Consumes: Task 1 `photo_paths`; Task 2 `mediaPath`; `validatePhoto`.
- Produces: `MAX_ACHIEVEMENT_PHOTOS = 3`; `addPhotoPath(paths: string[], path: string): string[]` (new array; returns a copy unchanged when already at 3); `removePhotoPath(paths: string[], path: string): string[]` (new array without that path).

- [ ] **Step 1: Failing tests** — `addPhotoPath` never exceeds 3 and never mutates; `removePhotoPath` removes exactly that path; an editor achievement row with 3 paths has no `Add picture` button, with 2 it has one.
- [ ] **Step 2: Run** `node --test tests/unit/achievement-photos.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement**: each saved achievement row shows thumbnails with a remove button and `Add picture` (hidden at 3). Add = `validatePhoto` → upload to `mediaPath(uid, 'achievements', file)` → update `achievements.photo_paths` (`.eq('achievement_id', id).eq('user_id', uid)`); on update failure remove the upload and `handleError`. Remove = update without the path, then delete the file best effort. Deleting an achievement deletes its files best effort. Demo mode: `Photos need a real Supabase project`.
- [ ] **Step 4: Run** `npm run test:unit` — Expected: all pass.
- [ ] **Step 5: Commit** `feat(profile): pictures on achievements`

### Task 6: Links from Discover and chat, and demo mode

**Files:**
- Modify: `binder/js/card.js` (`renderProfileSheet`: when `!opts.own`, add `a.btn` text `View full profile` href `profileHref(p.user_id)`), `binder/chat.html` + `binder/js/pages/chat.js` (header avatar + name become one link `a.chat-bar__profile` to `profileHref(otherId)`; remove the info button and the profile sheet there), `binder/js/dev/mock-query.js` (tables `posts` and `post_likes`, `achievements.photo_paths`; a saved demo DB without the new tables still loads — default them to `[]`; `OWN_WRITE` for `posts`/`post_likes`), `binder/js/dev/mock-rpc.js` (`get_profile_page`, `get_posts` with the Task 1 shapes)
- Test: `tests/unit/card.test.mjs`, `tests/unit/mock-supabase.test.mjs`

**Interfaces:**
- Consumes: Task 2 `profileHref`; Task 1 shapes.
- Produces: nothing new.

- [ ] **Step 1: Failing tests** — someone else's profile sheet has `View full profile` → `profile.html?user=<id>`; own sheet has none; mock: `rpc('get_profile_page', { p_user })` returns `is_me`/`match_id`; inserting a post then `rpc('get_posts', { p_user })` returns it with `like_count: 0`; liking twice returns an error; a demo DB saved without `posts` loads.
- [ ] **Step 2: Run** `npm run test:unit` — Expected: new tests FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run test:unit` — Expected: all pass.
- [ ] **Step 5: Manual check (user)** — `npm run dev` against the live project: post with and without a photo, like from a second account, edit (shows "edited"), delete, add 3 achievement pictures, open pages from Discover and from a chat, try a garbage `?user=`.
- [ ] **Step 6: Commit** `feat(profile): link profile pages from discover and chat; demo mode`
