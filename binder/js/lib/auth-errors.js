const KNOWN_ERRORS = [
  ['Email not confirmed', 'Please confirm your email first. Check your inbox.'],
  ['Invalid login credentials', 'Wrong email or password.'],
  ['Only @binus.ac.id', 'Only @binus.ac.id emails can join Binder.'],
  ['Database error saving new user', 'Only @binus.ac.id emails can join Binder.'],
  ['User already registered', 'That email already has an account. Try logging in.'],
];
const FALLBACK = 'Something went wrong. Please try again.';

export function mapAuthError(error) {
  const message = error?.message ?? '';
  const hit = KNOWN_ERRORS.find(([needle]) => message.includes(needle));
  return hit ? hit[1] : FALLBACK;
}
