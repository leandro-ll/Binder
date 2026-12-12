import { supabase, IS_MOCK } from '../supabaseClient.js';
import { requireSession } from '../auth-guard.js';
import { el, icon, renderAvatar, handleError } from '../ui.js';
import { renderProfileHeader, renderAchievements, renderPost, markLikeBusy } from '../profile-render.js';
import { parseProfileTarget, wantsCompose } from '../lib/profile-url.js';
import { createPostList } from '../lib/post-list.js';
import { createLikeToggle } from '../lib/like-toggle.js';
import { renderEditForm } from './profile-edit.js';
import { openSettings } from './profile-settings.js';
import { openImage } from './image-viewer.js';
import { mountComposer, postActions } from './profile-posts.js';

const POST_PAGE_SIZE = 20;

const main = document.getElementById('main');
let photoVersion = Date.now();

/** Public avatar URL with a cache-busting version so a fresh upload shows immediately. */
const getPublicUrl = (path) => `${supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl}?v=${photoVersion}`;
const getMediaUrl = (path) => supabase.storage.from('media').getPublicUrl(path).data.publicUrl;

async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}

const fetchProfile = (userId) => rpc('get_profile_page', { p_user: userId });
const fetchPosts = (userId, beforeId = null) => rpc('get_posts', { p_user: userId, p_before_id: beforeId, p_limit: POST_PAGE_SIZE });

function markProfileTab(own) {
  const tab = document.getElementById('profile-tab');
  tab.classList.toggle('is-active', own);
  if (own) tab.setAttribute('aria-current', 'page');
  else tab.removeAttribute('aria-current');
}

function showNotFound() {
  main.replaceChildren(el('div', { class: 'profile-page__section profile-page__missing' }, [
    el('h1', { text: 'Profile not found' }),
    el('p', { class: 'text-muted', text: 'This profile does not exist or is no longer available.' }),
    el('a', { class: 'btn btn--secondary', text: 'Go to my profile', attrs: { href: 'profile.html' } }),
  ]));
}

function section(key, title, children) {
  return el('section', { class: 'profile-sheet__section profile-page__section', attrs: { 'data-section': key } }, [
    el('h2', { text: title }),
    ...children,
  ]);
}

function chipRow(chips) {
  return el('div', { class: 'chip-row' }, chips);
}

function aimingChips(profile) {
  const shared = new Set((profile.shared_competitions ?? []).map((c) => c.competition_id));
  return (profile.competitions ?? []).map((c) => {
    const isShared = shared.has(c.competition_id);
    return el('span', { class: `chip${isShared ? ' chip--selected' : ''}`, attrs: isShared ? { title: 'Shared competition' } : {} }, [
      icon('trophy'),
      el('span', { text: isShared ? `${c.name} (shared)` : c.name }),
    ]);
  });
}

function infoSections(profile) {
  const out = [];
  if (profile.bio) out.push(section('about', 'ABOUT', [el('p', { class: 'profile-sheet__bio', text: profile.bio })]));
  if (profile.skills?.length) out.push(section('skills', 'SKILLS', [chipRow(profile.skills.map((s) => el('span', { class: 'chip' }, [el('span', { text: s.name })])))]));
  const aiming = aimingChips(profile);
  out.push(section('aiming', 'AIMING FOR', aiming.length ? [chipRow(aiming)] : [el('p', { class: 'text-muted', text: 'No competitions yet' })]));
  return out;
}

function achievementsSection(profile) {
  const list = profile.achievements ?? [];
  const body = list.length
    ? renderAchievements(list, { getMediaUrl, onOpenImage: openImage })
    : el('p', { class: 'text-muted', text: 'No achievements yet' });
  return section('achievements', 'ACHIEVEMENTS', [body]);
}

