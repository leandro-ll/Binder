import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { sql, withTx, asUser, asAdmin, createUser } from './helpers.mjs';

after(() => sql.end());

/** Two matched users (a < b as the schema requires) plus an outsider c. */
async function setup(tx) {
  const ids = [await createUser(tx), await createUser(tx), await createUser(tx)];
  const [a, b] = ids.slice(0, 2).sort();
  const [c] = ids.filter((id) => id !== a && id !== b);
  const [{ match_id: matchId }] = await tx`
    insert into public.matches (user1_id, user2_id) values (${a}, ${b}) returning match_id`;
  return { a, b, c, matchId };
}

async function say(tx, matchId, sender, body) {
  const [{ message_id: id }] = await tx`
    insert into public.messages (match_id, sender_id, body) values (${matchId}, ${sender}, ${body})
    returning message_id`;
  return id;
}

async function markRead(tx, user, matchId) {
  await asUser(tx, user);
  const [{ r }] = await tx`select public.mark_read(${matchId}) as r`;
  await asAdmin(tx);
  return r;
}

async function unreadFlag(tx, user) {
  await asUser(tx, user);
  const [{ m }] = await tx`select public.get_my_matches() as m`;
  await asAdmin(tx);
  return m.unread;
}

async function hasUnread(tx, user) {
  await asUser(tx, user);
  const [{ h }] = await tx`select public.has_unread() as h`;
  await asAdmin(tx);
  return h;
}

test('mark_read moves my marker to the newest message', () => withTx(async (tx) => {
  const { a, b, matchId } = await setup(tx);
  await say(tx, matchId, b, 'one');
  const last = await say(tx, matchId, b, 'two');
  const result = await markRead(tx, a, matchId);
  assert.equal(String(result), String(last));
  const [row] = await tx`select last_read_message_id from public.match_reads where user_id = ${a}`;
  assert.equal(String(row.last_read_message_id), String(last));
}));

test('mark_read never moves the marker backwards', () => withTx(async (tx) => {
  const { a, b, matchId } = await setup(tx);
  const last = Number(await say(tx, matchId, b, 'one'));
  await tx`
    insert into public.match_reads (match_id, user_id, last_read_message_id)
    values (${matchId}, ${a}, ${last + 1000})`;
  const result = await markRead(tx, a, matchId);
  assert.equal(Number(result), last + 1000);
  const [row] = await tx`select last_read_message_id from public.match_reads where user_id = ${a}`;
  assert.equal(Number(row.last_read_message_id), last + 1000);
}));

test('mark_read does not rewrite an unchanged marker', () => withTx(async (tx) => {
  const { a, b, matchId } = await setup(tx);
  const last = await say(tx, matchId, b, 'hi');
  await markRead(tx, a, matchId);
  // now() is constant inside a transaction, so age the row to make a rewrite visible.
  await tx`update public.match_reads set updated_at = '2020-01-01' where user_id = ${a}`;
  const second = await markRead(tx, a, matchId);
  assert.equal(String(second), String(last));
  const [row] = await tx`select updated_at from public.match_reads where user_id = ${a}`;
  assert.equal(row.updated_at.toISOString(), '2020-01-01T00:00:00.000Z');
}));

test('mark_read on an empty chat stores nothing', () => withTx(async (tx) => {
  const { a, matchId } = await setup(tx);
  assert.equal(await markRead(tx, a, matchId), null);
  const [{ n }] = await tx`select count(*)::int as n from public.match_reads where match_id = ${matchId}`;
  assert.equal(n, 0);
}));

test('mark_read rejects non-members', () => withTx(async (tx) => {
  const { b, c, matchId } = await setup(tx);
  await say(tx, matchId, b, 'hi');
  await asUser(tx, c);
  await assert.rejects(tx.savepoint((sp) => sp`select public.mark_read(${matchId})`), { code: '42501' });
  await asAdmin(tx);
  const [{ n }] = await tx`select count(*)::int as n from public.match_reads where match_id = ${matchId}`;
  assert.equal(n, 0);
}));

test('get_my_matches flags unread only for messages from the other person', () => withTx(async (tx) => {
  const { a, b, matchId } = await setup(tx);
  await say(tx, matchId, b, 'hello');
  assert.equal(await unreadFlag(tx, a), true);
  assert.equal(await unreadFlag(tx, b), false);
  await markRead(tx, a, matchId);
  assert.equal(await unreadFlag(tx, a), false);
  await say(tx, matchId, b, 'again');
  assert.equal(await unreadFlag(tx, a), true);
}));

test('has_unread reflects any unread chat', () => withTx(async (tx) => {
  const { a, b, matchId } = await setup(tx);
  assert.equal(await hasUnread(tx, a), false);
  await say(tx, matchId, b, 'hello');
  assert.equal(await hasUnread(tx, a), true);
  await markRead(tx, a, matchId);
  assert.equal(await hasUnread(tx, a), false);
}));

test('members read both markers, outsiders read none', () => withTx(async (tx) => {
  const { a, b, c, matchId } = await setup(tx);
  await say(tx, matchId, a, 'from a');
  await say(tx, matchId, b, 'from b');
  await markRead(tx, a, matchId);
  await markRead(tx, b, matchId);
  await asUser(tx, a);
  assert.equal((await tx`select * from public.match_reads where match_id = ${matchId}`).length, 2);
  await asUser(tx, c);
  assert.equal((await tx`select * from public.match_reads where match_id = ${matchId}`).length, 0);
}));

test('nobody writes match_reads directly', () => withTx(async (tx) => {
  const { a, matchId } = await setup(tx);
  await asUser(tx, a);
  const writes = [
    (sp) => sp`insert into public.match_reads (match_id, user_id, last_read_message_id) values (${matchId}, ${a}, 1)`,
    (sp) => sp`update public.match_reads set last_read_message_id = 1`,
    (sp) => sp`delete from public.match_reads`,
  ];
  for (const write of writes) {
    await assert.rejects(tx.savepoint(write), { code: '42501' });
  }
}));

const CALLS = {
  mark_read: (tx) => tx`select public.mark_read(1)`,
  has_unread: (tx) => tx`select public.has_unread()`,
};
for (const [name, call] of Object.entries(CALLS)) {
  test(`anon cannot execute ${name}`, () => withTx(async (tx) => {
    await tx`set local role anon`;
    await assert.rejects(call(tx), { code: '42501' });
  }));
  test(`${name} raises without a user id`, () => withTx(async (tx) => {
    await tx`set local role authenticated`;
    await assert.rejects(call(tx), /not authenticated/);
  }));
}

test('match_reads is in the realtime publication', async () => {
  const rows = await sql`
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'match_reads'`;
  assert.equal(rows.length, 1);
});
