// Chainable, thenable fake of the PostgREST query builder, with RLS emulation (design.md 4.4).
export const TABLES = {
  campuses: { pk: 'campus_id', cols: ['campus_id', 'name'] },
  majors: { pk: 'major_id', cols: ['major_id', 'name'] },
  skills: { pk: 'skill_id', cols: ['skill_id', 'name', 'category'] },
  profiles: { pk: null, cols: ['user_id', 'email', 'full_name', 'bio', 'photo_path', 'campus_id', 'major_id', 'batch_year', 'availability', 'commitment', 'created_at'] },
  user_skills: { pk: null, cols: ['user_id', 'skill_id'], unique: ['user_id', 'skill_id'] },
  competitions: { pk: 'competition_id', cols: ['competition_id', 'name', 'organizer', 'category', 'description', 'registration_deadline', 'event_date', 'max_team_size', 'link'] },
  user_competitions: { pk: null, cols: ['user_id', 'competition_id', 'joined_at'], unique: ['user_id', 'competition_id'], stamp: 'joined_at' },
  achievements: { pk: 'achievement_id', cols: ['achievement_id', 'user_id', 'title', 'year', 'result', 'photo_paths'] },
  swipes: { pk: null, cols: ['swiper_id', 'swiped_id', 'is_like', 'created_at'] },
  matches: { pk: 'match_id', cols: ['match_id', 'user1_id', 'user2_id', 'created_at'], stamp: 'created_at' },
  posts: { pk: 'post_id', cols: ['post_id', 'user_id', 'body', 'photo_path', 'created_at', 'edited_at'], stamp: 'created_at' },
  post_likes: { pk: null, cols: ['post_id', 'user_id', 'created_at'], unique: ['post_id', 'user_id'], stamp: 'created_at' },
  messages: { pk: 'message_id', cols: ['message_id', 'match_id', 'sender_id', 'body', 'sent_at'], stamp: 'sent_at' },
};
const EMBEDS = {
  profiles: { campuses: 'campus_id', majors: 'major_id' },
  user_skills: { skills: 'skill_id' },
  user_competitions: { competitions: 'competition_id' },
};
const OWN_WRITE = { user_skills: 'user_id', user_competitions: 'user_id', achievements: 'user_id', profiles: 'user_id', posts: 'user_id', post_likes: 'user_id' };
const OWN_READ = { swipes: 'swiper_id' };

const PUBLIC_LOOKUPS = ['campuses', 'majors', 'skills'];
const NUMERIC_COLS = ['post_id', 'match_id', 'message_id', 'achievement_id', 'campus_id', 'major_id', 'skill_id', 'competition_id', 'year', 'batch_year', 'max_team_size'];
const same = (a, b) => String(a) === String(b);

function coerceNumbers(row) {
  for (const col of NUMERIC_COLS) {
    if (typeof row[col] === 'string' && row[col].trim() !== '' && Number.isFinite(Number(row[col]))) row[col] = Number(row[col]);
  }
  return row;
}

const RLS_ERROR = { code: '42501', message: 'new row violates row-level security policy' };
const MAX_BIO = 300;
const MAX_BODY = 1000;

const fail = (error) => ({ data: null, error });
const unsupported = (cols) => fail({ message: `mock: unsupported select "${cols}"` });

export function isMember(db, matchId, uid) {
  return db.matches.some((m) => String(m.match_id) === String(matchId) && (m.user1_id === uid || m.user2_id === uid));
}

function canRead(db, table, row, uid) {
  if (!uid) return PUBLIC_LOOKUPS.includes(table);
  if (OWN_READ[table]) return row[OWN_READ[table]] === uid;
  if (table === 'matches') return row.user1_id === uid || row.user2_id === uid;
  if (table === 'messages') return isMember(db, row.match_id, uid);
  return true;
}

function splitTop(text) {
  const parts = [];
  let depth = 0;
  let start = 0;
  [...text].forEach((ch, i) => {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) { parts.push(text.slice(start, i)); start = i + 1; }
  });
  parts.push(text.slice(start));
  return parts.map((p) => p.trim()).filter(Boolean);
}

