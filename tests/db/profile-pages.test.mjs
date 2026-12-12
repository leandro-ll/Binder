import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { sql, withTx, asUser, asAdmin, createUser } from './helpers.mjs';

after(() => sql.end());

const DENIED = { code: '42501' };
const CHECK = { code: '23514' };

async function twoUsers(tx) {
  const ids = [await createUser(tx), await createUser(tx)].sort();
  return { a: ids[0], b: ids[1] };
}

async function addPost(tx, user, body = 'hello', photo = null) {
  const [{ post_id: id }] = await tx`
    insert into public.posts (user_id, body, photo_path) values (${user}, ${body}, ${photo})
    returning post_id`;
  return id;
}

test('posts: own insert/update/delete allowed, others denied', () => withTx(async (tx) => {
  const { a, b } = await twoUsers(tx);
  await asUser(tx, a);
  const id = await addPost(tx, a);
  assert.equal((await tx`update public.posts set body = 'edit' where post_id = ${id}`).count, 1);
  await asUser(tx, b);
  assert.equal((await tx`update public.posts set body = 'hax' where post_id = ${id}`).count, 0);
  assert.equal((await tx`delete from public.posts where post_id = ${id}`).count, 0);
  await assert.rejects(
    tx.savepoint((sp) => sp`insert into public.posts (user_id, body) values (${a}, 'x')`), DENIED);
  await asUser(tx, a);
  assert.equal((await tx`delete from public.posts where post_id = ${id}`).count, 1);
}));

test('posts: body must be 1-1000 chars', () => withTx(async (tx) => {
  const { a } = await twoUsers(tx);
  await asUser(tx, a);
  for (const bad of ['   ', 'x'.repeat(1001)]) {
    await assert.rejects(
      tx.savepoint((sp) => sp`insert into public.posts (user_id, body) values (${a}, ${bad})`), CHECK);
  }
  await addPost(tx, a, 'x'.repeat(1000));
}));

test("posts: photo_path must be in the author's folder", () => withTx(async (tx) => {
  const { a, b } = await twoUsers(tx);
  await asUser(tx, a);
  await assert.rejects(
    tx.savepoint((sp) => sp`insert into public.posts (user_id, body, photo_path) values (${a}, 'x', ${`${b}/posts/x.png`})`),
    CHECK);
  await addPost(tx, a, 'ok', `${a}/posts/x.png`);
}));

test('posts: edited_at set only when body or photo changes', () => withTx(async (tx) => {
  const { a } = await twoUsers(tx);
  await asUser(tx, a);
  const id = await addPost(tx, a);
  let [row] = await tx`select edited_at from public.posts where post_id = ${id}`;
  assert.equal(row.edited_at, null);
  await tx`update public.posts set body = 'hello' where post_id = ${id}`;
  [row] = await tx`select edited_at from public.posts where post_id = ${id}`;
  assert.equal(row.edited_at, null);
  await tx`update public.posts set body = 'changed' where post_id = ${id}`;
  [row] = await tx`select edited_at from public.posts where post_id = ${id}`;
  assert.notEqual(row.edited_at, null);
}));

test('post_likes: one like per person; only own likes', () => withTx(async (tx) => {
  const { a, b } = await twoUsers(tx);
  const id = await addPost(tx, a);
  await asUser(tx, a);
  await tx`insert into public.post_likes (post_id, user_id) values (${id}, ${a})`;
  await assert.rejects(
    tx.savepoint((sp) => sp`insert into public.post_likes (post_id, user_id) values (${id}, ${a})`), { code: '23505' });
  await assert.rejects(
    tx.savepoint((sp) => sp`insert into public.post_likes (post_id, user_id) values (${id}, ${b})`), DENIED);
  await asAdmin(tx);
  await tx`insert into public.post_likes (post_id, user_id) values (${id}, ${b})`;
  await asUser(tx, a);
  assert.equal((await tx`delete from public.post_likes where post_id = ${id} and user_id = ${b}`).count, 0);
  assert.equal((await tx`delete from public.post_likes where post_id = ${id} and user_id = ${a}`).count, 1);
}));

test('achievements: at most 3 photo_paths in own folder', () => withTx(async (tx) => {
  const { a, b } = await twoUsers(tx);
  await asUser(tx, a);
  const ins = (paths) => (sp) => sp`
    insert into public.achievements (user_id, title, year, photo_paths)
    values (${a}, 'T', 2025, ${paths})`;
  const mine = [1, 2, 3, 4].map((n) => `${a}/ach/${n}.png`);
  await tx.savepoint(ins(mine.slice(0, 3)));
  await assert.rejects(tx.savepoint(ins(mine)), CHECK);
  await assert.rejects(tx.savepoint(ins([`${b}/ach/1.png`])), CHECK);
  const [{ achievement_id: id }] = await tx`select achievement_id from public.achievements where user_id = ${a}`;
  await assert.rejects(
    tx.savepoint((sp) => sp`update public.achievements set photo_paths = ${[`${b}/x.png`]} where achievement_id = ${id}`),
    CHECK);
}));

