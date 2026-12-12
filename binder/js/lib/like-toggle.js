import { applyLike } from '../profile-render.js';

const DUPLICATE_KEY = '23505';

/**
 * Like/unlike with an optimistic update. Calls for a post that is still saving are ignored.
 * onChange(post) receives the new (or reverted) post; onError(error) fires after a revert.
 */
export function createLikeToggle({ client, userId, onChange, onError }) {
  const pending = new Set();
  return async function toggle(post) {
    if (pending.has(post.post_id)) return;
    pending.add(post.post_id);
    const liked = !post.liked_by_me;
    const row = { post_id: post.post_id, user_id: userId };
    onChange(applyLike(post, liked));
    try {
      const table = client.from('post_likes');
      const { error } = liked ? await table.insert(row) : await table.delete().match(row);
      if (error && !(liked && error.code === DUPLICATE_KEY)) throw error;
    } catch (error) {
      onChange(post);
      onError(error);
    } finally {
      pending.delete(post.post_id);
    }
  };
}
