import {
  tagsFor,
  type MerchantDetail,
  type MerchantDetailResponse,
  type PublicStand,
  type StandOverview,
  type StandSummary,
} from '@tapreview/shared';
import { standUrl } from './services/print.js';
import { googleReviewUrlFor, type StandState } from './services/stands.js';

type ActiveStand = Extract<StandState, { kind: 'active' }>;

const isoOrNull = (date: Date | null) => date?.toISOString() ?? null;

export function toPublicStand({ stand, merchant, reviewUrl }: ActiveStand): PublicStand {
  const tags = tagsFor(merchant.category);
  return {
    state: 'active',
    standId: stand.id,
    locationNote: stand.locationNote,
    merchant: { name: merchant.name, branchNote: merchant.branchNote, logoUrl: merchant.logoUrl },
    owner: { name: merchant.ownerDisplayName, photoUrl: merchant.ownerPhotoUrl },
    reviewUrl,
    whatsappNumber: merchant.whatsappE164,
    highlights: tags.highlights,
    issues: tags.issues,
  };
}

export function toStandSummary(stand: StandOverview): StandSummary {
  return {
    id: stand.id,
    status: stand.status,
    locationNote: stand.locationNote,
    nfcEncoded: stand.nfcEncoded,
    merchantId: stand.merchantId,
    merchantName: stand.merchantName,
    setupStatus: stand.setupStatus,
    scanCount: stand.scanCount,
    lastScanAt: isoOrNull(stand.lastScanAt),
    assignedAt: isoOrNull(stand.assignedAt),
    deployedAt: isoOrNull(stand.deployedAt),
  };
}

export function toMerchantDetail({ merchant, setupInvoice, stands }: MerchantDetail, publicBaseUrl: string): MerchantDetailResponse {
  return {
    merchant: {
      id: merchant.id,
      name: merchant.name,
      category: merchant.category,
      branchNote: merchant.branchNote,
      ownerDisplayName: merchant.ownerDisplayName,
      whatsappE164: merchant.whatsappE164,
      reviewUrl: googleReviewUrlFor(merchant),
      status: merchant.status,
      pausedAt: isoOrNull(merchant.pausedAt),
      monthlyFeePkr: merchant.monthlyFeePkr,
      billingDay: merchant.billingDay,
      createdAt: merchant.createdAt.toISOString(),
    },
    setupInvoice: setupInvoice && {
      amountPkr: setupInvoice.amountPkr,
      status: setupInvoice.status,
      method: setupInvoice.method,
      paidAt: isoOrNull(setupInvoice.paidAt),
    },
    stands: stands.map((stand) => ({
      ...toStandSummary(stand),
      nfcUrl: standUrl(publicBaseUrl, stand.id, 'nfc'),
      qrUrl: standUrl(publicBaseUrl, stand.id, 'qr'),
    })),
  };
}
