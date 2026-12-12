import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

let mod;
before(async () => {
  const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
  globalThis.window = window;
  globalThis.document = document;
  mod = await import('../../binder/js/pages/profile-posts.js');
});

const USER = { id: 'u1' };
const ROW = { post_id: 7, user_id: 'u1', body: 'hello', photo_path: null, created_at: '2026-01-01T00:00:00Z', edited_at: null };

function fakeClient({ uploadError = null, writeError = null, row = ROW } = {}) {
  const calls = [];
  const result = () => ({ select: () => ({ single: async () => (writeError ? { data: null, error: writeError } : { data: row, error: null }) }) });
  return {
    calls,
    storage: { from: (b) => ({
      upload: async (path, file) => { calls.push(['upload', b, path]); return { error: uploadError }; },
      remove: async (paths) => { calls.push(['remove', b, paths]); return { error: null }; },
    }) },
    from: (t) => ({
      insert: (payload) => { calls.push(['insert', t, payload]); return result(); },
      update: (payload) => ({ eq: (c, v) => { calls.push(['update', t, payload, c, v]); return result(); } }),
      delete: () => ({ eq: async (c, v) => { calls.push(['delete', t, c, v]); return { error: writeError }; } }),
    }),
  };
}

function setup(client, extra = {}) {
  document.body.replaceChildren();
  const host = document.createElement('div');
  document.body.appendChild(host);
  const posted = [];
  const errors = [];
  mod.mountComposer({ supabase: client, user: USER, container: host, onPosted: (p) => posted.push(p), onError: (e) => errors.push(e), ...extra });
  const form = host.querySelector('form');
  return { form, posted, errors, ta: form.querySelector('textarea'), file: form.querySelector('input[type=file]') };
}

const submit = async (form) => {
  form.dispatchEvent(new window.Event('submit', { cancelable: true }));
  await new Promise((r) => setTimeout(r, 0));
};
const withFile = (input, file) => Object.defineProperty(input, 'files', { value: [file], configurable: true });

test('buildPostWrite trims the body and nulls a missing photo', () => {
  assert.deepEqual(mod.buildPostWrite({ body: '  hi  ' }), { body: 'hi', photo_path: null });
  assert.deepEqual(mod.buildPostWrite({ body: 'x', photoPath: 'u1/posts/a.png' }), { body: 'x', photo_path: 'u1/posts/a.png' });
});

test('composer blocks a blank body and shows the message without inserting', async () => {
  const c = fakeClient();
  const t = setup(c);
  t.ta.value = '   ';
  await submit(t.form);
  assert.match(t.form.textContent, /Write something first/);
  assert.equal(c.calls.length, 0);
});

test('composer keeps the text and reports an error when the upload fails', async () => {
  const c = fakeClient({ uploadError: new Error('boom') });
  const t = setup(c);
  t.ta.value = 'my post';
  withFile(t.file, { type: 'image/png', size: 10 });
  await submit(t.form);
  assert.equal(t.errors.length, 1);
  assert.equal(t.ta.value, 'my post');
  assert.equal(c.calls.some((x) => x[0] === 'insert'), false);
  assert.equal(t.posted.length, 0);
});

test('composer inserts, calls onPosted with the page shape and clears the form', async () => {
  const c = fakeClient();
  const t = setup(c);
  t.ta.value = ' hello ';
  await submit(t.form);
  assert.deepEqual(c.calls[0], ['insert', 'posts', { user_id: 'u1', body: 'hello', photo_path: null }]);
  assert.equal(t.posted.length, 1);
  assert.equal(t.posted[0].edited, false);
  assert.equal(t.posted[0].like_count, 0);
  assert.equal(t.posted[0].liked_by_me, false);
  assert.equal('edited_at' in t.posted[0], false);
  assert.equal(t.ta.value, '');
});

