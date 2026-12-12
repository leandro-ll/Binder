import { supabase } from '../supabaseClient.js';
import { requireSession } from '../auth-guard.js';
import { el, icon, renderAvatar, toast, handleError, skeleton } from '../ui.js';
import { renderCard, renderProfileSheet } from '../card.js';
import { createDeck } from '../lib/deck.js';
import { attachDrag, flyOut, promoteNext, showMatchOverlay, openSheet as openMotionSheet, closeSheet as closeMotionSheet, getOpenSheet } from '../motion.js';
import { playSound } from '../lib/sound.js';

const FILTER_KEYS = ['campus', 'major', 'skill', 'competition'];
const FILTER_RPC_ARGS = { campus: 'p_campus', major: 'p_major', skill: 'p_skill', competition: 'p_competition' };
const DECK_LIMIT = 20;
// index.html is the site's front door, so signed-out visitors get the landing page, not login.
const LANDING_PAGE = 'landing.html';

const $ = (id) => document.getElementById(id);
const deckEl = $('deck');
const stateEl = $('state');
const statusEl = $('deck-status');
const actionsEl = $('actions');
const buttons = { pass: $('btn-pass'), info: $('btn-info'), like: $('btn-like') };

function announce(text) { statusEl.textContent = text; }

let session = null;
let deck = createDeck([]);
let filters = readFilters();
let loadToken = 0;
let refilling = false;
let exhausted = false;
let knownIds = new Set();
let refillFailed = false;
let loading = false;
let view = 'loading';
let gestureBusy = false; // a button/key swipe or a drag is in progress; blocks every other trigger
let detachDrag = null;

const getPublicUrl = (path) => supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;

/* ---------- filters (URL query) ---------- */

function readFilters() {
  const params = new URLSearchParams(globalThis.location.search);
  const out = {};
  for (const key of FILTER_KEYS) {
    const v = params.get(key);
    if (v && /^\d+$/.test(v)) out[key] = v;
  }
  return out;
}

function writeFilters(next) {
  const params = new URLSearchParams(next);
  const qs = params.toString();
  globalThis.history.replaceState(null, '', qs ? `?${qs}` : globalThis.location.pathname);
}

function deckArgs(f) {
  const args = { p_limit: DECK_LIMIT };
  for (const key of FILTER_KEYS) args[FILTER_RPC_ARGS[key]] = f[key] ? Number(f[key]) : null;
  return args;
}

async function fetchCandidates() {
  const { data, error } = await supabase.rpc('get_deck', deckArgs(filters));
  if (error) throw error;
  return data ?? [];
}

/* ---------- rendering ---------- */

function setView(next) {
  view = next;
  deckEl.hidden = next !== 'deck' && next !== 'loading';
  stateEl.hidden = next === 'deck' || next === 'loading';
  actionsEl.hidden = next !== 'deck';
}

/** Builds a card element for the peeking (behind) position. */
function peekCard(candidate) {
  const node = renderCard(candidate, { getPublicUrl, lazy: true });
  node.classList.add('swipe-card--next');
  return node;
}

/** Makes `topEl` the interactive top card: drag handling plus tap-to-open-profile. */
function activateTop(topEl, candidate) {
  detachDrag?.();
  detachDrag = attachDrag(topEl, onDragDecision, {
    canStart: canSwipe,
    onDragStart: () => { gestureBusy = true; },
    onDragEnd: () => { gestureBusy = false; },
  });
  topEl.classList.add('swipe-card--top');
  announce(candidate.full_name ?? '');
  topEl.addEventListener('click', () => openProfile(candidate, topEl));
}

/** Keeps exactly the right card peeking behind the top one, without touching the top card. */
function syncPeek(topEl) {
  const next = peekNext();
  const existing = deckEl.querySelector('.swipe-card--next');
  if (existing && next && existing.dataset.user === String(next.user_id)) return;
  existing?.remove();
  if (next) topEl.before(peekCard(next));
}

/**
 * Renders the stack incrementally so an in-progress drag is never rebuilt:
 * same top card -> only the peek updates; the old peek became top -> promote it; otherwise rebuild.
 */
function renderStack() {
  const top = deck.current();
  if (!top) {
    renderEmpty();
    return;
  }
  const topId = String(top.user_id);
  const currentTop = deckEl.querySelector('.swipe-card--top');
  if (currentTop && currentTop.dataset.user === topId) {
    syncPeek(currentTop);
    return;
  }
  const promoted = deckEl.querySelector('.swipe-card--next');
  if (promoted && promoted.dataset.user === topId) {
    detachDrag?.();
    detachDrag = null;
    currentTop?.remove();
    promoted.classList.remove('swipe-card--next');
    activateTop(promoted, top);
    syncPeek(promoted);
    setView('deck');
    promoteNext(promoted);
    return;
  }
  detachDrag?.();
  detachDrag = null;
  const topEl = renderCard(top, { getPublicUrl });
  deckEl.replaceChildren(topEl);
  activateTop(topEl, top);
  syncPeek(topEl);
  setView('deck');
}

