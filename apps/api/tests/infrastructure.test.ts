import type { PostgrestError } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config.js';
import type { Stand } from '@tapreview/shared';
import { invalidatingAdmin, withStandCache } from '../src/repositories/cached.js';
import { createMemoryBackend } from '../src/repositories/memory.js';
import { toRepositoryError } from '../src/repositories/supabase.js';
import { RepositoryRejectedError, RepositoryUnavailableError, type Repository } from '../src/repositories/types.js';
import { TtlCache } from '../src/services/cache.js';

describe('TtlCache', () => {
  it('expires entries after the TTL', () => {
    let now = 1000;
    const cache = new TtlCache<string, number>(100, 10, () => now);
    cache.set('a', 1);
    now = 1099;
    expect(cache.get('a')).toBe(1);
    now = 1100;
    expect(cache.get('a')).toBeUndefined();
  });

  it('evicts the oldest entry at capacity but not when overwriting a key', () => {
    const cache = new TtlCache<string, number>(1000, 2);
    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('b', 3);
    expect(cache.get('a')).toBe(1);
    cache.set('c', 4);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('b')).toBe(3);
  });
});

describe('withStandCache', () => {
  const unboundStand: Stand = { id: 'DHRJ-STAND-001', status: 'deployed', locationNote: null, merchant: null };

  function countingRepository(stand: Stand | null) {
    const findStand = vi.fn(async () => stand);
    const repository: Repository = { findStand, recordEvents: async () => undefined };
    return { repository, findStand };
  }

  it('caches stands that are bound to a merchant', async () => {
    const seeded = createMemoryBackend({
      merchants: [{ id: 'm', name: 'M', category: 'cafe', ownerDisplayName: 'O', whatsappE164: '923000000009', googlePlaceId: 'P', status: 'active' }],
      stands: [{ id: 'DHRJ-STAND-001', status: 'deployed', merchantId: 'm' }],
    });
    const bound = await seeded.repository.findStand('DHRJ-STAND-001');
    const { repository, findStand } = countingRepository(bound);
    const cached = withStandCache(repository, 60_000);
    await cached.findStand('DHRJ-STAND-001');
    await cached.findStand('DHRJ-STAND-001');
    expect(findStand).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['unknown', null],
    ['unbound', unboundStand],
  ])('always reads %s stands live', async (_label, stand) => {
    const { repository, findStand } = countingRepository(stand);
    const cached = withStandCache(repository, 60_000);
    await cached.findStand('DHRJ-STAND-001');
    await cached.findStand('DHRJ-STAND-001');
    expect(findStand).toHaveBeenCalledTimes(2);
  });
});

describe('invalidatingAdmin', () => {
  it('makes a pause visible on the very next tap', async () => {
    const backend = createMemoryBackend({
      merchants: [{ id: 'm', name: 'M', category: 'cafe', ownerDisplayName: 'O', whatsappE164: '923000000009', googlePlaceId: 'PLACE_ID_LONG_ENOUGH', status: 'active' }],
      stands: [{ id: 'DHRJ-STAND-001', status: 'deployed', merchantId: 'm' }],
    });
    const repository = withStandCache(backend.repository, 60_000);
    const admin = invalidatingAdmin(backend.admin, repository.clear);

    expect((await repository.findStand('DHRJ-STAND-001'))?.merchant?.status).toBe('active');
    await admin.setMerchantStatus('m', 'paused', new Date());
    expect((await repository.findStand('DHRJ-STAND-001'))?.merchant?.status).toBe('paused');
  });
});

describe('toRepositoryError', () => {
  const postgrestError = (code: string) => ({ code, message: 'boom', details: '', hint: '' }) as unknown as PostgrestError;

  it.each(['23505', '23503', '22P05', '22001', 'PGRST116', 'PGRST202', 'PGRST301'])('treats %s as permanent', (code) => {
    expect(toRepositoryError('insert', postgrestError(code))).toBeInstanceOf(RepositoryRejectedError);
  });

  it.each(['57014', '08006', 'PGRST000', 'PGRST001', ''])('treats %s as transient', (code) => {
    expect(toRepositoryError('insert', postgrestError(code))).toBeInstanceOf(RepositoryUnavailableError);
  });
});

describe('loadConfig', () => {
  const supabaseEnv = {
    DATA_SOURCE: 'supabase',
    SUPABASE_URL: 'https://abc.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'key',
    SUPABASE_ANON_KEY: 'anon',
    EVENT_HASH_SECRET: 'a-long-enough-secret',
    PUBLIC_BASE_URL: 'https://tapreview.pk/',
  };

  it('defaults to a local, insecure memory setup', () => {
    expect(loadConfig({ DATA_SOURCE: 'memory' })).toMatchObject({ isSecure: false, publicBaseUrl: 'http://localhost:3000' });
  });

  it('turns on secure mode from an https public URL', () => {
    expect(loadConfig(supabaseEnv)).toMatchObject({ isSecure: true, publicBaseUrl: 'https://tapreview.pk' });
  });

  it.each(['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_ANON_KEY', 'EVENT_HASH_SECRET', 'PUBLIC_BASE_URL'] as const)(
    'refuses Supabase without %s, regardless of NODE_ENV',
    (key) => {
      const env: Record<string, string> = { ...supabaseEnv, NODE_ENV: 'development' };
      delete env[key];
      expect(() => loadConfig(env)).toThrow(key);
    },
  );
});
