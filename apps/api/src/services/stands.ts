import { SCAN_SOURCE_PARAMS, STAND_ID_PATTERN, type Merchant, type ScanSource, type Stand } from '@tapreview/shared';

export type StandState =
  | { readonly kind: 'not_found' }
  | { readonly kind: 'not_activated' }
  | { readonly kind: 'paused' }
  | { readonly kind: 'active'; readonly stand: Stand; readonly merchant: Merchant; readonly reviewUrl: string };

const SOURCE_BY_PARAM: ReadonlyMap<string, ScanSource> = new Map([...SCAN_SOURCE_PARAMS].map(([source, param]) => [param, source]));

export function normalizeStandId(raw: string): string | null {
  const standId = raw.trim().toUpperCase();
  return STAND_ID_PATTERN.test(standId) ? standId : null;
}

export function parseScanSource(query: unknown): ScanSource {
  return typeof query === 'string' ? (SOURCE_BY_PARAM.get(query) ?? 'unknown') : 'unknown';
}

export function googleReviewUrlFor(merchant: Merchant): string | null {
  if (merchant.googleReviewUrl) return merchant.googleReviewUrl;
  if (!merchant.googlePlaceId) return null;
  return `https://search.google.com/local/writereview?placeid=${encodeURIComponent(merchant.googlePlaceId)}`;
}

export function resolveStandState(stand: Stand | null): StandState {
  if (!stand || stand.status === 'retired') return { kind: 'not_found' };

  const { merchant } = stand;
  if (!merchant || stand.status === 'in_vault' || merchant.status === 'draft') return { kind: 'not_activated' };
  // Pausing stops routing at once: a paused shop sends no one to Google or WhatsApp.
  if (merchant.status === 'paused' || merchant.status === 'churned') return { kind: 'paused' };

  const reviewUrl = googleReviewUrlFor(merchant);
  if (!reviewUrl) return { kind: 'not_activated' };

  return { kind: 'active', stand, merchant, reviewUrl };
}
