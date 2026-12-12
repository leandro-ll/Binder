import { el, icon } from '../ui.js';

export const MAX_ACHIEVEMENT_PHOTOS = 3;
const ACCEPT = 'image/jpeg,image/png,image/webp';

/** New array with `path` appended; an unchanged copy when already full. */
export function addPhotoPath(paths, path) {
  const current = paths ?? [];
  return current.length >= MAX_ACHIEVEMENT_PHOTOS ? [...current] : [...current, path];
}

/** New array without `path`. */
export function removePhotoPath(paths, path) {
  return (paths ?? []).filter((p) => p !== path);
}

/** Copies of the achievements with a guaranteed `photo_paths` array. */
export function normalizeAchievements(achievements) {
  return (achievements ?? []).map((a) => ({ ...a, photo_paths: a.photo_paths ?? [] }));
}

/**
 * Thumbnails with remove buttons plus an "Add picture" button (absent at the limit)
 * for one saved achievement. Callbacks: onAdd(file), onRemove(path).
 */
export function photoControls(achievement, { getMediaUrl, onAdd, onRemove }) {
  const paths = achievement.photo_paths ?? [];
  const errId = `ach_photo_${achievement.achievement_id}`;
  const thumbs = paths.map((path) => {
    const remove = el('button', { class: 'btn btn--icon achievement-edit__remove', attrs: { type: 'button', 'aria-label': `Remove picture from ${achievement.title}` } }, [icon('trash-2')]);
    remove.addEventListener('click', () => onRemove(path));
    return el('div', { class: 'achievement-edit__thumb' }, [
      el('img', { class: 'achievement__thumb', attrs: { src: getMediaUrl(path), alt: `Picture for ${achievement.title}`, loading: 'lazy', width: '64', height: '64' } }),
      remove,
    ]);
  });
  const children = [el('div', { class: 'achievement__thumbs' }, thumbs)];
  if (paths.length < MAX_ACHIEVEMENT_PHOTOS) {
    const input = el('input', { attrs: { type: 'file', accept: ACCEPT, hidden: '', 'aria-describedby': `err-${errId}`, tabindex: '-1' } });
    const add = el('button', { class: 'btn btn--secondary', text: 'Add picture', attrs: { type: 'button' } });
    add.addEventListener('click', () => input.click());
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      input.value = '';
      if (file) onAdd(file);
    });
    children.push(add, input);
  }
  children.push(el('p', { class: 'field__error', attrs: { id: `err-${errId}`, hidden: '' } }));
  return el('div', { class: 'achievement-edit__photos' }, children);
}
