const HINTS: ReadonlyMap<string, string> = new Map([
  ['DATABASE_URL', 'Supabase → Connect → Session pooler URI (port 5432)'],
  ['SUPABASE_URL', 'Supabase → Project Settings → Data API → Project URL'],
  ['SUPABASE_SERVICE_ROLE_KEY', 'Supabase → Project Settings → API Keys → service_role (secret)'],
  ['SUPABASE_ANON_KEY', 'Supabase → Project Settings → API Keys → anon (public)'],
]);

/** Reads a required variable from the environment (load it with `--env-file=.env`) without ever printing its value. */
export function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (value) return value;
  throw new Error(`${name} is not set in .env${HINTS.has(name) ? ` (${HINTS.get(name)})` : ''}`);
}
