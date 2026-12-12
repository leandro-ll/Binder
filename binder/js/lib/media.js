const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Storage path `<uid>/<kind>/<rand>.<ext>`. Callers validate the file type first. */
export function mediaPath(userId, kind, file, rand = () => crypto.randomUUID()) {
  const ext = EXTENSIONS[file?.type];
  if (!ext) throw new Error(`Unsupported image type: ${file?.type}`);
  return `${userId}/${kind}/${rand()}.${ext}`;
}
