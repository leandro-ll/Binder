import test from 'node:test';
import assert from 'node:assert/strict';
import { isNearBottom, mergeMessages } from '../../binder/js/lib/chat-state.js';

const m = (id, iso) => ({ message_id: id, sender_id: 'a', body: 'x', sent_at: iso });

test('isNearBottom within threshold', () => {
  assert.equal(isNearBottom({ scrollTop: 520, clientHeight: 400, scrollHeight: 1000 }), true);
  assert.equal(isNearBottom({ scrollTop: 100, clientHeight: 400, scrollHeight: 1000 }), false);
});
test('mergeMessages skips duplicate ids', () => {
  const a = [m(1, '2027-01-01T10:00:00Z')];
  const r = mergeMessages(a, [m(1, '2027-01-01T10:00:00Z')]);
  assert.equal(r.added.length, 0);
  assert.equal(r.merged, a);
});
test('mergeMessages appends newer messages in order', () => {
  const r = mergeMessages([m(1, '2027-01-01T10:00:00Z')], [m(3, '2027-01-01T10:02:00Z'), m(2, '2027-01-01T10:01:00Z')]);
  assert.deepEqual(r.merged.map((x) => x.message_id), [1, 2, 3]);
  assert.equal(r.appendOnly, true);
});
test('mergeMessages flags out-of-order inserts', () => {
  const r = mergeMessages([m(2, '2027-01-01T10:05:00Z')], [m(1, '2027-01-01T10:01:00Z')]);
  assert.deepEqual(r.merged.map((x) => x.message_id), [1, 2]);
  assert.equal(r.appendOnly, false);
});
