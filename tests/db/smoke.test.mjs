import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { sql, withTx } from './helpers.mjs';

after(async () => {
  await sql.end();
});

test('connects to database', async () => {
  const rows = await sql`select 1 as ok`;
  assert.equal(rows[0].ok, 1);
});

test('withTx rolls back', async () => {
  await withTx(async (tx) => {
    await tx`create table temp_probe (id int)`;
  });
  const [row] = await sql`select to_regclass('public.temp_probe') as t`;
  assert.equal(row.t, null);
});
