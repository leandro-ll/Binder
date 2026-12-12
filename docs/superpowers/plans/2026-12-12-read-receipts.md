# Read Receipts and Unread Dots Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show "Seen" under your latest message once the match has read it, and red unread dots on the other person's photo in the Chats list and on the Chats tab icon.

**Architecture:** A per-person read marker table (`match_reads`) written only through a security-definer RPC `mark_read`. `get_my_matches` gains an `unread` flag and `has_unread()` drives the tab dot. The chat page subscribes to `match_reads` changes (Supabase Realtime) for live "Seen"; a small shared module puts the dot on the Chats tab.

**Tech Stack:** Supabase Postgres (plpgsql, RLS, Realtime), vanilla ES modules, `node:test` + `postgres` (DB tests) + `linkedom` (DOM unit tests).

**Spec:** `docs/superpowers/specs/2026-12-12-read-receipts-design.md`

## Global Constraints

- `public.messages` stays write-once: no new grants or policies on it.
- `authenticated` gets **select only** on `match_reads`; every write goes through `mark_read`.
- New RPCs follow the existing pattern: `security definer`, `set search_path = ''`, raise `'not authenticated'` when `auth.uid()` is null, `revoke execute … from public, anon, authenticated` then `grant execute … to authenticated`.
- `05_read_receipts.sql` must be idempotent (safe to re-run on the live project).
- Dot colour: `var(--color-danger)`. Dots are never colour-only: they carry an accessible label.
- Demo mode (`binder/js/dev/*`, used when `config.js` is unset) must not throw on the new calls.

## Review Focus

- **Marker never goes backwards** — two tabs calling `mark_read` out of order must not un-read messages. Test in Task 1.
- **Non-member calling `mark_read` on someone else's match** — must raise, not create a row. Test in Task 1.
- **Chat with no messages yet** — `mark_read` is a no-op (no row with null id), `unread` is false. Test in Task 1.
- **My own latest message** — never counts as unread for me. Test in Task 1.
- **Other person replied after my message** — "Seen" stays under my latest message (spec: under *your own latest*), unaffected by their newer message. Test in Task 2.

---

### Task 1: Database — `match_reads`, `mark_read`, `has_unread`, `unread` flag

**Files:**
- Create: `supabase/05_read_receipts.sql`
- Modify: `supabase/02_functions.sql` (comment above `get_my_matches`: `-- Superseded by 05_read_receipts.sql (adds "unread").`)
- Modify: `scripts/db-apply.mjs:15` regex `/^0[1-4].*\.sql$/` → `/^0[1-5].*\.sql$/`
- Test: `tests/db/read-receipts.test.mjs` (create)

**Interfaces:**
- Produces:
  - table `public.match_reads (match_id bigint → matches on delete cascade, user_id uuid → profiles on delete cascade, last_read_message_id bigint not null, updated_at timestamptz not null default now(), primary key (match_id, user_id))`, RLS on, in `supabase_realtime` publication.
  - policy `match_reads_select_member`: select where `(select auth.uid())` is `user1_id` or `user2_id` of that match.
  - `public.mark_read(p_match_id bigint) returns bigint` — the caller's marker after the call (null if the chat has no messages). Raises `'not authenticated'`; raises `'not a member'` (errcode `42501`) if caller isn't in the match.
  - `public.has_unread() returns boolean`.
  - `get_my_matches()` rows gain `"unread": boolean` = last message exists, `sender_id <> me`, and `message_id > coalesce(my marker, 0)`.

- [ ] **Step 1: Write failing tests** in `tests/db/read-receipts.test.mjs`, using `withTx`, `asUser`, `asAdmin`, `createUser` from `./helpers.mjs` and a local helper that makes a match between two new users (insert into `public.matches` with `user1_id < user2_id` as admin) plus `say(tx, matchId, sender, body)` inserting a message and returning its `message_id`:
  - `mark_read moves my marker to the newest message` → after b sends 2 messages, a's `mark_read` returns the 2nd id; `select last_read_message_id from match_reads where user_id = a` equals it.
  - `mark_read never moves the marker backwards` → as admin set a's marker to a higher id (`last + 1000`), call `mark_read` → still `last + 1000`.
  - `mark_read on an empty chat stores nothing` → returns null, 0 rows in `match_reads`.
  - `mark_read rejects non-members` → user c: `assert.rejects(..., { code: '42501' })`, 0 rows.
  - `get_my_matches flags unread only for messages from the other person` → b sends: a sees `unread === true`, b sees `false`; after a's `mark_read`, a sees `false`; after b sends again, `true`.
  - `has_unread reflects any unread chat` → false with no messages; true after b sends; false after a's `mark_read`.
  - `members read both markers, outsiders read none` → after both mark_read: a selects 2 rows for the match, c selects 0.
  - `nobody writes match_reads directly` → as a: `insert`, `update`, `delete` on `match_reads` each reject with `{ code: '42501' }`.
  - add `mark_read: (tx) => tx\`select public.mark_read(1)\`` and `has_unread: (tx) => tx\`select public.has_unread()\`` to an anon / no-user loop like `functions.test.mjs:214-230`.
  - `match_reads is in the realtime publication` → row exists in `pg_publication_tables` for `supabase_realtime`/`public`/`match_reads`.

