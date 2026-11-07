import { describe, expect, it } from 'vitest';
import type { Merchant, Stand } from '@tapreview/shared';
import { googleReviewUrlFor, normalizeStandId, parseScanSource, resolveStandState } from '../src/services/stands.js';

const NOW = new Date('2026-11-06T10:00:00Z');

function merchant(overrides: Partial<Merchant> = {}): Merchant {
  return {
    id: 'm1',
    name: 'Al-Madina Sweets',
    category: 'sweets',
    branchNote: null,
    ownerDisplayName: 'Rahim',
    ownerPhotoUrl: null,
    logoUrl: null,
    whatsappE164: '923000000001',
    googlePlaceId: 'PLACE_1',
    googleReviewUrl: null,
    status: 'active',
    pausedAt: null,
    ...overrides,
  };
}

function stand(overrides: Partial<Stand> = {}): Stand {
  return { id: 'DHRJ-STAND-012', status: 'deployed', locationNote: null, merchant: merchant(), ...overrides };
}

describe('normalizeStandId', () => {
  it.each([
    ['dhrj-stand-012', 'DHRJ-STAND-012'],
    ['  KHI-STAND-00001 ', 'KHI-STAND-00001'],
  ])('accepts %s', (raw, expected) => {
    expect(normalizeStandId(raw)).toBe(expected);
  });

  it.each(['', 'dhoraji-001', 'DHRJ-STAND-12', 'DHRJ-STAND-012/../x', '__proto__'])('rejects %s', (raw) => {
    expect(normalizeStandId(raw)).toBeNull();
  });
});

describe('parseScanSource', () => {
  it.each([
    ['n', 'nfc'],
    ['q', 'qr'],
    ['x', 'unknown'],
    ['constructor', 'unknown'],
    [undefined, 'unknown'],
    [['n'], 'unknown'],
  ])('maps %s to %s', (query, expected) => {
    expect(parseScanSource(query)).toBe(expected);
  });
});

describe('googleReviewUrlFor', () => {
  it('prefers the stored review URL', () => {
    expect(googleReviewUrlFor(merchant({ googleReviewUrl: 'https://g.page/r/abc/review' }))).toBe('https://g.page/r/abc/review');
  });

  it('builds the write-review deep link from the place ID', () => {
    expect(googleReviewUrlFor(merchant({ googlePlaceId: 'ChIJ a&b' }))).toBe(
      'https://search.google.com/local/writereview?placeid=ChIJ%20a%26b',
    );
  });

  it('returns null without either', () => {
    expect(googleReviewUrlFor(merchant({ googlePlaceId: null }))).toBeNull();
  });
});

describe('resolveStandState', () => {
  const kindOf = (value: Stand | null) => resolveStandState(value).kind;

  it('is not_found for a missing or retired stand', () => {
    expect(kindOf(null)).toBe('not_found');
    expect(kindOf(stand({ status: 'retired' }))).toBe('not_found');
  });

  it('is not_activated for an unbound, vaulted, draft or review-less stand', () => {
    expect(kindOf(stand({ merchant: null, status: 'assigned' }))).toBe('not_activated');
    expect(kindOf(stand({ status: 'in_vault' }))).toBe('not_activated');
    expect(kindOf(stand({ merchant: merchant({ status: 'draft' }) }))).toBe('not_activated');
    expect(kindOf(stand({ merchant: merchant({ googlePlaceId: null }) }))).toBe('not_activated');
  });

  it('stops routing as soon as the merchant is paused or churned', () => {
    expect(kindOf(stand({ merchant: merchant({ status: 'paused', pausedAt: NOW }) }))).toBe('paused');
    expect(kindOf(stand({ merchant: merchant({ status: 'paused', pausedAt: null }) }))).toBe('paused');
    expect(kindOf(stand({ merchant: merchant({ status: 'churned' }) }))).toBe('paused');
  });

  it('is active for an assigned or deployed stand with an active merchant', () => {
    const state = resolveStandState(stand({ status: 'assigned' }));
    expect(state).toMatchObject({ kind: 'active', reviewUrl: 'https://search.google.com/local/writereview?placeid=PLACE_1' });
  });
});
