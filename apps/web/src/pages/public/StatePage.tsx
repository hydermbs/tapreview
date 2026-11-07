import type { InactiveStandState } from '@tapreview/shared';
import { CustomerShell, PoweredBy } from '../../components/customer';
import { Icon } from '../../components/Icon';
import { useDocumentTitle } from '../../lib/useDocumentTitle';

export type StateKind = InactiveStandState | 'error';

interface StateCopy {
  readonly icon: string;
  readonly title: string;
  readonly message: string;
}

const STATE_COPY: ReadonlyMap<StateKind, StateCopy> = new Map<StateKind, StateCopy>([
  ['not_found', { icon: 'search_off', title: "We couldn't find this stand", message: 'Please check the code on the stand, or ask the staff at the counter for help.' }],
  ['not_activated', { icon: 'hourglass_top', title: 'This stand is being set up', message: 'Thanks for your interest! Feedback for this shop opens very soon.' }],
  ['paused', { icon: 'storefront', title: 'Thank you for visiting', message: 'We appreciate your time today.' }],
  ['error', { icon: 'wifi_off', title: 'Something went wrong', message: 'Please check your connection and try again in a moment.' }],
]);

const FALLBACK: StateCopy = { icon: 'wifi_off', title: 'Something went wrong', message: 'Please try again in a moment.' };

export function StatePage({ kind }: { readonly kind: StateKind }) {
  const copy = STATE_COPY.get(kind) ?? FALLBACK;
  useDocumentTitle(copy.title);
  return (
    <CustomerShell>
      <div className="w-full max-w-[540px] bg-surface-container-low rounded-xl shadow-md p-space-lg sm:p-space-xl flex flex-col items-center text-center gap-space-md">
        <div className="w-20 h-20 rounded-full bg-surface-container-lowest shadow-sm flex items-center justify-center">
          <Icon name={copy.icon} className="text-[40px] text-primary" />
        </div>
        <div className="flex flex-col gap-space-xs">
          <h1 className="text-headline-sm sm:text-headline-md text-on-surface font-bold tracking-tight">{copy.title}</h1>
          <p className="text-body-md text-on-surface-variant max-w-sm">{copy.message}</p>
        </div>
        <PoweredBy />
      </div>
    </CustomerShell>
  );
}
