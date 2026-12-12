import { el, icon, renderAvatar } from './ui.js';
import { SWIPE_THRESHOLD_PX, swipeDecision, cardTransform, velocityFromSamples } from './lib/gesture.js';

/* Motion helpers. Everything animates transform/opacity only (Web Animations API),
   150-300ms, and every animation has a prefers-reduced-motion path (opacity-only or instant). */

const EASE_OUT = 'cubic-bezier(.2,.8,.2,1)';
const FLY_MS = 300;
const FLY_REDUCED_MS = 120;
const SPRING_MS = 200;
const PROMOTE_MS = 220;
const SHEET_MS = 220;
const FADE_MS = 150;
const OVERLAY_MS = 300;
const THEME_ANIM_MS = 200;
const FLY_ROTATE_DEG = 12;
const FLY_DISTANCE_PCT = 120;
const TAP_SLOP_PX = 6;
const FLICK_MIN_DISTANCE_PX = 20;
const SAMPLE_KEEP_MS = 200;
const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

export function prefersReducedMotion() {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/** Runs a Web Animation and resolves when it ends (or is cancelled). */
function run(node, keyframes, options) {
  const anim = node.animate(keyframes, options);
  return anim.finished.then(() => anim, () => anim);
}

const doc = () => globalThis.document;
const focusables = (root) => [...root.querySelectorAll(FOCUSABLE)].filter((n) => !n.disabled && !n.hidden);

function trapTab(event, root) {
  const items = focusables(root);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (event.shiftKey && doc().activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && doc().activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

/* ---------- card fly-out / promote ---------- */

/** Card leaves the deck. Continues from the card's current (dragged) transform. Holds the end state. */
export function flyOut(card, kind) {
  const dir = kind === 'like' ? 1 : -1;
  if (prefersReducedMotion()) {
    return run(card, [{ opacity: 0 }], { duration: FLY_REDUCED_MS, easing: 'linear', fill: 'forwards' }).then(() => {});
  }
  const end = { transform: `translateX(${dir * FLY_DISTANCE_PCT}%) rotate(${dir * FLY_ROTATE_DEG}deg)` };
  return run(card, [end], { duration: FLY_MS, easing: 'ease-out', fill: 'forwards' }).then(() => {});
}

/** The peeking card moves up to the front. Starts from its resting peek transform. */
export function promoteNext(card) {
  if (prefersReducedMotion()) return Promise.resolve();
  const frames = [{ transform: 'translateY(12px) scale(.96)' }, { transform: 'translateY(0) scale(1)' }];
  return run(card, frames, { duration: PROMOTE_MS, easing: 'ease-out' }).then(() => {});
}

/* ---------- drag ---------- */

function makeStamp(kind, text) {
  const stamp = doc().createElement('span');
  stamp.className = `swipe-card__stamp swipe-card__stamp--${kind}`;
  stamp.textContent = text;
  stamp.setAttribute('aria-hidden', 'true');
  return stamp;
}

/**
 * Pointer drag on a card. Decision (past threshold or fast flick) flies the card out, then calls
 * onDecision(kind). Otherwise it springs back. Never starts while opts.canStart() is false.
 * opts.onDragStart() / opts.onDragEnd() bracket a gesture that did NOT end in a decision
 * (a decision hands over to onDecision, which owns what happens next).
 */
export function attachDrag(card, onDecision, opts = {}) {
  const { canStart = () => true, onDragStart, onDragEnd } = opts;
  const likeStamp = makeStamp('like', 'LIKE');
  const nopeStamp = makeStamp('nope', 'NOPE');
  card.append(likeStamp, nopeStamp);

  let pointerId = null;
  let startX = 0;
  let dx = 0;
  let moved = false;
  let samples = [];
  let suppressClick = false;

  const apply = (value) => {
    if (!prefersReducedMotion()) {
      const { x, rotate } = cardTransform(value);
      card.style.transform = `translateX(${x}px) rotate(${rotate}deg)`;
    }
    const strength = Math.min(Math.abs(value) / SWIPE_THRESHOLD_PX, 1);
    likeStamp.style.opacity = value > 0 ? String(strength) : '0';
    nopeStamp.style.opacity = value < 0 ? String(strength) : '0';
  };

  const resetStamps = () => {
    likeStamp.style.opacity = '0';
    nopeStamp.style.opacity = '0';
  };

  const springBack = async () => {
    const from = card.style.transform;
    card.style.transform = '';
    resetStamps();
    if (from && !prefersReducedMotion()) {
      await run(card, [{ transform: from }, { transform: 'none' }], { duration: SPRING_MS, easing: EASE_OUT });
    }
    card.style.willChange = '';
  };

  const release = (event) => {
    if (event.pointerId !== pointerId) return;
    const id = pointerId;
    pointerId = null;
    try { card.releasePointerCapture(id); } catch { /* capture already gone */ }
    if (!moved) {
      card.style.willChange = '';
      onDragEnd?.();
      return;
    }
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 60);
    const vx = Math.abs(dx) >= FLICK_MIN_DISTANCE_PX ? velocityFromSamples(samples) : 0;
    const decision = event.type === 'pointercancel' || event.type === 'lostpointercapture' ? null : swipeDecision({ dx, vx });
    if (!decision) {
      springBack().then(() => onDragEnd?.());
      return;
    }
    (decision === 'like' ? nopeStamp : likeStamp).style.opacity = '0';
    flyOut(card, decision).then(() => onDecision(decision));
  };

  const onDown = (event) => {
    if (pointerId !== null || !event.isPrimary || event.button > 0 || !canStart()) return;
    pointerId = event.pointerId;
    startX = event.clientX;
    dx = 0;
    moved = false;
    samples = [{ x: event.clientX, t: event.timeStamp }];
    try { card.setPointerCapture(event.pointerId); } catch { /* pointer already gone; drag still tracks via card events */ }
    card.style.willChange = 'transform';
    onDragStart?.();
  };

  const onMove = (event) => {
    if (event.pointerId !== pointerId) return;
    dx = event.clientX - startX;
    samples.push({ x: event.clientX, t: event.timeStamp });
    samples = samples.filter((s) => event.timeStamp - s.t <= SAMPLE_KEEP_MS);
    if (!moved && Math.abs(dx) < TAP_SLOP_PX) return;
    moved = true;
    apply(dx);
  };

  const onClickCapture = (event) => {
    if (!suppressClick) return;
    event.stopImmediatePropagation();
    event.preventDefault();
  };

  card.addEventListener('click', onClickCapture, true);
  card.addEventListener('pointerdown', onDown);
  card.addEventListener('pointermove', onMove);
  card.addEventListener('pointerup', release);
  card.addEventListener('pointercancel', release);
  card.addEventListener('lostpointercapture', release);

  return () => {
    card.removeEventListener('click', onClickCapture, true);
    card.removeEventListener('pointerdown', onDown);
    card.removeEventListener('pointermove', onMove);
    card.removeEventListener('pointerup', release);
    card.removeEventListener('pointercancel', release);
    card.removeEventListener('lostpointercapture', release);
    card.style.willChange = '';
    if (pointerId !== null) {
      pointerId = null;
      onDragEnd?.();
    }
    likeStamp.remove();
    nopeStamp.remove();
  };
}

/* ---------- bottom sheets ---------- */

let sheetState = null;

export const getOpenSheet = () => sheetState?.sheet ?? null;

function sheetFrames(sheet, reduced, entering) {
  const off = 'translateX(-50%) translateY(100%)';
  const on = 'translateX(-50%) translateY(0)';
  if (reduced) return entering ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }];
  return entering ? [{ transform: off }, { transform: on }] : [{ transform: on }, { transform: off }];
}

