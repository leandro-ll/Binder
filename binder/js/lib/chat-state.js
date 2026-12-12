const NEAR_BOTTOM_PX = 80;

/** True when a scroll container is within `threshold` px of its end. */
export function isNearBottom({ scrollTop, clientHeight, scrollHeight }, threshold = NEAR_BOTTOM_PX) {
  return scrollHeight - (scrollTop + clientHeight) <= threshold;
}

const byTime = (a, b) => (a.sent_at < b.sent_at ? -1 : a.sent_at > b.sent_at ? 1 : a.message_id - b.message_id);

/**
 * Merges incoming messages into an ordered list, skipping known message_ids.
 * `appendOnly` is true when every new message sorts after the current last one,
 * so the caller may append instead of re-rendering the whole list.
 */
export function mergeMessages(existing, incoming) {
  const known = new Set(existing.map((m) => m.message_id));
  const added = [];
  for (const m of incoming) {
    if (known.has(m.message_id)) continue;
    known.add(m.message_id);
    added.push(m);
  }
  added.sort(byTime);
  const last = existing[existing.length - 1];
  const appendOnly = added.length === 0 || !last || byTime(last, added[0]) < 0;
  const merged = added.length === 0 ? existing : [...existing, ...added].sort(byTime);
  return { merged, added, appendOnly };
}

/** Id of my latest message when the other person's read marker has reached it, else null. */
export function seenMessageId(messages, meId, otherReadId) {
  if (otherReadId == null) return null;
  const latestOwn = messages.findLast((m) => m.sender_id === meId);
  return latestOwn && otherReadId >= latestOwn.message_id ? latestOwn.message_id : null;
}
