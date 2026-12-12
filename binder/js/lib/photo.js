const SEED_PREFIX = 'seed:';
const SEED_DIR = 'assets/seed-avatars/';

export function photoUrl(photoPath, getPublicUrl) {
  if (!photoPath) return null;
  if (photoPath.startsWith(SEED_PREFIX)) return SEED_DIR + photoPath.slice(SEED_PREFIX.length);
  return getPublicUrl(photoPath);
}

export function initials(fullName) {
  const words = String(fullName ?? '').trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map((w) => w[0].toUpperCase()).join('');
}