- [ ] **Step 2: Run and see them fail**

Run: `node --env-file=.env --test tests/db/read-receipts.test.mjs`
Expected: FAIL — `relation "public.match_reads" does not exist` / `function public.mark_read(...) does not exist`.

- [ ] **Step 3: Write `supabase/05_read_receipts.sql`** — `create table if not exists`, `alter table … enable row level security`, `revoke all … from anon, authenticated` then `grant select … to authenticated`, `drop policy if exists` + `create policy`, `create or replace function` for `mark_read`, `has_unread` and the full `get_my_matches` (copied from `02_functions.sql:285-317` plus `left join public.match_reads r on r.match_id = m.match_id and r.user_id = v_me` and the `unread` key), revoke/grant execute, and the publication block guarded like `03_policies.sql:173-178`. `mark_read` upserts with `on conflict (match_id, user_id) do update set last_read_message_id = greatest(match_reads.last_read_message_id, excluded.last_read_message_id), updated_at = now()`, inserting only when the chat has a message. `has_unread` = `exists (select 1 from public.get_my_matches() x where (x ->> 'unread')::boolean)`.

- [ ] **Step 4: Apply to the database and update `db-apply.mjs` regex and the `02` comment**

Run: `npm run db:apply supabase/05_read_receipts.sql`, then again (idempotency).
Expected: `applying 05_read_receipts.sql` / `done` both times.

- [ ] **Step 5: Run the full DB suite**

Run: `npm run test:db`
Expected: all pass (90 existing + new), 0 fail.

- [ ] **Step 6: Commit**

```bash
git add supabase/05_read_receipts.sql supabase/02_functions.sql scripts/db-apply.mjs tests/db/read-receipts.test.mjs
git commit -m "feat(db): read markers, mark_read, has_unread and unread flag"
```

### Task 2: "Seen" in the chat

**Files:**
- Modify: `binder/js/lib/chat-state.js` (add `seenMessageId`)
- Modify: `binder/js/chat-render.js` (add `showSeen`)
- Modify: `binder/js/pages/chat.js`
- Modify: `binder/css/components.css` (`.bubble__seen`, styled like `.bubble__time`, right-aligned under own bubble)
- Test: `tests/unit/chat-state.test.mjs`, `tests/unit/chat-render.test.mjs`

**Interfaces:**
- Consumes: `mark_read(p_match_id)`, `match_reads` select + Realtime (Task 1).
- Produces:
  - `seenMessageId(messages: Message[], meId: string, otherReadId: number | null): number | null` — id of my latest message if `otherReadId >= that id`, else null.
  - `showSeen(list: Element, messageId: number | null): void` — removes any `.bubble__seen`, then (if id) appends `<span class="bubble__seen">Seen</span>` inside `[data-message-id="<id>"]`.

- [ ] **Step 1: Failing unit tests**
  - `chat-state.test.mjs`: `seenMessageId` → `([{id 1 me},{id 2 other}], 'me', 2)` → `1`; `(…, 'me', 0)` → `null`; `([{id 1 me},{id 3 me}], 'me', 2)` → `null` (newest own unread); `([], 'me', 5)` → `null`; `(…, 'me', null)` → `null`. Messages use `message_id` and `sender_id` keys.
  - `chat-render.test.mjs`: `showSeen` adds exactly one `.bubble__seen` with text `Seen` to the matching bubble; calling it again with another id moves it; calling with `null` removes it.

- [ ] **Step 2: Run** `node --test tests/unit/chat-state.test.mjs tests/unit/chat-render.test.mjs` — Expected: FAIL (`seenMessageId is not a function`).

- [ ] **Step 3: Implement both functions.**

- [ ] **Step 4: Wire `chat.js`:**
  - module state `otherId`, `otherReadId = null`; set `otherId` in `init` from the match row.
  - `refreshSeen()` → `showSeen($('messages'), seenMessageId(messages, meId, otherReadId))`; call at the end of `appendMessages` and after loading the marker.
  - `loadOtherRead()` → `supabase.from('match_reads').select('last_read_message_id').eq('match_id', matchId).eq('user_id', otherId).maybeSingle()`; on error `handleError(e, 'Could not load read status')`.
  - `markRead()` → `supabase.rpc('mark_read', { p_match_id: Number(matchId) })` when `document.visibilityState === 'visible'`; errors go to `handleError`. Call after `loadHistory`, after a live INSERT from the other person, and on `visibilitychange` to visible.
  - Extend the existing channel with `.on('postgres_changes', { event: '*', schema: 'public', table: 'match_reads', filter: \`match_id=eq.${matchId}\` }, …)` → when `payload.new.user_id === otherId`, set `otherReadId` and `refreshSeen()`.

