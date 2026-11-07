/**
 * Checks a migrated Supabase project end to end without leaving any data behind:
 *  1. SQL functions, constraints and views, inside one transaction that is always rolled back.
 *  2. The anon key (public) can read and call nothing.
 *  3. The service-role key works through PostgREST, the same way the app uses it (read-only calls).
 *
 *   npm run db:verify
 */
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { createSupabaseAdminRepository } from '../src/repositories/supabase-admin.js';
import { createSupabaseClient, createSupabaseRepository } from '../src/repositories/supabase.js';
import { requireEnv } from './env.js';

const TEST_STAND = 'ZZTEST-STAND-001';

class RollbackSentinel extends Error {}

type Check = { readonly name: string; readonly ok: boolean; readonly detail?: string };
const checks: Check[] = [];

function record(name: string, ok: boolean, detail?: string): void {
  checks.push(detail === undefined ? { name, ok } : { name, ok, detail });
}

function errorCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : 'unknown';
}

async function verifySqlInRollback(sql: postgres.Sql): Promise<void> {
  await sql
    .begin(async (tx) => {
      await tx`insert into stands (id, status) values (${TEST_STAND}, 'in_vault')`;
      const [provisioned] = await tx<{ id: string }[]>`
        select provision_merchant(
          ${'Verify Test Shop'}::text, ${'cafe'}::merchant_category, ${null}::text, ${'Owner'}::text, ${'923000000099'}::text,
          ${'ChIJ_VERIFY_PLACE_ID_000'}::text, ${null}::text, ${TEST_STAND}::text, ${'Counter'}::text,
          ${2000}::integer, ${5}::integer, ${null}::payment_method, ${null}::uuid, ${'2026-01-01'}::date, ${5000}::integer
        ) as id`;
      const merchantId = provisioned?.id ?? '';
      record('provision_merchant binds the stand', merchantId.length === 36);

      const rebind = await tx
        .savepoint((savepoint) => savepoint`
          select provision_merchant(
            ${'Second Shop'}::text, ${'cafe'}::merchant_category, ${null}::text, ${'Owner'}::text, ${'923000000098'}::text,
            ${'ChIJ_VERIFY_PLACE_ID_001'}::text, ${null}::text, ${TEST_STAND}::text, ${null}::text,
            ${2000}::integer, ${5}::integer, ${null}::payment_method, ${null}::uuid, ${'2026-01-01'}::date, ${5000}::integer
          )`)
        .then(() => 'no error', errorCode);
      record('a second bind of the same stand is refused (TR409)', rebind === 'TR409', rebind);

      const [invoice] = await tx<{ status: string; amount_pkr: number }[]>`select status, amount_pkr from invoices where merchant_id = ${merchantId} and kind = 'setup'`;
      record('setup invoice created as due for PKR 5,000', invoice?.status === 'due' && invoice.amount_pkr === 5000);

      await tx`select mark_stand_deployed(${TEST_STAND}, now())`;
      await tx`select mark_stand_deployed(${TEST_STAND}, now())`;
      const [stand] = await tx<{ status: string }[]>`select status from stands where id = ${TEST_STAND}`;
      record('mark_stand_deployed is idempotent', stand?.status === 'deployed');

      await tx`select set_merchant_status(${merchantId}::uuid, 'paused', '2026-01-01T00:00:00Z')`;
      await tx`select set_merchant_status(${merchantId}::uuid, 'paused', '2026-02-01T00:00:00Z')`;
      const [paused] = await tx<{ paused_at: Date }[]>`select paused_at from merchants where id = ${merchantId}`;
      record('pausing twice keeps the first paused_at', paused?.paused_at.toISOString() === '2026-01-01T00:00:00.000Z');

      const eventId = randomUUID();
      const insertEvent = () => tx`
        insert into events (event_id, type, session_id, stand_id, merchant_id, source, ua_hash)
        values (${eventId}, 'scan', ${randomUUID()}, ${TEST_STAND}, ${merchantId}, 'nfc', 'verify')
        on conflict (event_id) do nothing`;
      await insertEvent();
      await insertEvent();
      const [overview] = await tx<{ scan_count: string }[]>`select scan_count from admin_stand_overview where id = ${TEST_STAND}`;
      record('duplicate event IDs are stored once; overview counts scans', overview?.scan_count === '1', overview?.scan_count);

      const [stats] = await tx<{ stats: { deployed_stands: number } }[]>`select admin_dashboard_stats() as stats`;
      record('admin_dashboard_stats returns counts', typeof stats?.stats.deployed_stands === 'number');

      const badPhone = await tx
        .savepoint((savepoint) => savepoint`update merchants set whatsapp_e164 = '911234567890' where id = ${merchantId}`)
        .then(() => 'no error', errorCode);
      record('non-Pakistani WhatsApp numbers are rejected by a check constraint', badPhone === '23514', badPhone);

      throw new RollbackSentinel();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollbackSentinel)) throw error;
    });

  const [leftover] = await sql<{ count: string }[]>`select count(*) from stands where id = ${TEST_STAND}`;
  record('test data rolled back', leftover?.count === '0');
}

async function verifyAnonIsLockedOut(url: string, anonKey: string): Promise<void> {
  const headers = { apikey: anonKey, Authorization: `Bearer ${anonKey}`, 'Content-Type': 'application/json' };
  const read = await fetch(`${url}/rest/v1/merchants?select=id&limit=1`, { headers });
  const readBody = read.ok ? ((await read.json()) as unknown[]) : null;
  record('anon key cannot read merchants', !read.ok || readBody?.length === 0, `HTTP ${read.status}`);

  const rpc = await fetch(`${url}/rest/v1/rpc/admin_dashboard_stats`, { method: 'POST', headers, body: '{}' });
  record('anon key cannot call admin functions', !rpc.ok, `HTTP ${rpc.status}`);
}

async function verifyServiceRole(url: string, serviceRoleKey: string): Promise<void> {
  const client = createSupabaseClient(url, serviceRoleKey);
  const stand = await createSupabaseRepository(client).findStand('ZZTEST-STAND-404');
  record('service role: stand lookup through PostgREST', stand === null);
  const stats = await createSupabaseAdminRepository(client).getDashboardStats();
  record('service role: dashboard stats through PostgREST', Number.isInteger(stats.standsInVault));
  const vault = await createSupabaseAdminRepository(client).listVaultStandIds();
  record('service role: vault listing through PostgREST', Array.isArray(vault), `${vault.length} stands in vault`);
}

async function main(): Promise<void> {
  const sql = postgres(requireEnv('DATABASE_URL'), { max: 1, prepare: false, onnotice: () => undefined });
  try {
    await verifySqlInRollback(sql);
  } finally {
    await sql.end();
  }
  const url = requireEnv('SUPABASE_URL').replace(/\/$/, '');
  await verifyAnonIsLockedOut(url, requireEnv('SUPABASE_ANON_KEY'));
  await verifyServiceRole(url, requireEnv('SUPABASE_SERVICE_ROLE_KEY'));

  checks.forEach((check) => console.log(`${check.ok ? 'PASS' : 'FAIL'}  ${check.name}${check.detail ? `  (${check.detail})` : ''}`));
  const failed = checks.filter((check) => !check.ok).length;
  console.log(failed === 0 ? `\nAll ${checks.length} checks passed.` : `\n${failed} of ${checks.length} checks failed.`);
  process.exitCode = failed === 0 ? 0 : 1;
}

await main();
