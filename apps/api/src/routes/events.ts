import { randomUUID } from 'node:crypto';
import express, { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { buildClientRow, clientEventSchema, findUnknownTags } from '../services/events.js';
import { readSessionId } from '../services/session.js';
import { clientHash, loadStandState, type RouteDependencies } from './context.js';

export function eventsRouter({ repository, config, now }: RouteDependencies): Router {
  const router = Router();

  router.use(rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many requests. Wait a minute and try again.' } }));
  router.use(express.json({ limit: '4kb' }));

  router.post('/', async (request, response) => {
    const parsed = clientEventSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: 'invalid_event', issues: parsed.error.issues.map((issue) => issue.message) });
      return;
    }

    const event = parsed.data;
    const at = now();
    const state = await loadStandState(repository, event.standId);
    if (state.kind !== 'active') {
      response.status(404).json({ error: 'stand_not_active' });
      return;
    }

    const unknownTags = findUnknownTags(event, state.merchant.category);
    if (unknownTags.length > 0) {
      response.status(400).json({ error: 'unknown_tags', tags: unknownTags });
      return;
    }

    const context = {
      sessionId: readSessionId(request) ?? randomUUID(),
      standId: state.stand.id,
      merchantId: state.merchant.id,
      uaHash: clientHash(request, config.eventHashSecret, at),
    };
    await repository.recordEvents([buildClientRow(context, event)]);
    response.sendStatus(204);
  });

  return router;
}