/** The card behind the top one (deck exposes only current/advance/restore; this round-trip is synchronous). */
function peekNext() {
  const top = deck.current();
  if (!top) return null;
  const next = deck.advance();
  deck.restore(top);
  return next;
}

function showLoading() {
  announce('Loading profiles');
  deckEl.replaceChildren(skeleton('card'));
  setView('loading');
}

function stateButton(text, cls, onClick) {
  return el('button', { class: `btn ${cls}`, text, attrs: { type: 'button' }, on: { click: onClick } });
}

function showState(title, body, buttonsList, iconName) {
  stateEl.replaceChildren(el('div', { class: 'empty-state' }, [
    el('div', { class: 'empty-state__icon' }, [icon(iconName)]),
    el('p', { class: 'empty-state__title', text: title }),
    el('p', { class: 'text-muted', text: body }),
    ...buttonsList,
  ]));
  setView('state');
  announce(`${title}. ${body}`);
}

function renderEmpty() {
  if (loading || refilling || (!exhausted && !refillFailed)) {
    showLoading();
    return;
  }
  if (refillFailed) {
    renderLoadError();
    return;
  }
  showState("You've seen everyone", 'Bring back the profiles you passed, or widen your filters.', [
    stateButton('Show passed profiles again', 'btn--primary', resetPasses),
    stateButton('Change filters', 'btn--secondary', () => openSheet($('filter-sheet'), $('filter-btn'))),
  ], 'flame');
}

function renderLoadError() {
  showState('Could not load profiles', 'Check your connection and try again.', [
    stateButton('Try again', 'btn--primary', () => loadDeck(filters)),
  ], 'info');
}

/* ---------- deck loading / refill ---------- */

async function loadDeck(nextFilters) {
  filters = nextFilters;
  const token = ++loadToken;
  loading = true;
  deck = createDeck([]);
  exhausted = false;
  refillFailed = false;
  refilling = false;
  updateFilterIndicator();
  showLoading();
  try {
    const candidates = await fetchCandidates();
    if (token !== loadToken) return;
    deck = createDeck(candidates);
    knownIds = new Set(candidates.map((c) => c.user_id));
    exhausted = candidates.length < DECK_LIMIT;
  } catch (error) {
    if (token !== loadToken) return;
    loading = false;
    handleError(error, 'Could not load profiles');
    renderLoadError();
    return;
  }
  loading = false;
  showTop();
}

async function refill() {
  if (refilling || exhausted || !deck.needsRefill()) return;
  refilling = true;
  refillFailed = false;
  const token = loadToken;
  try {
    const fresh = await fetchCandidates();
    if (token !== loadToken) return;
    const added = fresh.filter((c) => !knownIds.has(c.user_id));
    added.forEach((c) => knownIds.add(c.user_id));
    deck.add(added);
    if (added.length === 0 || fresh.length < DECK_LIMIT) exhausted = true;
    if (added.length) showTop();
  } catch (error) {
    if (token === loadToken) {
      refillFailed = true;
      handleError(error, 'Could not load more profiles');
    }
  } finally {
    if (token === loadToken) refilling = false;
  }
  if (token === loadToken && deck.isEmpty()) showTop();
}

function showTop() {
  renderStack();
}

/* ---------- swipe ---------- */

/**
 * Like or pass the top card. Resolves false (nothing recorded) when it declines, so the
 * caller can bring back a card that already flew out.
 */
async function act(kind) {
  if (view !== 'deck' || getOpenSheet()) return false;
  const activeDeck = deck;
  if (!activeDeck.lock()) return false;
  const candidate = activeDeck.current();
  if (!candidate) {
    activeDeck.unlock();
    return false;
  }
  playSound(kind);
  activeDeck.advance();
  showTop();
  let matchId = null;
  try {
    const { data, error } = await supabase.rpc('swipe', { p_target: candidate.user_id, p_like: kind === 'like' });
    if (error) throw error;
    if (data?.matched) matchId = data.match_id;
  } catch (error) {
    if (activeDeck === deck) {
      activeDeck.restore(candidate);
      showTop();
    }
    handleError(error, 'Could not save your swipe. Try again.');
  } finally {
    activeDeck.unlock();
  }
  if (activeDeck === deck) refill();
  if (matchId !== null) await celebrateMatch(candidate, matchId);
  return true;
}

async function celebrateMatch(candidate, matchId) {
  playSound('match');
  await showMatchOverlay({
    me: session.profile,
    other: candidate,
    sharedCompetition: candidate.shared_competitions?.[0]?.name ?? null,
    matchId,
    getPublicUrl,
  });
}

/** True when a new swipe (button, key or drag) may begin. */
function canSwipe() {
  return view === 'deck' && !gestureBusy && !getOpenSheet() && deck.current() !== null;
}

/** Button/key swipe: fly the top card out, then record it. Drags use onDragDecision (already flown out). */
async function swipe(kind) {
  if (!canSwipe()) return;
  const topEl = deckEl.querySelector('.swipe-card--top');
  if (!topEl) return;
  gestureBusy = true;
  try {
    await flyOut(topEl, kind);
    if (!(await act(kind))) restoreFlownCard(topEl);
  } finally {
    gestureBusy = false;
  }
}

