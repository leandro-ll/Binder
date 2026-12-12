import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { sql } from './helpers.mjs';
import { fixtures, DEMO_EMAIL, DEMO_PASSWORD } from '../../binder/js/dev/mock-data.js';

after(() => sql.end());

for (const table of ['campuses', 'majors', 'skills', 'competitions']) {
  test(`${table} contain everything the demo data has`, async () => {
    const names = (await sql`select name from ${sql(`public.${table}`)}`).map((r) => r.name);
    for (const { name } of fixtures[table]) assert.ok(names.includes(name), `${name} missing from ${table}`);
  });
}

test('ten competitions, all with a 2027 deadline', async () => {
  const rows = await sql`select extract(year from registration_deadline)::int as year from public.competitions`;
  assert.equal(rows.length, 10);
  assert.ok(rows.every((r) => r.year === 2027));
});

test('25 confirmed seeded students, each with a login identity, avatar, bio and skills', async () => {
  const rows = await sql`
    select p.full_name, p.photo_path, p.bio, u.email_confirmed_at,
      (select count(*)::int from public.user_skills s where s.user_id = p.user_id) as skills,
      (select count(*)::int from auth.identities i where i.user_id = p.user_id and i.provider = 'email') as identities
    from public.profiles p join auth.users u on u.id = p.user_id
    where u.raw_app_meta_data->>'seed' = 'true'`;
  assert.equal(rows.length, 25);
  for (const r of rows) {
    assert.ok(r.skills >= 2, `${r.full_name} has ${r.skills} skill(s)`);
    assert.equal(r.identities, 1);
    assert.ok(r.email_confirmed_at);
    assert.ok(r.bio);
    assert.match(r.photo_path, /^seed:avatar-\d\d\.svg$/);
  }
});

test('demo login password matches the README', async () => {
  const [row] = await sql`
    select encrypted_password = extensions.crypt(${DEMO_PASSWORD}, encrypted_password) as ok
    from auth.users where email = ${DEMO_EMAIL}`;
  assert.equal(row.ok, true);
});

test('Raka has a match with a chat, and at least 5 likes waiting', async () => {
  const [{ user_id: raka }] = await sql`select user_id from public.profiles where email = ${DEMO_EMAIL}`;
  const waiting = await sql`
    select 1 from public.swipes s join auth.users u on u.id = s.swiper_id
    where s.swiped_id = ${raka} and s.is_like and u.raw_app_meta_data->>'seed' = 'true'
      and not exists (select 1 from public.swipes mine where mine.swiper_id = ${raka} and mine.swiped_id = s.swiper_id)`;
  assert.ok(waiting.length >= 5);
  const [chat] = await sql`
    select count(distinct m.match_id)::int as matches, count(g.message_id)::int as messages
    from public.matches m left join public.messages g using (match_id)
    where ${raka} in (m.user1_id, m.user2_id)`;
  assert.ok(chat.matches >= 1 && chat.messages >= 4);
});
