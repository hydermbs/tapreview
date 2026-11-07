import { Router, type Response } from 'express';
import {
  DEFAULT_MONTHLY_FEE_PKR,
  MAX_BILLING_DAY,
  PAYMENT_METHODS,
  SETUP_FEE_PKR,
  pakistanDate,
  pakistanDayOfMonth,
  type Agent,
  type DashboardResponse,
  type FieldErrorsResponse,
  type ImportResponse,
  type ProvisionRequest,
  type ProvisionResponse,
  type StandsResponse,
} from '@tapreview/shared';
import { z } from 'zod';
import { toMerchantDetail, toStandSummary } from '../dto.js';
import { EntityNotFoundError, StandNotAvailableError, type Repository } from '../repositories/types.js';
import { fieldErrors, onboardingFormSchema, type OnboardingForm } from '../services/merchant-input.js';
import { qrPng, standInsertPdf, standUrl } from '../services/print.js';
import { generateStandRange, parseStandCsv, type StandImport } from '../services/stand-import.js';
import { normalizeStandId } from '../services/stands.js';
import { requireAgent, requireAgentLocal, type AgentSessionDependencies } from './agent-session.js';

interface AdminRouteDependencies extends AgentSessionDependencies {
  readonly repository: Repository;
  readonly now: () => Date;
}

const RECENT_DEPLOYMENTS = 3;
const uuidSchema = z.uuid();
const paymentSchema = z.object({ method: z.enum(PAYMENT_METHODS) });
const statusSchema = z.object({ status: z.enum(['active', 'paused']) });
const rangeSchema = z.object({
  prefix: z.string().trim().toUpperCase(),
  from: z.coerce.number().int(),
  to: z.coerce.number().int(),
});
const csvSchema = z.object({ csv: z.string().max(100_000) });

function toProvisionRequest(form: OnboardingForm, agent: Agent, now: Date): ProvisionRequest {
  return {
    name: form.name,
    category: form.category,
    branchNote: form.branchNote,
    ownerDisplayName: form.ownerDisplayName,
    whatsappE164: form.whatsapp,
    googlePlaceId: form.googleTarget?.placeId ?? null,
    googleReviewUrl: form.googleTarget?.reviewUrl ?? null,
    standId: form.standId,
    locationNote: form.locationNote,
    monthlyFeePkr: form.monthlyFeePkr,
    billingDay: form.billingDay,
    setupPayment: form.setupPayment === 'unpaid' ? null : form.setupPayment,
    agentId: agent.id,
    today: pakistanDate(now),
  };
}

function standIdParam(value: unknown): string | null {
  return typeof value === 'string' ? normalizeStandId(value) : null;
}

function sendImport(response: Response, status: number, body: ImportResponse): void {
  response.status(status).json(body);
}

/** Runs a merchant change and answers 204, or 404 when the merchant (or its invoice) does not exist. */
async function runMerchantAction(response: Response, action: () => Promise<void>): Promise<void> {
  try {
    await action();
  } catch (error) {
    if (error instanceof EntityNotFoundError) return void response.status(404).json({ error: 'not_found' });
    throw error;
  }
  response.sendStatus(204);
}