/** act() declined after the card flew out: cancel the hold so the card is visible again. */
function restoreFlownCard(card) {
  card.getAnimations().forEach((a) => a.cancel());
  card.style.transform = '';
  card.querySelectorAll('.swipe-card__stamp').forEach((s) => { s.style.opacity = '0'; });
}

async function onDragDecision(kind) {
  const flown = deckEl.querySelector('.swipe-card--top');
  try {
    if (!(await act(kind)) && flown) restoreFlownCard(flown);
  } finally {
    gestureBusy = false;
  }
}

async function resetPasses() {
  const { error } = await supabase.rpc('reset_passes');
  if (error) {
    handleError(error, 'Could not bring back passed profiles');
    return;
  }
  loadDeck(filters);
}

/* ---------- sheets ---------- */

function openSheet(sheet, opener) {
  if (gestureBusy) return; // a swipe/drag is in flight; never let a sheet interrupt it
  openMotionSheet(sheet, opener);
}

function closeSheet() {
  return closeMotionSheet();
}

async function openProfile(candidate, opener) {
  if (gestureBusy || getOpenSheet()) return;
  const body = $('profile-body');
  body.replaceChildren(skeleton());
  openSheet($('profile-sheet'), opener);
  const { data, error } = await supabase.rpc('get_profile', { p_user: candidate.user_id });
  if (getOpenSheet() !== $('profile-sheet')) return;
  if (error || !data) {
    handleError(error ?? new Error('not found'), 'Could not load this profile');
    closeSheet();
    return;
  }
  body.replaceChildren(renderProfileSheet(data, { getPublicUrl }));
}

/* ---------- filter sheet ---------- */

function fillSelect(select, rows, idKey) {
  const options = rows.map((r) => el('option', { text: r.name, attrs: { value: String(r[idKey]) } }));
  select.append(...options);
}

async function loadFilterOptions() {
  const [campuses, majors, skills, competitions] = await Promise.all([
    supabase.from('campuses').select('campus_id, name').order('name'),
    supabase.from('majors').select('major_id, name').order('name'),
    supabase.from('skills').select('skill_id, name').order('name'),
    supabase.from('competitions').select('competition_id, name').order('name'),
  ]);
  const failed = campuses.error ?? majors.error ?? skills.error ?? competitions.error;
  if (failed) {
    handleError(failed, 'Could not load filter options');
    return;
  }
  fillSelect($('f-campus'), campuses.data, 'campus_id');
  fillSelect($('f-major'), majors.data, 'major_id');
  fillSelect($('f-skill'), skills.data, 'skill_id');
  fillSelect($('f-competition'), competitions.data, 'competition_id');
  syncFilterForm();
}

function syncFilterForm() {
  for (const key of FILTER_KEYS) $(`f-${key}`).value = filters[key] ?? '';
}

function formFilters() {
  const out = {};
  for (const key of FILTER_KEYS) {
    const v = $(`f-${key}`).value;
    if (v) out[key] = v;
  }
  return out;
}

function updateFilterIndicator() {
  $('filter-btn').classList.toggle('has-filters', Object.keys(filters).length > 0);
}

function applyFilters(next) {
  writeFilters(next);
  closeSheet();
  loadDeck(next);
}

/* ---------- init ---------- */

function bindEvents() {
  buttons.pass.addEventListener('click', () => swipe('pass'));
  buttons.like.addEventListener('click', () => swipe('like'));
  buttons.info.addEventListener('click', () => {
    const current = deck.current();
    if (current) openProfile(current, buttons.info);
  });
  $('filter-btn').addEventListener('click', () => {
    syncFilterForm();
    openSheet($('filter-sheet'), $('filter-btn'));
  });
  $('filter-form').addEventListener('submit', (e) => {
    e.preventDefault();
    applyFilters(formFilters());
  });
  $('filter-clear').addEventListener('click', () => {
    for (const key of FILTER_KEYS) $(`f-${key}`).value = '';
    applyFilters({});
  });
  $('profile-close').addEventListener('click', closeSheet);
  $('sheet-backdrop').addEventListener('click', closeSheet);
  document.addEventListener('keydown', (e) => {
    if (getOpenSheet()) return; // motion.js owns Esc and the focus trap while a sheet is open
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.matches?.('input, select, textarea') || document.querySelector('.match-overlay')) return;
    if (e.key === 'ArrowLeft') swipe('pass');
    else if (e.key === 'ArrowRight') swipe('like');
  });
}

function renderHeader(profile) {
  const firstName = String(profile.full_name ?? '').trim().split(/\s+/)[0];
  $('hello').textContent = firstName ? `Hello, ${firstName}!` : 'Hello!';
  $('campus-line').textContent = profile.campus?.name ?? '';
  $('me-avatar').replaceChildren(renderAvatar(profile, 40, getPublicUrl));
}

async function init() {
  bindEvents();
  showLoading();
  try {
    session = await requireSession(LANDING_PAGE);
  } catch (error) {
    handleError(error, 'Could not load your account');
    renderLoadError();
    return;
  }
  renderHeader(session.profile);
  loadFilterOptions();
  loadDeck(filters);
}

init();
