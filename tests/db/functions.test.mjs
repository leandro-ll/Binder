import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { sql, withTx, asUser, asAdmin, createUser } from './helpers.mjs';

after(() => sql.end());

const OVERLAP_MS = 300;

async function swipe(tx, from, to, like) {
  await asUser(tx, from);
  const [{ result }] = await tx`select public.swipe(${to}, ${like}) as result`;
  await asAdmin(tx);
  return result;
}

async function deck(tx, me, filters = {}) {
  await asUser(tx, me);
  const rows = await tx`
    select public.get_deck(${filters.campus ?? null}::int, ${filters.major ?? null}::int, ${filters.skill ?? null}::int,
      ${filters.competition ?? null}::int, ${filters.limit ?? 50}::int) as c`;
  await asAdmin(tx);
  return rows.map((r) => r.c);
}

/** Users on a campus nobody else has, so deck assertions ignore seeded people. */
async function createUsers(tx, count) {
  const [{ campus_id: campus }] = await tx`
    insert into public.campuses (name) values (${`Campus ${randomUUID()}`}) returning campus_id`;
  const ids = [];
  for (let i = 0; i < count; i += 1) ids.push(await createUser(tx, { campus_id: campus, full_name: `User ${i}` }));
  return { campus, ids };
}

async function createSkill(tx) {
  const [{ skill_id: id }] = await tx`
    insert into public.skills (name, category) values (${`Skill ${randomUUID()}`}, 'tech') returning skill_id`;
  return id;
}

async function createCompetition(tx) {
  const [{ competition_id: id }] = await tx`
    insert into public.competitions (name, organizer, category, registration_deadline, event_date, max_team_size)
    values (${`Comp ${randomUUID()}`}, 'Org', 'tech', '2027-01-01', '2027-02-01', 3) returning competition_id`;
  return id;
}

const idsOf = (candidates) => candidates.map((c) => c.user_id).sort();

test('one-sided like does not match', () => withTx(async (tx) => {
  const { ids: [a, b] } = await createUsers(tx, 2);
  assert.deepEqual(await swipe(tx, a, b, true), { matched: false, match_id: null });
  const [{ n }] = await tx`select count(*)::int as n from public.matches where ${a} in (user1_id, user2_id)`;
  assert.equal(n, 0);
}));

test('mutual like creates exactly one ordered match', () => withTx(async (tx) => {
  const { ids: [a, b] } = await createUsers(tx, 2);
  await swipe(tx, a, b, true);
  const result = await swipe(tx, b, a, true);
  assert.equal(result.matched, true);
  const rows = await tx`select * from public.matches where ${a} in (user1_id, user2_id)`;
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].user1_id, rows[0].user2_id], [a, b].sort());
  assert.equal(Number(rows[0].match_id), result.match_id);
}));

test('swipe twice is idempotent', () => withTx(async (tx) => {
  const { ids: [a, b] } = await createUsers(tx, 2);
  await swipe(tx, a, b, true);
  await swipe(tx, a, b, true);
  const first = await swipe(tx, b, a, true);
  const second = await swipe(tx, b, a, true);
  assert.deepEqual(first, second);
  const [{ swipes }] = await tx`select count(*)::int as swipes from public.swipes where swiper_id in ${tx([a, b])}`;
  const [{ matches }] = await tx`select count(*)::int as matches from public.matches where ${a} in (user1_id, user2_id)`;
  assert.deepEqual([swipes, matches], [2, 1]);
}));

test('like then pass does not match', () => withTx(async (tx) => {
  const { ids: [a, b] } = await createUsers(tx, 2);
  await swipe(tx, a, b, true);
  assert.equal((await swipe(tx, b, a, false)).matched, false);
  assert.equal((await swipe(tx, b, a, true)).matched, false, 'the recorded pass still counts');
}));

test('simultaneous likes from both sides still match', async () => {
  // Needs two real connections and committed users, so it cleans up after itself instead of using withTx.
  const other = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
  const ids = [];
  const like = async (tx, from, to) => {
    await asUser(tx, from);
    return tx`select public.swipe(${to}, true) as result`;
  };
  try {
    await sql.begin(async (tx) => {
      ids.push(await createUser(tx), await createUser(tx));
    });
    const [a, b] = ids;
    let second;
    await sql.begin(async (tx) => {
      await like(tx, a, b);
      second = other.begin((tx2) => like(tx2, b, a));
      await new Promise((resolve) => setTimeout(resolve, OVERLAP_MS)); // B swipes while A is uncommitted
    });
    const [{ result }] = await second;
    assert.equal(result.matched, true);
  } finally {
    if (ids.length) await sql`delete from auth.users where id in ${sql(ids)}`;
    await other.end();
  }
});

test('swipe self raises', () => withTx(async (tx) => {
  const { ids: [a] } = await createUsers(tx, 1);
  await assert.rejects(swipe(tx, a, a, true), /cannot swipe yourself/);
}));

test('get_deck excludes self, swiped and matched', () => withTx(async (tx) => {
  const { campus, ids: [a, b, c, d] } = await createUsers(tx, 4);
  await swipe(tx, a, b, false);
  await swipe(tx, a, c, true);
  await swipe(tx, c, a, true);
  assert.deepEqual(idsOf(await deck(tx, a, { campus })), [d]);
}));