test('composer removes the uploaded file when the insert fails', async () => {
  const c = fakeClient({ writeError: new Error('rls') });
  const t = setup(c);
  t.ta.value = 'x';
  withFile(t.file, { type: 'image/png', size: 10 });
  await submit(t.form);
  const up = c.calls.find((x) => x[0] === 'upload');
  const rm = c.calls.find((x) => x[0] === 'remove');
  assert.match(up[2], /^u1\/posts\/.+\.png$/);
  assert.deepEqual(rm[2], [up[2]]);
  assert.equal(t.errors.length, 1);
  assert.equal(t.ta.value, 'x');
});

test('composer in demo mode refuses photos with a message', () => {
  const t = setup(fakeClient(), { isMock: true });
  withFile(t.file, { type: 'image/png', size: 10 });
  t.file.dispatchEvent(new window.Event('change'));
  assert.match(t.form.textContent, /Photos need a real Supabase project/);
});

function stubObjectUrls() {
  const made = [];
  const revoked = [];
  const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
  URL.createObjectURL = (file) => { const url = `blob:test/${made.length}`; made.push([url, file]); return url; };
  URL.revokeObjectURL = (url) => { revoked.push(url); };
  const restore = () => { URL.createObjectURL = original.create; URL.revokeObjectURL = original.revoke; };
  return { made, revoked, restore };
}

const choose = (input, file) => { withFile(input, file); input.dispatchEvent(new window.Event('change')); };

test('composer shows a preview of the chosen photo', (t) => {
  const urls = stubObjectUrls();
  t.after(urls.restore);
  const s = setup(fakeClient());
  const preview = s.form.querySelector('.post-form__preview');
  assert.equal(preview.hidden, true);
  choose(s.file, { type: 'image/png', size: 10 });
  assert.equal(preview.hidden, false);
  assert.equal(preview.querySelector('img').getAttribute('src'), 'blob:test/0');
});

test('choosing another photo swaps the preview and frees the old one', (t) => {
  const urls = stubObjectUrls();
  t.after(urls.restore);
  const s = setup(fakeClient());
  choose(s.file, { type: 'image/png', size: 10 });
  choose(s.file, { type: 'image/jpeg', size: 10 });
  assert.equal(s.form.querySelector('.post-form__preview img').getAttribute('src'), 'blob:test/1');
  assert.deepEqual(urls.revoked, ['blob:test/0']);
});

test('the preview remove button clears the photo', (t) => {
  const urls = stubObjectUrls();
  t.after(urls.restore);
  const s = setup(fakeClient());
  choose(s.file, { type: 'image/png', size: 10 });
  const preview = s.form.querySelector('.post-form__preview');
  preview.querySelector('button').dispatchEvent(new window.Event('click'));
  assert.equal(preview.hidden, true);
  assert.equal(s.file.value, '');
  assert.deepEqual(urls.revoked, ['blob:test/0']);
});

test('a rejected photo gets no preview', (t) => {
  const urls = stubObjectUrls();
  t.after(urls.restore);
  const s = setup(fakeClient());
  choose(s.file, { type: 'image/gif', size: 10 });
  assert.equal(s.form.querySelector('.post-form__preview').hidden, true);
  assert.equal(urls.made.length, 0);
});

test('posting hides the preview', async (t) => {
  const urls = stubObjectUrls();
  t.after(urls.restore);
  const s = setup(fakeClient());
  s.ta.value = 'with photo';
  choose(s.file, { type: 'image/png', size: 10 });
  await submit(s.form);
  assert.equal(s.posted.length, 1);
  assert.equal(s.form.querySelector('.post-form__preview').hidden, true);
  assert.deepEqual(urls.revoked, ['blob:test/0']);
});

function article(post) {
  const a = document.createElement('article');
  a.setAttribute('data-post-id', String(post.post_id));
  a.innerHTML = '<p class="post__body">old</p>';
  document.body.appendChild(a);
  return a;
}

