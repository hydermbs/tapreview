import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { verifyPassword } from '../auth/password.js';
import {
  AGENT_ROLES,
  DEFAULT_MONTHLY_FEE_PKR,
  INVOICE_STATUSES,
  MAX_VAULT_STAND_OPTIONS,
  MERCHANT_CATEGORIES,
  MERCHANT_STATUSES,
  PAYMENT_METHODS,
  SETUP_FEE_PKR,
  STAND_ID_PATTERN,
  STAND_STATUSES,
  WHATSAPP_E164_PATTERN,
  type EventRow,
  type MerchantAccount,
  type SetupInvoice,
  type Stand,
  type StandOverview,
} from '@tapreview/shared';
import {
  EntityNotFoundError,
  StandNotAvailableError,
  type AdminRepository,
  type AuthProvider,
  type AuthSession,
  type Repository,
  type StandListOptions,
} from './types.js';

const ACCESS_TOKEN_TTL_SECONDS = 3600;
const REFRESH_REUSE_INTERVAL_MS = 10_000;

const seedMerchantSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  category: z.enum(MERCHANT_CATEGORIES),
  branchNote: z.string().nullable().default(null),
  ownerDisplayName: z.string().min(1),
  ownerPhotoUrl: z.url().nullable().default(null),
  logoUrl: z.url().nullable().default(null),
  whatsappE164: z.string().regex(WHATSAPP_E164_PATTERN),
  googlePlaceId: z.string().nullable().default(null),
  googleReviewUrl: z.url().nullable().default(null),
  status: z.enum(MERCHANT_STATUSES),
  pausedAt: z.coerce.date().nullable().default(null),
  monthlyFeePkr: z.number().int().min(0).default(DEFAULT_MONTHLY_FEE_PKR),
  billingDay: z.number().int().min(1).max(28).default(1),
  createdAt: z.coerce.date().default(() => new Date('2026-01-01T00:00:00Z')),
});

const seedStandSchema = z.strictObject({
  id: z.string().regex(STAND_ID_PATTERN),
  status: z.enum(STAND_STATUSES),
  locationNote: z.string().nullable().default(null),
  merchantId: z.string().nullable().default(null),
  nfcEncoded: z.boolean().default(false),
  createdAt: z.coerce.date().default(() => new Date('2026-01-01T00:00:00Z')),
  assignedAt: z.coerce.date().nullable().default(null),
  deployedAt: z.coerce.date().nullable().default(null),
});

const seedAgentSchema = z.strictObject({
  id: z.string().min(1),
  email: z.email(),
  name: z.string().min(1),
  role: z.enum(AGENT_ROLES),
  passwordHash: z.string().startsWith('scrypt$'),
});

const seedSetupInvoiceSchema = z.strictObject({
  merchantId: z.string().min(1),
  amountPkr: z.number().int().min(0).default(SETUP_FEE_PKR),
  status: z.enum(INVOICE_STATUSES),
  method: z.enum(PAYMENT_METHODS).nullable().default(null),
  paidAt: z.coerce.date().nullable().default(null),
});

export const seedSchema = z.strictObject({
  agents: z.array(seedAgentSchema).default([]),
  merchants: z.array(seedMerchantSchema),
  stands: z.array(seedStandSchema),
  setupInvoices: z.array(seedSetupInvoiceSchema).default([]),
});

export type Seed = z.input<typeof seedSchema>;
type StandRecord = z.output<typeof seedStandSchema>;
type AgentRecord = z.output<typeof seedAgentSchema>;

export interface MemoryRepository extends Repository {
  readonly events: readonly EventRow[];
}

export interface MemoryBackend {
  readonly repository: MemoryRepository;
  readonly admin: AdminRepository;
  readonly auth: AuthProvider;
}

interface MemoryState {
  readonly merchants: Map<string, MerchantAccount>;
  readonly stands: Map<string, StandRecord>;
  readonly setupInvoices: Map<string, SetupInvoice>;
  readonly agents: Map<string, AgentRecord>;
  readonly events: EventRow[];
  readonly eventIds: Set<string>;
  readonly lastScanAt: Map<string, Date>;
}

function createState(seed: Seed): MemoryState {
  const parsed = seedSchema.parse(seed);
  return {
    merchants: new Map(parsed.merchants.map((merchant) => [merchant.id, merchant])),
    stands: new Map(parsed.stands.map((stand) => [stand.id, stand])),
    setupInvoices: new Map(parsed.setupInvoices.map(({ merchantId, ...invoice }) => [merchantId, invoice])),
    agents: new Map(parsed.agents.map((agent) => [agent.id, agent])),
    events: [],
    eventIds: new Set(),
    lastScanAt: new Map(),
  };
}

function toStand(state: MemoryState, record: StandRecord): Stand {
  const merchant = record.merchantId ? (state.merchants.get(record.merchantId) ?? null) : null;
  return { id: record.id, status: record.status, locationNote: record.locationNote, merchant };
}

