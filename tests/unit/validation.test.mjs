import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PHOTO_BYTES, ALLOWED_PHOTO_TYPES, isBinusEmail, validateRegistration,
  validateMessage, validatePhoto, validateBio, validatePostBody,
} from '../../binder/js/lib/validation.js';

test('constants', () => {
  assert.equal(MAX_PHOTO_BYTES, 2097152);
  assert.deepEqual(ALLOWED_PHOTO_TYPES, ['image/jpeg', 'image/png', 'image/webp']);
});
test('isBinusEmail', () => {
  assert.equal(isBinusEmail('nadia@binus.ac.id'), true);
  assert.equal(isBinusEmail('NADIA@BINUS.AC.ID'), true);
  assert.equal(isBinusEmail('nadia@binus.ac.id.evil.com'), false);
  assert.equal(isBinusEmail('nadia@gmail.com'), false);
  assert.equal(isBinusEmail(''), false);
});
test('validateRegistration empty reports all 8 keys', () => {
  const r = validateRegistration({});
  assert.equal(r.valid, false);
  for (const k of ['full_name', 'email', 'password', 'campus_id', 'major_id', 'batch_year', 'availability', 'commitment']) {
    assert.ok(r.errors[k], k);
  }
});
test('validateRegistration messages', () => {
  assert.equal(validateRegistration({ password: '1234567' }).errors.password, 'Password must be at least 8 characters');
  assert.equal(validateRegistration({ email: 'a@gmail.com' }).errors.email, 'Use your @binus.ac.id email');
});
test('validateRegistration valid', () => {
  const r = validateRegistration({
    full_name: 'Nadia', email: 'nadia@binus.ac.id', password: '12345678',
    campus_id: 1, major_id: 2, batch_year: 2027, availability: 'high', commitment: 'to_win',
  });
  assert.deepEqual(r, { valid: true, errors: {} });
});
test('validateMessage', () => {
  assert.equal(validateMessage('   '), 'Message can’t be empty');
  assert.equal(validateMessage('a'.repeat(1001)), 'Message is too long (max 1000)');
  assert.equal(validateMessage('hi'), null);
});
test('validatePhoto', () => {
  assert.equal(validatePhoto({ type: 'image/gif', size: 10 }), 'Use a JPG, PNG or WebP image');
  assert.equal(validatePhoto({ type: 'image/png', size: 2097153 }), 'Photo must be 2 MB or smaller');
  assert.equal(validatePhoto({ type: 'image/png', size: 2097152 }), null);
});
test('validateBio', () => {
  assert.equal(validateBio('a'.repeat(301)), 'Bio must be 300 characters or fewer');
  assert.equal(validateBio('a'.repeat(300)), null);
});

test('validatePostBody', () => {
  assert.equal(validatePostBody('   '), 'Write something first');
  assert.equal(validatePostBody(undefined), 'Write something first');
  assert.equal(validatePostBody('x'.repeat(1001)), 'Keep it under 1000 characters');
  assert.equal(validatePostBody(`  ${'x'.repeat(1000)}  `), null);
  assert.equal(validatePostBody('hello'), null);
});
