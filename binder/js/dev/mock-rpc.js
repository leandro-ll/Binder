// Fake of the SECURITY DEFINER RPCs in design.md 4.2.
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

const ok = (data) => ({ data, error: null });
const fail = (message) => ({ data: null, error: { message } });

function shuffled(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const competitionsOf = (db, userId) => db.user_competitions
  .filter((uc) => uc.user_id === userId)
  .map((uc) => db.competitions.find((c) => c.competition_id === uc.competition_id))
  .filter(Boolean)
  .map((c) => ({ competition_id: c.competition_id, name: c.name }));

export function buildCandidate(db, profile, meId) {
  const campus = db.campuses.find((c) => c.campus_id === profile.campus_id);
  const major = db.majors.find((m) => m.major_id === profile.major_id);
  const competitions = competitionsOf(db, profile.user_id);
  const mine = new Set(competitionsOf(db, meId).map((c) => c.competition_id));
  return {
    user_id: profile.user_id,
    full_name: profile.full_name,
    bio: profile.bio ?? '',
    photo_path: profile.photo_path ?? null,
    batch_year: profile.batch_year,
    availability: profile.availability,
    commitment: profile.commitment,
    campus: campus ? { campus_id: campus.campus_id, name: campus.name } : null,
    major: major ? { major_id: major.major_id, name: major.name } : null,
    skills: db.user_skills
      .filter((us) => us.user_id === profile.user_id)
      .map((us) => db.skills.find((s) => s.skill_id === us.skill_id))
      .filter(Boolean)
      .map((s) => ({ skill_id: s.skill_id, name: s.name, category: s.category })),
    competitions,
    achievements: db.achievements
      .filter((a) => a.user_id === profile.user_id)
      .map((a) => ({ achievement_id: a.achievement_id, title: a.title, year: a.year, result: a.result })),
    shared_competitions: competitions.filter((c) => mine.has(c.competition_id)),
  };
}

const isMatched = (db, a, b) => db.matches.some((m) => (m.user1_id === a && m.user2_id === b) || (m.user1_id === b && m.user2_id === a));

function swipe(ctx, db, me, { p_target: target, p_like: like }) {
  if (target === me) return fail('cannot swipe yourself');
  if (!db.profiles.some((p) => p.user_id === target)) return fail('target does not exist');
  if (!db.swipes.some((s) => s.swiper_id === me && s.swiped_id === target)) {
    db.swipes.push({ swiper_id: me, swiped_id: target, is_like: Boolean(like), created_at: ctx.now().toISOString() });
  }
  const likes = (from, to) => db.swipes.some((s) => s.swiper_id === from && s.swiped_id === to && s.is_like);
  const mutual = like && likes(me, target) && likes(target, me);
  if (!mutual) { ctx.save(db); return ok({ matched: false, match_id: null }); }
  const [user1_id, user2_id] = [me, target].sort();
  let match = db.matches.find((m) => m.user1_id === user1_id && m.user2_id === user2_id);
  if (!match) {
    match = { match_id: ctx.nextId(db, 'matches'), user1_id, user2_id, created_at: ctx.now().toISOString() };
    db.matches.push(match);
  }
  ctx.save(db);
  return ok({ matched: true, match_id: match.match_id });
}

function getDeck(db, me, args) {
  const num = (v) => (v == null || v === '' ? null : Number(v));
  const campus = num(args.p_campus);
  const major = num(args.p_major);
  const skill = num(args.p_skill);
  const comp = num(args.p_competition);
  const asked = Number(args.p_limit ?? DEFAULT_LIMIT);
  const limit = Math.min(MAX_LIMIT, Math.max(1, Number.isFinite(asked) ? asked : DEFAULT_LIMIT));
  const swiped = new Set(db.swipes.filter((s) => s.swiper_id === me).map((s) => s.swiped_id));
  const pool = db.profiles.filter((p) => p.user_id !== me && !swiped.has(p.user_id) && !isMatched(db, me, p.user_id)
    && (campus == null || p.campus_id === campus)
    && (major == null || p.major_id === major)
    && (skill == null || db.user_skills.some((u) => u.user_id === p.user_id && u.skill_id === skill))
    && (comp == null || db.user_competitions.some((u) => u.user_id === p.user_id && u.competition_id === comp)));
  return ok(shuffled(pool).slice(0, limit).map((p) => buildCandidate(db, p, me)));
}

function myMatches(db, me) {
  const rows = db.matches.filter((m) => m.user1_id === me || m.user2_id === me).map((m) => {
    const otherId = m.user1_id === me ? m.user2_id : m.user1_id;
    const other = db.profiles.find((p) => p.user_id === otherId);
    const msgs = db.messages.filter((x) => x.match_id === m.match_id).sort((a, b) => (a.sent_at < b.sent_at ? -1 : 1));
    const last = msgs.at(-1);
    return {
      match_id: m.match_id,
      created_at: m.created_at,
      other: { user_id: otherId, full_name: other?.full_name ?? '', photo_path: other?.photo_path ?? null },
      last_message: last ? { body: last.body, sent_at: last.sent_at, sender_id: last.sender_id } : null,
      unread: false,
      activity: last ? last.sent_at : m.created_at,
    };
  });
  rows.sort((a, b) => (a.activity < b.activity ? 1 : -1));
  return ok(rows.map(({ activity, ...rest }) => rest));
}

function getProfilePage(db, me, userId) {
  const profile = db.profiles.find((p) => p.user_id === userId);
  if (!profile) return ok(null);
  const [a, b] = [me, userId].sort();
  const match = db.matches.find((m) => m.user1_id === a && m.user2_id === b);
  const candidate = buildCandidate(db, profile, me);
  const achievements = db.achievements
    .filter((x) => x.user_id === userId)
    .map((x) => ({ achievement_id: x.achievement_id, title: x.title, year: x.year, result: x.result, photo_paths: x.photo_paths ?? [] }));
  return ok({ ...candidate, achievements, is_me: userId === me, match_id: match?.match_id ?? null });
}

function getPosts(db, me, args) {
  const asked = Number(args.p_limit ?? DEFAULT_LIMIT);
  const limit = Math.min(MAX_LIMIT, Math.max(1, Number.isFinite(asked) ? asked : DEFAULT_LIMIT));
  const before = args.p_before_id == null ? null : Number(args.p_before_id);
  const rows = db.posts
    .filter((p) => p.user_id === args.p_user && (before == null || p.post_id < before))
    .sort((x, y) => y.post_id - x.post_id)
    .slice(0, limit)
    .map((p) => ({
      post_id: p.post_id,
      user_id: p.user_id,
      body: p.body,
      photo_path: p.photo_path ?? null,
      created_at: p.created_at,
      edited: p.edited_at != null,
      like_count: db.post_likes.filter((l) => l.post_id === p.post_id).length,
      liked_by_me: db.post_likes.some((l) => l.post_id === p.post_id && l.user_id === me),
    }));
  return ok(rows);
}

function resetPasses(ctx, db, me) {
  const before = db.swipes.length;
  db.swipes = db.swipes.filter((s) => !(s.swiper_id === me && !s.is_like));
  ctx.save(db);
  return ok(before - db.swipes.length);
}

export async function callRpc(ctx, name, args = {}) {
  await ctx.wait();
  if (ctx.offline()) return { data: null, error: { message: 'Failed to fetch' } };
  const me = ctx.uid();
  if (!me) return fail('not authenticated');
  const db = ctx.load();
  switch (name) {
    case 'swipe': return swipe(ctx, db, me, args);
    case 'get_deck': return getDeck(db, me, args);
    case 'get_profile': {
      const profile = db.profiles.find((p) => p.user_id === args.p_user);
      return ok(profile ? buildCandidate(db, profile, me) : null);
    }
    case 'get_profile_page': return getProfilePage(db, me, args.p_user);
    case 'get_posts': return getPosts(db, me, args);
    case 'reset_passes': return resetPasses(ctx, db, me);
    case 'has_unread': return ok(false);
    case 'mark_read': return ok(null);
    case 'get_my_matches': return myMatches(db, me);
    default: return fail(`mock: unknown rpc "${name}"`);
  }
}