test('get_profile_page: is_me, match_id, photo_paths', () => withTx(async (tx) => {
  const [a, b, c] = [await createUser(tx), await createUser(tx), await createUser(tx)].sort();
  const [{ match_id: matchId }] = await tx`
    insert into public.matches (user1_id, user2_id) values (${a}, ${b}) returning match_id`;
  await tx`insert into public.achievements (user_id, title, year, photo_paths)
    values (${b}, 'Win', 2025, ${[`${b}/ach/1.png`]})`;
  await asUser(tx, b);
  const get = async (u) => (await tx`select public.get_profile_page(${u}) as p`)[0].p;
  const mine = await get(b);
  assert.equal(mine.is_me, true);
  assert.equal(mine.match_id, null);
  assert.deepEqual(mine.achievements[0].photo_paths, [`${b}/ach/1.png`]);
  assert.equal(mine.achievements[0].title, 'Win');
  const withA = await get(a);
  assert.equal(withA.is_me, false);
  assert.equal(String(withA.match_id), String(matchId));
  assert.equal((await get(c)).match_id, null);
  assert.equal(await get(randomUUID()), null);
}));

test('get_posts: newest first, paging, likes', () => withTx(async (tx) => {
  const { a, b } = await twoUsers(tx);
  const p1 = await addPost(tx, a, 'one');
  const p2 = await addPost(tx, a, 'two');
  const p3 = await addPost(tx, a, 'three');
  await tx`insert into public.post_likes (post_id, user_id) values (${p3}, ${b}), (${p3}, ${a})`;
  await tx`update public.posts set body = 'two!' where post_id = ${p2}`;
  const get = async (user, before = null, limit = 20) =>
    (await tx`select public.get_posts(${user}, ${before}, ${limit}) as p`).map((r) => r.p);
  const ids = (rows) => rows.map((p) => String(p.post_id));

  await asUser(tx, b);
  const all = await get(a);
  assert.deepEqual(ids(all), [p3, p2, p1].map(String));
  assert.equal(all[0].like_count, 2);
  assert.equal(all[0].liked_by_me, true);
  assert.equal(all[1].like_count, 0);
  assert.equal(all[1].liked_by_me, false);
  assert.equal(all[1].edited, true);
  assert.equal(all[0].edited, false);
  assert.equal(all[0].user_id, a);
  assert.deepEqual(Object.keys(all[0]).sort(),
    ['body', 'created_at', 'edited', 'like_count', 'liked_by_me', 'photo_path', 'post_id', 'user_id']);
  assert.deepEqual(ids(await get(a, null, 2)), [p3, p2].map(String));
  assert.deepEqual(ids(await get(a, p2)), [String(p1)]);
  assert.equal((await get(a, null, 0)).length, 1);
  assert.equal((await get(a, null, 999)).length, 3);

  await asUser(tx, a);
  assert.equal((await get(a))[0].liked_by_me, true);
  assert.equal((await get(a))[1].liked_by_me, false);
}));

const CALLS = {
  get_profile_page: (tx) => tx`select public.get_profile_page(${randomUUID()})`,
  get_posts: (tx) => tx`select public.get_posts(${randomUUID()})`,
};
for (const [name, call] of Object.entries(CALLS)) {
  test(`anon cannot execute ${name}`, () => withTx(async (tx) => {
    await tx`set local role anon`;
    await assert.rejects(call(tx), DENIED);
  }));
  test(`${name} raises without a user id`, () => withTx(async (tx) => {
    await tx`set local role authenticated`;
    await assert.rejects(call(tx), /not authenticated/);
  }));
}

test('media bucket mirrors avatars', () => withTx(async (tx) => {
  const rows = await tx`
    select id, public, file_size_limit, allowed_mime_types
    from storage.buckets where id in ('avatars', 'media')`;
  const media = rows.find((r) => r.id === 'media');
  const avatars = rows.find((r) => r.id === 'avatars');
  assert.ok(media);
  assert.equal(media.public, true);
  assert.equal(Number(media.file_size_limit), 2097152);
  assert.deepEqual(media.allowed_mime_types, avatars.allowed_mime_types);
}));

test('media: write only into own folder', () => withTx(async (tx) => {
  const { a, b } = await twoUsers(tx);
  await tx`insert into storage.objects (bucket_id, name, owner) values ('media', ${`${b}/posts/x.png`}, ${b})`;
  await tx`select set_config('storage.allow_delete_query', 'true', true)`;
  await asUser(tx, a);
  await tx`insert into storage.objects (bucket_id, name, owner) values ('media', ${`${a}/posts/x.png`}, ${a})`;
  await assert.rejects(
    tx.savepoint((sp) => sp`insert into storage.objects (bucket_id, name, owner) values ('media', ${`${b}/posts/y.png`}, ${a})`),
    DENIED);
  assert.equal((await tx`update storage.objects set owner = ${a} where bucket_id = 'media' and name = ${`${b}/posts/x.png`}`).count, 0);
  assert.equal((await tx`delete from storage.objects where bucket_id = 'media' and name = ${`${b}/posts/x.png`}`).count, 0);
}));
