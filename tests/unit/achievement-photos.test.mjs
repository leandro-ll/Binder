import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

let p;
before(async () => {
  const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
  globalThis.window = window;
  globalThis.document = document;
  p = await import('../../binder/js/lib/achievement-photos.js');
});

test('MAX_ACHIEVEMENT_PHOTOS is 3', () => {
  assert.equal(p.MAX_ACHIEVEMENT_PHOTOS, 3);
});

test('addPhotoPath appends without mutating', () => {
  const input = ['a'];
  const out = p.addPhotoPath(input, 'b');
  assert.deepEqual(out, ['a', 'b']);
  assert.deepEqual(input, ['a']);
  assert.notEqual(out, input);
});

test('addPhotoPath never exceeds 3 and returns a copy', () => {
  const input = ['a', 'b', 'c'];
  const out = p.addPhotoPath(input, 'd');
  assert.deepEqual(out, ['a', 'b', 'c']);
  assert.notEqual(out, input);
});

test('addPhotoPath treats null as empty', () => {
  assert.deepEqual(p.addPhotoPath(null, 'a'), ['a']);
});

test('removePhotoPath removes exactly that path without mutating', () => {
  const input = ['a', 'b', 'c'];
  assert.deepEqual(p.removePhotoPath(input, 'b'), ['a', 'c']);
  assert.deepEqual(input, ['a', 'b', 'c']);
  assert.deepEqual(p.removePhotoPath(input, 'zzz'), ['a', 'b', 'c']);
});

const opts = { getMediaUrl: (x) => `url/${x}`, onAdd() {}, onRemove() {} };
const addButton = (node) => [...node.querySelectorAll('button')].find((b) => b.textContent.includes('Add picture'));

test('photo controls with 3 paths have no Add picture button', () => {
  const node = p.photoControls({ title: 'T', photo_paths: ['a', 'b', 'c'] }, opts);
  assert.equal(addButton(node), undefined);
  assert.equal(node.querySelectorAll('img').length, 3);
});

test('photo controls with 2 paths have an Add picture button', () => {
  const node = p.photoControls({ title: 'T', photo_paths: ['a', 'b'] }, opts);
  assert.ok(addButton(node));
  assert.equal(node.querySelectorAll('img').length, 2);
});

test('photo controls tolerate missing photo_paths', () => {
  const node = p.photoControls({ title: 'T' }, opts);
  assert.ok(addButton(node));
});

test('remove button calls onRemove with its path', () => {
  const calls = [];
  const node = p.photoControls({ title: 'T', photo_paths: ['a', 'b'] }, { ...opts, onRemove: (path) => calls.push(path) });
  node.querySelectorAll('button[aria-label^="Remove picture"]')[1].click();
  assert.deepEqual(calls, ['b']);
});

test('adding a picture to an achievement with 2 paths yields 3, keeping the old ones', () => {
  assert.deepEqual(p.addPhotoPath(['a', 'b'], 'c'), ['a', 'b', 'c']);
});

test('normalizeAchievements fills missing photo_paths without mutating', () => {
  const input = [{ achievement_id: 1, title: 'T' }, { achievement_id: 2, title: 'U', photo_paths: ['x'] }];
  const out = p.normalizeAchievements(input);
  assert.deepEqual(out.map((a) => a.photo_paths), [[], ['x']]);
  assert.equal(input[0].photo_paths, undefined);
  assert.deepEqual(p.normalizeAchievements(undefined), []);
});
