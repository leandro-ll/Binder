import { api } from './apiClient.js';

const LOGIN_PAGE = 'login.html';

async function currentUser() {
  const { data } = await api.auth.getSession();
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
  const { data: profile, error } = await api.profile.me();
  if (error) throw error;
  return { user, profile };
}

/** For landing/login/register: signed-in users skip straight to the app. */
export async function redirectIfLoggedIn(target = 'index.html') {
  if (await currentUser()) globalThis.location.replace(target);
}
