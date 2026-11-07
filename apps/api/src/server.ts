import { pino } from 'pino';
import { createApp, type AppDependencies } from './app.js';
import { createSupabaseAuth } from './auth/supabase.js';
import { loadConfig, type DataSourceConfig } from './config.js';
import { invalidatingAdmin, withStandCache } from './repositories/cached.js';
import { loadMemoryBackend } from './repositories/memory.js';
import { createSupabaseAdminRepository } from './repositories/supabase-admin.js';
import { createSupabaseClient, createSupabaseRepository } from './repositories/supabase.js';

const STAND_CACHE_TTL_MS = 60_000;

type Backend = Pick<AppDependencies, 'repository' | 'admin' | 'auth'>;

async function createBackend(dataSource: DataSourceConfig): Promise<Backend> {
  if (dataSource.kind === 'memory') return loadMemoryBackend(dataSource.seedPath);
  const serviceClient = createSupabaseClient(dataSource.url, dataSource.serviceRoleKey);
  return {
    repository: createSupabaseRepository(serviceClient),
    admin: createSupabaseAdminRepository(serviceClient),
    auth: createSupabaseAuth({ url: dataSource.url, anonKey: dataSource.anonKey, serviceClient }),
  };
}

const config = loadConfig(process.env);
const logger = pino({ level: config.logLevel, redact: ['req.headers.cookie', 'res.headers["set-cookie"]'] });
const backend = await createBackend(config.dataSource);
const repository = withStandCache(backend.repository, STAND_CACHE_TTL_MS);
const app = createApp({ ...backend, repository, admin: invalidatingAdmin(backend.admin, repository.clear), config, logger });

const server = app.listen(config.port, () => {
  logger.info({ port: config.port, dataSource: config.dataSource.kind }, 'TapReview listening');
});

function shutdown(signal: string): void {
  logger.info({ signal }, 'shutting down');
  server.close(() => process.exit(0));
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
