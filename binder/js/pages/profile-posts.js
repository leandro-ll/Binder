// Composer and edit/delete handlers for the signed-in user's own posts.
//
// Contract:
//   mountComposer({ client, user, container, onPosted(post) }) -> form   (used by post.html)
// Used by profile.js:
//   postActions({ client, user, onChanged(post), onRemoved(postId), confirm }) -> { onEdit(post, article), onDelete(post, article) }
import { el, handleError, setBusy } from '../ui.js';
import { validatePostBody, validatePhoto } from '../lib/validation.js';
import { mediaPath } from '../lib/media.js';

const BUCKET = 'media';
const MAX_BODY = 1000;
const MAX_REASON = 120;

/** Row payload for insert/update: trimmed body, missing photo becomes null. */
export function buildPostWrite({ body, photoPath }) {
  return { body: String(body ?? '').trim(), photo_path: photoPath ?? null };
}

/** Convert a raw posts row into the shape the page renders. */
function toPagePost(row, likes = { like_count: 0, liked_by_me: false }) {
  const { edited_at: editedAt, ...rest } = row;
  return { ...rest, edited: editedAt != null, like_count: likes.like_count, liked_by_me: likes.liked_by_me };
}

async function removeFile(client, path) {
  if (!path) return;
  try {
    await client.storage.remove(BUCKET, [path]);
  } catch {
    // Best effort: an orphaned file is harmless and must never block the main action.
  }
}

/** Fallback message plus the server's reason, so a failed post says why (e.g. an expired session or a too-big file). */
export function withReason(fallback, err) {
  const reason = String(err?.message ?? '').trim();
  if (!reason) return fallback;
  return `${fallback}: ${reason.length > MAX_REASON ? `${reason.slice(0, MAX_REASON)}…` : reason}`;
}

function showError(slot, message) {
  slot.textContent = message ?? '';
  slot.hidden = !message;
}

/** Shared form body: textarea with counter, photo input, error slots. */
function buildFields({ initialBody = '', idPrefix }) {
  const textarea = el('textarea', {
    class: 'input post-form__body',
    attrs: { id: `${idPrefix}-body`, rows: '3', maxlength: String(MAX_BODY * 2), 'aria-label': 'Post text', placeholder: 'Share something with your teammates' },
  });
  textarea.value = initialBody;
  const counter = el('span', { class: 'text-muted text-small post-form__count', text: `${initialBody.length}/${MAX_BODY}` });
  textarea.addEventListener('input', () => { counter.textContent = `${textarea.value.length}/${MAX_BODY}`; });
  const bodyError = el('p', { class: 'field__error', attrs: { hidden: '', role: 'alert' } });
  const photoInput = el('input', { class: 'post-form__photo', attrs: { type: 'file', accept: 'image/jpeg,image/png,image/webp', 'aria-label': 'Add a photo' } });
  const photoError = el('p', { class: 'field__error', attrs: { hidden: '', role: 'alert' } });
  const { preview, show: showPreview, clear: clearPreview } = buildPreview();
  const clearPhoto = () => { photoInput.value = ''; clearPreview(); };
  preview.querySelector('button').addEventListener('click', () => { clearPhoto(); photoInput.focus(); });
  photoInput.addEventListener('change', () => {
    showError(photoError, null);
    clearPreview();
    const file = photoInput.files?.[0];
    if (!file) return;
    const problem = validatePhoto(file);
    if (problem) {
      photoInput.value = '';
      showError(photoError, problem);
      return;
    }
    showPreview(file);
  });
  return { textarea, counter, bodyError, photoInput, photoError, preview, clearPhoto };
}

/** Thumbnail of the chosen photo with a remove button; frees the object URL whenever it changes. */
function buildPreview() {
  const img = el('img', { class: 'post-form__preview-img', attrs: { alt: 'Preview of the photo you chose' } });
  const remove = el('button', { class: 'post-form__preview-remove', text: '×', attrs: { type: 'button', 'aria-label': 'Remove the chosen photo' } });
  const preview = el('div', { class: 'post-form__preview', attrs: { hidden: '' } }, [img, remove]);
  let url = null;
  const clear = () => {
    if (url) URL.revokeObjectURL(url);
    url = null;
    img.removeAttribute('src');
    preview.hidden = true;
  };
  const show = (file) => {
    clear();
    url = URL.createObjectURL(file);
    img.setAttribute('src', url);
    preview.hidden = false;
  };
  return { preview, show, clear };
}

