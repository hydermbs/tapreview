import { readFileSync } from 'node:fs';
import { pino } from 'pino';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createMemoryBackend, type MemoryBackend, type Seed } from '../src/repositories/memory.js';

const NOW = new Date('2026-11-06T10:00:00Z');
const seed: Seed = JSON.parse(readFileSync(new URL('../data/seed.json', import.meta.url), 'utf8'));
// Plain http so supertest's agent sends cookies back; the https cookie flags have their own test.
const config = loadConfig({ DATA_SOURCE: 'memory', PUBLIC_BASE_URL: 'http://tapreview.test' });
const logger = pino({ level: 'silent' });
const CREDENTIALS = { email: 'agent@tapreview.test', password: 'tapreview-demo' };
const ARTISAN_ID = '6f1c2b8e-0a4d-4c55-9a51-2f5e8d1b7c02';
const MISSING_ID = '00000000-0000-4000-8000-000000000000';

const onboarding = (overrides: Record<string, string> = {}) => ({
  name: 'Karachi Bombay Sweets',
  category: 'sweets',
  branchNote: 'Station Road',
  ownerDisplayName: 'Bilal K.',
  whatsapp: '0300 555 1234',
  googleTarget: 'https://g.page/r/CbDEMO/review',
  standId: 'DHRJ-STAND-013',
  locationNote: 'Cash counter',
  monthlyFeePkr: '2000',
  billingDay: '6',
  setupPayment: 'unpaid',
  ...overrides,
});

let backend: MemoryBackend;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  backend = createMemoryBackend(seed);
  app = createApp({ ...backend, config, logger, now: () => NOW });
});

async function signedInAgent() {
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send(CREDENTIALS).expect(200);
  return agent;
}

async function createMerchant(agent: Awaited<ReturnType<typeof signedInAgent>>, overrides: Record<string, string> = {}) {
  const response = await agent.post('/api/admin/merchants').send(onboarding(overrides)).expect(201);
  return `/api/admin/merchants/${response.body.merchantId as string}`;
}

function cookiesOf(response: request.Response): string[] {
  return ([] as string[]).concat(response.headers['set-cookie'] ?? []);
}

function cookieValue(cookies: readonly string[], name: string): string {
  return cookies.find((entry) => entry.startsWith(`${name}=`))?.split(';')[0] ?? '';
}

