import { POSITIVE_RATING_MIN, SCAN_SOURCE_PARAMS, type ScanSource } from '@tapreview/shared';

export interface Visit {
  readonly source: ScanSource;
  readonly isPreview: boolean;
}

const SOURCE_BY_PARAM: ReadonlyMap<string, ScanSource> = new Map([...SCAN_SOURCE_PARAMS].map(([source, param]) => [param, source]));

export function visitFrom(search: URLSearchParams): Visit {
  return { source: SOURCE_BY_PARAM.get(search.get('s') ?? '') ?? 'unknown', isPreview: search.get('preview') === '1' };
}

function visitQuery(visit: Visit): URLSearchParams {
  const query = new URLSearchParams();
  const sourceParam = SCAN_SOURCE_PARAMS.get(visit.source);
  if (sourceParam) query.set('s', sourceParam);
  if (visit.isPreview) query.set('preview', '1');
  return query;
}

function withQuery(path: string, query: URLSearchParams): string {
  const search = query.toString();
  return search ? `${path}?${search}` : path;
}

export function ratingPath(standId: string, visit: Visit): string {
  return withQuery(`/r/${encodeURIComponent(standId)}`, visitQuery(visit));
}

export function feedbackPath(standId: string, visit: Visit, stars: number): string {
  const query = visitQuery(visit);
  query.set('stars', String(stars));
  return withQuery(`/r/${encodeURIComponent(standId)}/feedback`, query);
}

/** The API call for a stand page; `view=feedback` stops the feedback page from counting a second scan. */
export function publicStandApiPath(standId: string, visit: Visit, view: 'rating' | 'feedback'): string {
  const query = visitQuery(visit);
  query.set('view', view);
  return withQuery(`/api/public/stands/${encodeURIComponent(standId)}`, query);
}

export function parseLowStars(raw: string | null): number | null {
  const stars = raw === null ? Number.NaN : Number(raw);
  return Number.isInteger(stars) && stars >= 1 && stars < POSITIVE_RATING_MIN ? stars : null;
}

/** Only same-site admin paths, so `?next=` cannot send an agent to another site after sign-in. */
export function safeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith('/admin') || raw.startsWith('//') || raw.includes('\\')) return '/admin';
  return raw;
}