function animateSheet(state, entering) {
  const reduced = prefersReducedMotion();
  const duration = reduced ? FADE_MS : SHEET_MS;
  const options = { duration, easing: entering ? EASE_OUT : 'ease-in', fill: entering ? 'none' : 'forwards' };
  const fade = entering ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }];
  const jobs = [run(state.sheet, sheetFrames(state.sheet, reduced, entering), options)];
  if (state.backdrop) jobs.push(run(state.backdrop, fade, options));
  return Promise.all(jobs);
}

export function openSheet(sheet, opener) {
  if (sheetState) return;
  const state = {
    sheet,
    opener: opener ?? doc().activeElement,
    backdrop: doc().querySelector('.sheet__backdrop'),
    app: doc().getElementById('app'),
    closing: false,
  };
  state.onKey = (event) => {
    if (event.key === 'Escape') closeSheet(sheet);
    else if (event.key === 'Tab') trapTab(event, sheet);
  };
  state.onBackdrop = () => closeSheet(sheet);
  sheetState = state;
  if (state.backdrop) state.backdrop.hidden = false;
  sheet.hidden = false;
  state.app?.setAttribute('inert', '');
  doc().addEventListener('keydown', state.onKey);
  state.backdrop?.addEventListener('click', state.onBackdrop);
  animateSheet(state, true);
  (focusables(sheet)[0] ?? sheet).focus();
}

export async function closeSheet(sheet) {
  const state = sheetState;
  if (!state || state.closing || (sheet && sheet !== state.sheet)) return;
  state.closing = true;
  doc().removeEventListener('keydown', state.onKey);
  state.backdrop?.removeEventListener('click', state.onBackdrop);
  await animateSheet(state, false);
  state.sheet.hidden = true;
  if (state.backdrop) state.backdrop.hidden = true;
  state.sheet.getAnimations().forEach((a) => a.cancel());
  state.backdrop?.getAnimations().forEach((a) => a.cancel());
  state.app?.removeAttribute('inert');
  sheetState = null;
  if (state.opener?.isConnected) state.opener.focus();
}

/* ---------- match overlay ---------- */

let overlayPromise = null;

