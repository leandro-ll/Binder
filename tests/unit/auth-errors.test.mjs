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

test('mapAuthError explains email-sending failures from Supabase', () => {
  const emailLimit = 'Too many sign-ups right now. Please wait a while and try again.';
  assert.equal(mapAuthError({ message: 'email rate limit exceeded' }), emailLimit);
  assert.equal(mapAuthError({ message: 'For security purposes, you can only request this after 42 seconds.' }), emailLimit);
  const cannotSend = "We couldn't send the confirmation email. Please contact the Binder team.";
  assert.equal(mapAuthError({ message: 'Email address "a@binus.ac.id" not authorized' }), cannotSend);
  assert.equal(mapAuthError({ message: 'Error sending confirmation email' }), cannotSend);
});

test('mapAuthError passes on password rules from Supabase', () => {
  assert.equal(
    mapAuthError({ message: 'Password should be at least 8 characters.' }),
    'Password should be at least 8 characters.',
  );
});
