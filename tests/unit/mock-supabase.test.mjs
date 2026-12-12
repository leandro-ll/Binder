import test from 'node:test';
import assert from 'node:assert/strict';
import { createMockClient } from '../../binder/js/dev/mock-supabase.js';
import { fixtures, DEMO_EMAIL, DEMO_PASSWORD } from '../../binder/js/dev/mock-data.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function makeClient() {
  let tick = Date.now() + 60_000;
  return createMockClient({
    storage: memoryStorage(),
    delayMs: 0,
    broadcast: false,
    autoReplyMs: 0,
    now: () => new Date((tick += 1000)),
  });
}

async function login(client, email) {
  const { error } = await client.auth.signInWithPassword({ email, password: DEMO_PASSWORD });
  assert.equal(error, null);
}

const byEmail = (email) => fixtures.profiles.find((p) => p.email === email);
const raka = byEmail(DEMO_EMAIL);
const [personA, personB] = fixtures.profiles.slice(10, 12);
const matchedWithRaka = fixtures.matches[0];
const partnerId = matchedWithRaka.user1_id === raka.user_id ? matchedWithRaka.user2_id : matchedWithRaka.user1_id;
const partner = fixtures.profiles.find((p) => p.user_id === partnerId);

test('signUp rejects non-binus email with GoTrue message', async () => {
  const c = makeClient();
  const { data, error } = await c.auth.signUp({ email: 'x@gmail.com', password: 'Binder2027!', options: { data: {} } });
  assert.equal(data?.user ?? null, null);
  assert.equal(error.message, 'Database error saving new user');
});

test('signUp creates a confirmed user and profile, session stays null', async () => {
  const c = makeClient();
  const meta = { full_name: 'Test Student', campus_id: 1, major_id: 1, batch_year: 2027, availability: 'high', commitment: 'to_win' };
  const { data, error } = await c.auth.signUp({ email: 'Test.Student@BINUS.ac.id', password: 'Binder2027!', options: { data: meta } });
  assert.equal(error, null);
  assert.equal(data.session, null);
  const dup = await c.auth.signUp({ email: 'test.student@binus.ac.id', password: 'Binder2027!', options: { data: meta } });
  assert.equal(dup.error.message, 'User already registered');
  const short = await c.auth.signUp({ email: 'a.b@binus.ac.id', password: 'short', options: { data: meta } });
  assert.equal(short.error.message, 'Password should be at least 8 characters.');
  await login(c, 'test.student@binus.ac.id');
  const { data: row } = await c.from('profiles').select('full_name, bio').eq('user_id', data.user.id).single();
  assert.deepEqual(row, { full_name: 'Test Student', bio: '' });
});

test('signIn with wrong password returns Invalid login credentials', async () => {
  const c = makeClient();
  const { error } = await c.auth.signInWithPassword({ email: DEMO_EMAIL, password: 'nope-nope' });
  assert.equal(error.message, 'Invalid login credentials');
});

test('mutual like creates exactly one ordered match', async () => {
  const c = makeClient();
  await login(c, personA.email);
  const first = await c.rpc('swipe', { p_target: personB.user_id, p_like: true });
  assert.deepEqual(first.data.matched, false);
  await login(c, personB.email);
  const second = await c.rpc('swipe', { p_target: personA.user_id, p_like: true });
  assert.equal(second.data.matched, true);
  const { data: rows } = await c.from('matches').select('*').eq('match_id', second.data.match_id);
  assert.equal(rows.length, 1);
  assert.ok(rows[0].user1_id < rows[0].user2_id);
  await login(c, personA.email);
  const third = await c.rpc('swipe', { p_target: personB.user_id, p_like: true });
  assert.equal(third.data.match_id, second.data.match_id);
  const { data: mine } = await c.rpc('get_my_matches');
  assert.equal(mine.length, 1);
});

