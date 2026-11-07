import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { AgentResponse } from '@tapreview/shared';
import type { Logger } from 'pino';
import { z } from 'zod';
import {
  clearAgentSession,
  identifyAgent,
  readAccessToken,
  readRefreshToken,
  setAgentSession,
  toAgentDto,
  type AgentSessionDependencies,
} from './agent-session.js';

const loginSchema = z.object({
  email: z.string().trim().pipe(z.email().max(200)),
  password: z.string().min(1).max(200),
});

const LOGIN_WINDOW_MS = 15 * 60_000;

function emailKey(body: unknown): string {
  const email = typeof body === 'object' && body !== null && 'email' in body ? (body as { email: unknown }).email : undefined;
  return typeof email === 'string' ? email.trim().toLowerCase().slice(0, 200) : '';
}

interface AuthRouteDependencies extends AgentSessionDependencies {
  readonly logger: Logger;
}

export function authRouter(deps: AuthRouteDependencies): Router {
  const { admin, auth, isSecure, logger } = deps;
  const router = Router();
  const tooManyAttempts = { error: 'Too many sign-in attempts. Wait 15 minutes and try again.' };
  const loginLimiter = rateLimit({ windowMs: LOGIN_WINDOW_MS, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, message: tooManyAttempts });
  // Keyed on the email, not the IP: a caller who reaches the API directly can fake X-Forwarded-For,
  // but cannot get more than this many guesses at one account.
  const accountLimiter = rateLimit({
    windowMs: LOGIN_WINDOW_MS,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: tooManyAttempts,
    keyGenerator: (request) => `login:${emailKey(request.body)}`,
  });

  router.post('/login', loginLimiter, accountLimiter, async (request, response) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) return void response.status(400).json({ error: 'Enter your email and password.' });

    const session = await auth.signIn(parsed.data.email, parsed.data.password);
    if (!session) return void response.status(401).json({ error: 'That email and password do not match.' });

    const identity = await auth.verify(session.accessToken);
    const agent = identity ? await admin.findAgent(identity) : null;
    if (!agent) {
      await auth.signOut(session.accessToken);
      return void response.status(403).json({ error: 'This account is not set up as a TapReview agent.' });
    }

    setAgentSession(response, session, isSecure);
    // `ips` shows the forwarded chain, so the TRUST_PROXY value can be checked against real traffic.
    logger.info({ agentId: agent.id, ip: request.ip, ips: request.ips }, 'agent signed in');
    const body: AgentResponse = { agent: toAgentDto(agent) };
    response.json(body);
  });

  router.get('/me', async (request, response) => {
    response.set('Cache-Control', 'no-store');
    const agent = await identifyAgent(request, response, deps);
    if (!agent) return void response.status(401).json({ error: 'unauthorized' });
    const body: AgentResponse = { agent: toAgentDto(agent) };
    response.json(body);
  });

  // An expired access token cannot be revoked, so trade the refresh token for a fresh one first: otherwise the
  // refresh token would stay valid after logout.
  async function revokeSession(accessToken: string | undefined, refreshToken: string | undefined): Promise<void> {
    const identity = accessToken ? await auth.verify(accessToken) : null;
    if (accessToken && identity) return auth.signOut(accessToken);
    const session = refreshToken ? await auth.refresh(refreshToken) : null;
    if (session) await auth.signOut(session.accessToken);
  }

  router.post('/logout', async (request, response) => {
    await revokeSession(readAccessToken(request), readRefreshToken(request)).catch((error: unknown) =>
      logger.warn({ err: error }, 'sign out failed; clearing cookies anyway'),
    );
    clearAgentSession(response, isSecure);
    response.sendStatus(204);
  });

  return router;
}
