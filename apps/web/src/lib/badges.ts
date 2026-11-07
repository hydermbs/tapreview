import type { InvoiceStatus, StandStatus } from '@tapreview/shared';

export interface Badge {
  readonly label: string;
  readonly className: string;
}

const UNKNOWN: Badge = { label: 'Unknown', className: 'bg-surface-container text-on-surface-variant' };

const STAND_STATUS: ReadonlyMap<StandStatus, Badge> = new Map<StandStatus, Badge>([
  ['in_vault', { label: 'In vault', className: 'bg-surface-container-highest text-on-surface-variant' }],
  ['assigned', { label: 'Pending delivery', className: 'bg-tertiary-fixed text-on-tertiary-fixed-variant' }],
  ['deployed', { label: 'Deployed', className: 'bg-secondary-container text-on-secondary-container' }],
  ['retired', { label: 'Retired', className: 'bg-error-container text-on-error-container' }],
]);

const SETUP_STATUS: ReadonlyMap<InvoiceStatus, Badge> = new Map<InvoiceStatus, Badge>([
  ['paid', { label: 'Setup paid', className: 'text-secondary' }],
  ['due', { label: 'Setup pending', className: 'text-tertiary' }],
  ['overdue', { label: 'Setup overdue', className: 'text-error' }],
  ['waived', { label: 'Setup waived', className: 'text-on-surface-variant' }],
]);

export const standStatusBadge = (status: StandStatus): Badge => STAND_STATUS.get(status) ?? UNKNOWN;
export const setupStatusBadge = (status: InvoiceStatus): Badge => SETUP_STATUS.get(status) ?? UNKNOWN;
