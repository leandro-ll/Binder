import { applyLike } from '../profile-render.js';

const DUPLICATE_KEY = '23505';

/**
 * Like/unlike with an optimistic update. Calls for a post that is still saving are ignored.
 * getPost(id) returns the current copy, so a revert only flips like state on top of newer edits.
 * onChange(post) gets the updated copy; onPending(id, busy) brackets the write; onError(error) follows a revert.
 */
export function createLikeToggle({ client, getPost, onChange, onPending = () => {}, onError }) {
  const pending = new Set();
  return async function toggle(postId) {
    const start = getPost(postId);
    if (!start || pending.has(postId)) return;
    pending.add(postId);
    const liked = !start.liked_by_me;
    onChange(applyLike(start, liked));
    onPending(postId, true);
    try {
      const { error } = liked ? await client.posts.like(postId) : await client.posts.unlike(postId);
      if (error && !(liked && error.code === DUPLICATE_KEY)) throw error;
    } catch (error) {
      const current = getPost(postId);
      if (current) onChange(applyLike(current, !liked));
      onError(error);
    } finally {
      pending.delete(postId);
      onPending(postId, false);
    }
  };
}
