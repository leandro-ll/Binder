import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

let card;
before(async () => {
  const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
  globalThis.window = window;
  globalThis.document = document;
  card = await import('../../binder/js/card.js');
});

const candidate = (over = {}) => ({
  user_id: 'u1',
  full_name: 'Nadia Putri',
  bio: 'Hello there',
  photo_path: null,
  batch_year: 2027,
  availability: 'high',
  commitment: 'to_win',
  campus: { campus_id: 1, name: 'Kemanggisan' },
  major: { major_id: 1, name: 'Computer Science' },
  skills: [{ skill_id: 1, name: 'React', category: 'tech' }],
  competitions: [{ competition_id: 1, name: 'Gemastik' }],
  achievements: [{ achievement_id: 1, title: 'Hackathon', year: 2025, result: 'Winner' }],
  shared_competitions: [],
  ...over,
});

test('renderProfileSheet renders hostile bio as text', () => {
  const bio = '<img src=x onerror=alert(1)>';
  const node = card.renderProfileSheet(candidate({ bio }));
  assert.equal(node.querySelector('img[src="x"]'), null);
  assert.ok(node.textContent.includes(bio));
});

test('renderProfileSheet shows "Nothing here yet" for empty skills', () => {
  const node = card.renderProfileSheet(candidate({ skills: [] }));
  const section = node.querySelector('[data-section="skills"]');
  assert.ok(section.textContent.includes('Nothing here yet'));
  assert.equal(section.querySelectorAll('.chip').length, 0);
});

test('renderProfileSheet labels the batch B27', () => {
  const node = card.renderProfileSheet(candidate({ batch_year: 2027 }));
  assert.ok(node.textContent.includes('B27'));
});

test('renderProfileSheet renders badges, competitions and achievements', () => {
  const node = card.renderProfileSheet(candidate());
  assert.ok(node.textContent.includes('High availability'));
  assert.ok(node.textContent.includes('To win'));
  assert.ok(node.textContent.includes('Gemastik'));
  assert.ok(node.textContent.includes('Hackathon'));
  assert.ok(node.textContent.includes('2025'));
});

test('renderCard renders hostile name as text', () => {
  const full_name = '<img src=x onerror=alert(1)>';
  const node = card.renderCard(candidate({ full_name }));
  assert.equal(node.querySelector('img[src="x"]'), null);
  assert.equal(node.querySelector('.swipe-card__name span').textContent, full_name);
});

test('renderCard shows shared pill only when shared_competitions non-empty', () => {
  assert.equal(card.renderCard(candidate()).querySelector('.card-pill'), null);
  const node = card.renderCard(candidate({ shared_competitions: [{ competition_id: 1, name: 'Gemastik' }, { competition_id: 2, name: 'Other' }] }));
  assert.equal(node.querySelector('.card-pill').textContent, 'Shared: Gemastik');
});

test('renderCard renders at most 2 skill badges', () => {
  const skills = [1, 2, 3, 4].map((n) => ({ skill_id: n, name: `S${n}`, category: 'tech' }));
  const node = card.renderCard(candidate({ skills }));
  assert.equal(node.querySelectorAll('.badge--skill').length, 2);
});

test('renderCard shows B27 and meta line', () => {
  const node = card.renderCard(candidate());
  assert.equal(node.querySelector('.swipe-card__name em').textContent, 'B27');
  assert.equal(node.querySelector('.swipe-card__meta').textContent, 'Computer Science · Kemanggisan');
});

test('renderCard puts the shared pill text in an ellipsizing element with the full name in title', () => {
  const name = 'A very long competition name '.repeat(5).trim();
  const pill = card.renderCard(candidate({ shared_competitions: [{ competition_id: 1, name }] })).querySelector('.card-pill');
  assert.equal(pill.querySelector('.card-pill__text').textContent, `Shared: ${name}`);
  assert.equal(pill.getAttribute('title'), `Shared: ${name}`);
});

test('renderCard photo reserves its size and lazy-loads only when asked', () => {
  const withPhoto = candidate({ photo_path: 'seed:avatar-02.svg' });
  const top = card.renderCard(withPhoto).querySelector('img');
  const peek = card.renderCard(withPhoto, { lazy: true }).querySelector('img');
  assert.equal(top.getAttribute('width'), '600');
  assert.equal(top.getAttribute('height'), '800');
  assert.equal(top.hasAttribute('loading'), false);
  assert.equal(peek.getAttribute('loading'), 'lazy');
});

test('renderProfileSheet links to the full profile for someone else', () => {
  const node = card.renderProfileSheet(candidate({ user_id: 'abc' }));
  const link = [...node.querySelectorAll('a.btn')].find((a) => a.textContent === 'View full profile');
  assert.equal(link.getAttribute('href'), 'profile.html?user=abc');
});

test('renderProfileSheet has no full-profile link for the own sheet', () => {
  const node = card.renderProfileSheet(candidate(), { own: true });
  assert.equal(node.textContent.includes('View full profile'), false);
});
