import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { sql, withTx, createUser } from './helpers.mjs';

after(() => sql.end());

test('signup creates exactly one profile with metadata', () => withTx(async (tx) => {
  const email = `nadia-${randomUUID()}@binus.ac.id`;
  const id = await createUser(tx, { email, full_name: 'Nadia Putri', batch_year: 2027, availability: 'high', commitment: 'to_win' });
  const rows = await tx`select * from public.profiles where user_id = ${id}`;
  assert.equal(rows.length, 1);
  const [p] = rows;
  assert.deepEqual([p.full_name, p.batch_year, p.email, p.availability, p.commitment], ['Nadia Putri', 2027, email, 'high', 'to_win']);
}));

test('signup with gmail is rejected', () => withTx(async (tx) => {
  await assert.rejects(createUser(tx, { email: 'a@gmail.com' }), /Only @binus.ac.id emails are allowed/);
}));

test('signup with a lookalike domain is rejected', () => withTx(async (tx) => {
  await assert.rejects(createUser(tx, { email: 'a@binus.ac.id.evil.com' }), /Only @binus.ac.id emails are allowed/);
}));

test('signup email check is case-insensitive', () => withTx(async (tx) => {
  const id = await createUser(tx, { email: `A-${randomUUID()}@BINUS.AC.ID` });
  const rows = await tx`select 1 from public.profiles where user_id = ${id}`;
  assert.equal(rows.length, 1);
}));

test('email cannot be changed via update', () => withTx(async (tx) => {
  const id = await createUser(tx);
  await assert.rejects(tx`update public.profiles set email = 'other@binus.ac.id' where user_id = ${id}`, /cannot be changed/);
}));

test('other profile columns can be updated', () => withTx(async (tx) => {
  const id = await createUser(tx);
  const rows = await tx`update public.profiles set bio = 'Hello' where user_id = ${id} returning bio`;
  assert.equal(rows[0].bio, 'Hello');
}));

test('login email cannot be changed, so the Binus rule cannot be bypassed later', () => withTx(async (tx) => {
  const id = await createUser(tx);
  await assert.rejects(tx`update auth.users set email = 'someone@gmail.com' where id = ${id}`, /cannot be changed/);
}));

test('other login updates still work', () => withTx(async (tx) => {
  const id = await createUser(tx, { confirmed: false });
  const result = await tx`update auth.users set email = email, email_confirmed_at = now() where id = ${id}`;
  assert.equal(result.count, 1);
}));
