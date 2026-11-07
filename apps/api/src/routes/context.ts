import type { Request } from 'express';
import type { Logger } from 'pino';
import type { AppConfig } from '../config.js';
import type { Repository } from '../repositories/types.js';
import { hashClient } from '../services/events.js';
import { normalizeStandId, resolveStandState, type StandState } from '../services/stands.js';

export interface RouteDependencies {
  readonly repository: Repository;
  readonly config: AppConfig;
  readonly logger: Logger;
  readonly now: () => Date;
}

export async function loadStandState(repository: Repository, rawStandId: string): Promise<StandState> {
  const standId = normalizeStandId(rawStandId);
  if (!standId) return { kind: 'not_found' };
  return resolveStandState(await repository.findStand(standId));
}

export function clientHash(request: Request, secret: string, now: Date): string {
  return hashClient(secret, now, { ip: request.ip ?? '', userAgent: request.get('user-agent') ?? '' });
}
