// In-browser fake of the supabase-js surface Binder uses. Loaded only when config.js has placeholder values.
import { fixtures, DEMO_PASSWORD } from './mock-data.js';
import { MockQuery, isMember } from './mock-query.js';
import { callRpc } from './mock-rpc.js';

const DB_KEY = 'binder-mock-db-v2';
const SESSION_KEY = 'binder-mock-session';
const BROADCAST_NAME = 'binder-mock';
const EMAIL_DOMAIN = '@binus.ac.id';
const MIN_PASSWORD = 8;
const REPLIES = [
  'Sounds good! When are you free to plan?',
  'Love that idea, let us do it.',
  'Great, I am in. Which competition first?',
  'Nice! Send me what you have so far.',
  'Haha yes, same here. Let us set up a call.',
  'Perfect, I will draft a plan tonight.',
];

const clone = (value) => JSON.parse(JSON.stringify(value));
const done = (data) => ({ data, error: null });
const failed = (error) => ({ data: null, error });

function seedDb() {
  const db = clone(fixtures);
  db.users = fixtures.profiles.map((p) => ({ id: p.user_id, email: p.email, password: DEMO_PASSWORD, confirmed: true }));
  db.seq = {};
  db.posts = [];
  db.post_likes = [];
  return db;
}

export function createMockClient(opts = {}) {
  const {
    storage = globalThis.localStorage, delayMs = 200, now = () => new Date(), broadcast = true, autoReplyMs = 1500,
  } = opts;
  const listeners = new Set();
  const channels = new Set();
  const objectUrls = new Map();
  const bus = broadcast && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(BROADCAST_NAME) : null;

  const load = () => {
    const raw = storage.getItem(DB_KEY);
    if (raw) return { posts: [], post_likes: [], ...JSON.parse(raw) };
    const db = seedDb();
    storage.setItem(DB_KEY, JSON.stringify(db));
    return db;
  };
  const save = (db) => storage.setItem(DB_KEY, JSON.stringify(db));
  const userOf = (db, id) => {
    const u = db.users.find((x) => x.id === id);
    return u ? { id: u.id, email: u.email } : null;
  };
  const sessionUserId = () => {
    const raw = storage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw).userId : null;
  };

  const dispatch = (table, row) => {
    if (!isMember(load(), row.match_id, sessionUserId())) return;
    for (const ch of channels) {
      for (const h of ch.handlers) {
        if (h.table === table && h.matches(row)) h.callback({ eventType: 'INSERT', schema: 'public', table, new: clone(row) });
      }
    }
  };

  const scheduleReply = (row) => {
    if (!autoReplyMs || row.sender_id !== sessionUserId()) return;
    const timer = setTimeout(() => {
      const db = load();
      const match = db.matches.find((m) => m.match_id === row.match_id);
      if (!match) return;
      const other = match.user1_id === row.sender_id ? match.user2_id : match.user1_id;
      const reply = {
        message_id: nextId(db, 'messages'), match_id: row.match_id, sender_id: other,
        body: REPLIES[Math.floor(Math.random() * REPLIES.length)], sent_at: now().toISOString(),
      };
      db.messages.push(reply);
      save(db);
      dispatch('messages', reply);
      bus?.postMessage({ table: 'messages', row: reply });
    }, autoReplyMs);
    timer.unref?.();
  };

  const nextId = (db, table) => {
    const pk = { matches: 'match_id', messages: 'message_id', achievements: 'achievement_id', posts: 'post_id' }[table] ?? `${table}_id`;
    const current = db.seq[table] ?? Math.max(0, ...db[table].map((r) => r[pk] ?? 0));
    db.seq[table] = current + 1;
    return db.seq[table];
  };

  const ctx = {
    load,
    save,
    nextId,
    now,
    uid: sessionUserId,
    wait: () => (delayMs ? new Promise((r) => setTimeout(r, delayMs)) : Promise.resolve()),
    offline: () => globalThis.navigator?.onLine === false,
    onInsert(table, row) {
      if (table !== 'messages') return;
      dispatch(table, row);
      bus?.postMessage({ table, row });
      scheduleReply(row);
    },
  };

  bus?.unref?.();
  if (bus) bus.onmessage = (e) => dispatch(e.data.table, e.data.row);
  if (typeof window !== 'undefined') {
    window.binderMockReset = () => {
      storage.removeItem(DB_KEY);
      storage.removeItem(SESSION_KEY);
      window.location.reload();
    };
  }

  const fire = (event, session) => listeners.forEach((cb) => cb(event, session));
  const sessionFor = (user) => ({ user, access_token: 'mock' });

  const auth = {
    async signUp({ email, password, options = {} }) {
      await ctx.wait();
      if (ctx.offline()) return failed({ message: 'Failed to fetch' });
      const db = load();
      const address = String(email ?? '').trim().toLowerCase();
      if (!address.endsWith(EMAIL_DOMAIN)) return failed({ message: 'Database error saving new user' });
      if (db.users.some((u) => u.email.toLowerCase() === address)) return failed({ message: 'User already registered' });
      if (String(password ?? '').length < MIN_PASSWORD) return failed({ message: 'Password should be at least 8 characters.' });
      const meta = options.data ?? {};
      const id = globalThis.crypto.randomUUID();
      db.users.push({ id, email: address, password, confirmed: true });
      db.profiles.push({
        user_id: id, email: address, full_name: meta.full_name ?? '', bio: '', photo_path: null,
        campus_id: meta.campus_id, major_id: meta.major_id, batch_year: meta.batch_year,
        availability: meta.availability, commitment: meta.commitment, created_at: now().toISOString(),
      });
      save(db);
      return done({ user: { id, email: address }, session: null });
    },
    async signInWithPassword({ email, password }) {
      await ctx.wait();
      if (ctx.offline()) return failed({ message: 'Failed to fetch' });
      const db = load();
      const address = String(email ?? '').trim().toLowerCase();
      const found = db.users.find((u) => u.email.toLowerCase() === address && u.password === password);
      if (!found) return failed({ message: 'Invalid login credentials' });
      if (!found.confirmed) return failed({ message: 'Email not confirmed' });
      storage.setItem(SESSION_KEY, JSON.stringify({ userId: found.id }));
      const user = { id: found.id, email: found.email };
      fire('SIGNED_IN', sessionFor(user));
      return done({ user, session: sessionFor(user) });
    },
    async getSession() {
      await ctx.wait();
      const user = userOf(load(), sessionUserId());
      return done({ session: user ? sessionFor(user) : null });
    },
    async getUser() {
      await ctx.wait();
      return done({ user: userOf(load(), sessionUserId()) });
    },
    async signOut() {
      await ctx.wait();
      storage.removeItem(SESSION_KEY);
      fire('SIGNED_OUT', null);
      return { error: null };
    },
    onAuthStateChange(callback) {
      listeners.add(callback);
      return { data: { subscription: { unsubscribe: () => listeners.delete(callback) } } };
    },
  };

  const objectUrlFor = (path) => objectUrls.get(String(path).split('?')[0]) ?? '';
  const storageApi = {
    from: () => ({
      async upload(path, file) {
        await ctx.wait();
        objectUrls.set(path, URL.createObjectURL(file));
        return done({ path });
      },
      getPublicUrl: (path) => ({ data: { publicUrl: objectUrlFor(path) } }),
    }),
  };

  const makeChannel = () => {
    const ch = { handlers: [] };
    ch.on = (_type, spec, callback) => {
      const [col, value] = String(spec.filter ?? '').split('=eq.');
      ch.handlers.push({
        table: spec.table,
        callback,
        matches: (row) => !spec.filter || String(row[col]) === value,
      });
      return ch;
    };
    ch.subscribe = (cb) => { channels.add(ch); cb?.('SUBSCRIBED'); return ch; };
    return ch;
  };

  return {
    auth,
    storage: storageApi,
    from: (table) => new MockQuery(ctx, table),
    rpc: (name, args) => callRpc(ctx, name, args),
    channel: () => makeChannel(),
    removeChannel: async (ch) => { channels.delete(ch); return 'ok'; },
  };
}
