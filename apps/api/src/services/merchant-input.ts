import { z } from 'zod';
import { DEFAULT_MONTHLY_FEE_PKR, MAX_BILLING_DAY, MERCHANT_CATEGORIES, PAYMENT_METHODS } from '@tapreview/shared';
import { normalizeStandId } from './stands.js';

export type GoogleTarget = { readonly placeId: string; readonly reviewUrl: null } | { readonly placeId: null; readonly reviewUrl: string };

const PLACE_ID_PATTERN = /^[A-Za-z0-9_-]{16,512}$/;

/** Only links that open a Google review form or listing; a bare google.com URL could be a redirect (google.com/url?q=). */
const GOOGLE_REVIEW_LINKS: readonly ((url: URL) => boolean)[] = [
  (url) => url.hostname === 'g.page' && url.pathname.startsWith('/r/'),
  (url) => url.hostname === 'search.google.com' && url.pathname.startsWith('/local/writereview'),
  (url) => url.hostname === 'maps.app.goo.gl',
  (url) => url.hostname === 'goo.gl' && url.pathname.startsWith('/maps'),
  (url) => (url.hostname === 'www.google.com' || url.hostname === 'maps.google.com') && url.pathname.startsWith('/maps'),
];

/**
 * Accepts the ways people write a Pakistani mobile number (0300 1234567, 300-1234567, +92 300 1234567,
 * 923001234567) and returns it as 92XXXXXXXXXX, or null when it is not a mobile number.
 */
export function normalizePakistaniMobile(raw: string): string | null {
  const digits = raw.replace(/[\s()-]/g, '').replace(/^\+/, '');
  if (!/^\d+$/.test(digits)) return null;
  const national = digits.replace(/^0092/, '').replace(/^92/, '').replace(/^0/, '');
  return /^3\d{9}$/.test(national) ? `92${national}` : null;
}

/** A Google review link (https, Google host) or a bare Place ID. */
export function parseGoogleTarget(raw: string): GoogleTarget | null {
  const value = raw.trim();
  if (PLACE_ID_PATTERN.test(value)) return { placeId: value, reviewUrl: null };
  if (value.length > 2048 || !URL.canParse(value)) return null;
  const url = new URL(value);
  const isReviewLink = url.protocol === 'https:' && GOOGLE_REVIEW_LINKS.some((matches) => matches(url));
  return isReviewLink ? { placeId: null, reviewUrl: url.toString() } : null;
}

// An emptied number field arrives as '', which z.coerce would silently turn into 0.
const blankToUndefined = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? undefined : value);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null);

/** Validates the onboarding request (OnboardingRequest in @tapreview/shared): every field arrives as a string. */
export const onboardingFormSchema = z.object({
  name: z.string().trim().min(1, 'Enter the business name').max(120),
  category: z.enum(MERCHANT_CATEGORIES, 'Choose a category'),
  branchNote: optionalText(120),
  ownerDisplayName: z.string().trim().min(1, "Enter the owner's name").max(60),
  whatsapp: z
    .string()
    .transform((value, context) => {
      const normalized = normalizePakistaniMobile(value);
      if (!normalized) context.addIssue({ code: 'custom', message: 'Enter a Pakistani mobile number, e.g. 300 1234567' });
      return normalized ?? '';
    }),
  googleTarget: z.string().transform((value, context) => {
    const target = parseGoogleTarget(value);
    if (!target) context.addIssue({ code: 'custom', message: 'Paste the Google review link (https://g.page/r/…/review) or the Place ID' });
    return target;
  }),
  standId: z.string().transform((value, context) => {
    const standId = normalizeStandId(value);
    if (!standId) context.addIssue({ code: 'custom', message: 'Choose a stand from the vault' });
    return standId ?? '';
  }),
  locationNote: optionalText(60),
  monthlyFeePkr: z.preprocess(
    blankToUndefined,
    z.coerce.number('Enter the monthly fee in PKR').int().min(0).max(100_000).default(DEFAULT_MONTHLY_FEE_PKR),
  ),
  billingDay: z.preprocess(blankToUndefined, z.coerce.number('Enter a billing day from 1 to 28').int().min(1).max(MAX_BILLING_DAY)),
  setupPayment: z.union([z.enum(PAYMENT_METHODS), z.literal('unpaid')]).default('unpaid'),
});

export type OnboardingForm = z.output<typeof onboardingFormSchema>;

/** First error message per field, for re-rendering the form. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  return Object.fromEntries(
    error.issues
      .map((issue) => [String(issue.path[0] ?? 'form'), issue.message] as const)
      .filter(([field], index, all) => all.findIndex(([other]) => other === field) === index),
  );
}