describe('agent sign-in', () => {
  it('answers 401 JSON to anonymous admin requests', async () => {
    expect((await request(app).get('/api/admin/dashboard').expect(401)).body).toEqual({ error: 'unauthorized' });
    await request(app).get('/api/auth/me').expect(401);
  });

  it('signs in, reports the agent, and signs out', async () => {
    const agent = request.agent(app);
    const login = await agent.post('/api/auth/login').send(CREDENTIALS).expect(200);
    expect(login.body).toEqual({ agent: { name: 'Central Supervisor', email: 'agent@tapreview.test', role: 'admin' } });
    expect((await agent.get('/api/auth/me').expect(200)).body.agent.name).toBe('Central Supervisor');
    await agent.post('/api/auth/logout').send({}).expect(204);
    await agent.get('/api/auth/me').expect(401);
  });

  it('rejects a wrong password with 401 and sets no cookies', async () => {
    const response = await request(app).post('/api/auth/login').send({ ...CREDENTIALS, password: 'nope' }).expect(401);
    expect(response.body.error).toContain('do not match');
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  it('sets httpOnly, Secure, SameSite=Lax session cookies on an https deployment', async () => {
    const secureApp = createApp({ ...backend, config: loadConfig({ DATA_SOURCE: 'memory', PUBLIC_BASE_URL: 'https://tapreview.pk' }), logger });
    const cookies = cookiesOf(await request(secureApp).post('/api/auth/login').send(CREDENTIALS).expect(200));
    expect(cookies).toHaveLength(2);
    cookies.forEach((cookie) => {
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('Secure');
      expect(cookie).toContain('SameSite=Lax');
    });
  });

  it('refreshes an expired access token; a used refresh token stops working after the reuse window, without clearing cookies', async () => {
    const refreshCookie = cookieValue(cookiesOf(await request(app).post('/api/auth/login').send(CREDENTIALS)), 'tr_agent_rt');
    const refreshed = await request(app).get('/api/admin/dashboard').set('Cookie', refreshCookie).expect(200);
    expect(cookiesOf(refreshed).some((cookie) => cookie.startsWith('tr_agent_at='))).toBe(true);

    const realNow = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(realNow + 11_000);
    try {
      const reused = await request(app).get('/api/admin/dashboard').set('Cookie', refreshCookie).expect(401);
      expect(reused.headers['set-cookie']).toBeUndefined();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('lets parallel requests refresh with the same token, as Supabase does', async () => {
    const refreshCookie = cookieValue(cookiesOf(await request(app).post('/api/auth/login').send(CREDENTIALS)), 'tr_agent_rt');
    const [me, dashboard] = await Promise.all([
      request(app).get('/api/auth/me').set('Cookie', refreshCookie),
      request(app).get('/api/admin/dashboard').set('Cookie', refreshCookie),
    ]);
    expect([me.status, dashboard.status]).toEqual([200, 200]);
  });

  it('revokes the refresh token on logout even when the access token has expired', async () => {
    const refreshCookie = cookieValue(cookiesOf(await request(app).post('/api/auth/login').send(CREDENTIALS)), 'tr_agent_rt');
    await request(app).post('/api/auth/logout').set('Cookie', refreshCookie).send({}).expect(204);
    await request(app).get('/api/admin/dashboard').set('Cookie', refreshCookie).expect(401);
  });

  it('blocks cross-site writes: foreign Origin → 403, non-JSON body → 415', async () => {
    const agent = await signedInAgent();
    await agent.post('/api/admin/merchants').set('Origin', 'https://evil.com').send(onboarding()).expect(403);
    await agent.post('/api/admin/merchants').type('form').send(onboarding()).expect(415);
    await request(app).post('/api/auth/login').set('Origin', 'null').send(CREDENTIALS).expect(403);
    await agent.post('/api/admin/merchants').set('Origin', 'http://tapreview.test').send(onboarding()).expect(201);
  });
});

describe('behind the Vercel rewrite', () => {
  const proxiedConfig = loadConfig({
    DATA_SOURCE: 'memory',
    PUBLIC_BASE_URL: 'https://tapreview.pk',
    ALLOWED_ORIGINS: 'https://www.tapreview.pk, not a url',
    TRUST_PROXY: '2',
  });

  it('accepts writes from the web origins even though the Host is the Render address', async () => {
    const proxied = createApp({ ...backend, config: proxiedConfig, logger });
    const login = (origin: string) =>
      request(proxied).post('/api/auth/login').set('Host', 'tapreview-api.onrender.com').set('X-Forwarded-Proto', 'https').set('Origin', origin).send(CREDENTIALS);
    await login('https://tapreview.pk').expect(200);
    await login('https://www.tapreview.pk').expect(200);
    const blocked = await login('https://tapreview-git-branch.vercel.app').expect(403);
    expect(blocked.body.error).toContain('portal address');
  });

  it('limits guesses per account even when the caller fakes a new IP each time', async () => {
    const proxied = createApp({ ...backend, config: proxiedConfig, logger });
    const attempt = (index: number) =>
      request(proxied).post('/api/auth/login').set('X-Forwarded-For', `9.9.9.${index}, 5.5.5.5`).send({ ...CREDENTIALS, password: 'wrong' });
    for (let index = 0; index < 10; index++) await attempt(index).expect(401);
    const locked = await attempt(99).expect(429);
    expect(locked.body.error).toContain('Too many sign-in attempts');
  });
});

describe('dashboard and onboarding', () => {
  it('returns stats, the vault and defaults', async () => {
    const agent = await signedInAgent();
    const response = await agent.get('/api/admin/dashboard').expect(200);
    expect(response.body.stats).toMatchObject({ deployedStands: 2, activeMerchants: 2, mrrPkr: 4000, provisioningQueue: 1 });
    expect(response.body.vaultStandIds[0]).toBe('DHRJ-STAND-013');
    expect(response.body.recent).toHaveLength(3);
    expect(response.body.defaults).toEqual({ billingDay: 6, monthlyFeePkr: 2000, setupFeePkr: 5000 });
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('only lists stands that really are in the vault, even when one is deep-linked', async () => {
    const agent = await signedInAgent();
    expect((await agent.get('/api/admin/dashboard?stand=DHRJ-STAND-012')).body.vaultStandIds).not.toContain('DHRJ-STAND-012');
    expect((await agent.get('/api/admin/dashboard?stand=DHRJ-STAND-017')).body.vaultStandIds).toContain('DHRJ-STAND-017');
  });

  it('provisions a merchant, binds the stand and makes the public stand live', async () => {
    const agent = await signedInAgent();
    const merchantPath = await createMerchant(agent);

    const detail = (await agent.get(merchantPath).expect(200)).body;
    expect(detail.merchant).toMatchObject({ name: 'Karachi Bombay Sweets', whatsappE164: '923005551234', status: 'active', monthlyFeePkr: 2000 });
    expect(detail.setupInvoice).toMatchObject({ amountPkr: 5000, status: 'due', method: null });
    expect(detail.stands[0]).toMatchObject({ id: 'DHRJ-STAND-013', status: 'assigned', nfcUrl: 'http://tapreview.test/r/DHRJ-STAND-013?s=n' });

    expect((await request(app).get('/api/public/stands/DHRJ-STAND-013').expect(200)).body.merchant.name).toBe('Karachi Bombay Sweets');
  });

  it('answers 422 with one message per invalid field', async () => {
    const agent = await signedInAgent();
    const response = await agent.post('/api/admin/merchants').send(onboarding({ whatsapp: '123', billingDay: '' })).expect(422);
    expect(response.body.error).toBe('invalid');
    expect(response.body.fields.whatsapp).toContain('Pakistani mobile number');
    expect(response.body.fields.billingDay).toContain('billing day');
  });

  it('treats an emptied monthly fee as the default, never as PKR 0', async () => {
    const agent = await signedInAgent();
    const merchantPath = await createMerchant(agent, { monthlyFeePkr: '' });
    expect((await agent.get(merchantPath)).body.merchant.monthlyFeePkr).toBe(2000);
  });

  it('answers 409 when the stand is no longer in the vault', async () => {
    const agent = await signedInAgent();
    await createMerchant(agent);
    const second = await agent.post('/api/admin/merchants').send(onboarding({ name: 'Second Shop' })).expect(409);
    expect(second.body.error).toBe('stand_unavailable');
    expect(second.body.fields.standId).toContain('just bound by someone else');
  });
});

describe('merchant actions', () => {
  it('records the setup payment once, reopens it, pauses and resumes, and deploys idempotently', async () => {
    const agent = await signedInAgent();
    const merchantPath = await createMerchant(agent);

    await agent.post(`${merchantPath}/setup-payment`).send({ method: 'cash' }).expect(204);
    await agent.post(`${merchantPath}/setup-payment`).send({ method: 'jazzcash' }).expect(204);
    expect((await agent.get(merchantPath)).body.setupInvoice).toMatchObject({ status: 'paid', method: 'cash' });
    await agent.post(`${merchantPath}/setup-payment/reopen`).send({}).expect(204);
    expect((await agent.get(merchantPath)).body.setupInvoice).toMatchObject({ status: 'due', method: null });

    await agent.post(`${merchantPath}/status`).send({ status: 'paused' }).expect(204);
    expect((await request(app).get('/api/public/stands/DHRJ-STAND-013')).body).toEqual({ state: 'paused' });
    await agent.post(`${merchantPath}/status`).send({ status: 'active' }).expect(204);
    expect((await request(app).get('/api/public/stands/DHRJ-STAND-013')).body.state).toBe('active');

    await agent.post('/api/admin/stands/DHRJ-STAND-013/deploy').send({}).expect(204);
    await agent.post('/api/admin/stands/DHRJ-STAND-013/deploy').send({}).expect(204);
    await agent.post('/api/admin/stands/DHRJ-STAND-013/nfc-encoded').send({}).expect(204);
    expect((await agent.get(merchantPath)).body.stands[0]).toMatchObject({ status: 'deployed', nfcEncoded: true });
  });

  it('answers 404 for unknown or malformed merchants and 400 for bad input', async () => {
    const agent = await signedInAgent();
    await agent.get('/api/admin/merchants/not-a-uuid').expect(404);
    await agent.get(`/api/admin/merchants/${MISSING_ID}`).expect(404);
    await agent.post(`/api/admin/merchants/${MISSING_ID}/setup-payment`).send({ method: 'cash' }).expect(404);
    await agent.post('/api/admin/merchants/x/status').send({ status: 'paused' }).expect(404);
    await agent.post(`/api/admin/merchants/${ARTISAN_ID}/setup-payment`).send({ method: 'bitcoin' }).expect(400);
    await agent.post('/api/admin/stands/DHRJ-STAND-014/deploy').send({}).expect(404);
  });
});

describe('stands and print assets', () => {
  it('lists every stand', async () => {
    const agent = await signedInAgent();
    const { stands } = (await agent.get('/api/admin/stands').expect(200)).body;
    expect(stands.map((stand: { id: string }) => stand.id)).toContain('DHRJ-STAND-020');
  });

  it('generates a batch, skipping IDs that exist', async () => {
    const agent = await signedInAgent();
    const response = await agent.post('/api/admin/stands/generate').send({ prefix: 'dhrj', from: '19', to: '22' }).expect(200);
    expect(response.body).toEqual({ added: ['DHRJ-STAND-021', 'DHRJ-STAND-022'], skipped: ['DHRJ-STAND-019', 'DHRJ-STAND-020'], errors: [] });
  });

  it('imports nothing when any CSV line is invalid', async () => {
    const agent = await signedInAgent();
    const response = await agent.post('/api/admin/stands/import').send({ csv: 'DHRJ-STAND-090\nbad' }).expect(422);
    expect(response.body.errors[0]).toContain('Line 2');
    const { stands } = (await agent.get('/api/admin/stands')).body;
    expect(stands.map((stand: { id: string }) => stand.id)).not.toContain('DHRJ-STAND-090');
  });

  it('serves QR codes and print inserts to agents only', async () => {
    const agent = await signedInAgent();
    const qr = await agent.get('/api/admin/stands/DHRJ-STAND-012/qr.png?s=n').expect(200).expect('Content-Type', 'image/png');
    expect(qr.body.subarray(1, 4).toString()).toBe('PNG');
    const pdf = await agent.get('/api/admin/stands/DHRJ-STAND-012/insert.pdf').expect(200).expect('Content-Type', 'application/pdf');
    expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
    await agent.get('/api/admin/stands/DHRJ-STAND-999/insert.pdf').expect(404);
    await request(app).get('/api/admin/stands/DHRJ-STAND-012/qr.png').expect(401);
  });
});