- [ ] **Step 5: Run** `npm run test:unit` — Expected: all pass.

- [ ] **Step 6: Commit** `feat(chat): show Seen under my latest message once read`

### Task 3: Unread dot on the Chats-list photo

**Files:**
- Modify: `binder/js/match-render.js:34-50` (`renderChatRows`)
- Modify: `binder/css/components.css` (`.chat-row__avatar` wrapper `position: relative`; `.unread-dot`: 12px circle, `var(--color-danger)`, 2px ring in `var(--color-surface)`, top-right)
- Test: `tests/unit/match-render.test.mjs`

**Interfaces:**
- Consumes: `match.unread: boolean` from `get_my_matches` (Task 1).
- Produces: CSS class `.unread-dot` (reused by Task 4).

- [ ] **Step 1: Failing tests** — `unread chats get a dot on the photo`: with `{ ...talked, unread: true }` the row has one `.unread-dot` and a visually hidden text containing `unread`; `{ ...talked, unread: false }` and a match without the key have none.
- [ ] **Step 2: Run** `node --test tests/unit/match-render.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement** — wrap the avatar in `span.chat-row__avatar`, append `span.unread-dot` when `match.unread`, plus a visually hidden span with text `unread` (reuse the project's visually-hidden utility if `base.css` has one, else add it to `components.css`).
- [ ] **Step 4: Run** `npm run test:unit` — Expected: all pass.
- [ ] **Step 5: Commit** `feat(chats): red dot on unread conversations`

### Task 4: Unread dot on the Chats tab (all tab-bar pages) + demo mode

**Files:**
- Create: `binder/js/unread-badge.js`
- Modify: `binder/index.html`, `binder/matches.html`, `binder/chats.html`, `binder/competitions.html`, `binder/profile.html` — add `<script type="module" src="js/unread-badge.js"></script>` after the page script.
- Modify: `binder/css/components.css` (tab icon dot positioned on the icon's top-right)
- Modify: `binder/js/dev/mock-rpc.js` (`mark_read` → null, `has_unread` → false, `get_my_matches` rows get `unread: false`)
- Modify: `binder/js/dev/mock-query.js` (register `match_reads` so the chat's select returns no row) — or, if its table model can't express this, skip `loadOtherRead` when `IS_MOCK`.
- Test: `tests/unit/unread-badge.test.mjs` (create), `tests/unit/mock-supabase.test.mjs`

**Interfaces:**
- Consumes: `has_unread()` (Task 1), `.unread-dot` (Task 3), `supabase` from `supabaseClient.js`.
- Produces: `setTabDot(tab: Element | null, on: boolean): void` — idempotent; adds/removes one `.unread-dot` inside the tab and sets the tab's `aria-label` to `Chats, unread messages` / removes it. Start-up lives in a separate `startUnreadBadge()` in the same file, called from a tiny entry `binder/js/pages/unread-badge-entry.js` (the HTML loads that), so importing `unread-badge.js` in tests has no side effects and doesn't pull in the network client.

- [ ] **Step 1: Failing tests** — `unread-badge.test.mjs` (linkedom): on → one dot + label; on twice → still one; off → none + no label; `null` tab → no throw. `mock-supabase.test.mjs`: `rpc('has_unread')` → `{ data: false, error: null }`, `rpc('mark_read', { p_match_id: 1 })` → no error.
- [ ] **Step 2: Run** `npm run test:unit` — Expected: new tests FAIL.
- [ ] **Step 3: Implement** `setTabDot`, mock cases, and `startUnreadBadge(supabase)`: find `.tabbar a[href="chats.html"]`; `supabase.auth.getSession()` → stop if no session; `check()` = `rpc('has_unread')` → `setTabDot`; run on start, on `visibilitychange` to visible, and on a Realtime channel `unread-badge` listening to `INSERT` on `public.messages` (no filter — RLS limits events to my matches); remove the channel on `pagehide`. Errors → `handleError(e, 'Could not check new messages')`.
- [ ] **Step 4: Run** `npm run test:unit` — Expected: all pass.
- [ ] **Step 5: Manual check** — `npm run dev`, log in as two users in two browsers: B sends → A's Chats tab and B's row photo get a dot live; A opens the chat → dots clear; B sees "Seen" appear under the message without reloading.
- [ ] **Step 6: Commit** `feat(nav): unread dot on the Chats tab`
