import type { Stand } from '@tapreview/shared';
import { TtlCache } from '../services/cache.js';
import type { AdminRepository, Repository } from './types.js';

export interface CachedRepository extends Repository {
  /** Drops every cached stand, so the next tap reads the database. */
  clear(): void;
}

// Only stands bound to a merchant are cached, so unknown, vaulted or freshly provisioned stands are
// always read live. Admin changes clear the cache (see invalidatingAdmin); ttlMs bounds anything else,
// e.g. an edit made directly in the database, or another server instance's admin change.
export function withStandCache(repository: Repository, ttlMs: number): CachedRepository {
  const cache = new TtlCache<string, Stand>(ttlMs);
  return {
    async findStand(standId) {
      const cached = cache.get(standId);
      if (cached) return cached;
      const stand = await repository.findStand(standId);
      if (stand?.merchant) cache.set(standId, stand);
      return stand;
    },
    recordEvents: (rows) => repository.recordEvents(rows),
    clear: () => cache.clear(),
  };
}

/** Admin repository whose changes that affect customer pages (bind, pause/resume, deploy) clear the stand cache. */
export function invalidatingAdmin(admin: AdminRepository, clearCache: () => void): AdminRepository {
  return {
    ...admin,
    async provisionMerchant(request) {
      const merchantId = await admin.provisionMerchant(request);
      clearCache();
      return merchantId;
    },
    async setMerchantStatus(merchantId, status, at) {
      await admin.setMerchantStatus(merchantId, status, at);
      clearCache();
    },
    async markStandDeployed(standId, at) {
      await admin.markStandDeployed(standId, at);
      clearCache();
    },
  };
}
