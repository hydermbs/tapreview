import { Router, type Request, type Response } from 'express';
import type { PublicStandResponse } from '@tapreview/shared';
import { toPublicStand } from '../dto.js';
import { buildScanRow } from '../services/events.js';
import { touchStandSession } from '../services/session.js';
import { parseScanSource, type StandState } from '../services/stands.js';
import { clientHash, loadStandState, type RouteDependencies } from './context.js';

type ActiveStand = Extract<StandState, { kind: 'active' }>;

export function publicRouter({ repository, config, logger, now }: RouteDependencies): Router {
  const router = Router();

  function recordScanIfNew(request: Request, response: Response, state: ActiveStand): void {
    const at = now();
    const standId = state.stand.id;
    const { sessionId, isNewScan } = touchStandSession(request, response, { standId, isSecure: config.isSecure });
    if (!isNewScan) return;

    const context = { sessionId, standId, merchantId: state.merchant.id, uaHash: clientHash(request, config.eventHashSecret, at) };
    // A lost scan event must never delay or break the customer's page.
    repository.recordEvents([buildScanRow(context, parseScanSource(request.query.s))]).catch((error: unknown) => {
      logger.error({ err: error, standId }, 'failed to record scan event');
    });
  }

  router.use((_request, response, next) => {
    response.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' });
    next();
  });

  /** One stand's public page data. Logs a scan for the rating view only (not in preview, not for the feedback page). */
  router.get('/stands/:standId', async (request, response) => {
    const state = await loadStandState(repository, request.params.standId);
    if (state.kind !== 'active') {
      const body: PublicStandResponse = { state: state.kind };
      response.status(state.kind === 'not_found' ? 404 : 200).json(body);
      return;
    }

    const isRatingView = request.query.view !== 'feedback';
    if (isRatingView && request.query.preview !== '1') recordScanIfNew(request, response, state);
    const body: PublicStandResponse = toPublicStand(state);
    response.json(body);
  });

  return router;
}