test('edit updates the row, keeps likes, marks edited and drops the old file', async () => {
  const c = fakeClient({ row: { ...ROW, body: 'new', photo_path: null, edited_at: '2026-01-02T00:00:00Z' } });
  const changed = [];
  const post = { post_id: 7, body: 'old', photo_path: 'u1/posts/old.png', like_count: 3, liked_by_me: true };
  const a = article(post);
  const act = mod.postActions({ supabase: c, user: USER, onChanged: (p) => changed.push(p), onRemoved() {} });
  act.onEdit(post, a);
  const form = a.querySelector('form');
  form.querySelector('textarea').value = 'new';
  [...form.querySelectorAll('button')].find((b) => b.textContent === 'Remove photo').click();
  await submit(form);
  assert.deepEqual(c.calls[0], ['update', 'posts', { body: 'new', photo_path: null }, 'post_id', 7]);
  assert.deepEqual(c.calls[1], ['remove', 'media', ['u1/posts/old.png']]);
  assert.equal(changed[0].edited, true);
  assert.equal(changed[0].like_count, 3);
  assert.equal(changed[0].liked_by_me, true);
});

test('edit cancel restores the original content', () => {
  const post = { post_id: 7, body: 'old', photo_path: null };
  const a = article(post);
  const act = mod.postActions({ supabase: fakeClient(), user: USER, onChanged() {}, onRemoved() {} });
  act.onEdit(post, a);
  assert.equal(a.querySelector('.post__body').hidden, true);
  [...a.querySelectorAll('button')].find((b) => b.textContent === 'Cancel').click();
  assert.equal(a.querySelector('form'), null);
  assert.equal(a.querySelector('.post__body').hidden, false);
});

test('delete asks for confirmation, then removes row and file', async () => {
  const c = fakeClient();
  const removed = [];
  const post = { post_id: 7, photo_path: 'u1/posts/old.png' };
  const act = mod.postActions({ supabase: c, user: USER, onChanged() {}, onRemoved: (id) => removed.push(id), confirm: () => true });
  await act.onDelete(post, article(post));
  assert.deepEqual(c.calls[0], ['delete', 'posts', 'post_id', 7]);
  assert.equal(c.calls[1][0], 'remove');
  assert.deepEqual(removed, [7]);
});

test('delete does nothing when the user declines', async () => {
  const c = fakeClient();
  const removed = [];
  const act = mod.postActions({ supabase: c, user: USER, onChanged() {}, onRemoved: (id) => removed.push(id), confirm: () => false });
  await act.onDelete({ post_id: 7 }, null);
  assert.equal(c.calls.length, 0);
  assert.deepEqual(removed, []);
});

test('delete failure reports an error and keeps the post', async () => {
  const c = fakeClient({ writeError: new Error('x') });
  const errors = [];
  const removed = [];
  const act = mod.postActions({ supabase: c, user: USER, onChanged() {}, onRemoved: (id) => removed.push(id), confirm: () => true, onError: (e) => errors.push(e) });
  await act.onDelete({ post_id: 7, photo_path: 'u1/posts/a.png' }, null);
  assert.equal(errors.length, 1);
  assert.deepEqual(removed, []);
  assert.equal(c.calls.some((x) => x[0] === 'remove'), false);
});

test('edit cancel returns focus to the post Edit button', () => {
  const post = { post_id: 7, body: 'old', photo_path: null };
  const a = article(post);
  const editBtn = document.createElement('button');
  editBtn.className = 'post__edit';
  a.appendChild(editBtn);
  let focused = 0;
  editBtn.focus = () => { focused += 1; };
  const act = mod.postActions({ supabase: fakeClient(), user: USER, onChanged() {}, onRemoved() {} });
  act.onEdit(post, a);
  [...a.querySelectorAll('button')].find((b) => b.textContent === 'Cancel').click();
  assert.equal(focused, 1);
});

test('withReason adds the server reason to the fallback message', () => {
  assert.equal(mod.withReason('Could not publish your post', { message: 'The object exceeded the maximum allowed size' }),
    'Could not publish your post: The object exceeded the maximum allowed size');
  assert.equal(mod.withReason('Could not publish your post', null), 'Could not publish your post');
  assert.equal(mod.withReason('Could not publish your post', { message: '  ' }), 'Could not publish your post');
  const long = mod.withReason('X', { message: 'a'.repeat(300) });
  assert.ok(long.length <= 3 + 120 + 1, `too long: ${long.length}`);
});
