import type { CookieOptions, Request, RequestHandler, Response } from 'express';
import type { Agent, AgentDto } from '@tapreview/shared';
import type { AdminRepository, AuthIdentity, AuthProvider, AuthSession } from '../repositories/types.js';

const ACCESS_COOKIE = 'tr_agent_at';
const REFRESH_COOKIE = 'tr_agent_rt';
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface AgentSessionDependencies {
  readonly admin: AdminRepository;
  readonly auth: AuthProvider;
  readonly isSecure: boolean;
  readonly publicBaseUrl: string;
}

function cookieOptions(isSecure: boolean, maxAge: number): CookieOptions {
  return { httpOnly: true, sameSite: 'lax', secure: isSecure, maxAge, path: '/' };
}

function readCookie(request: Request, name: string): string | undefined {
  const value: unknown = request.cookies?.[name];
  return typeof value === 'string' && value !== '' ? value : undefined;
}

export function readAccessToken(request: Request): string | undefined {
  return readCookie(request, ACCESS_COOKIE);
}

export function readRefreshToken(request: Request): string | undefined {
  return readCookie(request, REFRESH_COOKIE);
}

export function setAgentSession(response: Response, session: AuthSession, isSecure: boolean): void {
  response.cookie(ACCESS_COOKIE, session.accessToken, cookieOptions(isSecure, session.expiresInSeconds * 1000));
  response.cookie(REFRESH_COOKIE, session.refreshToken, cookieOptions(isSecure, REFRESH_TTL_MS));
}

export function clearAgentSession(response: Response, isSecure: boolean): void {
  response.clearCookie(ACCESS_COOKIE, cookieOptions(isSecure, 0));
  response.clearCookie(REFRESH_COOKIE, cookieOptions(isSecure, 0));
}

export function toAgentDto(agent: Agent): AgentDto {
  return { name: agent.name, email: agent.email, role: agent.role };
}

export function requireAgentLocal(response: Response): Agent {
  const { agent } = response.locals;
  if (!agent) throw new Error('requireAgent middleware did not run');
  return agent;
}

/** The agent behind the request's cookies, refreshing an expired access token when a refresh token is present. */
export async function identifyAgent(request: Request, response: Response, deps: AgentSessionDependencies): Promise<Agent | null> {
  const identity = await identify(request, response, deps);
  return identity ? deps.admin.findAgent(identity) : null;
}

async function identify(request: Request, response: Response, deps: AgentSessionDependencies): Promise<AuthIdentity | null> {
  const accessToken = readAccessToken(request);
  const identity = accessToken ? await deps.auth.verify(accessToken) : null;
  if (identity) return identity;

  const refreshToken = readRefreshToken(request);
  const session = refreshToken ? await deps.auth.refresh(refreshToken) : null;
  if (!session) return null;
  setAgentSession(response, session, deps.isSecure);
  return deps.auth.verify(session.accessToken);
}

export function requireAgent(deps: AgentSessionDependencies): RequestHandler {
  return async (request, response, next) => {
    const agent = await identifyAgent(request, response, deps);
    if (!agent) {
      // Cookies are left alone: a parallel request may just have refreshed them, and sign-in overwrites them anyway.
      response.status(401).json({ error: 'unauthorized' });
      return;
    }
    response.locals.agent = agent;
    next();
  };
}

/**
 * Cross-site request protection for cookie-authenticated writes, on top of SameSite=Lax cookies:
 * - the body must be JSON, which a plain HTML form on another site cannot send without a CORS preflight;
 * - a present Origin must be an allowed web origin (PUBLIC_BASE_URL, ALLOWED_ORIGINS) or this host's own origin.
 */
export function sameOriginJsonOnly(allowedOrigins: readonly string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);
  return (request, response, next) => {
    if (request.method === 'GET' || request.method === 'HEAD' || request.method === 'OPTIONS') return next();
    if (!request.is('application/json')) {
      response.status(415).json({ error: 'This request must be sent as JSON.' });
      return;
    }
    const origin = request.get('origin');
    const requestOrigin = `${request.protocol}://${request.get('host') ?? ''}`;
    if (!origin || allowed.has(origin) || origin === requestOrigin) return next();
    response.status(403).json({ error: 'Changes are only accepted from the TapReview portal address. Open it from its main link and try again.' });
  };
}