/** Renders the posts section; the post list owns state and DOM together. */
function createPostsSection(ctx) {
  const { user, profile } = ctx;
  const own = profile.is_me;
  const listEl = el('div', { class: 'posts__list', attrs: { id: 'post-list' } });
  const more = el('button', { class: 'btn btn--secondary posts__more', text: 'Load older posts', attrs: { id: 'posts-more', type: 'button' } });
  const empty = el('p', { class: 'text-muted', text: 'No posts yet', attrs: { hidden: '' } });
  const pendingLikes = new Set();
  let actions = {};

  function build(post) {
    const node = renderPost(post, { own, getMediaUrl, onLike: (p) => toggleLike(p.post_id), onOpenImage: openImage, onEdit: actions.onEdit, onDelete: actions.onDelete });
    if (pendingLikes.has(post.post_id)) markLikeBusy(node, true);
    return node;
  }

  const posts = createPostList({ list: listEl, build, onEmptyChange: (isEmpty) => { empty.hidden = !isEmpty || !more.hidden; } });
  const toggleLike = createLikeToggle({
    client: supabase,
    userId: user.id,
    getPost: posts.get,
    onChange: posts.replace,
    onPending: (id, busy) => {
      if (busy) pendingLikes.add(id);
      else pendingLikes.delete(id);
      markLikeBusy(listEl.querySelector(`[data-post-id="${id}"]`), busy);
    },
    onError: (err) => handleError(err, 'Could not update your like'),
  });
  if (own) actions = postActions({ supabase, user, isMock: IS_MOCK, onChanged: posts.replace, onRemoved: removePost });

  async function loadMore() {
    more.disabled = true;
    try {
      const page = await fetchPosts(profile.user_id, posts.all().at(-1)?.post_id ?? null);
      more.hidden = page.length < POST_PAGE_SIZE;
      posts.add(page);
    } catch (err) {
      handleError(err, 'Could not load more posts');
    } finally {
      more.disabled = false;
    }
  }
  more.addEventListener('click', loadMore);

  /** Deleting the last loaded post while older ones exist fetches the next page instead of showing "No posts yet". */
  function removePost(id) {
    posts.remove(id);
    if (posts.all().length === 0 && !more.hidden) loadMore();
  }

  const root = section('posts', 'POSTS', []);
  root.id = 'posts';
  root.append(listEl, empty, more);
  if (own) mountComposer({ supabase, user, isMock: IS_MOCK, list: listEl, onPosted: (post) => posts.add([post], true) });
  return { root, init: (first) => { more.hidden = first.length < POST_PAGE_SIZE; posts.add(first); } };
}

function showPage(ctx) {
  const { profile } = ctx;
  const header = renderProfileHeader(profile, {
    getPublicUrl,
    onEdit: () => showEdit(ctx),
    onSettings: () => openSettings(document.querySelector('.profile-head__settings')),
  });
  const postsSection = createPostsSection(ctx);
  main.replaceChildren(header, ...infoSections(profile), achievementsSection(profile), postsSection.root);
  postsSection.init(ctx.posts);
}

async function loadPage(ctx) {
  const [profile, posts] = await Promise.all([fetchProfile(ctx.userId), fetchPosts(ctx.userId)]);
  if (!profile) return false;
  Object.assign(ctx, { profile, posts });
  showPage(ctx);
  return true;
}

async function showEdit(ctx) {
  try {
    const candidate = await fetchProfile(ctx.user.id);
    const avatar = renderAvatar(candidate, 96, getPublicUrl);
    const form = await renderEditForm({ user: ctx.user, candidate, avatar }, async (_saved, photoChanged) => {
      // Always reload: achievements are written instantly, even if the user cancels.
      if (photoChanged) photoVersion = Date.now();
      try {
        await loadPage(ctx);
      } catch (err) {
        handleError(err, 'Could not reload your profile');
        showPage(ctx);
      }
      document.querySelector('.profile-head__edit')?.focus();
    });
    const heading = el('h1', { text: 'Edit profile', attrs: { tabindex: '-1' } });
    main.replaceChildren(el('div', { class: 'profile-page__bar' }, [heading]), form);
    heading.focus();
  } catch (err) {
    handleError(err, 'Could not open the editor');
  }
}

/** Scroll to the composer, put the cursor in it, and drop the hash so the Post button works again. */
function focusComposer() {
  const textarea = document.querySelector('.post-composer textarea');
  if (!textarea) return;
  textarea.scrollIntoView({ block: 'center' });
  textarea.focus({ preventScroll: true });
  history.replaceState(null, '', globalThis.location.pathname + globalThis.location.search);
}

/** The nav bar's Post button links to profile.html#compose; on your own page it only changes the hash. */
function watchCompose(ctx) {
  if (wantsCompose(globalThis.location.hash)) focusComposer();
  globalThis.addEventListener('hashchange', async () => {
    if (!wantsCompose(globalThis.location.hash)) return;
    try {
      // From the edit view the composer isn't on screen: show the page first.
      if (!document.querySelector('.post-composer')) await loadPage(ctx);
      focusComposer();
    } catch (err) {
      handleError(err, 'Could not open the post box');
    }
  });
}

async function init() {
  try {
    const { user } = await requireSession();
    const target = parseProfileTarget(globalThis.location.search, user.id);
    markProfileTab(target.own);
    if (!target.valid) return showNotFound();
    const ctx = { user, userId: target.userId };
    if (!(await loadPage(ctx))) return showNotFound();
    if (target.own) watchCompose(ctx);
  } catch (err) {
    main.replaceChildren(el('p', { class: 'field__error', attrs: { role: 'alert' }, text: 'Could not load this profile. Refresh to try again.' }));
    handleError(err, 'Could not load this profile');
  }
}

init();