function matchPhoto(profile, getPublicUrl) {
  const avatar = renderAvatar(profile, 140, getPublicUrl);
  avatar.style.height = '190px';
  return avatar;
}

function matchLine(other, sharedCompetition) {
  const em = (text) => el('span', { class: 'match-overlay__em', text });
  if (!sharedCompetition) return el('p', { class: 'match-overlay__line' }, [doc().createTextNode('You and '), em(other.full_name), doc().createTextNode(' liked each other.')]);
  return el('p', { class: 'match-overlay__line' }, [
    doc().createTextNode('You and '), em(other.full_name),
    doc().createTextNode(' both want to team up for '), em(sharedCompetition),
  ]);
}

function buildOverlay({ me, other, sharedCompetition, getPublicUrl }) {
  const photos = el('div', { class: 'match-overlay__photos' }, [
    matchPhoto(me, getPublicUrl),
    matchPhoto(other, getPublicUrl),
    el('div', { class: 'match-overlay__heart' }, [icon('heart')]),
  ]);
  const title = el('h2', { class: 'match-overlay__title text-gradient', text: "It's a match!", attrs: { id: 'match-title' } });
  const line = matchLine(other, sharedCompetition);
  const send = el('button', { class: 'btn btn--primary', attrs: { type: 'button' } }, [icon('send'), el('span', { text: 'Send a message' })]);
  const keep = el('button', { class: 'btn btn--secondary', text: 'Keep swiping', attrs: { type: 'button' } });
  const actions = el('div', { class: 'match-overlay__actions' }, [send, keep]);
  const root = el('div', { class: 'match-overlay', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'match-title' } }, [photos, title, line, actions]);
  return { root, photos, title, line, actions, send, keep };
}

function animateOverlayIn({ root, photos, title, line, actions }) {
  if (prefersReducedMotion()) {
    run(root, [{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: 'linear' });
    return;
  }
  const opts = { duration: OVERLAY_MS, easing: 'ease-out', fill: 'both' };
  run(root, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
  const [mine, theirs, heart] = photos.children;
  run(mine, [{ transform: 'translateX(-40px) rotate(-8deg)', opacity: 0 }, { transform: 'translateX(0) rotate(-8deg)', opacity: 1 }], opts);
  run(theirs, [{ transform: 'translateX(40px) rotate(8deg)', opacity: 0 }, { transform: 'translateX(0) rotate(8deg)', opacity: 1 }], opts);
  const center = 'translate(-50%, -50%)';
  run(heart, [
    { transform: `${center} scale(.6)`, opacity: 0 },
    { transform: `${center} scale(1.08)`, opacity: 1, offset: 0.6 },
    { transform: `${center} scale(1)`, opacity: 1 },
  ], { ...opts, delay: 150 });
  run(title, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'translateY(0)' }], { ...opts, delay: 120 });
  for (const node of [line, actions]) run(node, [{ opacity: 0 }, { opacity: 1 }], { ...opts, delay: 200, duration: 200 });
}

/**
 * "It's a match" overlay. Resolves 'message' (after navigating to the chat) or 'continue'.
 * At most one overlay exists at a time: a second call returns the open one's promise.
 */
export function showMatchOverlay(args) {
  if (overlayPromise) return overlayPromise;
  const ui = buildOverlay(args);
  const app = doc().getElementById('app');
  const returnTo = doc().activeElement;
  const wasInert = app?.hasAttribute('inert');
  overlayPromise = new Promise((resolve) => {
    let closing = false;
    const finish = async (result) => {
      if (closing) return;
      closing = true;
      doc().removeEventListener('keydown', onKey, true);
      if (result === 'message') {
        // Leave the overlay up while the browser navigates, so the deck never flashes back.
        globalThis.location.assign(`chat.html?match=${encodeURIComponent(args.matchId)}`);
        overlayPromise = null;
        resolve(result);
        return;
      }
      if (!prefersReducedMotion()) await run(ui.root, [{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: 'ease-in', fill: 'forwards' });
      ui.root.remove();
      if (!wasInert) app?.removeAttribute('inert');
      if (returnTo?.isConnected) returnTo.focus();
      overlayPromise = null;
      resolve(result);
    };
    function onKey(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        finish('continue');
      } else if (event.key === 'Tab') trapTab(event, ui.root);
    }
    ui.send.addEventListener('click', () => finish('message'));
    ui.keep.addEventListener('click', () => finish('continue'));
    doc().addEventListener('keydown', onKey, true);
    doc().body.appendChild(ui.root);
    app?.setAttribute('inert', '');
    animateOverlayIn(ui);
    ui.send.focus();
  });
  return overlayPromise;
}

/* ---------- theme transition ---------- */

/** Briefly enables the colour cross-fade (motion.css, `.theme-anim`). Skipped under reduced motion. */
export function animateThemeChange() {
  if (prefersReducedMotion()) return;
  const root = doc().documentElement;
  root.classList.add('theme-anim');
  setTimeout(() => root.classList.remove('theme-anim'), THEME_ANIM_MS);
}
