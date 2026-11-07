export const EVENT_TYPES = ['scan', 'rating', 'google_click', 'whatsapp_click'] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const CLIENT_EVENT_TYPES = ['rating', 'google_click', 'whatsapp_click'] as const satisfies readonly EventType[];
export type ClientEventType = (typeof CLIENT_EVENT_TYPES)[number];

export const SCAN_SOURCES = ['nfc', 'qr', 'unknown'] as const;
export type ScanSource = (typeof SCAN_SOURCES)[number];

/** `?s=` values written on stands: `n` on the NFC tag, `q` in the QR code. */
export const SCAN_SOURCE_PARAMS: ReadonlyMap<ScanSource, string> = new Map<ScanSource, string>([
  ['nfc', 'n'],
  ['qr', 'q'],
]);

export const STAND_STATUSES = ['in_vault', 'assigned', 'deployed', 'retired'] as const;
export type StandStatus = (typeof STAND_STATUSES)[number];

export const MERCHANT_STATUSES = ['draft', 'active', 'paused', 'churned'] as const;
export type MerchantStatus = (typeof MERCHANT_STATUSES)[number];

export const MERCHANT_CATEGORIES = ['cafe', 'sweets', 'salon', 'clinic', 'restaurant', 'retail', 'other'] as const;
export type MerchantCategory = (typeof MERCHANT_CATEGORIES)[number];

export const POSITIVE_RATING_MIN = 4;
export const MAX_DETAILS_LENGTH = 240;
export const MAX_TAGS = 6;
export const MAX_TAG_LENGTH = 40;
export const STAND_ID_PATTERN = /^[A-Z]{2,6}-STAND-\d{3,5}$/;
export const WHATSAPP_E164_PATTERN = /^92\d{10}$/;

export interface CategoryTags {
  readonly highlights: readonly string[];
  readonly issues: readonly string[];
}

const COMMON_ISSUES = ['Wait Time', 'Staff Behavior', 'Product Quality', 'Cleanliness', 'Pricing', 'Order Accuracy'];

export const CATEGORY_TAGS: ReadonlyMap<MerchantCategory, CategoryTags> = new Map<MerchantCategory, CategoryTags>([
  ['cafe', { highlights: ['Great Coffee', 'Fast Service', 'Friendly Staff', 'Clean Space', 'Cozy Ambiance'], issues: COMMON_ISSUES }],
  ['sweets', { highlights: ['Fresh Mithai', 'Great Taste', 'Fast Service', 'Friendly Staff', 'Good Packing'], issues: COMMON_ISSUES }],
  ['salon', { highlights: ['Great Haircut', 'Skilled Staff', 'On Time', 'Clean Salon', 'Good Value'], issues: ['Wait Time', 'Staff Behavior', 'Service Quality', 'Cleanliness', 'Pricing', 'Hygiene'] }],
  ['clinic', { highlights: ['Caring Doctor', 'Short Wait', 'Clear Advice', 'Clean Clinic', 'Helpful Staff'], issues: ['Wait Time', 'Staff Behavior', 'Consultation', 'Cleanliness', 'Fees', 'Appointment'] }],
  ['restaurant', { highlights: ['Tasty Food', 'Fast Service', 'Friendly Staff', 'Clean Space', 'Good Value'], issues: ['Wait Time', 'Staff Behavior', 'Food Quality', 'Cleanliness', 'Pricing', 'Order Accuracy'] }],
  ['retail', { highlights: ['Good Selection', 'Fair Prices', 'Helpful Staff', 'Quick Checkout', 'Clean Store'], issues: ['Wait Time', 'Staff Behavior', 'Product Quality', 'Stock', 'Pricing', 'Billing'] }],
  ['other', { highlights: ['Great Service', 'Friendly Staff', 'Fast Service', 'Clean Space', 'Good Value'], issues: COMMON_ISSUES }],
]);

export function tagsFor(category: MerchantCategory): CategoryTags {
  const tags = CATEGORY_TAGS.get(category);
  if (!tags) throw new Error(`No tags configured for category ${category}`);
  return tags;
}

