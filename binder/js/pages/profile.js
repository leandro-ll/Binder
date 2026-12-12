import { supabase } from '../supabaseClient.js';
import { requireSession } from '../auth-guard.js';
import { el, icon, renderAvatar, handleError } from '../ui.js';
import { renderProfileHeader, renderAchievements, renderPost } from '../profile-render.js';
import { parseProfileTarget } from '../lib/profile-url.js';
import { appendPostPage } from '../lib/post-page.js';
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

/** Renders the posts section and owns its list state (load more, like toggles). */
function createPostsSection(ctx) {
  const { user, profile } = ctx;
  const own = profile.is_me;
  const list = el('div', { class: 'posts__list', attrs: { id: 'post-list' } });
  const more = el('button', { class: 'btn btn--secondary posts__more', text: 'Load older posts', attrs: { id: 'posts-more', type: 'button' } });
  const empty = el('p', { class: 'text-muted', text: 'No posts yet', attrs: { hidden: '' } });
  let posts = [];

  const refreshEmpty = () => { empty.hidden = posts.length > 0; };
  const actions = own ? postActions({
    supabase, user,
    onChanged: (post) => { posts = posts.map((p) => (p.post_id === post.post_id ? post : p)); },
    onRemoved: (post) => { posts = posts.filter((p) => p.post_id !== post.post_id); refreshEmpty(); },
  }) : {};

  const toggleLike = createLikeToggle({
    client: supabase,
    userId: user.id,
    onChange: (post) => { posts = posts.map((p) => (p.post_id === post.post_id ? post : p)); replaceNode(post); },
    onError: (err) => handleError(err, 'Could not update your like'),
  });

  function build(post) {
    return renderPost(post, { own, getMediaUrl, onLike: toggleLike, onOpenImage: openImage, onEdit: actions.onEdit, onDelete: actions.onDelete });
  }

  function replaceNode(post) {
    const old = list.querySelector(`[data-post-id="${post.post_id}"]`);
    if (!old) return;
    const next = build(post);
    const hadFocus = old.contains(document.activeElement);
    old.replaceWith(next);
    if (hadFocus) next.querySelector('.post__like')?.focus();
  }

  function addPage(page, prepend = false) {
    posts = prepend ? [...page, ...posts] : appendPostPage(posts, page);
    const nodes = page.map(build);
    if (prepend) list.prepend(...nodes);
    else list.append(...nodes);
    refreshEmpty();
  }

  more.addEventListener('click', async () => {
    more.disabled = true;
    try {
      const page = await fetchPosts(profile.user_id, posts.at(-1)?.post_id ?? null);
      const known = new Set(posts.map((p) => p.post_id));
      addPage(page.filter((p) => !known.has(p.post_id)));
      more.hidden = page.length < POST_PAGE_SIZE;
    } catch (err) {
      handleError(err, 'Could not load more posts');
    } finally {
      more.disabled = false;
    }
  });

  const root = section('posts', 'POSTS', []);
  root.id = 'posts';
  root.append(list, empty, more);
  if (own) mountComposer({ supabase, user, list, onPosted: (post) => addPage([post], true) });
  return { root, init: (first) => { addPage(first); more.hidden = first.length < POST_PAGE_SIZE; } };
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
    const candidate = await rpc('get_profile', { p_user: ctx.user.id });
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

async function init() {
  try {
    const { user } = await requireSession();
    const target = parseProfileTarget(globalThis.location.search, user.id);
    markProfileTab(target.own);
    if (!target.valid) return showNotFound();
    const ctx = { user, userId: target.userId };
    if (!(await loadPage(ctx))) showNotFound();
  } catch (err) {
    main.replaceChildren(el('p', { class: 'field__error', attrs: { role: 'alert' }, text: 'Could not load this profile. Refresh to try again.' }));
    handleError(err, 'Could not load this profile');
  }
}

init();
