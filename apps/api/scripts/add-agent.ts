/**
 * Gives an existing Supabase Auth user access to /admin by adding (or updating) their `agents` row.
 * It never creates users or sets passwords: add the user first in Supabase → Authentication → Users.
 *
 *   npm run agent:add -- <email> "<display name>" [admin|agent]
 */
import { z } from 'zod';
import { AGENT_ROLES } from '@tapreview/shared';
import { createSupabaseClient } from '../src/repositories/supabase.js';
import { requireEnv } from './env.js';

const PAGE_SIZE = 200;

const argsSchema = z.tuple([z.email(), z.string().trim().min(1).max(80), z.enum(AGENT_ROLES).default('agent')]);

async function findUserId(client: ReturnType<typeof createSupabaseClient>, email: string): Promise<string | null> {
  for (let page = 1; ; page++) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage: PAGE_SIZE });
    if (error) throw error;
    const user = data.users.find((candidate) => candidate.email?.toLowerCase() === email.toLowerCase());
    if (user) return user.id;
    if (data.users.length < PAGE_SIZE) return null;
  }
}

async function main(): Promise<void> {
  const parsed = argsSchema.safeParse(process.argv.slice(2));
  if (!parsed.success) {
    console.error('Usage: npm run agent:add -- <email> "<display name>" [admin|agent]');
    process.exitCode = 1;
    return;
  }
  const [email, name, role] = parsed.data;
  const client = createSupabaseClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'));

  const userId = await findUserId(client, email);
  if (!userId) {
    console.error(`No Supabase user with email ${email}. Add them in Authentication → Users first, then run this again.`);
    process.exitCode = 1;
    return;
  }

  const { error } = await client.from('agents').upsert({ id: userId, name, role }, { onConflict: 'id' });
  if (error) throw error;
  console.log(`${email} can now sign in to /admin as ${role} "${name}".`);
}

await main();
