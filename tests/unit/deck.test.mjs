import test from 'node:test';
import assert from 'node:assert/strict';
import { REFILL_AT, createDeck } from '../../binder/js/lib/deck.js';

const mk = (n) => Array.from({ length: n }, (_, i) => ({ user_id: 'u' + (i + 1) }));

test('current/advance', () => {
  const d = createDeck(mk(2));
  assert.equal(REFILL_AT, 3);
  assert.equal(d.current().user_id, 'u1');
  assert.equal(d.advance().user_id, 'u2');
  assert.equal(d.advance(), null);
  assert.equal(d.isEmpty(), true);
  assert.equal(d.current(), null);
});
test('restore puts candidate back at front', () => {
  const d = createDeck(mk(2));
  const first = d.current();
  d.advance();
  d.restore(first);
  assert.equal(d.current().user_id, 'u1');
});
test('needsRefill true when 3 remain', () => {
  assert.equal(createDeck(mk(3)).needsRefill(), true);
  assert.equal(createDeck(mk(4)).needsRefill(), false);
});
test('add dedupes by user_id', () => {
  const d = createDeck(mk(2));
  d.advance();
  d.add([{ user_id: 'u1' }, { user_id: 'u2' }, { user_id: 'u9' }]);
  assert.equal(d.current().user_id, 'u2');
  d.advance();
  assert.equal(d.current().user_id, 'u9');
  assert.equal(d.advance(), null);
});
test('deck lock ignores actions while busy', () => {
  const d = createDeck([]);
  assert.equal(d.lock(), true);
  assert.equal(d.lock(), false);
  d.unlock();
  assert.equal(d.lock(), true);
});
