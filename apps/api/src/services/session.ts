import { randomUUID } from 'node:crypto';
import type { CookieOptions, Request, Response } from 'express';
import { z } from 'zod';
import { STAND_ID_PATTERN } from '@tapreview/shared';

const SESSION_COOKIE = 'tr_sid';
const SCANNED_STANDS_COOKIE = 'tr_scan';
const SESSION_TTL_MS = 30 * 60 * 1000;
const MAX_REMEMBERED_STANDS = 10;
const uuidSchema = z.uuid();

export interface StandVisit {
  readonly standId: string;
  readonly isSecure: boolean;
}

function cookieOptions(isSecure: boolean): CookieOptions {
  return { httpOnly: true, sameSite: 'lax', secure: isSecure, maxAge: SESSION_TTL_MS, path: '/' };
}

function readCookie(request: Request, name: string): string | undefined {
  const value: unknown = request.cookies?.[name];
  return typeof value === 'string' ? value : undefined;
}

function readScannedStands(request: Request): string[] {
  return (readCookie(request, SCANNED_STANDS_COOKIE) ?? '').split(',').filter((standId) => STAND_ID_PATTERN.test(standId));
}

export function readSessionId(request: Request): string | null {
  const parsed = uuidSchema.safeParse(readCookie(request, SESSION_COOKIE));
  return parsed.success ? parsed.data : null;
}

/**
 * Starts or extends (sliding 30 min) the visitor session for a stand page view.
 * A scan counts as new when the session is new or this stand was not yet scanned in it.
 */
export function touchStandSession(request: Request, response: Response, { standId, isSecure }: StandVisit) {
  const existingSessionId = readSessionId(request);
  const sessionId = existingSessionId ?? randomUUID();
  const scannedStands = existingSessionId ? readScannedStands(request) : [];
  const isNewScan = !scannedStands.includes(standId);
  const remembered = isNewScan ? [...scannedStands, standId].slice(-MAX_REMEMBERED_STANDS) : scannedStands;

  response.cookie(SESSION_COOKIE, sessionId, cookieOptions(isSecure));
  response.cookie(SCANNED_STANDS_COOKIE, remembered.join(','), cookieOptions(isSecure));
  return { sessionId, isNewScan };
}
