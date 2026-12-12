import test from 'node:test';
import assert from 'node:assert/strict';
import { mapAuthError } from '../../binder/js/lib/auth-errors.js';

test('mapAuthError maps known errors', () => {
  assert.equal(mapAuthError({ message: 'Email not confirmed' }), 'Please confirm your email first. Check your inbox.');
  assert.equal(mapAuthError({ message: 'Invalid login credentials' }), 'Wrong email or password.');
  assert.equal(mapAuthError({ message: 'Only @binus.ac.id emails allowed' }), 'Only @binus.ac.id emails can join Binder.');
  assert.equal(mapAuthError({ message: 'User already registered' }), 'That email already has an account. Try logging in.');
  assert.equal(mapAuthError({ message: 'Database error saving new user' }), 'Only @binus.ac.id emails can join Binder.');
  assert.equal(mapAuthError(null), 'Something went wrong. Please try again.');
  assert.equal(mapAuthError({ message: 'boom' }), 'Something went wrong. Please try again.');
  assert.equal(mapAuthError({}), 'Something went wrong. Please try again.');
});
