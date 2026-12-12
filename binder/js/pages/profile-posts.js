// Stub: Task 4 replaces this with the composer and the edit/delete handlers.
//
// Contract used by profile.js:
//   mountComposer({ supabase, user, list, onPosted(post) })
//   postActions({ supabase, user, onChanged(post), onRemoved(postId) }) -> { onEdit(post, article), onDelete(post, article) }
// The page owns the list: call onChanged(updatedPost) after a successful edit and
// onRemoved(post.post_id) after a successful delete; it updates both its state and the DOM.
export function mountComposer() {}

export function postActions() {
  return {};
}