function toOverview(state: MemoryState, record: StandRecord): StandOverview {
  const scans = state.events.filter((event) => event.type === 'scan' && event.standId === record.id);
  const merchant = record.merchantId ? state.merchants.get(record.merchantId) : undefined;
  return {
    id: record.id,
    status: record.status,
    locationNote: record.locationNote,
    nfcEncoded: record.nfcEncoded,
    merchantId: record.merchantId,
    merchantName: merchant?.name ?? null,
    setupStatus: record.merchantId ? (state.setupInvoices.get(record.merchantId)?.status ?? null) : null,
    scanCount: scans.length,
    lastScanAt: state.lastScanAt.get(record.id) ?? null,
    createdAt: record.createdAt,
    assignedAt: record.assignedAt,
    deployedAt: record.deployedAt,
  };
}

const byId = (a: StandRecord, b: StandRecord) => a.id.localeCompare(b.id);
const byRecentlyAssigned = (a: StandRecord, b: StandRecord) => (b.assignedAt?.getTime() ?? 0) - (a.assignedAt?.getTime() ?? 0);

function createPublicRepository(state: MemoryState): MemoryRepository {
  return {
    events: state.events,
    async findStand(standId) {
      const record = state.stands.get(standId);
      return record ? toStand(state, record) : null;
    },
    async recordEvents(rows) {
      const fresh = rows.filter((row) => !state.eventIds.has(row.eventId));
      const at = new Date();
      fresh.forEach((row) => state.eventIds.add(row.eventId));
      fresh.filter((row) => row.type === 'scan').forEach((row) => state.lastScanAt.set(row.standId, at));
      state.events.push(...fresh);
    },
  };
}

function requireMerchant(state: MemoryState, merchantId: string): MerchantAccount {
  const merchant = state.merchants.get(merchantId);
  if (!merchant) throw new EntityNotFoundError(`merchant ${merchantId} not found`);
  return merchant;
}

function requireSetupInvoice(state: MemoryState, merchantId: string): SetupInvoice {
  const invoice = state.setupInvoices.get(merchantId);
  if (!invoice) throw new EntityNotFoundError(`setup invoice for ${merchantId} not found`);
  return invoice;
}

function createAdminRepository(state: MemoryState): AdminRepository {
  const listStandRecords = ({ isBound, order, limit }: StandListOptions) =>
    [...state.stands.values()]
      .filter((stand) => isBound === undefined || (stand.merchantId !== null) === isBound)
      .sort(order === 'id' ? byId : byRecentlyAssigned)
      .slice(0, limit);

  return {
    async findAgent({ userId }) {
      const agent = state.agents.get(userId);
      return agent ? { id: agent.id, email: agent.email, name: agent.name, role: agent.role } : null;
    },
    async getDashboardStats() {
      const stands = [...state.stands.values()];
      const activeMerchants = [...state.merchants.values()].filter((merchant) => merchant.status === 'active');
      return {
        deployedStands: stands.filter((stand) => stand.status === 'deployed').length,
        provisioningQueue: stands.filter((stand) => stand.status === 'assigned').length,
        standsInVault: stands.filter((stand) => stand.status === 'in_vault').length,
        activeMerchants: activeMerchants.length,
        mrrPkr: activeMerchants.reduce((total, merchant) => total + merchant.monthlyFeePkr, 0),
      };
    },
    async listStands(options) {
      return listStandRecords(options).map((record) => toOverview(state, record));
    },
    async listVaultStandIds() {
      return listStandRecords({ order: 'id' })
        .filter((stand) => stand.status === 'in_vault')
        .slice(0, MAX_VAULT_STAND_OPTIONS)
        .map((stand) => stand.id);
    },
    async getMerchant(merchantId) {
      const merchant = state.merchants.get(merchantId);
      if (!merchant) return null;
      const stands = listStandRecords({ order: 'id' }).filter((stand) => stand.merchantId === merchantId);
      return {
        merchant,
        stands: stands.map((record) => toOverview(state, record)),
        setupInvoice: state.setupInvoices.get(merchantId) ?? null,
      };
    },
    async provisionMerchant(request) {
      const stand = state.stands.get(request.standId);
      if (stand?.status !== 'in_vault') throw new StandNotAvailableError(`stand ${request.standId} is not in the vault`);

      const merchantId = randomUUID();
      const now = new Date();
      state.merchants.set(merchantId, {
        id: merchantId,
        name: request.name,
        category: request.category,
        branchNote: request.branchNote,
        ownerDisplayName: request.ownerDisplayName,
        ownerPhotoUrl: null,
        logoUrl: null,
        whatsappE164: request.whatsappE164,
        googlePlaceId: request.googlePlaceId,
        googleReviewUrl: request.googleReviewUrl,
        status: 'active',
        pausedAt: null,
        monthlyFeePkr: request.monthlyFeePkr,
        billingDay: request.billingDay,
        createdAt: now,
      });
      state.stands.set(stand.id, {
        ...stand,
        merchantId,
        status: 'assigned',
        assignedAt: now,
        locationNote: request.locationNote ?? stand.locationNote,
      });
      state.setupInvoices.set(merchantId, {
        amountPkr: SETUP_FEE_PKR,
        status: request.setupPayment ? 'paid' : 'due',
        method: request.setupPayment,
        paidAt: request.setupPayment ? now : null,
      });
      return merchantId;
    },
    async recordSetupPayment(merchantId, method, paidAt) {
      const invoice = requireSetupInvoice(state, merchantId);
      if (invoice.status === 'paid') return;
      state.setupInvoices.set(merchantId, { ...invoice, status: 'paid', method, paidAt });
    },
    async reopenSetupInvoice(merchantId) {
      const invoice = requireSetupInvoice(state, merchantId);
      state.setupInvoices.set(merchantId, { ...invoice, status: 'due', method: null, paidAt: null });
    },
    async setMerchantStatus(merchantId, status, at) {
      const merchant = requireMerchant(state, merchantId);
      if (merchant.status !== 'active' && merchant.status !== 'paused') {
        throw new EntityNotFoundError(`merchant ${merchantId} cannot change from ${merchant.status}`);
      }
      if (merchant.status === status) return;
      state.merchants.set(merchantId, { ...merchant, status, pausedAt: status === 'paused' ? at : null });
    },
    async markStandDeployed(standId, at) {
      const stand = state.stands.get(standId);
      if (stand?.status === 'deployed') return;
      if (stand?.status !== 'assigned') throw new StandNotAvailableError(`stand ${standId} is not assigned`);
      state.stands.set(standId, { ...stand, status: 'deployed', deployedAt: at });
    },
    async markNfcEncoded(standId) {
      const stand = state.stands.get(standId);
      if (!stand) throw new EntityNotFoundError(`stand ${standId} not found`);
      state.stands.set(standId, { ...stand, nfcEncoded: true });
    },
    async addStands(stands) {
      const now = new Date();
      const added = stands.filter((stand) => !state.stands.has(stand.id));
      added.forEach((stand) =>
        state.stands.set(stand.id, {
          id: stand.id,
          status: 'in_vault',
          locationNote: stand.locationNote,
          merchantId: null,
          nfcEncoded: false,
          createdAt: now,
          assignedAt: null,
          deployedAt: null,
        }),
      );
      const addedIds = new Set(added.map((stand) => stand.id));
      return { added: [...addedIds], skipped: stands.map((stand) => stand.id).filter((id) => !addedIds.has(id)) };
    },
  };
}

