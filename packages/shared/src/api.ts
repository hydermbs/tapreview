/**
 * JSON contract between apps/api and apps/web. Dates are ISO 8601 strings (UTC); the web app formats them for
 * Pakistan time with ./format.ts. All paths are under /api (same origin in production via the Vercel rewrite).
 */
import type {
  AgentRole,
  ClientEventType,
  DashboardStats,
  InvoiceStatus,
  MerchantCategory,
  MerchantStatus,
  PaymentMethod,
  ScanSource,
  StandStatus,
} from './domain.js';

// ── Public (customer) ────────────────────────────────────────────────────────

export type InactiveStandState = 'not_found' | 'not_activated' | 'paused';

export interface PublicStand {
  readonly state: 'active';
  readonly standId: string;
  readonly locationNote: string | null;
  readonly merchant: { readonly name: string; readonly branchNote: string | null; readonly logoUrl: string | null };
  readonly owner: { readonly name: string; readonly photoUrl: string | null };
  readonly reviewUrl: string;
  readonly whatsappNumber: string;
  readonly highlights: readonly string[];
  readonly issues: readonly string[];
}

/** GET /api/public/stands/:standId?s=n|q&preview=1&view=rating|feedback — 404 for not_found. */
export type PublicStandResponse = PublicStand | { readonly state: InactiveStandState };

/** POST /api/events — 204 on success or duplicate. */
export interface ClientEventRequest {
  readonly eventId: string;
  readonly type: ClientEventType;
  readonly standId: string;
  readonly source: ScanSource;
  readonly stars?: number;
  readonly tags?: readonly string[];
  readonly details?: string;
}

// ── Auth ─────────────────────────────────────────────────────────────────────

export interface AgentDto {
  readonly name: string;
  readonly email: string;
  readonly role: AgentRole;
}

/** POST /api/auth/login → 200 AgentResponse | 401 | 403 (not an agent). GET /api/auth/me → 200 | 401. */
export interface LoginRequest {
  readonly email: string;
  readonly password: string;
}

export interface AgentResponse {
  readonly agent: AgentDto;
}

// ── Admin ────────────────────────────────────────────────────────────────────

export interface StandSummary {
  readonly id: string;
  readonly status: StandStatus;
  readonly locationNote: string | null;
  readonly nfcEncoded: boolean;
  readonly merchantId: string | null;
  readonly merchantName: string | null;
  readonly setupStatus: InvoiceStatus | null;
  readonly scanCount: number;
  readonly lastScanAt: string | null;
  readonly assignedAt: string | null;
  readonly deployedAt: string | null;
}

/** GET /api/admin/dashboard */
export interface DashboardResponse {
  readonly stats: DashboardStats;
  readonly vaultStandIds: readonly string[];
  readonly recent: readonly StandSummary[];
  readonly defaults: { readonly billingDay: number; readonly monthlyFeePkr: number; readonly setupFeePkr: number };
}

/** POST /api/admin/merchants → 201 ProvisionResponse | 422/409 FieldErrorsResponse */
export interface OnboardingRequest {
  readonly name: string;
  readonly category: string;
  readonly branchNote: string;
  readonly ownerDisplayName: string;
  readonly whatsapp: string;
  readonly googleTarget: string;
  readonly standId: string;
  readonly locationNote: string;
  readonly monthlyFeePkr: string;
  readonly billingDay: string;
  readonly setupPayment: string;
}

export interface ProvisionResponse {
  readonly merchantId: string;
}

export interface FieldErrorsResponse {
  readonly error: 'invalid' | 'stand_unavailable';
  readonly fields: Readonly<Record<string, string>>;
}

export interface MerchantStand extends StandSummary {
  readonly nfcUrl: string;
  readonly qrUrl: string;
}

/** GET /api/admin/merchants/:merchantId */
export interface MerchantDetailResponse {
  readonly merchant: {
    readonly id: string;
    readonly name: string;
    readonly category: MerchantCategory;
    readonly branchNote: string | null;
    readonly ownerDisplayName: string;
    readonly whatsappE164: string;
    readonly reviewUrl: string | null;
    readonly status: MerchantStatus;
    readonly pausedAt: string | null;
    readonly monthlyFeePkr: number;
    readonly billingDay: number;
    readonly createdAt: string;
  };
  readonly setupInvoice: {
    readonly amountPkr: number;
    readonly status: InvoiceStatus;
    readonly method: PaymentMethod | null;
    readonly paidAt: string | null;
  } | null;
  readonly stands: readonly MerchantStand[];
}

/** POST …/setup-payment { method } · …/setup-payment/reopen · …/status { status } → 204 */
export interface SetupPaymentRequest {
  readonly method: PaymentMethod;
}

export interface MerchantStatusRequest {
  readonly status: 'active' | 'paused';
}

/** GET /api/admin/stands */
export interface StandsResponse {
  readonly stands: readonly StandSummary[];
}

/** POST /api/admin/stands/generate | /api/admin/stands/import → 200 ImportResponse | 422 ImportResponse */
export interface GenerateStandsRequest {
  readonly prefix: string;
  readonly from: string;
  readonly to: string;
}

export interface ImportStandsRequest {
  readonly csv: string;
}

export interface ImportResponse {
  readonly added: readonly string[];
  readonly skipped: readonly string[];
  readonly errors: readonly string[];
}

/** Any non-2xx without a more specific body. */
export interface ErrorResponse {
  readonly error: string;
}
