import test from 'node:test';
import assert from 'node:assert/strict';
import { mediaPath } from '../../binder/js/lib/media.js';

test('builds uid/kind/rand.ext from the mime type', () => {
  assert.equal(mediaPath('u1', 'posts', { type: 'image/jpeg' }, () => 'abc'), 'u1/posts/abc.jpg');
  assert.equal(mediaPath('u1', 'achievements', { type: 'image/png' }, () => 'abc'), 'u1/achievements/abc.png');
  assert.equal(mediaPath('u1', 'posts', { type: 'image/webp' }, () => 'abc'), 'u1/posts/abc.webp');
});

test('defaults to a random uuid', () => {
  assert.match(mediaPath('u1', 'posts', { type: 'image/png' }), /^u1\/posts\/[0-9a-f-]{36}\.png$/);
});

test('unknown type throws', () => {
  assert.throws(() => mediaPath('u1', 'posts', { type: 'image/gif' }), Error);
});
