import { Link, isRouteErrorResponse, useRouteError } from 'react-router';
import { Notice } from '../../components/admin';
import { ApiError } from '../../lib/api';

function isNotFound(error: unknown): boolean {
  return (error instanceof ApiError && error.status === 404) || (isRouteErrorResponse(error) && error.status === 404);
}

export function AdminErrorRoute() {
  const error = useRouteError();
  return (
    <div className="flex flex-col gap-space-md max-w-xl">
      <Notice tone="error">{isNotFound(error) ? 'That page or merchant does not exist.' : 'Something went wrong loading this page. Check your connection and try again.'}</Notice>
      <Link to="/admin" className="text-label-md text-primary">
        Back to Merchants &amp; Onboarding
      </Link>
    </div>
  );
}
