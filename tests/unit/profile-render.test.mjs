import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

let r;
before(async () => {
  const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
  globalThis.window = window;
  globalThis.document = document;
  r = await import('../../binder/js/profile-render.js');
});

const profile = (over = {}) => ({
  user_id: 'u1', full_name: 'Sinta Wulandari', bio: 'hi', photo_path: null, batch_year: 2027,
  availability: 'high', commitment: 'to_win', campus: { campus_id: 1, name: 'Kemanggisan' },
  major: { major_id: 1, name: 'Computer Science' }, skills: [], competitions: [], achievements: [],
  shared_competitions: [], is_me: false, match_id: null, ...over,
});
const post = (over = {}) => ({
  post_id: 5, user_id: 'u1', body: 'hello', photo_path: null, created_at: new Date(2027, 2, 20, 9, 5).toISOString(),
  edited: false, like_count: 3, liked_by_me: false, ...over,
});
const base = { getPublicUrl: () => null, getMediaUrl: (p) => `https://cdn/${p}`, onLike() {} };

test('applyLike toggles and adjusts count without mutating', () => {
  const p = post({ like_count: 3, liked_by_me: false });
  const liked = r.applyLike(p, true);
  assert.equal(liked.like_count, 4);
  assert.equal(liked.liked_by_me, true);
  assert.equal(p.like_count, 3);
  assert.equal(r.applyLike(post({ like_count: 3, liked_by_me: true }), false).like_count, 2);
  assert.equal(r.applyLike({ like_count: 0, liked_by_me: true }, false).like_count, 0);
});

test('header for own profile has edit and settings buttons that fire callbacks', () => {
  const calls = [];
  const h = r.renderProfileHeader(profile({ is_me: true }), { ...base, onEdit: () => calls.push('edit'), onSettings: () => calls.push('settings') });
  const edit = h.querySelector('button.profile-head__edit');
  assert.equal(edit.textContent, 'Edit profile');
  assert.equal(h.querySelector('button.profile-head__settings').getAttribute('aria-label'), 'Settings');
  edit.click();
  h.querySelector('button.profile-head__settings').click();
  assert.deepEqual(calls, ['edit', 'settings']);
  assert.equal(h.querySelector('a.btn'), null);
});

test('header for a matched user links to the chat', () => {
  const h = r.renderProfileHeader(profile({ match_id: 7 }), base);
  const a = h.querySelector('a.btn');
  assert.equal(a.textContent, 'Message');
  assert.equal(a.getAttribute('href'), 'chat.html?match=7');
  assert.equal(h.querySelector('.profile-head__edit'), null);
});

test('header for another user has no action and shows the meta line', () => {
  const h = r.renderProfileHeader(profile(), base);
  assert.equal(h.querySelector('a.btn'), null);
  assert.equal(h.querySelector('button'), null);
  assert.match(h.textContent, /Sinta Wulandari/);
  assert.match(h.textContent, /Kemanggisan · Computer Science · B27/);
});

test('achievements render at most 3 lazy thumbnails inside labelled buttons', () => {
  const opened = [];
  const list = r.renderAchievements([
    { achievement_id: 1, title: 'Hackathon', year: 2026, result: 'Winner', photo_paths: ['a', 'b', 'c', 'd'] },
    { achievement_id: 2, title: 'Plain', year: 2025, result: null, photo_paths: [] },
  ], { getMediaUrl: base.getMediaUrl, onOpenImage: (src) => opened.push(src) });
  const imgs = list.querySelectorAll('img.achievement__thumb');
  assert.equal(imgs.length, 3);
  assert.equal(imgs[0].getAttribute('loading'), 'lazy');
  assert.equal(imgs[0].getAttribute('alt'), '');
  assert.equal(imgs[0].getAttribute('src'), 'https://cdn/a');
  const btn = imgs[0].parentNode;
  assert.equal(btn.tagName, 'BUTTON');
  assert.equal(btn.getAttribute('aria-label'), 'View picture 1 of Hackathon');
  btn.click();
  assert.deepEqual(opened, ['https://cdn/a']);
  assert.match(list.textContent, /2026 · Winner/);
  assert.equal(list.querySelectorAll('li')[1].querySelector('img'), null);
});

test('post renders body as text', () => {
  const a = r.renderPost(post({ body: '<b>x</b>' }), { ...base, own: false });
  assert.equal(a.getAttribute('data-post-id'), '5');
  assert.equal(a.querySelector('b'), null);
  assert.match(a.textContent, /<b>x<\/b>/);
});

test('post edit/delete only for own posts', () => {
  const other = r.renderPost(post(), { ...base, own: false });
  assert.equal(other.querySelector('.post__edit'), null);
  assert.equal(other.querySelector('.post__delete'), null);
  const calls = [];
  const mine = r.renderPost(post(), { ...base, own: true, onEdit: (p, el) => calls.push(['e', p.post_id, el]), onDelete: (p, el) => calls.push(['d', p.post_id, el]) });
  mine.querySelector('.post__edit').click();
  mine.querySelector('.post__delete').click();
  assert.deepEqual(calls, [['e', 5, mine], ['d', 5, mine]]);
});

test('edited marker only when edited', () => {
  assert.equal(r.renderPost(post(), { ...base, own: false }).querySelector('.post__edited'), null);
  assert.equal(r.renderPost(post({ edited: true }), { ...base, own: false }).querySelector('.post__edited').textContent, 'edited');
});

test('like button reflects state and calls onLike', () => {
  const liked = [];
  const a = r.renderPost(post({ liked_by_me: true, like_count: 4 }), { ...base, own: false, onLike: (p) => liked.push(p.post_id) });
  const btn = a.querySelector('button.post__like');
  assert.equal(btn.getAttribute('aria-pressed'), 'true');
  assert.match(btn.textContent, /4/);
  btn.click();
  assert.deepEqual(liked, [5]);
  assert.equal(r.renderPost(post(), { ...base, own: false }).querySelector('.post__like').getAttribute('aria-pressed'), 'false');
});

test('post photo is optional and opens through onOpenImage', () => {
  assert.equal(r.renderPost(post(), { ...base, own: false }).querySelector('img.post__photo'), null);
  const opened = [];
  const a = r.renderPost(post({ photo_path: 'p/1.jpg' }), { ...base, own: false, onOpenImage: (src, img) => opened.push([src, img.tagName]) });
  const img = a.querySelector('img.post__photo');
  assert.equal(img.getAttribute('src'), 'https://cdn/p/1.jpg');
  img.click();
  assert.deepEqual(opened, [['https://cdn/p/1.jpg', 'IMG']]);
});

test('markLikeBusy flags the like button aria-busy/aria-disabled without disabling it', () => {
  const node = r.renderPost(post(), base);
  const btn = node.querySelector('.post__like');
  r.markLikeBusy(node, true);
  assert.equal(btn.getAttribute('aria-disabled'), 'true');
  assert.equal(btn.getAttribute('aria-busy'), 'true');
  assert.equal(btn.disabled, false);
  r.markLikeBusy(node, false);
  assert.equal(btn.hasAttribute('aria-disabled'), false);
  assert.equal(btn.hasAttribute('aria-busy'), false);
  assert.doesNotThrow(() => r.markLikeBusy(null, true));
});
