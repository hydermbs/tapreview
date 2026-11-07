import { isRouteErrorResponse, useLoaderData, useRouteError } from 'react-router';
import { FeedbackPage } from './FeedbackPage';
import type { FeedbackData, RatingData } from './loader';
import { RatingPage } from './RatingPage';
import { StatePage } from './StatePage';

export function RatingRoute() {
  const data = useLoaderData<RatingData>();
  if (data.kind === 'inactive') return <StatePage kind={data.state} />;
  return <RatingPage stand={data.stand} visit={data.visit} />;
}

export function FeedbackRoute() {
  const data = useLoaderData<FeedbackData>();
  if (data.kind === 'inactive') return <StatePage kind={data.state} />;
  return <FeedbackPage stand={data.stand} visit={data.visit} stars={data.stars} />;
}

/** Network failure, API outage or an unknown route on a customer-facing page. */
export function CustomerErrorRoute() {
  const error = useRouteError();
  return <StatePage kind={isRouteErrorResponse(error) && error.status === 404 ? 'not_found' : 'error'} />;
}