// Returns a list of { alias, from, cols|null } plus plain columns, or null when unsupported.
export function parseSelect(table, text) {
  const out = { star: false, cols: [], embeds: [] };
  for (const token of splitTop(text || '*')) {
    const m = /^(?:(\w+):)?(\w+)\(([\w\s,*]*)\)$/.exec(token);
    if (m) {
      const [, alias, rel, inner] = m;
      const fk = EMBEDS[table]?.[rel];
      const relCols = inner.split(',').map((c) => c.trim()).filter(Boolean);
      const bad = relCols.some((c) => c !== '*' && !TABLES[rel].cols.includes(c));
      if (!fk || !relCols.length || bad) return null;
      out.embeds.push({ alias: alias || rel, rel, fk, cols: relCols });
    } else if (token === '*') out.star = true;
    else if (TABLES[table].cols.includes(token)) out.cols.push(token);
    else return null;
  }
  return out;
}

const pick = (row, cols) => (cols.includes('*') ? { ...row } : Object.fromEntries(cols.map((c) => [c, row[c]])));

function project(db, table, row, spec) {
  const base = spec.star ? { ...row } : pick(row, spec.cols);
  for (const e of spec.embeds) {
    const target = db[e.rel].find((r) => r[TABLES[e.rel].pk] === row[e.fk]);
    base[e.alias] = target ? pick(target, e.cols) : null;
  }
  return base;
}

function validate(table, row, op) {
  if (table === 'profiles' && row.bio != null && String(row.bio).length > MAX_BIO) {
    return { code: '23514', message: 'new row for relation "profiles" violates check constraint "profiles_bio_check"' };
  }
  if (table === 'profiles' && row.batch_year != null && (row.batch_year < 2015 || row.batch_year > 2035)) {
    return { code: '23514', message: 'new row for relation "profiles" violates check constraint "profiles_batch_year_check"' };
  }
  if (table === 'achievements' && (op === 'insert' || 'year' in row) && (row.year < 2010 || row.year > 2035)) {
    return { code: '23514', message: 'new row for relation "achievements" violates check constraint "achievements_year_check"' };
  }
  if (table === 'posts' && (op === 'insert' || 'body' in row)) {
    const body = String(row.body ?? '');
    if (body.trim() === '' || body.length > MAX_BODY) {
      return { code: '23514', message: 'new row for relation "posts" violates check constraint "posts_body_len_chk"' };
    }
  }
  if (table === 'messages' && op === 'insert') {
    const len = row.body.length;
    if (len < 1 || len > MAX_BODY) {
      return { code: '23514', message: 'new row for relation "messages" violates check constraint "messages_body_check"' };
    }
  }
  return null;
}

export class MockQuery {
  constructor(ctx, table) {
    this.ctx = ctx;
    this.table = table;
    this.op = 'select';
    this.cols = '*';
    this.returning = true;
    this.filters = [];
    this.sort = null;
    this.max = null;
    this.mode = 'many';
    this.payload = null;
  }

  select(cols = '*') {
    if (this.op === 'select') this.cols = cols;
    else { this.returning = true; this.cols = cols; }
    return this;
  }

