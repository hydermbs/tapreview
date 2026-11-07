import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  AGENT_ROLES,
  INVOICE_STATUSES,
  MAX_VAULT_STAND_OPTIONS,
  PAYMENT_METHODS,
  SETUP_FEE_PKR,
  STAND_STATUSES,
  type StandOverview,
} from '@tapreview/shared';
import { merchantRowSchema, toMerchant, toRepositoryError } from './supabase.js';
import { EntityNotFoundError, type AdminRepository } from './types.js';

const agentRowSchema = z.object({ id: z.string(), name: z.string(), role: z.enum(AGENT_ROLES) });

const statsSchema = z.object({
  deployed_stands: z.coerce.number(),
  provisioning_queue: z.coerce.number(),
  stands_in_vault: z.coerce.number(),
  active_merchants: z.coerce.number(),
  mrr_pkr: z.coerce.number(),
});

const overviewRowSchema = z.object({
  id: z.string(),
  status: z.enum(STAND_STATUSES),
  location_note: z.string().nullable(),
  nfc_encoded: z.boolean(),
  merchant_id: z.string().nullable(),
  merchant_name: z.string().nullable(),
  setup_status: z.enum(INVOICE_STATUSES).nullable(),
  scan_count: z.coerce.number(),
  last_scan_at: z.coerce.date().nullable(),
  created_at: z.coerce.date(),
  assigned_at: z.coerce.date().nullable(),
  deployed_at: z.coerce.date().nullable(),
});

const merchantAccountRowSchema = merchantRowSchema.extend({
  monthly_fee_pkr: z.number(),
  billing_day: z.number(),
  created_at: z.coerce.date(),
});

const setupInvoiceRowSchema = z.object({
  amount_pkr: z.number(),
  status: z.enum(INVOICE_STATUSES),
  method: z.enum(PAYMENT_METHODS).nullable(),
  paid_at: z.coerce.date().nullable(),
});

const OVERVIEW_COLUMNS =
  'id, status, location_note, nfc_encoded, merchant_id, merchant_name, setup_status, scan_count, last_scan_at, created_at, assigned_at, deployed_at';

function toOverview(row: z.infer<typeof overviewRowSchema>): StandOverview {
  return {
    id: row.id,
    status: row.status,
    locationNote: row.location_note,
    nfcEncoded: row.nfc_encoded,
    merchantId: row.merchant_id,
    merchantName: row.merchant_name,
    setupStatus: row.setup_status,
    scanCount: row.scan_count,
    lastScanAt: row.last_scan_at,
    createdAt: row.created_at,
    assignedAt: row.assigned_at,
    deployedAt: row.deployed_at,
  };
}

function requireAffected(rows: readonly unknown[] | null, what: string): void {
  if (!rows || rows.length === 0) throw new EntityNotFoundError(`${what} not found`);
}

type OverviewQuery = ReturnType<ReturnType<SupabaseClient['from']>['select']>;

function filterBound(query: OverviewQuery, isBound: boolean | undefined): OverviewQuery {
  if (isBound === undefined) return query;
  return isBound ? query.not('merchant_id', 'is', null) : query.is('merchant_id', null);
}

