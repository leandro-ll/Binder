import test from 'node:test';
import assert from 'node:assert/strict';
import { photoUrl, initials } from '../../binder/js/lib/photo.js';

test('photoUrl', () => {
  const f = (p) => 'X/' + p;
  assert.equal(photoUrl('seed:avatar-03.svg', f), 'assets/seed-avatars/avatar-03.svg');
  assert.equal(photoUrl(null, f), null);
  assert.equal(photoUrl('u1/avatar.png', (p) => 'X/' + p), 'X/u1/avatar.png');
});
test('initials', () => {
  assert.equal(initials('Nadia Putri'), 'NP');
  assert.equal(initials('raka'), 'R');
  assert.equal(initials('  '), '');
});
