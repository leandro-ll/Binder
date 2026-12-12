import test from 'node:test';
import assert from 'node:assert/strict';
import { THEME_KEY, resolveTheme, getThemePref, setThemePref } from '../../binder/js/lib/theme.js';

const fakeStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), m };
};

test('resolveTheme', () => {
  assert.equal(resolveTheme('system', true), 'dark');
  assert.equal(resolveTheme('system', false), 'light');
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('dark', false), 'dark');
});
test('getThemePref falls back to system on invalid', () => {
  assert.equal(THEME_KEY, 'bm-theme');
  assert.equal(getThemePref(fakeStorage({ 'bm-theme': 'purple' })), 'system');
  assert.equal(getThemePref(fakeStorage()), 'system');
  assert.equal(getThemePref(fakeStorage({ 'bm-theme': 'dark' })), 'dark');
});
test('setThemePref stores, applies and returns resolved', () => {
  const s = fakeStorage();
  const root = { dataset: {} };
  assert.equal(setThemePref('system', s, root, true), 'dark');
  assert.equal(root.dataset.theme, 'dark');
  assert.equal(s.m.get('bm-theme'), 'system');
  assert.equal(setThemePref('light', s, root, true), 'light');
  assert.equal(root.dataset.theme, 'light');
});
