import {
  CATEGORY_LABELS,
  PAYMENT_METHOD_LABELS,
  formatDate,
  formatDateTime,
  formatPkr,
  formatWhatsapp,
  initialsOf,
  type MerchantDetailResponse,
  type MerchantStand,
  type PaymentMethod,
} from '@tapreview/shared';
import { useState } from 'react';
import { Link, useLoaderData, useNavigate, useSearchParams, type LoaderFunctionArgs } from 'react-router';
import { Notice, UrlRow } from '../../components/admin';
import { Icon } from '../../components/Icon';
import { adminGet, apiPost, errorMessage } from '../../lib/api';
import { standStatusBadge } from '../../lib/badges';
import { useDocumentTitle } from '../../lib/useDocumentTitle';

const NOTICES: ReadonlyMap<string, string> = new Map([
  ['created', 'Merchant onboarded and stand bound. Print the insert and encode the NFC tag next.'],
  ['paid', 'Setup fee marked as paid.'],
  ['reopened', 'Setup fee marked as pending.'],
  ['paused', 'Subscription paused. The stand now shows a neutral thank-you page and sends no one to Google or WhatsApp.'],
  ['resumed', 'Subscription active again.'],
  ['deployed', 'Stand marked as deployed.'],
  ['encoded', 'NFC tag marked as written and locked.'],
]);

export async function merchantLoader({ params, request }: LoaderFunctionArgs): Promise<MerchantDetailResponse> {
  return adminGet<MerchantDetailResponse>(`/api/admin/merchants/${encodeURIComponent(params.merchantId ?? '')}`, new URL(request.url));
}

type RunAction = (path: string, body: unknown, notice: string) => Promise<void>;

