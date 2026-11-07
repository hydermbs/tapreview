import { describe, expect, it } from 'vitest';
import { formatPkr, formatPkrCompact, formatWhatsapp, initialsOf, pakistanDate, pakistanDayOfMonth } from '@tapreview/shared';
import { hashPassword, verifyPassword } from '../src/auth/password.js';
import { fieldErrors, normalizePakistaniMobile, onboardingFormSchema, parseGoogleTarget } from '../src/services/merchant-input.js';
import { generateStandRange, parseStandCsv } from '../src/services/stand-import.js';

describe('normalizePakistaniMobile', () => {
  it.each(['300 8472910', '03008472910', '+92 300 8472910', '923008472910', '0092-300-8472910', '(0300) 847-2910'])('accepts %s', (raw) => {
    expect(normalizePakistaniMobile(raw)).toBe('923008472910');
  });

  it.each(['', '12345', '021 34567890', '9230084729100', '300847291', 'abc', '+1 300 8472910'])('rejects %s', (raw) => {
    expect(normalizePakistaniMobile(raw)).toBeNull();
  });
});

describe('parseGoogleTarget', () => {
  it('accepts a bare Place ID', () => {
    expect(parseGoogleTarget(' ChIJN1t_tDeuEmsRUsoyG83frY4 ')).toEqual({ placeId: 'ChIJN1t_tDeuEmsRUsoyG83frY4', reviewUrl: null });
  });

  it.each(['https://g.page/r/CbDEMO/review', 'https://search.google.com/local/writereview?placeid=abc', 'https://maps.app.goo.gl/xyz'])(
    'accepts the Google link %s',
    (raw) => {
      expect(parseGoogleTarget(raw)?.reviewUrl).toBe(new URL(raw).toString());
    },
  );

  it.each(['http://g.page/r/CbDEMO/review', 'https://example.com/review', 'https://g.page.evil.com/r/x', 'javascript:alert(1)', 'short'])(
    'rejects %s',
    (raw) => {
      expect(parseGoogleTarget(raw)).toBeNull();
    },
  );
});

describe('onboardingFormSchema', () => {
  const validForm = {
    name: ' Karachi Bombay Sweets ',
    category: 'sweets',
    branchNote: '',
    ownerDisplayName: 'Bilal K.',
    whatsapp: '0300 555 1234',
    googleTarget: 'https://g.page/r/CbDEMO/review',
    standId: 'dhrj-stand-013',
    locationNote: ' Cash counter ',
    monthlyFeePkr: '2000',
    billingDay: '6',
    setupPayment: 'cash',
  };

  it('normalises a valid form', () => {
    expect(onboardingFormSchema.parse(validForm)).toMatchObject({
      name: 'Karachi Bombay Sweets',
      branchNote: null,
      whatsapp: '923005551234',
      googleTarget: { placeId: null, reviewUrl: 'https://g.page/r/CbDEMO/review' },
      standId: 'DHRJ-STAND-013',
      locationNote: 'Cash counter',
      monthlyFeePkr: 2000,
      billingDay: 6,
    });
  });

  it('reports one message per invalid field', () => {
    const result = onboardingFormSchema.safeParse({ ...validForm, name: '', whatsapp: '123', billingDay: '31', category: 'bakery' });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(Object.keys(fieldErrors(result.error)).sort()).toEqual(['billingDay', 'category', 'name', 'whatsapp']);
  });
});

describe('parseStandCsv', () => {
  it('reads IDs with optional notes, skips the header and duplicates', () => {
    const result = parseStandCsv('id,location_note\ndhrj-stand-051,Front counter\n\nDHRJ-STAND-052\nDHRJ-STAND-051,"Again, quoted"');
    expect(result.errors).toEqual([]);
    expect(result.stands).toEqual([
      { id: 'DHRJ-STAND-051', locationNote: 'Again, quoted' },
      { id: 'DHRJ-STAND-052', locationNote: null },
    ]);
  });

  it('reports bad lines with their line number', () => {
    expect(parseStandCsv('DHRJ-STAND-051\nnot-a-stand').errors).toEqual(['Line 2: "not-a-stand" is not a stand ID like DHRJ-STAND-021']);
  });
});

describe('generateStandRange', () => {
  it('pads numbers to three digits', () => {
    expect(generateStandRange({ prefix: 'DHRJ', from: 9, to: 11 }).stands.map((stand) => stand.id)).toEqual([
      'DHRJ-STAND-009',
      'DHRJ-STAND-010',
      'DHRJ-STAND-011',
    ]);
  });

  it.each([
    [{ prefix: 'DHRJ', from: 5, to: 1 }],
    [{ prefix: 'DHRJ', from: 1, to: 501 }],
    [{ prefix: 'D', from: 1, to: 2 }],
    [{ prefix: 'DH-RJ', from: 1, to: 2 }],
  ])('rejects %j', (range) => {
    expect(generateStandRange(range).errors).toHaveLength(1);
  });
});

describe('formatting', () => {
  it('formats money and phone numbers', () => {
    expect(formatPkr(5000)).toBe('PKR 5,000');
    expect(formatPkrCompact(168000)).toBe('PKR 168k');
    expect(formatPkrCompact(2500)).toBe('PKR 2.5k');
    expect(formatPkrCompact(0)).toBe('PKR 0');
    expect(formatWhatsapp('923008472910')).toBe('+92 300 8472910');
  });

  it('uses the Pakistan calendar day, not UTC', () => {
    const lateUtc = new Date('2026-11-06T20:30:00Z');
    expect(pakistanDate(lateUtc)).toBe('2026-11-07');
    expect(pakistanDayOfMonth(lateUtc)).toBe(7);
  });

  it('builds initials from letters only', () => {
    expect(initialsOf('Al-Madina Sweets & Bakers')).toBe('AS');
    expect(initialsOf("Royal Men's Salon")).toBe('RM');
  });
});

describe('passwords', () => {
  it('verifies the right password only', async () => {
    const hash = await hashPassword('correct horse');
    expect(await verifyPassword('correct horse', hash)).toBe(true);
    expect(await verifyPassword('wrong', hash)).toBe(false);
    expect(await verifyPassword('correct horse', 'plain-text')).toBe(false);
  });
});

describe('review regressions (services)', () => {
  it.each(['https://www.google.com/url?q=https://evil.example', 'https://google.com/search?q=x', `ChIJ${'a'.repeat(600)}`])('rejects %s as a Google target', (raw) => {
    expect(parseGoogleTarget(raw)).toBeNull();
  });

  it('keeps a long merchant name on one line of a one-page insert', async () => {
    const { standInsertPdf } = await import('../src/services/print.js');
    const pdf = await standInsertPdf({ standId: 'DHRJ-STAND-001', merchantName: 'Very Long Merchant Name '.repeat(5), qrUrl: 'https://tapreview.pk/r/DHRJ-STAND-001?s=q' });
    expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1);
  });
});
