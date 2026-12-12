import { photoUrl, initials } from './lib/photo.js';
import { mapAuthError } from './lib/auth-errors.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const TOAST_MS = 4000;
const ICON_SPRITE = 'assets/icons.svg';
const LOGIN_PAGE = 'login.html';

const doc = () => globalThis.document;

/** Create an element. Text is only ever set via textContent. */
export function el(tag, props = {}, children = []) {
  const node = doc().createElement(tag);
  if (props.class) node.setAttribute('class', props.class);
  if (props.text != null) node.textContent = props.text;
  for (const [k, v] of Object.entries(props.attrs ?? {})) node.setAttribute(k, v);
  for (const [evt, fn] of Object.entries(props.on ?? {})) node.addEventListener(evt, fn);
  for (const child of children) if (child) node.appendChild(child);
  return node;
}

export function icon(name, label) {
  const svg = doc().createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '24');
  svg.setAttribute('height', '24');
  if (label) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
  } else {
    svg.setAttribute('aria-hidden', 'true');
  }
  const use = doc().createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `${ICON_SPRITE}#${name}`);
  svg.appendChild(use);
  return svg;
}

export function renderAvatar(profile, size, getPublicUrl) {
  const url = photoUrl(profile.photo_path, getPublicUrl);
  const sizeStyle = `width:${size}px;height:${size}px`;
  if (url) {
    return el('img', {
      class: 'avatar',
      attrs: { src: url, alt: profile.full_name, width: String(size), height: String(size), style: sizeStyle },
    });
  }
  return el('div', {
    class: 'avatar avatar--initials',
    text: initials(profile.full_name),
    attrs: { style: `${sizeStyle};font-size:${Math.round(size * 0.4)}px`, 'aria-label': profile.full_name, role: 'img' },
  });
}

export function toast(message, kind = 'info') {
  const d = doc();
  let host = d.getElementById('toast-host');
  if (!host) {
    host = el('div', { attrs: { id: 'toast-host' } });
    d.body.appendChild(host);
  }
  const node = el('div', { class: `toast toast--${kind}`, attrs: { role: 'status' } }, [
    icon(kind === 'error' ? 'x' : kind === 'success' ? 'check' : 'info'),
    el('span', { text: message }),
  ]);
  host.appendChild(node);
  setTimeout(() => node.remove(), TOAST_MS);
}

function isAuthExpired(error) {
  const msg = String(error?.message ?? '');
  return error?.status === 401 || /jwt expired/i.test(msg);
}

export function handleError(error, fallback) {
  if (isAuthExpired(error)) {
    globalThis.location.replace(LOGIN_PAGE);
    return;
  }
  const mapped = mapAuthError(error);
  toast(fallback && mapped === mapAuthError(null) ? fallback : mapped, 'error');
}

export function skeleton(kind) {
  if (kind === 'card') return el('div', { class: 'skeleton skeleton--card', attrs: { 'aria-hidden': 'true' } });
  const rows = [0, 1, 2].map(() => el('div', { class: 'skeleton skeleton--row' }));
  return el('div', { class: 'skeleton-list', attrs: { 'aria-hidden': 'true' } }, rows);
}

const savedContent = new WeakMap();

export function setBusy(button, busy, busyText) {
  if (busy) {
    if (!savedContent.has(button)) savedContent.set(button, [...button.childNodes]);
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    if (busyText) button.replaceChildren(doc().createTextNode(busyText));
    return;
  }
  button.disabled = false;
  button.removeAttribute('aria-busy');
  const original = savedContent.get(button);
  if (original) button.replaceChildren(...original);
  savedContent.delete(button);
}
