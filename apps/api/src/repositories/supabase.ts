import { createClient, type PostgrestError, type SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { MERCHANT_CATEGORIES, MERCHANT_STATUSES, STAND_STATUSES, type EventRow, type Merchant, type Stand } from '@tapreview/shared';
import { RepositoryRejectedError, RepositoryUnavailableError, StandNotAvailableError, type Repository } from './types.js';

const REQUEST_TIMEOUT_MS = 3000;

const STAND_SELECT = `
  id, status, location_note,
  merchant:merchants (
    id, name, category, branch_note, owner_display_name, owner_photo_url, logo_url,
    whatsapp_e164, google_place_id, google_review_url, status, paused_at
  )`;

export const merchantRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.enum(MERCHANT_CATEGORIES),
  branch_note: z.string().nullable(),
  owner_display_name: z.string(),
  owner_photo_url: z.string().nullable(),
  logo_url: z.string().nullable(),
  whatsapp_e164: z.string(),
  google_place_id: z.string().nullable(),
  google_review_url: z.string().nullable(),
  status: z.enum(MERCHANT_STATUSES),
  paused_at: z.coerce.date().nullable(),
});

const standRowSchema = z.object({
  id: z.string(),
  status: z.enum(STAND_STATUSES),
  location_note: z.string().nullable(),
  merchant: merchantRowSchema.nullable(),
});

export function toMerchant(row: z.infer<typeof merchantRowSchema>): Merchant {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    branchNote: row.branch_note,
    ownerDisplayName: row.owner_display_name,
    ownerPhotoUrl: row.owner_photo_url,
    logoUrl: row.logo_url,
    whatsappE164: row.whatsapp_e164,
    googlePlaceId: row.google_place_id,
    googleReviewUrl: row.google_review_url,
    status: row.status,
    pausedAt: row.paused_at,
  };
}

function toStand(row: z.infer<typeof standRowSchema>): Stand {
  return { id: row.id, status: row.status, locationNote: row.location_note, merchant: row.merchant && toMerchant(row.merchant) };
}

function toEventInsert(row: EventRow) {
  return {
    event_id: row.eventId,
    type: row.type,
    session_id: row.sessionId,
    stand_id: row.standId,
    merchant_id: row.merchantId,
    source: row.source,
    stars: row.stars,
    tags: row.tags,
    details: row.details,
    ua_hash: row.uaHash,
  };
}

// SQLSTATE class 22 = data exception, 23 = integrity constraint violation: the row itself is bad.
// PostgREST PGRST0xx codes are connection problems (transient); its other codes are request or schema errors.
const PERMANENT_SQLSTATE_CLASSES = new Set(['22', '23']);
// Raised by our SQL functions (supabase/migrations/0002_admin.sql) when a stand is in the wrong state.
const STAND_NOT_AVAILABLE_SQLSTATE = 'TR409';

export function toRepositoryError(operation: string, error: PostgrestError): Error {
  const message = `${operation} failed: ${error.message}`;
  if (error.code === STAND_NOT_AVAILABLE_SQLSTATE) return new StandNotAvailableError(message, { cause: error });
  const code = error.code ?? '';
  const isPostgrestRequestError = code.startsWith('PGRST') && !code.startsWith('PGRST0');
  const isPermanent = isPostgrestRequestError || PERMANENT_SQLSTATE_CLASSES.has(code.slice(0, 2));
  return isPermanent ? new RepositoryRejectedError(message, { cause: error }) : new RepositoryUnavailableError(message, { cause: error });
}

export const fetchWithTimeout: typeof fetch = (input, init) =>
  fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS) });

export function createSupabaseClient(url: string, serviceRoleKey: string): SupabaseClient {
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: fetchWithTimeout },
  });
}

export function createSupabaseRepository(client: SupabaseClient): Repository {
  return {
    async findStand(standId) {
      const { data, error } = await client.from('stands').select(STAND_SELECT).eq('id', standId).maybeSingle();
      if (error) throw toRepositoryError('stand lookup', error);
      return data ? toStand(standRowSchema.parse(data)) : null;
    },
    async recordEvents(rows) {
      if (rows.length === 0) return;
      const { error } = await client
        .from('events')
        .upsert(rows.map(toEventInsert), { onConflict: 'event_id', ignoreDuplicates: true });
      if (error) throw toRepositoryError('event insert', error);
    },
  };
}
