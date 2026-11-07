import type { InactiveStandState, PublicStand, PublicStandResponse } from '@tapreview/shared';
import { redirect, type LoaderFunctionArgs } from 'react-router';
import { ApiError, apiGet } from '../../lib/api';
import { parseLowStars, publicStandApiPath, ratingPath, visitFrom, type Visit } from '../../lib/paths';

type Inactive = { readonly kind: 'inactive'; readonly state: InactiveStandState };
export type RatingData = Inactive | { readonly kind: 'active'; readonly stand: PublicStand; readonly visit: Visit };
export type FeedbackData = Inactive | { readonly kind: 'active'; readonly stand: PublicStand; readonly visit: Visit; readonly stars: number };

async function fetchStand(standId: string, visit: Visit, view: 'rating' | 'feedback'): Promise<PublicStandResponse> {
  try {
    return await apiGet<PublicStandResponse>(publicStandApiPath(standId, visit, view));
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return { state: 'not_found' };
    throw error;
  }
}

export async function ratingLoader({ params, request }: LoaderFunctionArgs): Promise<RatingData> {
  const visit = visitFrom(new URL(request.url).searchParams);
  const stand = await fetchStand(params.standId ?? '', visit, 'rating');
  return stand.state === 'active' ? { kind: 'active', stand, visit } : { kind: 'inactive', state: stand.state };
}

/** Only 1–3★ belong on the private page; anything else goes back to the rating page. */
export async function feedbackLoader({ params, request }: LoaderFunctionArgs): Promise<FeedbackData> {
  const url = new URL(request.url);
  const visit = visitFrom(url.searchParams);
  const stand = await fetchStand(params.standId ?? '', visit, 'feedback');
  if (stand.state !== 'active') return { kind: 'inactive', state: stand.state };

  const stars = parseLowStars(url.searchParams.get('stars'));
  if (stars === null) throw redirect(ratingPath(stand.standId, visit));
  return { kind: 'active', stand, visit, stars };
}