export function adminRouter(deps: AdminRouteDependencies): Router {
  const { admin, repository, publicBaseUrl, now } = deps;
  const router = Router();

  router.use((_request, response, next) => {
    response.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' });
    next();
  });
  router.use(requireAgent(deps));
  // Supabase rejects a malformed UUID with a SQL error; answer 404 before it gets that far.
  router.param('merchantId', (_request, response, next, value: string) => {
    if (uuidSchema.safeParse(value).success) return next();
    response.status(404).json({ error: 'not_found' });
  });

  /** Vault stands for the onboarding select. A deep-linked stand beyond the listed ones is added if it really is in the vault. */
  async function vaultOptions(requestedStandId: string | null): Promise<string[]> {
    const vaultStandIds = await admin.listVaultStandIds();
    if (!requestedStandId || vaultStandIds.includes(requestedStandId)) return vaultStandIds;
    const requested = await repository.findStand(requestedStandId);
    return requested?.status === 'in_vault' ? [requestedStandId, ...vaultStandIds] : vaultStandIds;
  }

  async function importStands(response: Response, parsed: StandImport): Promise<void> {
    if (parsed.errors.length > 0 || parsed.stands.length === 0) {
      const errors = parsed.errors.length > 0 ? parsed.errors : ['No stand IDs found'];
      return sendImport(response, 422, { added: [], skipped: [], errors });
    }
    const result = await admin.addStands(parsed.stands);
    sendImport(response, 200, { ...result, errors: [] });
  }

  router.get('/dashboard', async (request, response) => {
    const [stats, vaultStandIds, recent] = await Promise.all([
      admin.getDashboardStats(),
      vaultOptions(standIdParam(request.query.stand)),
      admin.listStands({ isBound: true, order: 'recently_assigned', limit: RECENT_DEPLOYMENTS }),
    ]);
    const body: DashboardResponse = {
      stats,
      vaultStandIds,
      recent: recent.map(toStandSummary),
      defaults: {
        billingDay: Math.min(pakistanDayOfMonth(now()), MAX_BILLING_DAY),
        monthlyFeePkr: DEFAULT_MONTHLY_FEE_PKR,
        setupFeePkr: SETUP_FEE_PKR,
      },
    };
    response.json(body);
  });

  router.post('/merchants', async (request, response) => {
    const parsed = onboardingFormSchema.safeParse(request.body);
    if (!parsed.success) {
      const body: FieldErrorsResponse = { error: 'invalid', fields: fieldErrors(parsed.error) };
      return void response.status(422).json(body);
    }

    try {
      const merchantId = await admin.provisionMerchant(toProvisionRequest(parsed.data, requireAgentLocal(response), now()));
      const body: ProvisionResponse = { merchantId };
      response.status(201).json(body);
    } catch (error) {
      if (!(error instanceof StandNotAvailableError)) throw error;
      const body: FieldErrorsResponse = {
        error: 'stand_unavailable',
        fields: { standId: `${parsed.data.standId} was just bound by someone else. Another stand is selected now; check it before saving.` },
      };
      response.status(409).json(body);
    }
  });

  router.get('/merchants/:merchantId', async (request, response) => {
    const detail = await admin.getMerchant(request.params.merchantId);
    if (!detail) return void response.status(404).json({ error: 'not_found' });
    response.json(toMerchantDetail(detail, publicBaseUrl));
  });

  router.post('/merchants/:merchantId/setup-payment', async (request, response) => {
    const { merchantId } = request.params;
    const parsed = paymentSchema.safeParse(request.body);
    if (!parsed.success) return void response.status(400).json({ error: 'Choose how the setup fee was paid' });
    await runMerchantAction(response, () => admin.recordSetupPayment(merchantId, parsed.data.method, now()));
  });

  router.post('/merchants/:merchantId/setup-payment/reopen', async (request, response) => {
    const { merchantId } = request.params;
    await runMerchantAction(response, () => admin.reopenSetupInvoice(merchantId));
  });

  router.post('/merchants/:merchantId/status', async (request, response) => {
    const { merchantId } = request.params;
    const parsed = statusSchema.safeParse(request.body);
    if (!parsed.success) return void response.status(400).json({ error: 'Unknown status' });
    await runMerchantAction(response, () => admin.setMerchantStatus(merchantId, parsed.data.status, now()));
  });

  router.post('/stands/:standId/deploy', async (request, response) => {
    const standId = standIdParam(request.params.standId);
    const stand = standId ? await repository.findStand(standId) : null;
    if (!stand?.merchant) return void response.status(404).json({ error: 'not_found' });
    try {
      await admin.markStandDeployed(stand.id, now());
    } catch (error) {
      if (!(error instanceof StandNotAvailableError)) throw error;
      return void response.status(409).json({ error: 'This stand is not waiting for delivery' });
    }
    response.sendStatus(204);
  });

  router.post('/stands/:standId/nfc-encoded', async (request, response) => {
    const standId = standIdParam(request.params.standId);
    const stand = standId ? await repository.findStand(standId) : null;
    if (!stand?.merchant) return void response.status(404).json({ error: 'not_found' });
    await admin.markNfcEncoded(stand.id);
    response.sendStatus(204);
  });

  router.get('/stands', async (_request, response) => {
    const stands = await admin.listStands({ order: 'id' });
    const body: StandsResponse = { stands: stands.map(toStandSummary) };
    response.json(body);
  });

  router.post('/stands/import', async (request, response) => {
    const parsed = csvSchema.safeParse(request.body);
    await importStands(response, parseStandCsv(parsed.success ? parsed.data.csv : ''));
  });

  router.post('/stands/generate', async (request, response) => {
    const parsed = rangeSchema.safeParse(request.body);
    if (!parsed.success) return sendImport(response, 422, { added: [], skipped: [], errors: ['Enter a prefix and a range like 1 to 50'] });
    await importStands(response, generateStandRange(parsed.data));
  });

  router.get('/stands/:standId/qr.png', async (request, response) => {
    const standId = standIdParam(request.params.standId);
    if (!standId) return void response.status(404).json({ error: 'not_found' });
    const source = request.query.s === 'n' ? 'nfc' : 'qr';
    response.type('png').set('Cache-Control', 'private, max-age=3600').send(await qrPng(standUrl(publicBaseUrl, standId, source)));
  });

  router.get('/stands/:standId/insert.pdf', async (request, response) => {
    const standId = standIdParam(request.params.standId);
    const stand = standId ? await repository.findStand(standId) : null;
    if (!stand) return void response.status(404).json({ error: 'not_found' });
    const pdf = await standInsertPdf({ standId: stand.id, merchantName: stand.merchant?.name ?? null, qrUrl: standUrl(publicBaseUrl, stand.id, 'qr') });
    response.type('pdf').set('Content-Disposition', `inline; filename="${stand.id}-insert.pdf"`).send(pdf);
  });

  return router;
}