function createAuthProvider(state: MemoryState): AuthProvider {
  const accessTokens = new Map<string, { userId: string; refreshToken: string; expiresAt: number }>();
  const refreshTokens = new Map<string, string>();
  const rotatedRefreshTokens = new Map<string, { userId: string; rotatedAt: number }>();

  function issueSession(userId: string): AuthSession {
    const accessToken = randomBytes(24).toString('hex');
    const refreshToken = randomBytes(24).toString('hex');
    accessTokens.set(accessToken, { userId, refreshToken, expiresAt: Date.now() + ACCESS_TOKEN_TTL_SECONDS * 1000 });
    refreshTokens.set(refreshToken, userId);
    return { accessToken, refreshToken, expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS };
  }

  return {
    async signIn(email, password) {
      const agent = [...state.agents.values()].find((candidate) => candidate.email.toLowerCase() === email.toLowerCase());
      if (!agent || !(await verifyPassword(password, agent.passwordHash))) return null;
      return issueSession(agent.id);
    },
    async refresh(refreshToken) {
      // Like Supabase's refresh-token reuse interval: parallel requests that refresh with the same token all succeed.
      const rotated = rotatedRefreshTokens.get(refreshToken);
      if (rotated && Date.now() - rotated.rotatedAt < REFRESH_REUSE_INTERVAL_MS) return issueSession(rotated.userId);
      const userId = refreshTokens.get(refreshToken);
      if (!userId) return null;
      refreshTokens.delete(refreshToken);
      rotatedRefreshTokens.set(refreshToken, { userId, rotatedAt: Date.now() });
      return issueSession(userId);
    },
    async verify(accessToken) {
      const token = accessTokens.get(accessToken);
      const agent = token && token.expiresAt > Date.now() ? state.agents.get(token.userId) : undefined;
      return agent ? { userId: agent.id, email: agent.email } : null;
    },
    async signOut(accessToken) {
      const token = accessTokens.get(accessToken);
      accessTokens.delete(accessToken);
      if (!token) return;
      refreshTokens.delete(token.refreshToken);
      [...rotatedRefreshTokens].filter(([, rotated]) => rotated.userId === token.userId).forEach(([key]) => rotatedRefreshTokens.delete(key));
    },
  };
}

export function createMemoryBackend(seed: Seed): MemoryBackend {
  const state = createState(seed);
  return { repository: createPublicRepository(state), admin: createAdminRepository(state), auth: createAuthProvider(state) };
}

export async function loadMemoryBackend(seedPath: string): Promise<MemoryBackend> {
  const seed: unknown = JSON.parse(await readFile(seedPath, 'utf8'));
  return createMemoryBackend(seedSchema.parse(seed));
}