export interface Merchant {
  readonly id: string;
  readonly name: string;
  readonly category: MerchantCategory;
  readonly branchNote: string | null;
  readonly ownerDisplayName: string;
  readonly ownerPhotoUrl: string | null;
  readonly logoUrl: string | null;
  readonly whatsappE164: string;
  readonly googlePlaceId: string | null;
  readonly googleReviewUrl: string | null;
  readonly status: MerchantStatus;
  readonly pausedAt: Date | null;
}

export interface Stand {
  readonly id: string;
  readonly status: StandStatus;
  readonly locationNote: string | null;
  readonly merchant: Merchant | null;
}

export interface EventRow {
  readonly eventId: string;
  readonly type: EventType;
  readonly sessionId: string;
  readonly standId: string;
  readonly merchantId: string;
  readonly source: ScanSource;
  readonly stars: number | null;
  readonly tags: readonly string[];
  readonly details: string | null;
  readonly uaHash: string;
}

export const AGENT_ROLES = ['admin', 'agent'] as const;
export type AgentRole = (typeof AGENT_ROLES)[number];

export const PAYMENT_METHODS = ['cash', 'easypaisa', 'jazzcash', 'bank'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const INVOICE_STATUSES = ['due', 'paid', 'overdue', 'waived'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const SETUP_FEE_PKR = 5000;
export const DEFAULT_MONTHLY_FEE_PKR = 2000;
export const MAX_BILLING_DAY = 28;
/** How many vault stands the onboarding select lists. */
export const MAX_VAULT_STAND_OPTIONS = 500;

export const CATEGORY_LABELS: ReadonlyMap<MerchantCategory, string> = new Map<MerchantCategory, string>([
  ['sweets', 'Sweet Shop & Mithai'],
  ['cafe', 'Cafe'],
  ['restaurant', 'Restaurant'],
  ['salon', 'Salon & Grooming'],
  ['clinic', 'Clinic & Healthcare'],
  ['retail', 'Retail & Apparel'],
  ['other', 'Other'],
]);

export const PAYMENT_METHOD_LABELS: ReadonlyMap<PaymentMethod, string> = new Map<PaymentMethod, string>([
  ['cash', 'Cash'],
  ['easypaisa', 'Easypaisa'],
  ['jazzcash', 'JazzCash'],
  ['bank', 'Bank transfer'],
]);

export interface Agent {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly role: AgentRole;
}

export interface MerchantAccount extends Merchant {
  readonly monthlyFeePkr: number;
  readonly billingDay: number;
  readonly createdAt: Date;
}

export interface SetupInvoice {
  readonly amountPkr: number;
  readonly status: InvoiceStatus;
  readonly method: PaymentMethod | null;
  readonly paidAt: Date | null;
}

export interface StandOverview {
  readonly id: string;
  readonly status: StandStatus;
  readonly locationNote: string | null;
  readonly nfcEncoded: boolean;
  readonly merchantId: string | null;
  readonly merchantName: string | null;
  readonly setupStatus: InvoiceStatus | null;
  readonly scanCount: number;
  readonly lastScanAt: Date | null;
  readonly createdAt: Date;
  readonly assignedAt: Date | null;
  readonly deployedAt: Date | null;
}

export interface MerchantDetail {
  readonly merchant: MerchantAccount;
  readonly stands: readonly StandOverview[];
  readonly setupInvoice: SetupInvoice | null;
}

export interface DashboardStats {
  readonly deployedStands: number;
  readonly provisioningQueue: number;
  readonly standsInVault: number;
  readonly activeMerchants: number;
  readonly mrrPkr: number;
}

export interface NewStand {
  readonly id: string;
  readonly locationNote: string | null;
}

export interface ProvisionRequest {
  readonly name: string;
  readonly category: MerchantCategory;
  readonly branchNote: string | null;
  readonly ownerDisplayName: string;
  readonly whatsappE164: string;
  readonly googlePlaceId: string | null;
  readonly googleReviewUrl: string | null;
  readonly standId: string;
  readonly locationNote: string | null;
  readonly monthlyFeePkr: number;
  readonly billingDay: number;
  readonly setupPayment: PaymentMethod | null;
  readonly agentId: string;
  /** Pakistan calendar date (YYYY-MM-DD) used as the setup invoice due date. */
  readonly today: string;
}
