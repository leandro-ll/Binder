import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { sql, withTx, asUser, asAdmin, createUser } from './helpers.mjs';

after(() => sql.end());

const DENIED = { code: '42501' };

/** A and B are matched and B has sent one message; C is unrelated. */
async function scene(tx) {
  const a = await createUser(tx, { full_name: 'A' });
  const b = await createUser(tx, { full_name: 'B' });
  const c = await createUser(tx, { full_name: 'C' });
  await asUser(tx, a);
  await tx`select public.swipe(${b}, true)`;
  await asUser(tx, b);
  const [{ r }] = await tx`select public.swipe(${a}, true) as r`;
  await tx`insert into public.messages (match_id, sender_id, body) values (${r.match_id}, ${b}, 'hello')`;
  await asAdmin(tx);
  return { a, b, c, matchId: r.match_id };
}

const rlsTest = (name, fn) => test(name, () => withTx(async (tx) => fn(tx, await scene(tx))));

test('every public table has row-level security enabled', async () => {
  const rows = await sql`
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`;
  assert.deepEqual(rows.map((r) => r.relname), []);
});

rlsTest('client cannot insert into matches directly', async (tx, { a, c }) => {
  const [low, high] = [a, c].sort();
  await asUser(tx, a);
  await assert.rejects(tx`insert into public.matches (user1_id, user2_id) values (${low}, ${high})`, DENIED);
});

rlsTest('client cannot insert swipes directly', async (tx, { a, c }) => {
  await asUser(tx, a);
  await assert.rejects(tx`insert into public.swipes (swiper_id, swiped_id, is_like) values (${a}, ${c}, true)`, DENIED);
});

rlsTest('user sees only own swipes', async (tx, { a }) => {
  await asUser(tx, a);
  const rows = await tx`select swiper_id from public.swipes`;
  assert.deepEqual(rows.map((r) => r.swiper_id), [a]);
});

rlsTest('members can read their match and its messages', async (tx, { a, matchId }) => {
  await asUser(tx, a);
  assert.equal((await tx`select 1 from public.matches where match_id = ${matchId}`).length, 1);
  assert.equal((await tx`select 1 from public.messages where match_id = ${matchId}`).length, 1);
});

rlsTest('non-member cannot read matches or messages', async (tx, { c, matchId }) => {
  await asUser(tx, c);
  assert.equal((await tx`select 1 from public.matches where match_id = ${matchId}`).length, 0);
  assert.equal((await tx`select 1 from public.messages where match_id = ${matchId}`).length, 0);
});

rlsTest('member can send as self', async (tx, { a, matchId }) => {
  await asUser(tx, a);
  const rows = await tx`insert into public.messages (match_id, sender_id, body) values (${matchId}, ${a}, 'hi') returning *`;
  assert.equal(rows[0].sender_id, a);
});

rlsTest('member cannot send as the other person', async (tx, { a, b, matchId }) => {
  await asUser(tx, a);
  await assert.rejects(tx`insert into public.messages (match_id, sender_id, body) values (${matchId}, ${b}, 'fake')`, DENIED);
});

rlsTest('client cannot choose the time a message was sent', async (tx, { a, matchId }) => {
  await asUser(tx, a);
  await assert.rejects(
    tx`insert into public.messages (match_id, sender_id, body, sent_at) values (${matchId}, ${a}, 'hi', '2020-01-01')`,
    DENIED,
  );
});

rlsTest('non-member cannot send', async (tx, { c, matchId }) => {
  await asUser(tx, c);
  await assert.rejects(tx`insert into public.messages (match_id, sender_id, body) values (${matchId}, ${c}, 'hi')`, DENIED);
});

rlsTest("user can update own profile but not another's", async (tx, { a, b }) => {
  await asUser(tx, a);
  assert.equal((await tx`update public.profiles set bio = 'mine' where user_id = ${a}`).count, 1);
  assert.equal((await tx`update public.profiles set bio = 'hacked' where user_id = ${b}`).count, 0);
});

rlsTest('user cannot update own email', async (tx, { a }) => {
  await asUser(tx, a);
  await assert.rejects(tx`update public.profiles set email = 'x@binus.ac.id' where user_id = ${a}`, DENIED);
});

rlsTest('user_skills writable only for self', async (tx, { a, b }) => {
  const [{ skill_id: skill }] = await tx`
    insert into public.skills (name, category) values ('RLS test skill', 'tech') returning skill_id`;
  await asUser(tx, a);
  assert.equal((await tx`insert into public.user_skills (user_id, skill_id) values (${a}, ${skill}) returning *`).length, 1);
  assert.equal((await tx`delete from public.user_skills where user_id = ${a} and skill_id = ${skill}`).count, 1);
  await assert.rejects(tx`insert into public.user_skills (user_id, skill_id) values (${b}, ${skill})`, DENIED);
});

rlsTest('achievements: own ones can be added and removed', async (tx, { a }) => {
  await asUser(tx, a);
  const [row] = await tx`
    insert into public.achievements (user_id, title, year, result) values (${a}, 'Win', 2026, null) returning *`;
  assert.equal((await tx`delete from public.achievements where achievement_id = ${row.achievement_id}`).count, 1);
});

