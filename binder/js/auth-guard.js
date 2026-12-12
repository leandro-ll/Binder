import { supabase } from './supabaseClient.js';

const LOGIN_PAGE = 'login.html';
// Columns are listed because students may not read email addresses, so '*' would be refused.
const PROFILE_SELECT = 'user_id, full_name, photo_path, campus:campuses(name), major:majors(name)';

async function currentUser() {
  const { data } = await supabase.auth.getSession();
  return data?.session?.user ?? null;
}

/**
 * Page guard: resolves with the signed-in user and their profile,
 * or redirects to `signedOutPage` (the returned promise then never resolves).
 */
export async function requireSession(signedOutPage = LOGIN_PAGE) {
  const user = await currentUser();
  if (!user) {
    globalThis.location.replace(signedOutPage);
    return new Promise(() => {});
  }
  const { data: profile, error } = await supabase
    .from('profiles')
    .select(PROFILE_SELECT)
    .eq('user_id', user.id)
    .single();
  if (error) throw error;
  return { user, profile };
}

/** For landing/login/register: signed-in users skip straight to the app. */
export async function redirectIfLoggedIn(target = 'index.html') {
  if (await currentUser()) globalThis.location.replace(target);
}