test('get_deck hides accounts whose email is not confirmed', () => withTx(async (tx) => {
  const { campus, ids: [a, b] } = await createUsers(tx, 2);
  await createUser(tx, { campus_id: campus, full_name: 'Not Confirmed', confirmed: false });
  assert.deepEqual(idsOf(await deck(tx, a, { campus })), [b]);
}));

test('get_deck filters by skill and competition', () => withTx(async (tx) => {
  const { campus, ids: [a, b, c, d] } = await createUsers(tx, 4);
  const skill = await createSkill(tx);
  const competition = await createCompetition(tx);
  for (const id of [b, c]) await tx`insert into public.user_skills (user_id, skill_id) values (${id}, ${skill})`;
  for (const id of [c, d]) await tx`insert into public.user_competitions (user_id, competition_id) values (${id}, ${competition})`;
  assert.deepEqual(idsOf(await deck(tx, a, { skill })), [b, c].sort());
  assert.deepEqual(idsOf(await deck(tx, a, { competition })), [c, d].sort());
  assert.deepEqual(idsOf(await deck(tx, a, { skill, competition })), [c]);
  assert.deepEqual(idsOf(await deck(tx, a, { campus })), [b, c, d].sort());
}));

test('get_deck clamps the limit to at least one', () => withTx(async (tx) => {
  const { campus, ids: [a] } = await createUsers(tx, 3);
  assert.equal((await deck(tx, a, { campus, limit: 0 })).length, 1);
}));

test('get_deck returns arrays not nulls', () => withTx(async (tx) => {
  const { campus, ids: [a, b] } = await createUsers(tx, 2);
  const [candidate] = await deck(tx, a, { campus });
  assert.equal(candidate.user_id, b);
  for (const key of ['skills', 'competitions', 'achievements', 'shared_competitions']) assert.deepEqual(candidate[key], [], key);
  assert.equal(candidate.campus.campus_id, campus);
  assert.equal('email' in candidate, false);
}));

test('shared_competitions lists only common competitions', () => withTx(async (tx) => {
  const { ids: [a, b] } = await createUsers(tx, 2);
  const [common, onlyB] = [await createCompetition(tx), await createCompetition(tx)];
  for (const [user, comp] of [[a, common], [b, common], [b, onlyB]]) {
    await tx`insert into public.user_competitions (user_id, competition_id) values (${user}, ${comp})`;
  }
  await asUser(tx, a);
  const [{ p }] = await tx`select public.get_profile(${b}) as p`;
  assert.deepEqual(p.shared_competitions.map((c) => c.competition_id), [common]);
  assert.equal(p.competitions.length, 2);
}));

test('get_profile returns null for an unknown user', () => withTx(async (tx) => {
  const { ids: [a] } = await createUsers(tx, 1);
  await asUser(tx, a);
  const [{ p }] = await tx`select public.get_profile(${randomUUID()}) as p`;
  assert.equal(p, null);
}));

test('reset_passes removes passes and keeps likes', () => withTx(async (tx) => {
  const { campus, ids: [a, b, c] } = await createUsers(tx, 3);
  await swipe(tx, a, b, false);
  await swipe(tx, a, c, true);
  await swipe(tx, b, a, false);
  await asUser(tx, a);
  const [{ n }] = await tx`select public.reset_passes() as n`;
  await asAdmin(tx);
  assert.equal(n, 1);
  assert.deepEqual(idsOf(await deck(tx, a, { campus })), [b]);
  const [{ others }] = await tx`select count(*)::int as others from public.swipes where swiper_id = ${b}`;
  assert.equal(others, 1, "another user's passes are untouched");
}));

test('get_my_matches orders by latest message', () => withTx(async (tx) => {
  const { ids: [a, b, c, d] } = await createUsers(tx, 4);
  const matchWith = {};
  for (const other of [b, c]) {
    await swipe(tx, a, other, true);
    matchWith[other] = (await swipe(tx, other, a, true)).match_id;
  }
  await tx`update public.matches set created_at = now() - interval '2 days' where match_id in ${tx(Object.values(matchWith))}`;
  await tx`insert into public.messages (match_id, sender_id, body, sent_at) values
    (${matchWith[b]}, ${b}, 'older', now() - interval '2 hours'),
    (${matchWith[b]}, ${a}, 'latest', now() - interval '1 hour')`;
  await asUser(tx, a);
  const rows = (await tx`select public.get_my_matches() as m`).map((r) => r.m);
  assert.deepEqual(rows.map((m) => m.other.user_id), [b, c]);
  assert.equal(rows[0].last_message.body, 'latest');
  assert.equal(rows[0].last_message.sender_id, a);
  assert.equal(rows[1].last_message, null);
  await asUser(tx, d);
  assert.equal((await tx`select public.get_my_matches()`).length, 0);
}));

const CALLS = {
  swipe: (tx) => tx`select public.swipe(${randomUUID()}, true)`,
  get_deck: (tx) => tx`select public.get_deck()`,
  get_profile: (tx) => tx`select public.get_profile(${randomUUID()})`,
  reset_passes: (tx) => tx`select public.reset_passes()`,
  get_my_matches: (tx) => tx`select public.get_my_matches()`,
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

test('clients cannot call the internal candidate builder', () => withTx(async (tx) => {
  const { ids: [a, b] } = await createUsers(tx, 2);
  await asUser(tx, a);
  await assert.rejects(tx`select public._candidate_json(${b}, ${a})`, { code: '42501' });
}));
