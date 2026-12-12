import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';

const PAGES = ['index.html', 'matches.html', 'chats.html', 'competitions.html', 'profile.html'];

for (const page of PAGES) {
  test(`${page}: nav bar has a raised Post button between Matches and Chats`, () => {
    const html = readFileSync(new URL(`../../binder/${page}`, import.meta.url), 'utf8');
    const { document } = parseHTML(html);
    const tabs = [...document.querySelectorAll('nav.tabbar > a')];
    const hrefs = tabs.map((a) => a.getAttribute('href'));
    assert.deepEqual(hrefs, ['index.html', 'matches.html', 'profile.html#compose', 'chats.html', 'profile.html']);
    const post = tabs[2];
    assert.ok(post.classList.contains('tab--post'));
    assert.equal(post.getAttribute('aria-label'), 'New post');
    assert.ok(post.querySelector('.tab__fab use[href="assets/icons.svg#plus"]'));
  });
}