/** Upload (if a file is chosen) then run `write(photoPath)`; cleans up the upload when the write fails. */
async function uploadThenWrite({ client, user, file, write }) {
  let uploaded = null;
  if (file) {
    const path = mediaPath(user.id, 'posts', file);
    const { error } = await client.storage.upload(BUCKET, path, file);
    if (error) throw error;
    uploaded = path;
  }
  try {
    return await write(uploaded);
  } catch (err) {
    await removeFile(client, uploaded);
    throw err;
  }
}

export function mountComposer({ client, user, container, onPosted, onError = handleError }) {
  const f = buildFields({ idPrefix: 'composer' });
  const submit = el('button', { class: 'btn btn--primary', text: 'Post', attrs: { type: 'submit' } });
  const form = el('form', { class: 'post-form post-composer', attrs: { novalidate: '' } }, [
    f.textarea,
    el('div', { class: 'post-form__row' }, [f.counter]),
    f.bodyError,
    f.photoInput,
    f.preview,
    f.photoError,
    submit,
  ]);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const problem = validatePostBody(f.textarea.value);
    showError(f.bodyError, problem);
    if (problem) return;
    const file = f.photoInput.files?.[0] ?? null;
    setBusy(submit, true, 'Posting...');
    try {
      const row = await uploadThenWrite({
        client, user, file,
        write: async (photoPath) => {
          const { data, error } = await client.posts.create(buildPostWrite({ body: f.textarea.value, photoPath }));
          if (error) throw error;
          return data;
        },
      });
      f.textarea.value = '';
      f.counter.textContent = `0/${MAX_BODY}`;
      f.clearPhoto();
      showError(f.photoError, null);
      onPosted(toPagePost(row));
    } catch (err) {
      onError(err, withReason('Could not publish your post', err));
    } finally {
      setBusy(submit, false);
    }
  });

  container.append(form);
  return form;
}

export function postActions({ client, user, onChanged, onRemoved, confirm = (msg) => globalThis.confirm(msg), onError = handleError }) {
  function onEdit(post, article) {
    if (article.querySelector('.post-form')) return;
    const f = buildFields({ initialBody: post.body, idPrefix: `edit-${post.post_id}` });
    let removePhoto = false;
    const removeBtn = post.photo_path
      ? el('button', { class: 'btn btn--secondary', text: 'Remove photo', attrs: { type: 'button' } })
      : null;
    removeBtn?.addEventListener('click', () => {
      removePhoto = !removePhoto;
      removeBtn.textContent = removePhoto ? 'Keep photo' : 'Remove photo';
    });
    const save = el('button', { class: 'btn btn--primary', text: 'Save', attrs: { type: 'submit' } });
    const cancel = el('button', { class: 'btn btn--secondary', text: 'Cancel', attrs: { type: 'button' } });
    const form = el('form', { class: 'post-form post-form--edit', attrs: { novalidate: '' } }, [
      f.textarea, f.counter, f.bodyError, removeBtn, f.photoInput, f.preview, f.photoError,
      el('div', { class: 'post-form__row' }, [save, cancel]),
    ]);
    const hidden = [...article.children];
    for (const child of hidden) child.hidden = true;
    const restore = () => { f.clearPhoto(); form.remove(); for (const child of hidden) child.hidden = false; };
    cancel.addEventListener('click', () => { restore(); article.querySelector('.post__edit')?.focus(); });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const problem = validatePostBody(f.textarea.value);
      showError(f.bodyError, problem);
      if (problem) return;
      const file = f.photoInput.files?.[0] ?? null;
      setBusy(save, true, 'Saving...');
      try {
        const row = await uploadThenWrite({
          client, user, file,
          write: async (newPath) => {
            const photoPath = newPath ?? (removePhoto ? null : post.photo_path);
            const { data, error } = await client.posts.update(
              post.post_id,
              buildPostWrite({ body: f.textarea.value, photoPath }),
            );
            if (error) throw error;
            return data;
          },
        });
        if (post.photo_path && row.photo_path !== post.photo_path) await removeFile(client, post.photo_path);
        onChanged(toPagePost(row, post));
      } catch (err) {
        onError(err, withReason('Could not save your changes', err));
        setBusy(save, false);
      }
    });

    article.appendChild(form);
    f.textarea.focus();
  }

  async function onDelete(post) {
    if (!confirm('Delete this post?')) return;
    try {
      const { error } = await client.posts.remove(post.post_id);
      if (error) throw error;
    } catch (err) {
      onError(err, withReason('Could not delete your post', err));
      return;
    }
    await removeFile(client, post.photo_path);
    onRemoved(post.post_id);
  }

  return { onEdit, onDelete };
}
