import test from 'node:test';
import assert from 'node:assert/strict';
import { profileHref, parseProfileTarget } from '../../binder/js/lib/profile-url.js';

const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

test('profileHref encodes the user id', () => {
  assert.equal(profileHref(OTHER), `profile.html?user=${OTHER}`);
  assert.equal(profileHref('a b'), 'profile.html?user=a%20b');
});

test('no user param means own profile', () => {
  assert.deepEqual(parseProfileTarget('', ME), { userId: ME, own: true, valid: true });
});

test('another uuid is not own', () => {
  assert.deepEqual(parseProfileTarget(`?user=${OTHER}`, ME), { userId: OTHER, own: false, valid: true });
});

test('own uuid is own, case-insensitively', () => {
  assert.equal(parseProfileTarget(`?user=${ME.toUpperCase()}`, ME).own, true);
});

test('non-uuid is invalid', () => {
  assert.deepEqual(parseProfileTarget('?user=abc', ME), { userId: null, own: false, valid: false });
});

test('COMPOSE_HREF opens your own profile at the composer', async () => {
  const { COMPOSE_HREF } = await import('../../binder/js/lib/profile-url.js');
  assert.equal(COMPOSE_HREF, 'profile.html#compose');
});

test('wantsCompose is true only for the #compose hash', async () => {
  const { wantsCompose } = await import('../../binder/js/lib/profile-url.js');
  assert.equal(wantsCompose('#compose'), true);
  assert.equal(wantsCompose(''), false);
  assert.equal(wantsCompose('#posts'), false);
  assert.equal(wantsCompose('#composer'), false);
});
