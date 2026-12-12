import postgres from 'postgres';
import { readdirSync } from 'node:fs';
import { join, basename } from 'node:path';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set — copy .env.example to .env');
  process.exit(1);
}

const dir = 'supabase';
const arg = process.argv[2];
const files = arg
  ? [arg]
  : readdirSync(dir)
      .filter((f) => /^0[1-4].*\.sql$/.test(f))
      .sort()
      .map((f) => join(dir, f));

const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });

try {
  // One transaction: if any file fails, the database stays exactly as it was.
  await sql.begin(async (tx) => {
    for (const file of files) {
      console.log(`applying ${basename(file)}`);
      await tx.file(file);
    }
  });
  console.log('done');
} catch (err) {
  console.error(`failed, nothing was changed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await sql.end();
}
