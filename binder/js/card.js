import { el, icon, renderAvatar } from './ui.js';
import { photoUrl, initials } from './lib/photo.js';
import { profileHref } from './lib/profile-url.js';
import { batchLabel, availabilityLabel, commitmentLabel } from './lib/format.js';

const AVATAR_SIZE = 120;
const EMPTY_TEXT = 'Nothing here yet';
const noPublicUrl = () => null;

function section(key, title, children) {
  const body = children.length ? children : [el('p', { class: 'text-muted', text: EMPTY_TEXT })];
  return el('section', { class: 'profile-sheet__section', attrs: { 'data-section': key } }, [
    el('h2', { text: title }),
    ...body,
  ]);
}

const chip = (text, iconName) => el('span', { class: 'chip' }, [iconName && icon(iconName), el('span', { text })]);

function chipRow(items) {
  return items.length ? [el('div', { class: 'chip-row' }, items)] : [];
}

function achievementItem(a) {
  const meta = [a.year, a.result].filter(Boolean).join(' · ');
  return el('li', { class: 'achievement' }, [
    icon('trophy'),
    el('div', {}, [el('span', { class: 'achievement__title', text: a.title }), el('span', { class: 'text-muted text-small', text: meta })]),
  ]);
}

function metaLine(iconName, text) {
  return el('span', { class: 'profile-sheet__meta-item' }, [icon(iconName), el('span', { text })]);
}

/**
 * Full profile view for a CandidateObject. All text goes through el() (textContent).
 * opts.getPublicUrl resolves stored photo paths; without it non-seed photos fall back to initials.
 */
export function renderProfileSheet(p, opts = {}) {
  const getPublicUrl = opts.getPublicUrl ?? noPublicUrl;
  const achievements = p.achievements ?? [];
  const header = el('header', { class: 'profile-sheet__header' }, [
    renderAvatar(p, AVATAR_SIZE, getPublicUrl),
    el('div', { class: 'profile-sheet__id' }, [
      el('h1', { class: 'profile-sheet__name' }, [
        el('span', { text: p.full_name }),
        el('em', { text: batchLabel(p.batch_year) }),
      ]),
      el('p', { class: 'profile-sheet__meta' }, [
        metaLine('graduation-cap', p.major?.name ?? ''),
        metaLine('map-pin', p.campus?.name ?? ''),
      ]),
    ]),
  ]);
  const badges = el('div', { class: 'profile-sheet__badges' }, [
    el('span', { class: 'badge--avail', text: availabilityLabel(p.availability) }),
    el('span', { class: p.commitment === 'to_win' ? 'badge--win' : 'badge--exp', text: commitmentLabel(p.commitment) }),
  ]);
  const root = el('article', { class: `profile-sheet${opts.own ? ' profile-sheet--own' : ''}` }, [
    header,
    badges,
    section('about', 'ABOUT', p.bio ? [el('p', { class: 'profile-sheet__bio', text: p.bio })] : []),
    section('skills', 'SKILLS', chipRow((p.skills ?? []).map((s) => chip(s.name)))),
    section('aiming', 'AIMING FOR', chipRow((p.competitions ?? []).map((c) => chip(c.name, 'trophy')))),
    section('achievements', 'ACHIEVEMENTS', achievements.length ? [el('ul', { class: 'achievement-list' }, achievements.map(achievementItem))] : []),
    !opts.own && el('a', { class: 'btn', text: 'View full profile', attrs: { href: profileHref(p.user_id) } }),
  ]);
  return root;
}

const MAX_CARD_SKILLS = 2;

const PHOTO_SIZE = { width: '600', height: '800' };

function cardPhoto(c, getPublicUrl, lazy) {
  const url = photoUrl(c.photo_path, getPublicUrl);
  // `loading` goes before `src`: the browser may start fetching as soon as src is set.
  if (url) return el('img', { attrs: { ...(lazy && { loading: 'lazy' }), ...PHOTO_SIZE, src: url, alt: c.full_name, draggable: 'false' } });
  return el('div', { class: 'swipe-card__initials', text: initials(c.full_name), attrs: { role: 'img', 'aria-label': c.full_name } });
}

/**
 * Swipe card for a CandidateObject. All text goes through el() (textContent).
 * opts.getPublicUrl resolves stored photo paths (seed photos resolve without it).
 * opts.lazy lazy-loads the photo (every card except the top one).
 */
export function renderCard(c, opts = {}) {
  const getPublicUrl = opts.getPublicUrl ?? noPublicUrl;
  const shared = c.shared_competitions?.[0];
  const skills = (c.skills ?? []).slice(0, MAX_CARD_SKILLS);
  const meta = [c.major?.name, c.campus?.name].filter(Boolean).join(' · ');
  return el('article', { class: 'swipe-card', attrs: { 'data-user': c.user_id } }, [
    cardPhoto(c, getPublicUrl, opts.lazy),
    shared && el('span', { class: 'card-pill', attrs: { title: `Shared: ${shared.name}` } }, [icon('trophy'), el('span', { class: 'card-pill__text', text: `Shared: ${shared.name}` })]),
    el('div', { class: 'swipe-card__info' }, [
      el('h2', { class: 'swipe-card__name' }, [el('span', { text: c.full_name }), el('em', { text: batchLabel(c.batch_year) })]),
      el('p', { class: 'swipe-card__meta', text: meta }),
      el('div', { class: 'swipe-card__badges' }, [
        el('span', { class: c.commitment === 'to_win' ? 'badge--win' : 'badge--exp', text: commitmentLabel(c.commitment) }),
        el('span', { class: 'badge--avail', text: availabilityLabel(c.availability) }),
        ...skills.map((s) => el('span', { class: 'badge--skill', text: s.name })),
      ]),
    ]),
  ]);
}