  insert(rows) { return this.#write('insert', rows); }
  update(patch) { return this.#write('update', patch); }
  delete() { return this.#write('delete', null); }
  match(obj) { return this.#filter((r) => Object.entries(obj).every(([k, v]) => same(r[k], v))); }
  eq(col, v) { return this.#filter((r) => same(r[col], v)); }
  neq(col, v) { return this.#filter((r) => !same(r[col], v)); }
  in(col, arr) { return this.#filter((r) => arr.some((v) => same(v, r[col]))); }
  order(col, { ascending = true } = {}) { this.sort = { col, ascending }; return this; }
  limit(n) { this.max = n; return this; }
  single() { this.mode = 'single'; return this; }
  maybeSingle() { this.mode = 'maybe'; return this; }

  then(resolve, reject) { return this.#run().then(resolve, reject); }

  #write(op, payload) {
    this.op = op;
    this.payload = payload;
    this.returning = false;
    return this;
  }

  #filter(fn) { this.filters.push(fn); return this; }

  async #run() {
    await this.ctx.wait();
    if (this.ctx.offline()) return fail({ message: 'Failed to fetch' });
    const db = this.ctx.load();
    const result = this.op === 'select' ? this.#read(db) : this.#mutate(db);
    return this.#shape(result);
  }

  #shape(result) {
    if (result.error || this.mode === 'many') return result;
    const rows = result.data ?? [];
    if (rows.length === 1) return { data: rows[0], error: null };
    if (rows.length === 0 && this.mode === 'maybe') return { data: null, error: null };
    return fail({ message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' });
  }

  #matching(db) {
    const uid = this.ctx.uid();
    return db[this.table].filter((r) => canRead(db, this.table, r, uid) && this.filters.every((f) => f(r)));
  }

  #sorted(rows) {
    let out = rows;
    if (this.sort) {
      const { col, ascending } = this.sort;
      const dir = ascending ? 1 : -1;
      out = [...rows].sort((a, b) => (a[col] < b[col] ? -dir : a[col] > b[col] ? dir : 0));
    }
    return this.max == null ? out : out.slice(0, this.max);
  }

  #read(db) {
    const spec = parseSelect(this.table, this.cols);
    if (!spec) return unsupported(this.cols);
    const rows = this.#sorted(this.#matching(db));
    return { data: rows.map((r) => project(db, this.table, r, spec)), error: null };
  }

  #returnRows(db, rows) {
    if (!this.returning) return { data: null, error: null };
    const spec = parseSelect(this.table, this.cols);
    if (!spec) return unsupported(this.cols);
    return { data: rows.map((r) => project(db, this.table, r, spec)), error: null };
  }

  #mutate(db) {
    const uid = this.ctx.uid();
    const own = OWN_WRITE[this.table];
    if (!uid) return fail(RLS_ERROR);
    if (this.op === 'insert') return this.#insert(db, uid);
    if (!own) return fail(RLS_ERROR);
    const targets = this.#matching(db).filter((r) => r[own] === uid);
    if (this.op === 'update') return this.#update(db, targets);
    db[this.table] = db[this.table].filter((r) => !targets.includes(r));
    if (this.table === 'posts') db.post_likes = db.post_likes.filter((l) => !targets.some((t) => t.post_id === l.post_id));
    this.ctx.save(db);
    return this.#returnRows(db, targets);
  }

  #update(db, targets) {
    const patch = coerceNumbers({ ...this.payload });
    if (this.table === 'profiles' && ('user_id' in patch || 'email' in patch)) return fail(RLS_ERROR);
    const invalid = validate(this.table, patch, 'update');
    if (invalid) return fail(invalid);
    const changed = (r) => this.table === 'posts' && ['body', 'photo_path'].some((k) => k in patch && patch[k] !== r[k]);
    const updated = targets.map((r) => Object.assign(r, patch, changed(r) && { edited_at: this.ctx.now().toISOString() }));
    this.ctx.save(db);
    return this.#returnRows(db, updated);
  }

  #canInsert(db, row, uid) {
    const own = OWN_WRITE[this.table];
    if (this.table === 'messages') return row.sender_id === uid && isMember(db, row.match_id, uid);
    return Boolean(own) && this.table !== 'profiles' && row[own] === uid;
  }

  #insert(db, uid) {
    const incoming = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((r) => coerceNumbers({ ...r }));
    const def = TABLES[this.table];
    const added = [];
    for (const row of incoming) {
      if (!this.#canInsert(db, row, uid)) return fail(RLS_ERROR);
      if (this.table === 'messages') row.body = String(row.body ?? '').trim();
      const invalid = validate(this.table, row, 'insert');
      if (invalid) return fail(invalid);
      if (def.unique && db[this.table].some((r) => def.unique.every((k) => r[k] === row[k]))) {
        return fail({ code: '23505', message: 'duplicate key value violates unique constraint' });
      }
      if (this.table === 'posts') Object.assign(row, { photo_path: row.photo_path ?? null, edited_at: null });
      if (this.table === 'achievements') row.photo_paths = row.photo_paths ?? [];
      if (def.pk) row[def.pk] = this.ctx.nextId(db, this.table);
      if (def.stamp) row[def.stamp] = this.ctx.now().toISOString();
      db[this.table].push(row);
      added.push(row);
    }
    this.ctx.save(db);
    added.forEach((row) => this.ctx.onInsert(this.table, row));
    return this.#returnRows(db, added);
  }
}
