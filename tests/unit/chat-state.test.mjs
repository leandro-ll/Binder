import test from 'node:test';
import assert from 'node:assert/strict';
import { isNearBottom, mergeMessages, seenMessageId } from '../../binder/js/lib/chat-state.js';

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

const own = (id) => ({ message_id: id, sender_id: 'me' });
const theirs = (id) => ({ message_id: id, sender_id: 'you' });

test('seenMessageId returns my latest message once the other person has read it', () => {
  assert.equal(seenMessageId([own(1), theirs(2)], 'me', 2), 1);
});
test('seenMessageId is null when the marker is behind my message', () => {
  assert.equal(seenMessageId([own(1), theirs(2)], 'me', 0), null);
});
test('seenMessageId is null when my newest message is unread', () => {
  assert.equal(seenMessageId([own(1), own(3)], 'me', 2), null);
});
test('seenMessageId is null for no messages or no marker', () => {
  assert.equal(seenMessageId([], 'me', 5), null);
  assert.equal(seenMessageId([own(1), theirs(2)], 'me', null), null);
});