rlsTest('achievements: cannot be added for someone else', async (tx, { a, b }) => {
  await asUser(tx, a);
  await assert.rejects(tx`insert into public.achievements (user_id, title, year) values (${b}, 'Win', 2026)`, DENIED);
});

rlsTest('lookups and competitions are read-only', async (tx, { a }) => {
  await asUser(tx, a);
  await assert.rejects(tx`
    insert into public.competitions (name, organizer, category, registration_deadline, event_date, max_team_size)
    values ('X', 'Org', 'tech', '2027-01-01', '2027-02-01', 3)`, DENIED);
});

rlsTest('anon can list campuses, majors and skills for the register form', async (tx) => {
  await tx`set local role anon`;
  for (const table of ['campuses', 'majors', 'skills']) await tx`select name from ${tx(`public.${table}`)}`;
  assert.ok((await tx`select 1 from public.campuses`).length > 0);
});

const PRIVATE_TABLES = ['profiles', 'user_skills', 'competitions', 'user_competitions', 'achievements', 'swipes', 'matches', 'messages'];
for (const table of PRIVATE_TABLES) {
  rlsTest(`anon cannot read ${table}`, async (tx) => {
    await tx`set local role anon`;
    await assert.rejects(tx`select 1 from ${tx(`public.${table}`)}`, DENIED);
  });
}

rlsTest('storage: can write into own folder', async (tx, { a }) => {
  await asUser(tx, a);
  await tx`insert into storage.objects (bucket_id, name, owner) values ('avatars', ${`${a}/avatar.png`}, ${a})`;
});

rlsTest("storage: cannot write into another user's folder", async (tx, { a, b }) => {
  await asUser(tx, a);
  await assert.rejects(
    tx`insert into storage.objects (bucket_id, name, owner) values ('avatars', ${`${b}/avatar.png`}, ${a})`,
    DENIED,
  );
});

rlsTest('storage: uploading again replaces the own photo', async (tx, { a }) => {
  await asUser(tx, a);
  // Hosted storage enforces uniqueness with partial indexes, so an upsert
  // (Storage API x-upsert) reaches the existing row as an UPDATE.
  await tx`insert into storage.objects (bucket_id, name, owner) values ('avatars', ${`${a}/avatar.png`}, ${a})`;
  const replaced = await tx`
    update storage.objects set metadata = '{"size": 1}'::jsonb
    where bucket_id = 'avatars' and name = ${`${a}/avatar.png`}`;
  assert.equal(replaced.count, 1);
});

rlsTest("storage: cannot change or remove another user's photo", async (tx, { a, b }) => {
  await tx`insert into storage.objects (bucket_id, name, owner) values ('avatars', ${`${b}/avatar.png`}, ${b})`;
  // The Storage API sets this before deleting; without it a trigger blocks every
  // direct DELETE, which would hide whether RLS is doing the blocking.
  await tx`select set_config('storage.allow_delete_query', 'true', true)`;
  await asUser(tx, a);
  assert.equal((await tx`update storage.objects set owner = ${a} where name = ${`${b}/avatar.png`}`).count, 0);
  assert.equal((await tx`delete from storage.objects where name = ${`${b}/avatar.png`}`).count, 0);
});

rlsTest("cannot change or remove another user's achievements, skills or goals", async (tx, { a, b }) => {
  const [{ skill_id: skill }] = await tx`insert into public.skills (name, category) values ('RLS test skill', 'tech') returning skill_id`;
  const [{ competition_id: comp }] = await tx`
    insert into public.competitions (name, organizer, category, registration_deadline, event_date, max_team_size)
    values ('RLS test comp', 'Org', 'tech', '2027-01-01', '2027-02-01', 3) returning competition_id`;
  await tx`insert into public.achievements (user_id, title, year) values (${b}, 'Win', 2026)`;
  await tx`insert into public.user_skills (user_id, skill_id) values (${b}, ${skill})`;
  await tx`insert into public.user_competitions (user_id, competition_id) values (${b}, ${comp})`;
  await asUser(tx, a);
  assert.equal((await tx`update public.achievements set title = 'Hacked' where user_id = ${b}`).count, 0);
  assert.equal((await tx`delete from public.achievements where user_id = ${b}`).count, 0);
  assert.equal((await tx`delete from public.user_skills where user_id = ${b}`).count, 0);
  assert.equal((await tx`delete from public.user_competitions where user_id = ${b}`).count, 0);
});

rlsTest('students cannot read email addresses', async (tx, { a }) => {
  await asUser(tx, a);
  await assert.rejects(tx`select email from public.profiles`, DENIED);
});

test('avatars bucket is public with size and type limits', async () => {
  const [bucket] = await sql`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'avatars'`;
  assert.equal(bucket.public, true);
  assert.equal(Number(bucket.file_size_limit), 2097152);
  assert.deepEqual([...bucket.allowed_mime_types].sort(), ['image/jpeg', 'image/png', 'image/webp']);
});

test('messages are published to realtime', async () => {
  const rows = await sql`
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'`;
  assert.equal(rows.length, 1);
});
