import { z } from 'zod';

const DEV_HASH_SECRET = 'dev-only-secret-not-for-production';

const envSchema = z
  .object({
    PORT: z.coerce.number().int().positive().default(3000),
    PUBLIC_BASE_URL: z.url().optional(),
    DATA_SOURCE: z.enum(['memory', 'supabase']).default('supabase'),
    SEED_PATH: z.string().default('data/seed.json'),
    SUPABASE_URL: z.url().optional(),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
    SUPABASE_ANON_KEY: z.string().min(1).optional(),
    EVENT_HASH_SECRET: z.string().min(16).optional(),
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    /** Extra web origins allowed to write (comma-separated), e.g. https://www.tapreview.pk. PUBLIC_BASE_URL is always allowed. */
    ALLOWED_ORIGINS: z.string().default(''),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  })
  .superRefine((env, context) => {
    // Real customer data must never fall back to dev defaults, whatever NODE_ENV says.
    if (env.DATA_SOURCE !== 'supabase') return;
    const required = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_ANON_KEY', 'EVENT_HASH_SECRET', 'PUBLIC_BASE_URL'] as const;
    required
      .filter((key) => !env[key])
      .forEach((key) => context.addIssue({ code: 'custom', path: [key], message: `${key} is required when DATA_SOURCE=supabase` }));
  });

export type DataSourceConfig =
  | { readonly kind: 'memory'; readonly seedPath: string }
  | { readonly kind: 'supabase'; readonly url: string; readonly serviceRoleKey: string; readonly anonKey: string };

export interface AppConfig {
  /** Served over HTTPS: cookies get `Secure` and the CSP upgrades insecure requests. */
  readonly isSecure: boolean;
  readonly port: number;
  readonly publicBaseUrl: string;
  /** Web origins whose writes are accepted: PUBLIC_BASE_URL's origin plus ALLOWED_ORIGINS. */
  readonly allowedOrigins: readonly string[];
  readonly dataSource: DataSourceConfig;
  readonly eventHashSecret: string;
  readonly trustProxy: number;
  readonly logLevel: string;
}

function toDataSource(env: z.infer<typeof envSchema>): DataSourceConfig {
  if (env.DATA_SOURCE === 'memory') return { kind: 'memory', seedPath: env.SEED_PATH };
  return {
    kind: 'supabase',
    url: env.SUPABASE_URL ?? '',
    serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY ?? '',
    anonKey: env.SUPABASE_ANON_KEY ?? '',
  };
}

function allowedOriginsOf(publicBaseUrl: string, extra: string): string[] {
  const origins = [publicBaseUrl, ...extra.split(',')]
    .map((value) => value.trim())
    .filter((value) => URL.canParse(value))
    .map((value) => new URL(value).origin);
  return [...new Set(origins)];
}

export function loadConfig(source: NodeJS.ProcessEnv): AppConfig {
  const env = envSchema.parse(source);
  const publicBaseUrl = (env.PUBLIC_BASE_URL ?? `http://localhost:${env.PORT}`).replace(/\/$/, '');
  return {
    isSecure: publicBaseUrl.startsWith('https://'),
    port: env.PORT,
    publicBaseUrl,
    allowedOrigins: allowedOriginsOf(publicBaseUrl, env.ALLOWED_ORIGINS),
    dataSource: toDataSource(env),
    eventHashSecret: env.EVENT_HASH_SECRET ?? DEV_HASH_SECRET,
    trustProxy: env.TRUST_PROXY,
    logLevel: env.LOG_LEVEL,
  };
}
