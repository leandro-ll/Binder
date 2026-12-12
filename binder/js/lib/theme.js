export const THEME_KEY = 'bm-theme';
const PREFS = ['system', 'light', 'dark'];

export function resolveTheme(pref, prefersDark) {
  if (pref === 'light' || pref === 'dark') return pref;
  return prefersDark ? 'dark' : 'light';
}

export function getThemePref(storage = globalThis.localStorage) {
  let value = null;
  try {
    value = storage?.getItem(THEME_KEY) ?? null;
  } catch {
    value = null;
  }
  return PREFS.includes(value) ? value : 'system';
}

export function setThemePref(
  pref,
  storage = globalThis.localStorage,
  root = globalThis.document?.documentElement,
  prefersDark = globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false,
) {
  const safePref = PREFS.includes(pref) ? pref : 'system';
  try {
    storage?.setItem(THEME_KEY, safePref);
  } catch {
    // storage unavailable (private mode); theme still applies for this session
  }
  const resolved = resolveTheme(safePref, prefersDark);
  if (root) root.dataset.theme = resolved;
  return resolved;
}
