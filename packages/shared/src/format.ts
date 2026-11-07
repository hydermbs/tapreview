const PAKISTAN_TIME_ZONE = 'Asia/Karachi';

const isoDateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: PAKISTAN_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
const displayDateFormat = new Intl.DateTimeFormat('en-GB', { timeZone: PAKISTAN_TIME_ZONE, day: 'numeric', month: 'short', year: 'numeric' });
const displayDateTimeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: PAKISTAN_TIME_ZONE,
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
const pkrFormat = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 });

type DateInput = Date | string | null;

const toDate = (value: DateInput): Date | null => (value === null ? null : new Date(value));

/** Calendar date in Pakistan as YYYY-MM-DD. */
export function pakistanDate(at: Date): string {
  return isoDateFormat.format(at);
}

export function pakistanDayOfMonth(at: Date): number {
  return Number(pakistanDate(at).slice(8, 10));
}

export function formatDate(value: DateInput): string {
  const date = toDate(value);
  return date ? displayDateFormat.format(date) : '—';
}

export function formatDateTime(value: DateInput): string {
  const date = toDate(value);
  return date ? `${displayDateTimeFormat.format(date)} PKT` : '—';
}

export function formatPkr(amount: number): string {
  return `PKR ${pkrFormat.format(amount)}`;
}

export function formatPkrCompact(amount: number): string {
  if (amount < 1000) return formatPkr(amount);
  const thousands = amount / 1000;
  return `PKR ${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}k`;
}

/** 923001234567 → +92 300 1234567 */
export function formatWhatsapp(e164: string): string {
  return `+92 ${e164.slice(2, 5)} ${e164.slice(5)}`;
}

export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter((word) => /^\p{L}/u.test(word))
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');
}
