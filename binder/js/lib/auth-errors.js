const KNOWN_ERRORS = [
  ['Email not confirmed', 'Please confirm your email first. Check your inbox.'],
  ['Invalid login credentials', 'Wrong email or password.'],
  ['Only @binus.ac.id', 'Only @binus.ac.id emails can join Binder.'],
  ['Database error saving new user', 'Only @binus.ac.id emails can join Binder.'],
  ['User already registered', 'That email already has an account. Try logging in.'],
  ['rate limit', 'Too many sign-ups right now. Please wait a while and try again.'],
  ['you can only request this after', 'Too many sign-ups right now. Please wait a while and try again.'],
  ['not authorized', "We couldn't send the confirmation email. Please contact the Binder team."],
  ['Error sending confirmation email', "We couldn't send the confirmation email. Please contact the Binder team."],
];
const FALLBACK = 'Something went wrong. Please try again.';
// Supabase's own password-rule messages are already written for people.
const PASSWORD_RULE = /^Password should /;

export function mapAuthError(error) {
  const message = error?.message ?? '';
  if (PASSWORD_RULE.test(message)) return message;
  const hit = KNOWN_ERRORS.find(([needle]) => message.includes(needle));
  return hit ? hit[1] : FALLBACK;
}
