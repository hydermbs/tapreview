/**
 * Applies supabase/migrations/*.sql in name order, each in its own transaction, and records them in
 * public.schema_migrations so a migration never runs twice.
 *
 *   npm run db:migrate          apply pending migrations
 *   npm run db:migrate -- --dry-run   list pending migrations only
 *
 * Needs DATABASE_URL: Supabase → Connect → "Session pooler" URI (port 5432). The transaction pooler (6543)
 * cannot run these multi-statement files.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import postgres from 'postgres';
import { requireEnv } from './env.js';

// Migrations live at the repo root (supabase/), shared by every deployment.
const MIGRATIONS_DIR = path.join(import.meta.dirname, '..', '..', '..', 'supabase', 'migrations');
// Arbitrary constant: two migration runs at once wait for each other instead of racing.
const MIGRATION_LOCK_ID = 7_310_442;

async function listMigrationFiles(): Promise<string[]> {
  const entries = await readdir(MIGRATIONS_DIR);
  return entries.filter((name) => name.endsWith('.sql')).toSorted();
}

async function main(): Promise<void> {
  const isDryRun = process.argv.includes('--dry-run');
  const sql = postgres(requireEnv('DATABASE_URL'), { max: 1, prepare: false, onnotice: () => undefined });

  try {
    await sql`select pg_advisory_lock(${MIGRATION_LOCK_ID})`;
    await sql`create table if not exists public.schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
    await sql`alter table public.schema_migrations enable row level security`;
    await sql`revoke all on public.schema_migrations from anon, authenticated`;

    const applied = new Set((await sql<{ name: string }[]>`select name from public.schema_migrations`).map((row) => row.name));
    const pending = (await listMigrationFiles()).filter((name) => !applied.has(name));
    if (pending.length === 0) return console.log('Database is up to date.');
    if (isDryRun) return console.log(`Pending: ${pending.join(', ')}`);

    for (const name of pending) {
      const content = await readFile(path.join(MIGRATIONS_DIR, name), 'utf8');
      await sql.begin(async (transaction) => {
        await transaction.unsafe(content);
        await transaction`insert into public.schema_migrations (name) values (${name})`;
      });
      console.log(`Applied ${name}`);
    }
  } finally {
    await sql.end();
  }
}

await main();
