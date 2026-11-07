import { describe, expect, it } from 'vitest';
import { feedbackPath, parseLowStars, publicStandApiPath, ratingPath, safeNextPath, visitFrom } from '../lib/paths';
import { buildWhatsappMessage, whatsappUrl } from '../lib/whatsapp';

describe('paths', () => {
  it('reads the scan source and preview flag from the query', () => {
    expect(visitFrom(new URLSearchParams('s=n&preview=1'))).toEqual({ source: 'nfc', isPreview: true });
    expect(visitFrom(new URLSearchParams('s=constructor'))).toEqual({ source: 'unknown', isPreview: false });
  });

  it('keeps the source and preview flag on every customer link', () => {
    const visit = { source: 'qr', isPreview: true } as const;
    expect(ratingPath('DHRJ-STAND-012', visit)).toBe('/r/DHRJ-STAND-012?s=q&preview=1');
    expect(feedbackPath('DHRJ-STAND-012', visit, 2)).toBe('/r/DHRJ-STAND-012/feedback?s=q&preview=1&stars=2');
    expect(publicStandApiPath('DHRJ-STAND-012', visit, 'feedback')).toBe('/api/public/stands/DHRJ-STAND-012?s=q&preview=1&view=feedback');
  });

  it.each([
    ['1', 1],
    ['3', 3],
    ['4', null],
    ['0', null],
    ['abc', null],
    [null, null],
  ])('parseLowStars(%s) → %s', (raw, expected) => {
    expect(parseLowStars(raw)).toBe(expected);
  });

  it.each([
    ['/admin/stands', '/admin/stands'],
    ['https://evil.com', '/admin'],
    ['//evil.com/admin', '/admin'],
    ['/admin\\@evil.com', '/admin'],
    ['/r/DHRJ-STAND-012', '/admin'],
    [null, '/admin'],
  ])('safeNextPath(%s) → %s', (raw, expected) => {
    expect(safeNextPath(raw)).toBe(expected);
  });
});

describe('whatsapp', () => {
  it('writes the message with the branch, rating, issues and details', () => {
    const message = buildWhatsappMessage({ ownerName: 'Rahim M.', merchantName: 'Al-Madina', branchNote: 'Main Bazaar', stars: 2, issues: ['Wait Time'], details: 'slow' });
    expect(message).toBe('Hi Rahim M., I visited Al-Madina (Main Bazaar) just now and rated it 2★.\n• Issue(s): Wait Time\n• Details: slow\nPlease let me know how you can make this right.');
  });

  it('says "Not specified" without issues and encodes the link', () => {
    const message = buildWhatsappMessage({ ownerName: 'R', merchantName: 'M', branchNote: null, stars: 1, issues: [], details: '' });
    expect(message).toContain('Issue(s): Not specified');
    expect(whatsappUrl('923000000001', 'a & b')).toBe('https://wa.me/923000000001?text=a%20%26%20b');
  });
});