export function createSupabaseAdminRepository(client: SupabaseClient): AdminRepository {
  async function listOverview(build: (query: OverviewQuery) => OverviewQuery) {
    const { data, error } = await build(client.from('admin_stand_overview').select(OVERVIEW_COLUMNS));
    if (error) throw toRepositoryError('stand overview', error);
    return z.array(overviewRowSchema).parse(data).map(toOverview);
  }

  return {
    async findAgent({ userId, email }) {
      const { data, error } = await client.from('agents').select('id, name, role').eq('id', userId).maybeSingle();
      if (error) throw toRepositoryError('agent lookup', error);
      if (!data) return null;
      const agent = agentRowSchema.parse(data);
      return { ...agent, email };
    },

    async getDashboardStats() {
      const { data, error } = await client.rpc('admin_dashboard_stats');
      if (error) throw toRepositoryError('dashboard stats', error);
      const stats = statsSchema.parse(data);
      return {
        deployedStands: stats.deployed_stands,
        provisioningQueue: stats.provisioning_queue,
        standsInVault: stats.stands_in_vault,
        activeMerchants: stats.active_merchants,
        mrrPkr: stats.mrr_pkr,
      };
    },

    async listStands({ isBound, order, limit }) {
      return listOverview((query) => {
        const bound = filterBound(query, isBound);
        const ordered = order === 'id' ? bound.order('id') : bound.order('assigned_at', { ascending: false, nullsFirst: false });
        return limit ? ordered.limit(limit) : ordered;
      });
    },

    async listVaultStandIds() {
      const { data, error } = await client.from('stands').select('id').eq('status', 'in_vault').order('id').limit(MAX_VAULT_STAND_OPTIONS);
      if (error) throw toRepositoryError('vault lookup', error);
      return z.array(z.object({ id: z.string() })).parse(data).map((row) => row.id);
    },

    async getMerchant(merchantId) {
      const [merchantResult, stands, invoiceResult] = await Promise.all([
        client.from('merchants').select('*').eq('id', merchantId).maybeSingle(),
        listOverview((query) => query.eq('merchant_id', merchantId).order('id')),
        client.from('invoices').select('amount_pkr, status, method, paid_at').eq('merchant_id', merchantId).eq('kind', 'setup').maybeSingle(),
      ]);
      if (merchantResult.error) throw toRepositoryError('merchant lookup', merchantResult.error);
      if (invoiceResult.error) throw toRepositoryError('setup invoice lookup', invoiceResult.error);
      if (!merchantResult.data) return null;

      const row = merchantAccountRowSchema.parse(merchantResult.data);
      const invoice = invoiceResult.data ? setupInvoiceRowSchema.parse(invoiceResult.data) : null;
      return {
        merchant: { ...toMerchant(row), monthlyFeePkr: row.monthly_fee_pkr, billingDay: row.billing_day, createdAt: row.created_at },
        stands,
        setupInvoice: invoice && { amountPkr: invoice.amount_pkr, status: invoice.status, method: invoice.method, paidAt: invoice.paid_at },
      };
    },

    async provisionMerchant(request) {
      const { data, error } = await client.rpc('provision_merchant', {
        p_name: request.name,
        p_category: request.category,
        p_branch_note: request.branchNote,
        p_owner_display_name: request.ownerDisplayName,
        p_whatsapp_e164: request.whatsappE164,
        p_google_place_id: request.googlePlaceId,
        p_google_review_url: request.googleReviewUrl,
        p_stand_id: request.standId,
        p_location_note: request.locationNote,
        p_monthly_fee_pkr: request.monthlyFeePkr,
        p_billing_day: request.billingDay,
        p_setup_method: request.setupPayment,
        p_agent_id: request.agentId,
        p_today: request.today,
        p_setup_fee_pkr: SETUP_FEE_PKR,
      });
      if (error) throw toRepositoryError('provision merchant', error);
      return z.uuid().parse(data);
    },

    async recordSetupPayment(merchantId, method, paidAt) {
      const { data, error } = await client
        .from('invoices')
        .update({ status: 'paid', method, paid_at: paidAt.toISOString() })
        .eq('merchant_id', merchantId)
        .eq('kind', 'setup')
        .neq('status', 'paid')
        .select('id');
      if (error) throw toRepositoryError('record setup payment', error);
      if (data && data.length > 0) return;

      // Nothing updated: either it was already paid (a no-op) or there is no such invoice.
      const existing = await client.from('invoices').select('id').eq('merchant_id', merchantId).eq('kind', 'setup');
      if (existing.error) throw toRepositoryError('setup invoice lookup', existing.error);
      requireAffected(existing.data, `setup invoice for ${merchantId}`);
    },

    async reopenSetupInvoice(merchantId) {
      const { data, error } = await client
        .from('invoices')
        .update({ status: 'due', method: null, paid_at: null })
        .eq('merchant_id', merchantId)
        .eq('kind', 'setup')
        .select('id');
      if (error) throw toRepositoryError('reopen setup invoice', error);
      requireAffected(data, `setup invoice for ${merchantId}`);
    },

    async setMerchantStatus(merchantId, status, at) {
      const { data, error } = await client.rpc('set_merchant_status', {
        p_merchant_id: merchantId,
        p_status: status,
        p_at: at.toISOString(),
      });
      if (error) throw toRepositoryError('set merchant status', error);
      if (data !== true) throw new EntityNotFoundError(`merchant ${merchantId} cannot be ${status}`);
    },

    async markStandDeployed(standId, at) {
      const { error } = await client.rpc('mark_stand_deployed', { p_stand_id: standId, p_at: at.toISOString() });
      if (error) throw toRepositoryError('mark stand deployed', error);
    },

    async markNfcEncoded(standId) {
      const { data, error } = await client.from('stands').update({ nfc_encoded: true }).eq('id', standId).select('id');
      if (error) throw toRepositoryError('mark NFC encoded', error);
      requireAffected(data, `stand ${standId}`);
    },

    async addStands(stands) {
      if (stands.length === 0) return { added: [], skipped: [] };
      const { data, error } = await client
        .from('stands')
        .upsert(
          stands.map((stand) => ({ id: stand.id, location_note: stand.locationNote, status: 'in_vault' })),
          { onConflict: 'id', ignoreDuplicates: true },
        )
        .select('id');
      if (error) throw toRepositoryError('add stands', error);
      const added = new Set(z.array(z.object({ id: z.string() })).parse(data).map((row) => row.id));
      return { added: [...added], skipped: stands.map((stand) => stand.id).filter((id) => !added.has(id)) };
    },
  };
}
