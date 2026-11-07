import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  CLIENT_EVENT_TYPES,
  MAX_DETAILS_LENGTH,
  MAX_TAG_LENGTH,
  MAX_TAGS,
  POSITIVE_RATING_MIN,
  SCAN_SOURCES,
  tagsFor,
  type EventRow,
  type MerchantCategory,
  type ScanSource,
} from '@tapreview/shared';

// Postgres text rejects NUL, and control characters have no place in a tag or a WhatsApp note.
const printableText = (max: number) =>
  z
    .string()
    .max(max)
    .refine((value) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value), 'contains control characters');

export const clientEventSchema = z
  .strictObject({
    eventId: z.uuid(),
    type: z.enum(CLIENT_EVENT_TYPES),
    standId: z.string().max(40),
    source: z.enum(SCAN_SOURCES).default('unknown'),
    stars: z.number().int().min(1).max(5).optional(),
    tags: z.array(printableText(MAX_TAG_LENGTH)).max(MAX_TAGS).default([]),
    details: printableText(MAX_DETAILS_LENGTH).trim().optional(),
  })
  .superRefine((event, context) => {
    const isLowRating = event.stars !== undefined && event.stars < POSITIVE_RATING_MIN;
    if (event.type !== 'google_click' && event.stars === undefined) {
      context.addIssue({ code: 'custom', path: ['stars'], message: `${event.type} requires stars` });
    }
    if (event.type === 'whatsapp_click' && !isLowRating) {
      context.addIssue({ code: 'custom', path: ['stars'], message: 'whatsapp_click is only for low ratings' });
    }
    if (event.type !== 'whatsapp_click' && isLowRating && event.tags.length > 0) {
      context.addIssue({ code: 'custom', path: ['tags'], message: 'highlight tags are only for 4–5 star ratings' });
    }
    if (event.type !== 'whatsapp_click' && event.details) {
      context.addIssue({ code: 'custom', path: ['details'], message: 'details are only accepted on whatsapp_click' });
    }
  });

export type ClientEvent = z.infer<typeof clientEventSchema>;

function allowedTagsFor(event: ClientEvent, category: MerchantCategory): readonly string[] {
  const tags = tagsFor(category);
  return event.type === 'whatsapp_click' ? tags.issues : tags.highlights;
}

export function findUnknownTags(event: ClientEvent, category: MerchantCategory): string[] {
  const allowed = new Set(allowedTagsFor(event, category));
  return event.tags.filter((tag) => !allowed.has(tag));
}

export interface ClientFingerprint {
  readonly ip: string;
  readonly userAgent: string;
}

export function hashClient(secret: string, now: Date, { ip, userAgent }: ClientFingerprint): string {
  const day = now.toISOString().slice(0, 10);
  return createHash('sha256').update(`${secret}|${day}|${ip}|${userAgent}`).digest('hex').slice(0, 32);
}

interface EventContext {
  readonly sessionId: string;
  readonly standId: string;
  readonly merchantId: string;
  readonly uaHash: string;
}

export function buildScanRow(context: EventContext, source: ScanSource): EventRow {
  return { ...context, eventId: randomUUID(), type: 'scan', source, stars: null, tags: [], details: null };
}

export function buildClientRow(context: EventContext, event: ClientEvent): EventRow {
  return {
    ...context,
    eventId: event.eventId,
    type: event.type,
    source: event.source,
    stars: event.stars ?? null,
    tags: [...new Set(event.tags)],
    details: event.details || null,
  };
}