test('swipe twice is idempotent', async () => {
  const c = makeClient();
  await login(c, personA.email);
  await c.rpc('swipe', { p_target: personB.user_id, p_like: false });
  const again = await c.rpc('swipe', { p_target: personB.user_id, p_like: false });
  assert.equal(again.error, null);
  const { data } = await c.from('swipes').select('*').eq('swiped_id', personB.user_id);
  assert.equal(data.length, 1);
  const self = await c.rpc('swipe', { p_target: personA.user_id, p_like: true });
  assert.equal(self.error.message, 'cannot swipe yourself');
});

test('get_deck excludes self, swiped and matched', async () => {
  const c = makeClient();
  await login(c, DEMO_EMAIL);
  const others = fixtures.profiles.filter((p) => p.user_id !== raka.user_id && p.user_id !== partnerId);
  await c.rpc('swipe', { p_target: others[0].user_id, p_like: true });
  await c.rpc('swipe', { p_target: others[1].user_id, p_like: false });
  const { data } = await c.rpc('get_deck', { p_limit: 50 });
  const ids = data.map((d) => d.user_id);
  assert.ok(!ids.includes(raka.user_id));
  assert.ok(!ids.includes(partnerId));
  assert.ok(!ids.includes(others[0].user_id));
  assert.ok(!ids.includes(others[1].user_id));
  assert.equal(ids.length, others.length - 2);
  const one = await c.rpc('get_deck', { p_limit: 1 });
  assert.equal(one.data.length, 1);
});

test('get_deck filters by skill', async () => {
  const c = makeClient();
  await login(c, DEMO_EMAIL);
  const skillId = fixtures.skills.find((s) => s.name === 'Frontend').skill_id;
  const holders = new Set(fixtures.user_skills.filter((u) => u.skill_id === skillId).map((u) => u.user_id));
  const { data } = await c.rpc('get_deck', { p_skill: skillId, p_limit: 50 });
  assert.ok(data.length > 0);
  for (const cand of data) {
    assert.ok(holders.has(cand.user_id));
    assert.ok(cand.skills.some((s) => s.skill_id === skillId));
  }
});

test('candidate arrays are never null', async () => {
  const c = makeClient();
  await login(c, DEMO_EMAIL);
  const { data } = await c.rpc('get_deck', { p_limit: 50 });
  for (const cand of data) {
    for (const key of ['skills', 'competitions', 'achievements', 'shared_competitions']) {
      assert.ok(Array.isArray(cand[key]), `${key} must be an array`);
    }
  }
  const noAchievements = data.find((d) => d.achievements.length === 0);
  assert.ok(noAchievements, 'fixtures should include someone without achievements');
  const { data: single } = await c.rpc('get_profile', { p_user: noAchievements.user_id });
  assert.deepEqual(single.achievements, []);
  const missing = await c.rpc('get_profile', { p_user: 'nobody' });
  assert.equal(missing.data, null);
});

test('reset_passes removes passes and keeps likes', async () => {
  const c = makeClient();
  await login(c, DEMO_EMAIL);
  const [p1, p2, p3] = fixtures.profiles.filter((p) => p.user_id !== raka.user_id && p.user_id !== partnerId);
  await c.rpc('swipe', { p_target: p1.user_id, p_like: false });
  await c.rpc('swipe', { p_target: p2.user_id, p_like: false });
  await c.rpc('swipe', { p_target: p3.user_id, p_like: true });
  const { data: count } = await c.rpc('reset_passes');
  assert.equal(count, 2);
  const { data: left } = await c.from('swipes').select('*');
  assert.ok(left.every((s) => s.is_like));
  assert.ok(left.some((s) => s.swiped_id === p3.user_id));
});

test("cannot update another user's profile", async () => {
  const c = makeClient();
  await login(c, DEMO_EMAIL);
  const { data, error } = await c.from('profiles').update({ bio: 'hacked' }).eq('user_id', partnerId).select();
  assert.equal(error, null);
  assert.deepEqual(data, []);
  const own = await c.from('profiles').update({ bio: 'new bio' }).eq('user_id', raka.user_id).select().single();
  assert.equal(own.data.bio, 'new bio');
});