function StandCard({ stand, runAction, isBusy }: { readonly stand: MerchantStand; readonly runAction: RunAction; readonly isBusy: boolean }) {
  const status = standStatusBadge(stand.status);
  const standPath = `/api/admin/stands/${encodeURIComponent(stand.id)}`;
  return (
    <section className="bg-surface-container-lowest rounded-xl shadow-sm p-space-lg" aria-label={`Stand ${stand.id}`}>
      <div className="flex items-center justify-between gap-space-sm mb-space-md">
        <div>
          <span className="text-label-sm uppercase tracking-wider text-outline">Assigned Stand</span>
          <h2 className="text-headline-sm text-on-surface font-mono tracking-wider">{stand.id}</h2>
          {stand.locationNote && <p className="text-body-sm text-on-surface-variant">{stand.locationNote}</p>}
        </div>
        <span className={`px-2.5 py-1 rounded-full text-label-sm font-semibold ${status.className}`}>{status.label}</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-space-lg items-start">
        <img src={`${standPath}/qr.png`} alt={`QR code for ${stand.id}`} width={160} height={160} className="w-40 h-40 rounded-lg bg-white shadow-sm mx-auto" />
        <div className="flex flex-col gap-space-md min-w-0">
          <UrlRow label="Write to the NFC tag" url={stand.nfcUrl} />
          <UrlRow label="Printed QR code" url={stand.qrUrl} />
          <div className="flex items-center justify-between gap-space-sm flex-wrap">
            <p className="text-label-sm text-on-surface-variant">
              {stand.scanCount} taps so far · last {formatDateTime(stand.lastScanAt)}
            </p>
            {stand.nfcEncoded ? (
              <span className="inline-flex items-center gap-1 text-label-sm text-secondary">
                <Icon name="check_circle" className="text-[16px]" />
                NFC tag written
              </span>
            ) : (
              <button type="button" disabled={isBusy} onClick={() => runAction(`${standPath}/nfc-encoded`, {}, 'encoded')} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-surface-container-lowest text-label-sm text-on-surface shadow-sm disabled:opacity-50">
                <Icon name="nfc" className="text-[16px]" />I wrote and locked the tag
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="mt-space-lg grid grid-cols-1 sm:grid-cols-3 gap-space-sm">
        <a href={`/r/${encodeURIComponent(stand.id)}?preview=1`} target="_blank" rel="noopener" className="inline-flex items-center justify-center gap-1.5 px-space-md py-2.5 rounded-lg bg-surface-container-low text-label-sm text-on-surface hover:bg-surface-container">
          <Icon name="smartphone" className="text-[18px]" />
          Customer view
        </a>
        <a href={`${standPath}/insert.pdf`} target="_blank" rel="noopener" className="inline-flex items-center justify-center gap-1.5 px-space-md py-2.5 rounded-lg bg-surface-container-low text-label-sm text-on-surface hover:bg-surface-container">
          <Icon name="print" className="text-[18px]" />
          Stand insert (PDF)
        </a>
        {stand.status === 'assigned' && (
          <button type="button" disabled={isBusy} onClick={() => runAction(`${standPath}/deploy`, {}, 'deployed')} className="w-full inline-flex items-center justify-center gap-1.5 px-space-md py-2.5 rounded-lg bg-primary text-on-primary text-label-sm hover:bg-primary-container shadow-sm disabled:opacity-50">
            <Icon name="local_shipping" className="text-[18px]" />
            Mark deployed
          </button>
        )}
      </div>
    </section>
  );
}


type Merchant = MerchantDetailResponse['merchant'];

interface CardProps {
  readonly merchantApi: string;
  readonly runAction: RunAction;
  readonly isBusy: boolean;
}

function SetupFeeCard({ merchantApi, setupInvoice, runAction, isBusy }: CardProps & { readonly setupInvoice: MerchantDetailResponse['setupInvoice'] }) {
  const [method, setMethod] = useState<PaymentMethod>('cash');
  return (
    <section className="p-space-md rounded-xl bg-surface-container-low flex flex-col gap-space-sm" aria-labelledby="setup-heading">
      <div className="flex items-start justify-between gap-space-sm">
        <div>
          <h3 id="setup-heading" className="text-label-lg text-on-surface">
            Setup fee
          </h3>
          <p className="text-body-sm text-on-surface-variant">Stand, NFC encoding &amp; QR plate</p>
        </div>
        {setupInvoice && (
          <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-label-sm font-semibold ${setupInvoice.status === 'paid' ? 'bg-secondary text-on-secondary' : 'bg-tertiary-fixed text-tertiary'}`}>
            <Icon name={setupInvoice.status === 'paid' ? 'check_circle' : 'schedule'} className="text-[16px]" />
            {setupInvoice.status === 'paid' ? 'Paid' : 'Pending'} {formatPkr(setupInvoice.amountPkr)}
          </span>
        )}
      </div>
      {setupInvoice?.status === 'paid' && (
        <>
          <p className="text-label-sm text-on-surface-variant">
            Paid {formatDate(setupInvoice.paidAt)}
            {setupInvoice.method ? ` by ${PAYMENT_METHOD_LABELS.get(setupInvoice.method) ?? setupInvoice.method}` : ''}
          </p>
          <button type="button" disabled={isBusy} onClick={() => runAction(`${merchantApi}/setup-payment/reopen`, {}, 'reopened')} className="text-label-sm text-on-surface-variant underline hover:text-on-surface w-fit disabled:opacity-50">
            Mark as not paid
          </button>
        </>
      )}
      {setupInvoice && setupInvoice.status !== 'paid' && (
        <div className="flex gap-space-sm">
          <label className="sr-only" htmlFor="setup-method">
            Payment method
          </label>
          <select id="setup-method" value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)} className="flex-1 px-space-sm py-2 bg-surface-container-lowest rounded-lg text-body-sm shadow-sm">
            {[...PAYMENT_METHOD_LABELS].map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
          <button type="button" disabled={isBusy} onClick={() => runAction(`${merchantApi}/setup-payment`, { method }, 'paid')} className="px-space-md py-2 rounded-lg bg-secondary text-on-secondary text-label-sm shadow-sm disabled:opacity-50">
            Mark paid
          </button>
        </div>
      )}
    </section>
  );
}

function SubscriptionCard({ merchant, merchantApi, runAction, isBusy }: CardProps & { readonly merchant: Merchant }) {
  const isPaused = merchant.status === 'paused';
  const canToggleStatus = merchant.status === 'active' || isPaused;
  return (
    <section className="p-space-md rounded-xl bg-surface-container-low flex flex-col gap-space-sm" aria-labelledby="subscription-heading">
      <div className="flex items-start justify-between gap-space-sm">
        <div>
          <h3 id="subscription-heading" className="text-label-lg text-on-surface">
            Monthly subscription
          </h3>
          <p className="text-body-sm text-on-surface-variant">
            {formatPkr(merchant.monthlyFeePkr)}/mo · bills on day {merchant.billingDay}
          </p>
        </div>
        <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-label-sm font-semibold ${isPaused ? 'bg-surface-container-highest text-on-surface-variant' : 'bg-secondary-container text-on-secondary-container'}`}>
          <span className={`w-2 h-2 rounded-full ${isPaused ? 'bg-outline' : 'bg-secondary'}`} aria-hidden="true" />
          {isPaused ? `Paused since ${formatDate(merchant.pausedAt)}` : 'Active'}
        </span>
      </div>
      {canToggleStatus && (
        <>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => runAction(`${merchantApi}/status`, { status: isPaused ? 'active' : 'paused' }, isPaused ? 'resumed' : 'paused')}
            className="inline-flex items-center gap-1.5 px-space-md py-2 rounded-lg bg-surface-container-lowest text-label-sm text-on-surface shadow-sm hover:bg-surface-container w-fit disabled:opacity-50"
          >
            <Icon name={isPaused ? 'play_circle' : 'pause_circle'} className="text-[18px]" />
            {isPaused ? 'Resume subscription' : 'Pause subscription'}
          </button>
          {!isPaused && <p className="text-label-sm text-on-surface-variant">Pausing takes effect immediately: the stand shows a neutral thank-you page until you resume.</p>}
        </>
      )}
    </section>
  );
}

function RoutingCard({ merchant }: { readonly merchant: Merchant }) {
  return (
    <section className="p-space-md rounded-xl bg-surface-container-low flex flex-col gap-space-xs" aria-labelledby="routing-heading">
      <h3 id="routing-heading" className="text-label-lg text-on-surface">
        Routing
      </h3>
      <p className="text-body-sm text-on-surface-variant">1–3★ → WhatsApp {formatWhatsapp(merchant.whatsappE164)}</p>
      {merchant.reviewUrl && (
        <a href={merchant.reviewUrl} target="_blank" rel="noopener noreferrer" className="text-body-sm text-primary inline-flex items-center gap-1 break-all">
          <Icon name="open_in_new" className="text-[16px]" />
          4–5★ → Google review form
        </a>
      )}
    </section>
  );
}

export function MerchantPage() {
  const { merchant, setupInvoice, stands } = useLoaderData<MerchantDetailResponse>();
  useDocumentTitle(merchant.name);
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const [isBusy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const merchantApi = `/api/admin/merchants/${encodeURIComponent(merchant.id)}`;
  const notice = NOTICES.get(search.get('notice') ?? '') ?? null;

  /** Runs one change, then reloads the page data through the `?notice=` navigation. */
  const runAction: RunAction = async (path, body, nextNotice) => {
    setBusy(true);
    setFailure(null);
    try {
      await apiPost(path, body);
      navigate(`?notice=${nextNotice}`, { replace: true });
    } catch (error) {
      setFailure(errorMessage(error, 'That change did not save. Check your connection and try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Link to="/admin" className="inline-flex items-center gap-1 text-label-md text-on-surface-variant hover:text-on-surface w-fit">
        <Icon name="arrow_back" className="text-[18px]" />
        Merchants &amp; Onboarding
      </Link>
      {notice && <Notice>{notice}</Notice>}
      {failure && <Notice tone="error">{failure}</Notice>}

      <div className="flex flex-col sm:flex-row sm:items-center gap-space-md">
        <span className="w-14 h-14 rounded-full bg-primary-fixed text-on-primary-fixed-variant flex items-center justify-center text-headline-sm font-bold shrink-0" aria-hidden="true">
          {initialsOf(merchant.name)}
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-space-sm flex-wrap">
            <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-primary text-label-sm uppercase tracking-wider font-semibold">Step 2 of 2</span>
            <span className="text-label-sm text-on-surface-variant">
              {CATEGORY_LABELS.get(merchant.category) ?? merchant.category}
              {merchant.branchNote ? ` · ${merchant.branchNote}` : ''}
            </span>
          </div>
          <h1 className="text-headline-lg-mobile sm:text-headline-lg text-on-surface tracking-tight">{merchant.name}</h1>
          <p className="text-body-sm text-on-surface-variant">
            Owner {merchant.ownerDisplayName} · WhatsApp {formatWhatsapp(merchant.whatsappE164)} · Onboarded {formatDate(merchant.createdAt)}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
        <div className="lg:col-span-7 flex flex-col gap-space-lg">
          {stands.map((stand) => (
            <StandCard key={stand.id} stand={stand} runAction={runAction} isBusy={isBusy} />
          ))}
        </div>

        <div className="lg:col-span-5 flex flex-col gap-space-md">
          <SetupFeeCard merchantApi={merchantApi} setupInvoice={setupInvoice} runAction={runAction} isBusy={isBusy} />
          <SubscriptionCard merchant={merchant} merchantApi={merchantApi} runAction={runAction} isBusy={isBusy} />
          <RoutingCard merchant={merchant} />
        </div>
      </div>
    </>
  );
}
