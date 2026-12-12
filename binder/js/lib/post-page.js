/** Append an older page of posts to the list: dedupes by post_id (existing copy wins), newest first. */
export function appendPostPage(existing, page) {
  const seen = new Set(existing.map((p) => p.post_id));
  const fresh = page.filter((p) => !seen.has(p.post_id));
  return [...existing, ...fresh].sort((a, b) => b.post_id - a.post_id);
}
