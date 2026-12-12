const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const profileHref = (userId) => `profile.html?user=${encodeURIComponent(userId)}`;

/** Resolve which profile a page URL points at; a missing `user` means the signed-in user. */
export function parseProfileTarget(search, meId) {
  const raw = new URLSearchParams(search).get('user');
  if (raw === null) return { userId: meId, own: true, valid: true };
  if (!UUID.test(raw)) return { userId: null, own: false, valid: false };
  return { userId: raw, own: raw.toLowerCase() === String(meId).toLowerCase(), valid: true };
}

/** Where the nav bar's Post button goes: your own profile, focused on the composer. */
export const COMPOSE_HREF = 'profile.html#compose';

export const wantsCompose = (hash) => hash === '#compose';