test('non-member cannot read messages', async () => {
  const c = makeClient();
  const outsider = fixtures.profiles.find((p) => p.user_id !== raka.user_id && p.user_id !== partnerId);
  await login(c, outsider.email);
  const { data, error } = await c.from('messages').select('*').eq('match_id', matchedWithRaka.match_id);
  assert.equal(error, null);
  assert.deepEqual(data, []);
  await login(c, DEMO_EMAIL);
  const member = await c.from('messages').select('*').eq('match_id', matchedWithRaka.match_id).order('sent_at');
  assert.ok(member.data.length >= 3);
});

test('insert message as other sender is rejected', async () => {
  const c = makeClient();
  await login(c, DEMO_EMAIL);
  const { error } = await c.from('messages').insert({ match_id: matchedWithRaka.match_id, sender_id: partnerId, body: 'spoof' });
  assert.equal(error.code, '42501');
  const blank = await c.from('messages').insert({ match_id: matchedWithRaka.match_id, sender_id: raka.user_id, body: '   ' });
  assert.ok(blank.error);
  const ok = await c.from('messages').insert({ match_id: matchedWithRaka.match_id, sender_id: raka.user_id, body: '  hi  ' }).select().single();
  assert.equal(ok.data.body, 'hi');
});

test('get_my_matches orders by latest message', async () => {
  const c = makeClient();
  await login(c, DEMO_EMAIL);
  const liker = fixtures.swipes.find((s) => s.swiped_id === raka.user_id && s.is_like && s.swiper_id !== partnerId);
  const swipe = await c.rpc('swipe', { p_target: liker.swiper_id, p_like: true });
  assert.equal(swipe.data.matched, true);
  let { data } = await c.rpc('get_my_matches');
  assert.equal(data[0].match_id, swipe.data.match_id);
  assert.equal(data[0].last_message, null);
  assert.equal(data[1].last_message.sender_id !== undefined, true);
  await c.from('messages').insert({ match_id: matchedWithRaka.match_id, sender_id: raka.user_id, body: 'ping' });
  ({ data } = await c.rpc('get_my_matches'));
  assert.equal(data[0].match_id, matchedWithRaka.match_id);
  assert.equal(data[0].last_message.body, 'ping');
  assert.equal(data[0].other.user_id, partnerId);
  assert.equal(data[0].other.full_name, partner.full_name);
});

test('channel handler receives inserted message', async () => {
  const c = makeClient();
  await login(c, DEMO_EMAIL);
  const got = [];
  const other = [];
  const ch = c.channel('chat-1')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `match_id=eq.${matchedWithRaka.match_id}` }, (p) => got.push(p))
    .subscribe();
  c.channel('chat-2')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: 'match_id=eq.99999' }, (p) => other.push(p))
    .subscribe();
  await c.from('messages').insert({ match_id: matchedWithRaka.match_id, sender_id: raka.user_id, body: 'hello realtime' });
  assert.equal(got.length, 1);
  assert.equal(got[0].new.body, 'hello realtime');
  assert.equal(other.length, 0);
  c.removeChannel(ch);
  await c.from('messages').insert({ match_id: matchedWithRaka.match_id, sender_id: raka.user_id, body: 'after remove' });
  assert.equal(got.length, 1);
});

test('select with embedded campus:campuses(name) resolves', async () => {
  const c = makeClient();
  await login(c, DEMO_EMAIL);
  const { data, error } = await c.from('profiles').select('full_name, campus:campuses(name), majors(name)').eq('user_id', raka.user_id).single();
  assert.equal(error, null);
  const campusName = fixtures.campuses.find((x) => x.campus_id === raka.campus_id).name;
  assert.equal(data.campus.name, campusName);
  assert.equal(typeof data.majors.name, 'string');
});

test('unsupported select returns a mock error', async () => {
  const c = makeClient();
  await login(c, DEMO_EMAIL);
  const { data, error } = await c.from('profiles').select('full_name, foo(bar(baz))');
  assert.equal(data, null);
  assert.match(error.message, /^mock: unsupported select/);
});

