# Read receipts and unread dots — design

Date: 2026-12-12 · Size: small change

## Intent

Students should know (1) when the person they matched with has read their message, and
(2) when someone has sent them something new, without opening every chat.

## Goals

- **"Seen"** under *your own latest message* in a chat once the other person has read it.
  Updates live while both people have the chat open.
- **Red dot on the other person's photo** in the Chats list when that chat has a message
  from them you haven't read.
- **Red dot on the Chats tab icon** on every page with the tab bar when *any* chat is unread.
  Appears live when a message arrives, disappears once everything is read.

## Non-goals

- No unread counts ("3"), only a dot.
- No "Seen" on older messages, no "Delivered", no typing indicator.
- No push or email notifications.

## Anti-goals

- Messages stay write-once: no update rights on `public.messages`.
- One student must never be able to see or change another pair's read state.

## Approaches

- **A — per-person read marker (picked).** Table holding, for each chat and each member,
  the last message they have read. One write per chat open. Keeps messages write-once.
- **B — `read_at` on every message.** Allows per-message seen, but opens updates on messages
  and rewrites many rows per open. Rejected for the write-once rule and cost.
- **C — live-only signals (Realtime broadcast), nothing stored.** Lost on refresh or when the
  other person is offline. Rejected.

The user picked A.

## Design

### Database (`supabase/05_read_receipts.sql`, idempotent so it can be applied to the live project alone)

- `public.match_reads (match_id → matches, user_id → profiles, last_read_message_id bigint,
  updated_at timestamptz, primary key (match_id, user_id))`. RLS on.
- Select policy: members of the match can read both rows of their match (needed to show "Seen").
  No insert/update/delete grants to `authenticated`; writes only via the function below.
- `public.mark_read(p_match_id bigint)` — security definer, checks the caller is a member,
  upserts their row to the match's newest message id, never moves the marker backwards.
- `get_my_matches()` gains `unread boolean`: newest message is from the other person and its id
  is greater than my marker (or I have no marker).
- `public.has_unread()` returns boolean, for the tab dot — cheap single query.
- Add `match_reads` to the `supabase_realtime` publication.
- `scripts/db-apply.mjs` picks up `05_*.sql` on a fresh setup; the live project gets
  `npm run db:apply supabase/05_read_receipts.sql`.

### Chat page (`binder/js/pages/chat.js`, `chat-render.js`)

- Call `mark_read` after history loads, after a live message from the other person arrives
  while the tab is visible, and when the tab becomes visible again.
- Load the other person's marker; subscribe to `match_reads` changes for this match.
- Render a small "Seen" caption under my latest message when the other person's marker
  ≥ its id. Removed when I send a newer message, until they read that one.

### Chats list (`match-render.js`)

- `renderChatRows` adds a red dot on the avatar when `match.unread` is true, and an
  accessible label ("unread") so it isn't colour-only.

### Tab bar (every page with `.tabbar`)

- One small shared module (e.g. `binder/js/unread-badge.js`) loaded by each page: calls
  `has_unread()`, toggles a dot on the Chats tab icon, and re-checks on new messages via
  Realtime (RLS already limits message events to the user's own matches) and on tab focus.

## Tests

- DB tests: `mark_read` membership check and no-backwards rule, RLS on `match_reads`
  (non-members see nothing, no direct writes), `unread` in `get_my_matches`, `has_unread`.
- Unit tests: "Seen" placement logic and the chat-row dot rendering.

## Left to the builder

Exact dot size/colour (use the existing accent/error red token), caption wording/style
matching `bubble__time`, and module names.
