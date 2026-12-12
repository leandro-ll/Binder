import { applyLike } from '../profile-render.js';

const DUPLICATE_KEY = '23505';

/**
 * Like/unlike with an optimistic update. Calls for a post that is still saving are ignored.
 * getPost(id) returns the current copy, so a revert only flips like state on top of newer edits.
 * onChange(post) gets the updated copy; onPending(id, busy) brackets the write; onError(error) follows a revert.
 */
export function createLikeToggle({ client, userId, getPost, onChange, onPending = () => {}, onError }) {
  const pending = new Set();
  return async function toggle(postId) {
    const start = getPost(postId);
    if (!start || pending.has(postId)) return;
    pending.add(postId);
    const liked = !start.liked_by_me;
    onChange(applyLike(start, liked));
    onPending(postId, true);
    try {
      const table = client.from('post_likes');
      const row = { post_id: postId, user_id: userId };
      const { error } = liked ? await table.insert(row) : await table.delete().match(row);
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
