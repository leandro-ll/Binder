import { appendPostPage } from './post-page.js';

/**
 * Owns the post array and its DOM nodes together so they cannot drift apart.
 * build(post) returns the article element; onEmptyChange(isEmpty) fires after every change.
 */
export function createPostList({ list, build, onEmptyChange = () => {} }) {
  let posts = [];
  const nodeFor = (id) => list.querySelector(`[data-post-id="${id}"]`);
  const notify = () => onEmptyChange(posts.length === 0);

  return {
    get: (id) => posts.find((p) => p.post_id === id),
    all: () => posts,
    /** Older page (deduped, appended) or a fresh post (prepended). */
    add(page, prepend = false) {
      const fresh = prepend ? page : page.filter((p) => !posts.some((e) => e.post_id === p.post_id));
      posts = prepend ? [...page, ...posts] : appendPostPage(posts, fresh);
      const nodes = fresh.map(build);
      if (prepend) list.prepend(...nodes);
      else list.append(...nodes);
      notify();
    },
    /** Swap in a new copy of a post (state and DOM); keeps focus on the like button. */
    replace(post) {
      if (!posts.some((p) => p.post_id === post.post_id)) return;
      posts = posts.map((p) => (p.post_id === post.post_id ? post : p));
      const old = nodeFor(post.post_id);
      if (!old) return;
      const hadFocus = old.contains(document.activeElement);
      const next = build(post);
      old.replaceWith(next);
      if (hadFocus) next.querySelector('.post__like')?.focus();
    },
    remove(id) {
      posts = posts.filter((p) => p.post_id !== id);
      nodeFor(id)?.remove();
      notify();
    },
  };
}
