import postgres from 'postgres';
import { randomUUID } from 'node:crypto';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set — copy .env.example to .env');
}

export const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });

const ROLLBACK = Symbol('rollback');

/** Runs fn inside a transaction that is always rolled back. */
export async function withTx(fn) {
  try {
    await sql.begin(async (tx) => {
      await fn(tx);
      throw ROLLBACK;
    });
  } catch (err) {
    if (err !== ROLLBACK) throw err;
  }
}

export async function asUser(tx, userId) {
  await tx`set local role authenticated`;
  const claims = JSON.stringify({ sub: userId, role: 'authenticated' });
  await tx`select set_config('request.jwt.claims', ${claims}, true)`;
}

export async function asAdmin(tx) {
  await tx`reset role`;
}

// Table/column names per docs/design.md §3 (public.campuses, public.majors).
/** Ensures one campus and one major exist; returns their (min) ids. */
export async function ensureLookups(tx) {
  await tx`insert into campuses (name) values ('Test Campus') on conflict (name) do nothing`;
  await tx`insert into majors (name) values ('Test Major') on conflict (name) do nothing`;
  const [{ campus_id }] = await tx`select min(campus_id) as campus_id from campuses`;
  const [{ major_id }] = await tx`select min(major_id) as major_id from majors`;
  return { campusId: campus_id, majorId: major_id };
}

export async function createUser(tx, overrides = {}) {
  const id = randomUUID();
  const email = overrides.email ?? `test-${randomUUID()}@binus.ac.id`;
  let { campus_id: campusId, major_id: majorId } = overrides;
  if (campusId === undefined || majorId === undefined) {
    const lookups = await ensureLookups(tx);
    campusId ??= lookups.campusId;
    majorId ??= lookups.majorId;
  }
  const meta = {
    full_name: overrides.full_name ?? 'Test User',
    campus_id: campusId,
    major_id: majorId,
    batch_year: overrides.batch_year ?? 2027,
    availability: overrides.availability ?? 'medium',
    commitment: overrides.commitment ?? 'for_experience',
  };
  await tx`
    insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
    values (${id}, ${email}, ${overrides.confirmed === false ? null : new Date()}, ${tx.json(meta)})`;
  return id;
}
