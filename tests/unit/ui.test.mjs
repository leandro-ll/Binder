import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

let ui;
before(async () => {
  const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
  globalThis.window = window;
  globalThis.document = document;
  ui = await import('../../binder/js/ui.js');
});

test('el renders hostile text as text', () => {
  const text = '<img src=x onerror=alert(1)>';
  const node = ui.el('p', { text });
  assert.equal(node.children.length, 0);
  assert.equal(node.textContent, text);
});

test('renderAvatar without photo shows initials', () => {
  const node = ui.renderAvatar({ full_name: 'Nadia Putri', photo_path: null }, 40);
  assert.equal(node.textContent, 'NP');
});

test('renderAvatar with seed photo sets src and alt', () => {
  const node = ui.renderAvatar({ full_name: 'Nadia Putri', photo_path: 'seed:avatar-01.svg' }, 40);
  const img = node.tagName === 'IMG' ? node : node.querySelector('img');
  assert.equal(img.getAttribute('src'), 'assets/seed-avatars/avatar-01.svg');
  assert.equal(img.getAttribute('alt'), 'Nadia Putri');
});

test('icon is aria-hidden unless labelled', () => {
  assert.equal(ui.icon('heart').getAttribute('aria-hidden'), 'true');
  assert.equal(ui.icon('heart', 'Like').getAttribute('aria-label'), 'Like');
});

test('setBusy restores icon children after busy cycle', () => {
  const btn = ui.el('button', {}, [ui.icon('heart'), ui.el('span', { text: 'Log out' })]);
  ui.setBusy(btn, true, 'Working');
  assert.equal(btn.textContent, 'Working');
  assert.equal(btn.disabled, true);
  ui.setBusy(btn, false);
  assert.equal(btn.disabled, false);
  assert.equal(btn.children.length, 2);
  assert.equal(btn.children[0].tagName.toLowerCase(), 'svg');
  assert.equal(btn.textContent, 'Log out');
  assert.equal(btn.hasAttribute('aria-busy'), false);
});

test('setBusy called twice with busy=true keeps the original label', () => {
  const btn = ui.el('button', { text: 'Save' });
  ui.setBusy(btn, true, 'Saving');
  ui.setBusy(btn, true, 'Saving');
  ui.setBusy(btn, false);
  assert.equal(btn.textContent, 'Save');
});

test('setBusy without busyText keeps content and just disables', () => {
  const btn = ui.el('button', {}, [ui.icon('heart'), ui.el('span', { text: 'Go' })]);
  ui.setBusy(btn, true);
  assert.equal(btn.children.length, 2);
  ui.setBusy(btn, false);
  assert.equal(btn.children.length, 2);
});

test('setBusy(false) without prior busy is harmless', () => {
  const btn = ui.el('button', { text: 'Hi' });
  ui.setBusy(btn, false);
  assert.equal(btn.textContent, 'Hi');
});