test('duplicate user_skills and no-session writes are rejected', async () => {
  const c = makeClient();
  const anon = await c.from('profiles').select('*');
  assert.deepEqual(anon.data, []);
  const denied = await c.from('user_skills').insert({ user_id: raka.user_id, skill_id: 1 });
  assert.equal(denied.error.code, '42501');
  await login(c, DEMO_EMAIL);
  const existing = fixtures.user_skills.find((u) => u.user_id === raka.user_id);
  const dup = await c.from('user_skills').insert({ user_id: raka.user_id, skill_id: existing.skill_id });
  assert.equal(dup.error.code, '23505');
  const foreign = await c.from('user_skills').insert({ user_id: partnerId, skill_id: 1 });
  assert.equal(foreign.error.code, '42501');
});

test('string ids match numeric columns', async () => {
  const c = makeClient();
  await login(c, DEMO_EMAIL);
  const id = String(matchedWithRaka.match_id);
  const found = await c.from('messages').select('*').eq('match_id', id);
  assert.ok(found.data.length >= 3);
  const ins = await c.from('messages').insert({ match_id: id, sender_id: raka.user_id, body: 'string id' }).select().single();
  assert.equal(ins.error, null);
  assert.equal(ins.data.match_id, matchedWithRaka.match_id);
  const viaIn = await c.from('matches').select('*').in('match_id', [id]);
  assert.equal(viaIn.data.length, 1);
});

test('realtime does not deliver to non-members', async () => {
  const shared = memoryStorage();
  const withOwnSession = () => {
    const own = memoryStorage();
    return {
      getItem: (k) => (k === 'binder-mock-session' ? own.getItem(k) : shared.getItem(k)),
      setItem: (k, v) => (k === 'binder-mock-session' ? own.setItem(k, v) : shared.setItem(k, v)),
      removeItem: (k) => (k === 'binder-mock-session' ? own.removeItem(k) : shared.removeItem(k)),
    };
  };
  const make = () => createMockClient({ storage: withOwnSession(), delayMs: 0, broadcast: true, autoReplyMs: 0 });
  const sender = make();
  const member = make();
  const outsiderClient = make();
  const outsider = fixtures.profiles.find((p) => p.user_id !== raka.user_id && p.user_id !== partnerId);
  await login(sender, DEMO_EMAIL);
  await login(member, partner.email);
  await login(outsiderClient, outsider.email);
  const spec = { event: 'INSERT', schema: 'public', table: 'messages', filter: `match_id=eq.${matchedWithRaka.match_id}` };
  const memberGot = [];
  const outsiderGot = [];
  member.channel('m').on('postgres_changes', spec, (p) => memberGot.push(p)).subscribe();
  outsiderClient.channel('o').on('postgres_changes', spec, (p) => outsiderGot.push(p)).subscribe();
  await sender.from('messages').insert({ match_id: matchedWithRaka.match_id, sender_id: raka.user_id, body: 'private' });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(memberGot.length, 1);
  assert.equal(outsiderGot.length, 0);
});

test('lookups readable without a session, profiles are not', async () => {
  const c = makeClient();
  for (const t of ['campuses', 'majors', 'skills']) {
    const { data } = await c.from(t).select('*');
    assert.ok(data.length > 0, t);
  }
  assert.deepEqual((await c.from('competitions').select('*')).data, []);
  assert.deepEqual((await c.from('profiles').select('*')).data, []);
});

test('rpc has_unread is false and mark_read succeeds in demo mode', async () => {
  const c = makeClient();
  await login(c, DEMO_EMAIL);
  assert.deepEqual(await c.rpc('has_unread'), { data: false, error: null });
  const marked = await c.rpc('mark_read', { p_match_id: 1 });
  assert.equal(marked.error, null);
  const { data } = await c.rpc('get_my_matches');
  assert.ok(data.every((m) => m.unread === false));
});
