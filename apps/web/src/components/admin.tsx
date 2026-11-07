import { formatDateTime, type StandSummary } from '@tapreview/shared';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { setupStatusBadge, standStatusBadge } from '../lib/badges';
import { Icon } from './Icon';

const COPY_RESET_MS = 2000;

export const inputClass =
  'w-full pl-10 pr-space-md py-3 bg-surface-container-low rounded-lg text-body-md text-on-surface focus:outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary shadow-sm transition-all placeholder:text-outline';
export const plainInputClass =
  'w-full px-space-md py-3 bg-surface-container-low rounded-lg text-body-md text-on-surface focus:outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary shadow-sm placeholder:text-outline';
export const labelClass = 'block text-label-md text-on-surface mb-1.5';
export const invalidRing = (message: string | undefined) => (message ? ' ring-2 ring-error' : '');

export function FieldError({ id, message }: { readonly id: string; readonly message: string | undefined }) {
  if (!message) return null;
  return (
    <p className="mt-1.5 flex items-center gap-1 text-label-sm text-error" id={`${id}-error`}>
      <Icon name="error" className="text-[16px]" />
      {message}
    </p>
  );
}

/** aria-invalid / aria-describedby for a field with an optional error message. */
export function describedBy(id: string, message: string | undefined) {
  return message ? { 'aria-invalid': true as const, 'aria-describedby': `${id}-error` } : {};
}

export function Notice({ children, tone = 'success' }: { readonly children: ReactNode; readonly tone?: 'success' | 'error' }) {
  const toneClass = tone === 'success' ? 'bg-secondary-container/60 text-on-secondary-container' : 'bg-error-container text-on-error-container';
  return (
    <div className={`flex items-start gap-space-sm rounded-xl px-space-md py-space-sm text-label-md ${toneClass}`} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon name={tone === 'success' ? 'check_circle' : 'error'} className="text-[20px]" />
      <div>{children}</div>
    </div>
  );
}

export function KpiCard({ label, value, icon, tone, note }: { label: string; value: ReactNode; icon: string; tone: string; note: string }) {
  return (
    <div className="p-space-lg rounded-xl bg-surface-container-lowest shadow-sm flex flex-col justify-between">
      <div className="flex items-center justify-between mb-space-sm">
        <span className="text-label-sm text-on-surface-variant uppercase tracking-wider">{label}</span>
        <span className={`w-8 h-8 rounded-lg flex items-center justify-center ${tone}`}>
          <Icon name={icon} className="text-[20px]" />
        </span>
      </div>
      <span className="text-display-lg text-on-surface tracking-tight">{value}</span>
      <span className="text-body-sm text-on-surface-variant mt-1 block">{note}</span>
    </div>
  );
}

export function StandRow({ stand }: { readonly stand: StandSummary }) {
  const status = standStatusBadge(stand.status);
  const setup = stand.setupStatus ? setupStatusBadge(stand.setupStatus) : null;
  return (
    <li className="p-space-md rounded-xl bg-surface-container-low flex items-center justify-between gap-space-md">
      <div className="flex items-center gap-space-sm min-w-0">
        <span className="w-10 h-10 rounded-lg bg-surface-container-lowest text-primary flex items-center justify-center shrink-0 shadow-sm">
          <Icon name="storefront" className="text-[20px]" />
        </span>
        <div className="min-w-0">
          {stand.merchantId ? (
            <Link to={`/admin/merchants/${encodeURIComponent(stand.merchantId)}`} className="text-label-md text-on-surface hover:text-primary truncate block">
              {stand.merchantName}
            </Link>
          ) : (
            <span className="text-label-md text-on-surface-variant block">Unassigned</span>
          )}
          <span className="text-label-sm text-primary font-mono tracking-wider">{stand.id}</span>
          {setup && <span className={`text-label-sm ${setup.className}`}> · {setup.label}</span>}
        </div>
      </div>
      <div className="flex flex-col items-end gap-1 shrink-0">
        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-label-sm ${status.className}`}>{status.label}</span>
        <span className="text-label-sm text-on-surface-variant" title={`Last tap ${formatDateTime(stand.lastScanAt)}`}>
          {stand.scanCount} taps
        </span>
      </div>
    </li>
  );
}

export function CopyButton({ text }: { readonly text: string }) {
  const [label, setLabel] = useState('Copy');
  async function copy(): Promise<void> {
    const wasCopied = await navigator.clipboard?.writeText(text).then(
      () => true,
      () => false,
    );
    setLabel(wasCopied ? 'Copied!' : 'Copy failed');
    setTimeout(() => setLabel('Copy'), COPY_RESET_MS);
  }
  return (
    <button type="button" onClick={copy} className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded bg-surface-container-lowest text-label-sm text-on-surface shadow-sm">
      <Icon name="content_copy" className="text-[16px]" />
      <span>{label}</span>
    </button>
  );
}

export function UrlRow({ label, url }: { readonly label: string; readonly url: string }) {
  return (
    <div>
      <span className="text-label-sm uppercase tracking-wider text-on-surface-variant">{label}</span>
      <div className="mt-1 flex items-center justify-between gap-2 px-space-sm py-2 bg-surface-container-low rounded-lg">
        <code className="text-label-sm text-primary truncate">{url}</code>
        <CopyButton text={url} />
      </div>
    </div>
  );
}
