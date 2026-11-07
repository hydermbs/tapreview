import { describe, expect, it } from 'vitest';
import { buildClientRow, clientEventSchema, findUnknownTags, hashClient } from '../src/services/events.js';

const EVENT_ID = '7d0c7a52-3f7e-4a43-9d39-9a8a2a0c6f11';
const base = { eventId: EVENT_ID, standId: 'DHRJ-STAND-012' };

describe('clientEventSchema', () => {
  it('accepts a rating and fills defaults', () => {
    const event = clientEventSchema.parse({ ...base, type: 'rating', stars: 5 });
    expect(event).toMatchObject({ source: 'unknown', tags: [] });
  });

  it.each([
    [{ ...base, type: 'rating' }, 'rating without stars'],
    [{ ...base, type: 'whatsapp_click', stars: 5 }, 'whatsapp for a high rating'],
    [{ ...base, type: 'rating', stars: 5, details: 'hi' }, 'details outside whatsapp'],
    [{ ...base, type: 'scan', stars: 5 }, 'server-only type'],
    [{ ...base, type: 'rating', stars: 6 }, 'stars out of range'],
    [{ ...base, type: 'rating', stars: 5, merchantId: 'x' }, 'unknown key'],
    [{ ...base, eventId: 'nope', type: 'rating', stars: 5 }, 'non-uuid id'],
    [{ ...base, type: 'whatsapp_click', stars: 2, details: 'x'.repeat(241) }, 'details too long'],
    [{ ...base, type: 'whatsapp_click', stars: 2, details: 'bad\u0000byte' }, 'NUL in details'],
    [{ ...base, type: 'rating', stars: 5, tags: ['Fresh\u0007Mithai'] }, 'control char in tag'],
    [{ ...base, type: 'whatsapp_click' }, 'whatsapp without stars'],
    [{ ...base, type: 'rating', stars: 2, tags: ['Fresh Mithai'] }, 'highlight tags on a low rating'],
    [{ ...base, type: 'google_click', stars: 2, tags: ['Fresh Mithai'] }, 'highlight tags on a low-star Google click'],
  ])('rejects %#: %s', (input: unknown, _reason: string) => {
    expect(clientEventSchema.safeParse(input).success).toBe(false);
  });

  it('allows a public Google click from the low-rating page', () => {
    expect(clientEventSchema.safeParse({ ...base, type: 'google_click', stars: 2 }).success).toBe(true);
  });
});

describe('findUnknownTags', () => {
  it('checks highlights for ratings and issues for WhatsApp', () => {
    const rating = clientEventSchema.parse({ ...base, type: 'rating', stars: 5, tags: ['Fresh Mithai', 'Wait Time'] });
    const whatsapp = clientEventSchema.parse({ ...base, type: 'whatsapp_click', stars: 2, tags: ['Wait Time', 'Fresh Mithai'] });
    expect(findUnknownTags(rating, 'sweets')).toEqual(['Wait Time']);
    expect(findUnknownTags(whatsapp, 'sweets')).toEqual(['Fresh Mithai']);
  });
});

describe('buildClientRow', () => {
  it('dedupes tags and turns empty details into null', () => {
    const event = clientEventSchema.parse({ ...base, type: 'whatsapp_click', stars: 2, tags: ['Pricing', 'Pricing'], details: '   ' });
    const row = buildClientRow({ sessionId: 's', standId: 'DHRJ-STAND-012', merchantId: 'm', uaHash: 'h' }, event);
    expect(row).toMatchObject({ eventId: EVENT_ID, tags: ['Pricing'], details: null, stars: 2 });
  });
});

describe('hashClient', () => {
  it('is stable within a UTC day and rotates across days', () => {
    const client = { ip: '1.2.3.4', userAgent: 'ua' };
    const morning = hashClient('secret-secret-123', new Date('2026-11-06T01:00:00Z'), client);
    const evening = hashClient('secret-secret-123', new Date('2026-11-06T23:00:00Z'), client);
    const nextDay = hashClient('secret-secret-123', new Date('2026-11-07T01:00:00Z'), client);
    expect(morning).toBe(evening);
    expect(morning).not.toBe(nextDay);
    expect(morning).toMatch(/^[0-9a-f]{32}$/);
  });
});
