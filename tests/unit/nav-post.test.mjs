import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';

const PAGES = ['index.html', 'matches.html', 'chats.html', 'competitions.html', 'profile.html', 'post.html'];
const load = (page) => parseHTML(readFileSync(new URL(`../../binder/${page}`, import.meta.url), 'utf8')).document;

for (const page of PAGES) {
  test(`${page}: nav bar has a raised Post button between Matches and Chats`, () => {
    const tabs = [...load(page).querySelectorAll('nav.tabbar > a')];
    const hrefs = tabs.map((a) => a.getAttribute('href'));
    assert.deepEqual(hrefs, ['index.html', 'matches.html', 'post.html', 'chats.html', 'profile.html']);
    const post = tabs[2];
    assert.ok(post.classList.contains('tab--post'));
    assert.equal(post.getAttribute('aria-label'), 'New post');
    assert.ok(post.querySelector('.tab__fab use[href="assets/icons.svg#plus"]'));
  });
}

test('post.html marks the Post button as the current page and loads its own script', () => {
  const doc = load('post.html');
  const post = doc.querySelector('nav.tabbar > a.tab--post');
  assert.equal(post.getAttribute('aria-current'), 'page');
  assert.ok(post.classList.contains('is-active'));
  assert.ok(doc.querySelector('script[type=module][src="js/pages/post.js"]'));
  assert.ok(doc.querySelector('script[type=module][src="js/pages/unread-badge-entry.js"]'));
});

test('other pages do not mark the Post button as current', () => {
  for (const page of PAGES.filter((p) => p !== 'post.html')) {
    assert.equal(load(page).querySelector('a.tab--post').getAttribute('aria-current'), null, page);
  }
});
