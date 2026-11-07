import { redirect } from 'react-router';

/** A non-2xx API answer. `body` is the parsed JSON error body when there is one. */
export class ApiError extends Error {
  override readonly name = 'ApiError';

  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {
    super(`API answered ${status}`);
  }
}

/** JSON when the body is JSON; otherwise the raw text (a proxy's HTML error page, a plain-text 429). */
async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const parsed = await readBody(response);
  if (!response.ok) throw new ApiError(response.status, parsed);
  return parsed as T;
}

export const apiGet = <T>(path: string) => request<T>('GET', path);

/** Every write sends a JSON body (even `{}`): the API refuses non-JSON writes as a cross-site protection. */
export const apiPost = <T = null>(path: string, body: unknown = {}) => request<T>('POST', path, body);

const RATE_LIMITED = 'Too many attempts. Wait a few minutes and try again.';

/** The API's own sentence when it sent one (error codes like `not_found` are not shown), else a status-based message. */
export function errorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError)) return fallback;
  const body = error.body;
  const message = typeof body === 'object' && body !== null && 'error' in body ? (body as { error: unknown }).error : null;
  if (typeof message === 'string' && message.includes(' ')) return message;
  return error.status === 429 ? RATE_LIMITED : fallback;
}

/** Admin loaders: send the agent to sign-in on 401, keeping where they were going. */
export async function adminGet<T>(path: string, currentUrl: URL): Promise<T> {
  try {
    return await apiGet<T>(path);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      throw redirect(`/login?next=${encodeURIComponent(currentUrl.pathname + currentUrl.search)}`);
    }
    throw error;
  }
}
