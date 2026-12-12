import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { sql, withTx, ensureLookups } from './helpers.mjs';

after(() => sql.end());

/** Inserts a profile directly; replica mode skips the auth.users foreign key and the triggers. */
async function insertProfile(tx, overrides = {}) {
  const { campusId, majorId } = await ensureLookups(tx);
  await tx`set local session_replication_role = replica`;
  const row = {
    user_id: randomUUID(), email: `p-${randomUUID()}@binus.ac.id`, full_name: 'Schema Test', campus_id: campusId,
    major_id: majorId, batch_year: 2027, availability: 'medium', commitment: 'to_win', ...overrides,
  };
  await tx`insert into public.profiles ${tx(row)}`;
  await tx`set local session_replication_role = origin`;
  return row.user_id;
}

/** Two profile ids in ascending order, as matches require. */
async function insertPair(tx) {
  const ids = [await insertProfile(tx), await insertProfile(tx)];
  return ids.sort();
}

async function insertMatch(tx, [user1, user2]) {
  const [match] = await tx`insert into public.matches (user1_id, user2_id) values (${user1}, ${user2}) returning match_id`;
  return match.match_id;
}

const violates = (constraint) => (err) => {
  assert.equal(err.constraint_name, constraint);
  return true;
};

const badProfiles = [
  ['non-binus email', { email: 'someone@gmail.com' }, 'profiles_email_binus_chk'],
  ['batch_year 2036', { batch_year: 2036 }, 'profiles_batch_year_chk'],
  ['bio of 301 chars', { bio: 'x'.repeat(301) }, 'profiles_bio_len_chk'],
  ["someone else's photo", { photo_path: `${randomUUID()}/avatar.png` }, 'profiles_photo_path_chk'],
  ['an oversized photo path', { photo_path: `seed:${'x'.repeat(300)}` }, 'profiles_photo_path_chk'],
  ['blank full_name', { full_name: '   ' }, 'profiles_full_name_len_chk'],
];
for (const [label, overrides, constraint] of badProfiles) {
  test(`profiles rejects ${label}`, () => withTx(async (tx) => {
    await assert.rejects(insertProfile(tx, overrides), violates(constraint));
  }));
}

test('swipes rejects self swipe', () => withTx(async (tx) => {
  const id = await insertProfile(tx);
  await assert.rejects(
    tx`insert into public.swipes (swiper_id, swiped_id, is_like) values (${id}, ${id}, true)`,
    violates('swipes_not_self_chk'),
  );
}));

test('matches rejects unordered pair', () => withTx(async (tx) => {
  const [low, high] = await insertPair(tx);
  await assert.rejects(insertMatch(tx, [high, low]), violates('matches_ordered_chk'));
}));

test('matches rejects duplicate pair', () => withTx(async (tx) => {
  const pair = await insertPair(tx);
  await insertMatch(tx, pair);
  await assert.rejects(insertMatch(tx, pair), violates('matches_pair_key'));
}));

for (const [label, body] of [['blank', ' \n\t '], ['1001-char', 'x'.repeat(1001)]]) {
  test(`messages rejects ${label} body`, () => withTx(async (tx) => {
    const pair = await insertPair(tx);
    const matchId = await insertMatch(tx, pair);
    await assert.rejects(
      tx`insert into public.messages (match_id, sender_id, body) values (${matchId}, ${pair[0]}, ${body})`,
      violates('messages_body_len_chk'),
    );
  }));
}

test('competitions rejects deadline after event', () => withTx(async (tx) => {
  await assert.rejects(tx`
    insert into public.competitions (name, organizer, category, registration_deadline, event_date, max_team_size)
    values (${`Comp ${randomUUID()}`}, 'Org', 'tech', '2027-05-02', '2027-05-01', 3)`, violates('competitions_dates_chk'));
}));

test('deleting a profile cascades swipes, matches, messages', () => withTx(async (tx) => {
  const pair = await insertPair(tx);
  const matchId = await insertMatch(tx, pair);
  await tx`insert into public.swipes (swiper_id, swiped_id, is_like) values (${pair[0]}, ${pair[1]}, true)`;
  await tx`insert into public.messages (match_id, sender_id, body) values (${matchId}, ${pair[1]}, 'hi')`;
  await tx`delete from public.profiles where user_id = ${pair[0]}`;
  const [left] = await tx`
    select (select count(*)::int from public.swipes where swiper_id = ${pair[0]}) as swipes,
           (select count(*)::int from public.matches where match_id = ${matchId}) as matches,
           (select count(*)::int from public.messages where match_id = ${matchId}) as messages`;
  assert.deepEqual({ ...left }, { swipes: 0, matches: 0, messages: 0 });
}));
