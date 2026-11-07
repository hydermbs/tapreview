import { readFileSync } from 'node:fs';
import { pino } from 'pino';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createMemoryBackend, type MemoryBackend, type MemoryRepository, type Seed } from '../src/repositories/memory.js';
import { RepositoryRejectedError, RepositoryUnavailableError, type Repository } from '../src/repositories/types.js';

const NOW = new Date('2026-11-06T10:00:00Z');
const seed: Seed = JSON.parse(readFileSync(new URL('../data/seed.json', import.meta.url), 'utf8'));
const config = loadConfig({ DATA_SOURCE: 'memory' });
const logger = pino({ level: 'silent' });

let backend: MemoryBackend;

function appWith(repository: Repository) {
  return createApp({ repository, admin: backend.admin, auth: backend.auth, config, logger, now: () => NOW });
}

const ratingEvent = (overrides: Record<string, unknown> = {}) => ({
  eventId: crypto.randomUUID(),
  type: 'rating',
  standId: 'DHRJ-STAND-012',
  source: 'nfc',
  stars: 5,
  tags: ['Fresh Mithai'],
  ...overrides,
});

let repository: MemoryRepository;
let app: ReturnType<typeof appWith>;

beforeEach(() => {
  backend = createMemoryBackend(seed);
  repository = backend.repository;
  app = appWith(repository);
});

const STAND_012 = '/api/public/stands/DHRJ-STAND-012';

describe('GET /api/public/stands/:standId', () => {
  it('returns the active stand case-insensitively, with everything both customer pages need', async () => {
    const response = await request(app).get('/api/public/stands/dhrj-stand-012?s=n').expect(200);
    expect(response.body).toMatchObject({
      state: 'active',
      standId: 'DHRJ-STAND-012',
      locationNote: 'Register 01 • Counter',
      merchant: { name: 'Al-Madina Sweets & Bakers', branchNote: 'Main Bazaar, Dhoraji', logoUrl: null },
      owner: { name: 'Rahim M.', photoUrl: null },
      reviewUrl: 'https://search.google.com/local/writereview?placeid=ChIJ_DEMO_PLACE_ID_ALMADINA',
      whatsappNumber: '923000000001',
    });
    expect(response.body.highlights).toContain('Fresh Mithai');
    expect(response.body.issues).toContain('Wait Time');
    expect(response.headers['x-robots-tag']).toContain('noindex');
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('logs one scan per session and stand, even when switching back and forth', async () => {
    const agent = request.agent(app);
    await agent.get(`${STAND_012}?s=q`).expect(200);
    await agent.get(`${STAND_012}?s=q`).expect(200);
    await agent.get('/api/public/stands/DHRJ-STAND-004').expect(200);
    await agent.get(`${STAND_012}?s=q`).expect(200);
    await new Promise((resolve) => setImmediate(resolve));

    expect(repository.events.map(({ type, standId, source }) => ({ type, standId, source }))).toEqual([
      { type: 'scan', standId: 'DHRJ-STAND-012', source: 'qr' },
      { type: 'scan', standId: 'DHRJ-STAND-004', source: 'unknown' },
    ]);
    expect(new Set(repository.events.map((event) => event.sessionId)).size).toBe(1);
  });

  it('records nothing in preview mode or for the feedback page', async () => {
    const preview = await request(app).get(`${STAND_012}?preview=1`).expect(200);
    expect(preview.headers['set-cookie']).toBeUndefined();
    await request(app).get(`${STAND_012}?view=feedback`).expect(200);
    await new Promise((resolve) => setImmediate(resolve));
    expect(repository.events).toHaveLength(0);
  });

  it.each([
    ['/api/public/stands/DHRJ-STAND-999', 404, 'not_found'],
    ['/api/public/stands/not-a-stand', 404, 'not_found'],
    ['/api/public/stands/DHRJ-STAND-013', 200, 'not_activated'],
    ['/api/public/stands/DHRJ-STAND-011', 200, 'paused'],
  ])('%s → %s %s', async (path, status, state) => {
    const response = await request(app).get(path).expect(status);
    expect(response.body).toEqual({ state });
    expect(repository.events).toHaveLength(0);
  });

  it('answers 503 JSON when storage is down', async () => {
    const failing: Repository = {
      findStand: () => Promise.reject(new RepositoryUnavailableError('down')),
      recordEvents: () => Promise.resolve(),
    };
    const response = await request(appWith(failing)).get(STAND_012).expect(503);
    expect(response.body).toEqual({ error: 'unavailable' });
  });

  it('still answers when the scan event cannot be stored', async () => {
    const failingWrites: Repository = { ...repository, recordEvents: () => Promise.reject(new RepositoryUnavailableError('down')) };
    await request(appWith(failingWrites)).get(STAND_012).expect(200);
  });

  it('answers JSON for a malformed URL and for unknown paths', async () => {
    expect((await request(app).get('/api/public/stands/%E0%A4%A').expect(400)).body).toEqual({ error: 'bad_request' });
    expect((await request(app).get('/r/DHRJ-STAND-012').expect(404)).body).toEqual({ error: 'not_found' });
  });
});

describe('POST /api/events', () => {
  it('stores a valid event with the merchant resolved on the server', async () => {
    await request(app).post('/api/events').send(ratingEvent()).expect(204);
    expect(repository.events).toHaveLength(1);
    expect(repository.events[0]).toMatchObject({
      type: 'rating',
      merchantId: '6f1c2b8e-0a4d-4c55-9a51-2f5e8d1b7c01',
      stars: 5,
      tags: ['Fresh Mithai'],
    });
  });

  it('stores a duplicate event ID once', async () => {
    const event = ratingEvent();
    await request(app).post('/api/events').send(event).expect(204);
    await request(app).post('/api/events').send(event).expect(204);
    expect(repository.events).toHaveLength(1);
  });

  it('rejects a client-supplied merchant ID', async () => {
    await request(app).post('/api/events').send(ratingEvent({ merchantId: 'attacker' })).expect(400);
  });

  it('rejects tags that are not offered for the merchant category', async () => {
    const response = await request(app).post('/api/events').send(ratingEvent({ tags: ['Great Haircut'] })).expect(400);
    expect(response.body).toEqual({ error: 'unknown_tags', tags: ['Great Haircut'] });
  });

  it('rejects malformed JSON with a JSON 400', async () => {
    const response = await request(app).post('/api/events').set('Content-Type', 'application/json').send('{"oops"').expect(400);
    expect(response.body).toEqual({ error: 'bad_request' });
  });

  it('returns 400 when storage rejects the row as invalid', async () => {
    const rejectingWrites: Repository = { ...repository, recordEvents: () => Promise.reject(new RepositoryRejectedError('check failed')) };
    await request(appWith(rejectingWrites)).post('/api/events').send(ratingEvent()).expect(400);
  });

  it('returns 404 for a stand that is not active', async () => {
    await request(app).post('/api/events').send(ratingEvent({ standId: 'DHRJ-STAND-013' })).expect(404);
  });

  it('returns 503 when storage is down', async () => {
    const failingWrites: Repository = { ...repository, recordEvents: () => Promise.reject(new RepositoryUnavailableError('down')) };
    await request(appWith(failingWrites)).post('/api/events').send(ratingEvent()).expect(503);
  });
});
