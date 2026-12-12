import { el, icon, renderAvatar } from './ui.js';
import { batchLabel, availabilityLabel, commitmentLabel, dayLabel, formatTime } from './lib/format.js';

const AVATAR_SIZE = 96;
const MAX_THUMBS = 3;

/** Optimistic like toggle: returns a new post, input untouched. */
export function applyLike(post, liked) {
  const delta = liked ? 1 : -1;
  return { ...post, liked_by_me: liked, like_count: Math.max(0, post.like_count + delta) };
}

/** Marks a post's like button busy without disabling it, so keyboard focus survives. */
export function markLikeBusy(node, busy) {
  const btn = node?.querySelector('.post__like');
  if (!btn) return;
  if (busy) {
    btn.setAttribute('aria-disabled', 'true');
    btn.setAttribute('aria-busy', 'true');
  } else {
    btn.removeAttribute('aria-disabled');
    btn.removeAttribute('aria-busy');
  }
}

function headerAction(p, opts) {
  if (p.is_me) {
    return el('div', { class: 'profile-head__actions' }, [
      el('button', { class: 'btn btn--secondary profile-head__edit', text: 'Edit profile', attrs: { type: 'button' }, on: { click: () => opts.onEdit?.() } }),
      el('button', { class: 'btn btn--icon profile-head__settings', attrs: { type: 'button', 'aria-label': 'Settings' }, on: { click: () => opts.onSettings?.() } }, [icon('sliders-horizontal')]),
    ]);
  }
  if (p.match_id != null) {
    return el('a', { class: 'btn btn--primary profile-head__message', text: 'Message', attrs: { href: `chat.html?match=${p.match_id}` } });
  }
  return null;
}

/** Profile page header: avatar, identity, badges and the viewer-specific action. */
export function renderProfileHeader(p, opts = {}) {
  const meta = [p.campus?.name, p.major?.name, batchLabel(p.batch_year)].filter(Boolean).join(' · ');
  return el('header', { class: 'profile-head' }, [
    renderAvatar(p, AVATAR_SIZE, opts.getPublicUrl ?? (() => null)),
    el('div', { class: 'profile-head__id' }, [
      el('h1', { class: 'profile-head__name', text: p.full_name }),
      el('p', { class: 'profile-head__meta text-muted', text: meta }),
      el('div', { class: 'profile-sheet__badges' }, [
        el('span', { class: 'badge--avail', text: availabilityLabel(p.availability) }),
        el('span', { class: p.commitment === 'to_win' ? 'badge--win' : 'badge--exp', text: commitmentLabel(p.commitment) }),
      ]),
    ]),
    headerAction(p, opts),
  ]);
}

function thumb(path, index, title, opts) {
  const src = opts.getMediaUrl(path);
  const img = el('img', { class: 'achievement__thumb', attrs: { src, alt: '', loading: 'lazy' } });
  return el('button', {
    class: 'achievement__thumb-btn',
    attrs: { type: 'button', 'aria-label': `View picture ${index + 1} of ${title}` },
    on: { click: (e) => opts.onOpenImage?.(src, e.currentTarget) },
  }, [img]);
}

function achievementItem(a, opts) {
  const meta = [a.year, a.result].filter(Boolean).join(' · ');
  const thumbs = (a.photo_paths ?? []).slice(0, MAX_THUMBS).map((path, i) => thumb(path, i, a.title, opts));
  return el('li', { class: 'achievement achievement--rich' }, [
    icon('trophy'),
    el('div', {}, [
      el('span', { class: 'achievement__title', text: a.title }),
      el('span', { class: 'text-muted text-small', text: meta }),
      thumbs.length ? el('div', { class: 'achievement__thumbs' }, thumbs) : null,
    ]),
  ]);
}

export function renderAchievements(list, opts) {
  return el('ul', { class: 'achievement-list' }, (list ?? []).map((a) => achievementItem(a, opts)));
}

function postWhen(post, now = new Date()) {
  const d = new Date(post.created_at);
  return `${dayLabel(d, now)}, ${formatTime(d)}`;
}

function postActions(post, article, opts) {
  const like = el('button', {
    class: 'post__like',
    attrs: { type: 'button', 'aria-pressed': String(Boolean(post.liked_by_me)), 'aria-label': 'Like' },
    on: { click: () => opts.onLike?.(post) },
  }, [icon('heart'), el('span', { class: 'post__like-count', text: String(post.like_count) })]);
  const own = opts.own
    ? [
      el('button', { class: 'btn btn--secondary post__edit', text: 'Edit', attrs: { type: 'button' }, on: { click: () => opts.onEdit?.(post, article) } }),
      el('button', { class: 'btn btn--secondary post__delete', text: 'Delete', attrs: { type: 'button' }, on: { click: () => opts.onDelete?.(post, article) } }),
    ]
    : [];
  return el('div', { class: 'post__actions' }, [like, ...own]);
}

function postPhoto(post, opts) {
  if (!post.photo_path) return null;
  const src = opts.getMediaUrl(post.photo_path);
  return el('img', {
    class: 'post__photo',
    attrs: { src, alt: 'Post picture', loading: 'lazy' },
    on: { click: (e) => opts.onOpenImage?.(src, e.currentTarget) },
  });
}

export function renderPost(post, opts) {
  const article = el('article', { class: 'post', attrs: { 'data-post-id': String(post.post_id) } });
  const when = el('time', { class: 'post__time text-muted text-small', text: postWhen(post, opts.now), attrs: { datetime: post.created_at } });
  const edited = post.edited ? el('span', { class: 'post__edited text-muted text-small', text: 'edited' }) : null;
  for (const child of [
    el('div', { class: 'post__meta' }, [when, edited]),
    el('p', { class: 'post__body', text: post.body }),
    postPhoto(post, opts),
    postActions(post, article, opts),
  ]) if (child) article.appendChild(child);
  return article;
}
