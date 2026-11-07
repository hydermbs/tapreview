import {
  CATEGORY_LABELS,
  PAYMENT_METHOD_LABELS,
  formatPkr,
  formatPkrCompact,
  type DashboardResponse,
  type FieldErrorsResponse,
  type OnboardingRequest,
  type ProvisionResponse,
} from '@tapreview/shared';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLoaderData, useNavigate, useRevalidator, useSearchParams, type LoaderFunctionArgs } from 'react-router';
import { describedBy, FieldError, inputClass, invalidRing, KpiCard, labelClass, Notice, StandRow } from '../../components/admin';
import { Icon } from '../../components/Icon';
import { ApiError, adminGet, apiPost, errorMessage } from '../../lib/api';
import { useDocumentTitle } from '../../lib/useDocumentTitle';

type Values = { -readonly [K in keyof OnboardingRequest]: string };
type Errors = Readonly<Record<string, string>>;

export async function dashboardLoader({ request }: LoaderFunctionArgs): Promise<DashboardResponse> {
  const url = new URL(request.url);
  const stand = url.searchParams.get('stand');
  return adminGet<DashboardResponse>(`/api/admin/dashboard${stand ? `?stand=${encodeURIComponent(stand)}` : ''}`, url);
}

function initialValues(dashboard: DashboardResponse, requestedStandId: string | null): Values {
  const standId = requestedStandId && dashboard.vaultStandIds.includes(requestedStandId) ? requestedStandId : (dashboard.vaultStandIds[0] ?? '');
  return {
    name: '',
    category: 'sweets',
    branchNote: '',
    ownerDisplayName: '',
    whatsapp: '',
    googleTarget: '',
    standId,
    locationNote: '',
    monthlyFeePkr: String(dashboard.defaults.monthlyFeePkr),
    billingDay: String(dashboard.defaults.billingDay),
    setupPayment: 'unpaid',
  };
}

function isFieldErrors(body: unknown): body is FieldErrorsResponse {
  return typeof body === 'object' && body !== null && 'fields' in body;
}

interface FieldProps {
  readonly id: keyof Values;
  readonly label: ReactNode;
  readonly icon: string;
  readonly values: Values;
  readonly errors: Errors;
  readonly onChange: (id: keyof Values, value: string) => void;
  readonly placeholder?: string;
  readonly type?: string;
  readonly maxLength?: number;
  readonly inputMode?: 'tel' | 'numeric';
}

function TextField({ id, label, icon, values, errors, onChange, placeholder, type = 'text', maxLength, inputMode }: FieldProps) {
  return (
    <div>
      <label className={labelClass} htmlFor={id}>
        {label}
      </label>
      <div className="relative flex items-center">
        <Icon name={icon} className="text-outline absolute left-3 pointer-events-none text-[20px]" />
        <input
          className={`${inputClass}${invalidRing(errors[id])}`}
          id={id}
          type={type}
          value={values[id]}
          onChange={(event) => onChange(id, event.target.value)}
          {...(placeholder ? { placeholder } : {})}
          {...(maxLength ? { maxLength } : {})}
          {...(inputMode ? { inputMode } : {})}
          {...describedBy(id, errors[id])}
        />
      </div>
      <FieldError id={id} message={errors[id]} />
    </div>
  );
}

function testLinkUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.startsWith('https://') ? trimmed : `https://search.google.com/local/writereview?placeid=${encodeURIComponent(trimmed)}`;
}

interface OnboardingFormProps {
  readonly dashboard: DashboardResponse;
  readonly values: Values;
  readonly onChange: (id: keyof Values, value: string) => void;
  readonly onReset: () => void;
}

function OnboardingForm({ dashboard, values, onChange, onReset }: OnboardingFormProps) {
  const navigate = useNavigate();
  const revalidator = useRevalidator();
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [isSubmitting, setSubmitting] = useState(false);
  const { vaultStandIds, defaults } = dashboard;
  const fieldProps = { values, errors, onChange };
  const testUrl = testLinkUrl(values.googleTarget);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setFailure(null);
    try {
      const { merchantId } = await apiPost<ProvisionResponse>('/api/admin/merchants', values);
      navigate(`/admin/merchants/${encodeURIComponent(merchantId)}?notice=created`);
    } catch (error) {
      setSubmitting(false);
      if (!(error instanceof ApiError && isFieldErrors(error.body))) {
        setFailure(errorMessage(error, 'Saving failed. Check your connection and try again.'));
        return;
      }
      setErrors(error.body.fields);
      if (error.status === 409) await revalidator.revalidate();
    }
  }

  function reset(): void {
    setErrors({});
    onReset();
  }

  return (
    <section className="lg:col-span-7 bg-surface-container-lowest rounded-xl shadow-sm p-space-lg md:p-space-xl" aria-labelledby="onboard-heading">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-primary text-label-sm uppercase tracking-wider font-semibold">Step 1 of 2</span>
            <span className="text-label-sm text-on-surface-variant">Merchant Registration</span>
          </div>
          <h2 id="onboard-heading" className="text-headline-md text-on-surface tracking-tight">
            Onboard New Merchant
          </h2>
        </div>
        <span className="w-10 h-10 rounded-full bg-surface-container flex items-center justify-center text-primary">
          <Icon name="app_registration" className="text-[22px]" />
        </span>
      </div>

      {vaultStandIds.length === 0 && (
        <div className="mt-space-lg p-space-md rounded-xl bg-tertiary-fixed text-on-tertiary-fixed-variant text-label-md">
          The vault is empty.{' '}
          <Link className="underline" to="/admin/stands#import">
            Add stands
          </Link>{' '}
          before onboarding a merchant.
        </div>
      )}
      {failure && (
        <div className="mt-space-lg">
          <Notice tone="error">{failure}</Notice>
        </div>
      )}

      <form onSubmit={submit} className="flex flex-col gap-space-lg mt-space-lg" noValidate>
        <fieldset className="flex flex-col gap-space-md">
          <legend className="text-label-md text-on-surface font-semibold mb-space-sm">Commercial Profile</legend>
          <TextField id="name" label={<>Merchant / Business Name <span className="text-error">*</span></>} icon="store" placeholder="e.g., Al-Madina Sweets & Bakers" maxLength={120} {...fieldProps} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-md">
            <div>
              <label className={labelClass} htmlFor="category">
                Category <span className="text-error">*</span>
              </label>
              <div className="relative flex items-center">
                <Icon name="category" className="text-outline absolute left-3 pointer-events-none text-[20px]" />
                <select className={`${inputClass} appearance-none cursor-pointer${invalidRing(errors.category)}`} id="category" value={values.category} onChange={(event) => onChange('category', event.target.value)} {...describedBy('category', errors.category)}>
                  {[...CATEGORY_LABELS].map(([value, text]) => (
                    <option key={value} value={value}>
                      {text}
                    </option>
                  ))}
                </select>
              </div>
              <FieldError id="category" message={errors.category} />
            </div>
            <TextField id="branchNote" label="Branch / Area" icon="pin_drop" placeholder="e.g., Main Bazaar, Dhoraji" maxLength={120} {...fieldProps} />
          </div>
          <TextField id="ownerDisplayName" label={<>Owner name shown to customers <span className="text-error">*</span></>} icon="person" placeholder="e.g., Rahim M." maxLength={60} {...fieldProps} />
        </fieldset>

        <fieldset className="p-space-md rounded-xl bg-surface-container-low flex flex-col gap-space-md">
          <legend className="sr-only">Routing destinations</legend>
          <div className="flex items-center gap-2" aria-hidden="true">
            <span className="w-6 h-6 rounded-md bg-primary-container text-on-primary-container flex items-center justify-center">
              <Icon name="alt_route" className="text-[16px]" />
            </span>
            <span className="text-label-md text-on-surface font-semibold">Two-Tier Routing Destination</span>
          </div>
          <div>
            <label className={labelClass} htmlFor="whatsapp">
              Owner WhatsApp number (1–3★ go here) <span className="text-error">*</span>
            </label>
            <div className={`flex rounded-lg shadow-sm overflow-hidden focus-within:ring-2 focus-within:ring-secondary${invalidRing(errors.whatsapp)}`}>
              <span className="inline-flex items-center px-space-md bg-secondary text-on-secondary text-label-md select-none shrink-0 gap-1.5">
                <Icon name="chat" className="text-[18px]" />
                +92
              </span>
              <input className="w-full px-space-md py-3 bg-surface-container-lowest text-body-md text-on-surface focus:outline-none placeholder:text-outline" id="whatsapp" type="tel" inputMode="tel" autoComplete="off" value={values.whatsapp} onChange={(event) => onChange('whatsapp', event.target.value)} placeholder="300 1234567" {...describedBy('whatsapp', errors.whatsapp)} />
            </div>
            <FieldError id="whatsapp" message={errors.whatsapp} />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5 gap-space-sm">
              <label className="text-label-md text-on-surface" htmlFor="googleTarget">
                Google review link or Place ID (4–5★ go here) <span className="text-error">*</span>
              </label>
              <a href={testUrl ?? undefined} target="_blank" rel="noopener noreferrer" aria-disabled={!testUrl || undefined} className={`text-primary hover:text-primary-container inline-flex items-center gap-1 text-label-sm font-semibold shrink-0 ${testUrl ? '' : 'opacity-40 pointer-events-none'}`}>
                <Icon name="open_in_new" className="text-[16px]" />
                Test link
              </a>
            </div>
            <div className="relative flex items-center">
              <Icon name="public" className="text-outline absolute left-3 pointer-events-none text-[20px]" />
              <input className={`${inputClass} bg-surface-container-lowest${invalidRing(errors.googleTarget)}`} id="googleTarget" value={values.googleTarget} onChange={(event) => onChange('googleTarget', event.target.value)} placeholder="https://g.page/r/Cb923x.../review" {...describedBy('googleTarget', errors.googleTarget)} />
            </div>
            <FieldError id="googleTarget" message={errors.googleTarget} />
            <p className="mt-1.5 text-label-sm text-on-surface-variant">Google Business Profile → Ask for reviews → copy link. Always test it opens the right shop.</p>
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-space-md">
          <legend className="text-label-md text-on-surface font-semibold mb-space-sm">Stand &amp; Billing</legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-md">
            <div>
              <label className={labelClass} htmlFor="standId">
                Stand from the vault <span className="text-error">*</span>
              </label>
              <div className="relative flex items-center">
                <Icon name="qr_code_2" className="text-primary absolute left-3 pointer-events-none text-[20px]" />
                <select className={`${inputClass} appearance-none cursor-pointer font-mono font-bold tracking-wider text-primary${invalidRing(errors.standId)}`} id="standId" value={values.standId} onChange={(event) => onChange('standId', event.target.value)} {...describedBy('standId', errors.standId)}>
                  {vaultStandIds.map((id) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ))}
                </select>
              </div>
              <FieldError id="standId" message={errors.standId} />
            </div>
            <TextField id="locationNote" label="Counter position" icon="pin_drop" placeholder="e.g., Register 01 • Counter" maxLength={60} {...fieldProps} />
            <TextField id="monthlyFeePkr" label="Monthly fee (PKR)" icon="payments" type="number" inputMode="numeric" {...fieldProps} />
            <TextField id="billingDay" label="Billing day of month" icon="schedule" type="number" inputMode="numeric" {...fieldProps} />
          </div>
          <div>
            <label className={labelClass} htmlFor="setupPayment">
              Setup fee ({formatPkr(defaults.setupFeePkr)})
            </label>
            <select className={`w-full px-space-md py-3 bg-surface-container-low rounded-lg text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary shadow-sm${invalidRing(errors.setupPayment)}`} id="setupPayment" value={values.setupPayment} onChange={(event) => onChange('setupPayment', event.target.value)}>
              <option value="unpaid">Not paid yet</option>
              {[...PAYMENT_METHOD_LABELS].map(([value, text]) => (
                <option key={value} value={value}>
                  Paid now · {text}
                </option>
              ))}
            </select>
            <FieldError id="setupPayment" message={errors.setupPayment} />
          </div>
        </fieldset>

        <div className="pt-space-sm flex flex-col sm:flex-row items-center justify-between gap-space-md">
          <button type="button" onClick={reset} className="w-full sm:w-auto text-center px-space-md py-3.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container text-label-md">
            Reset
          </button>
          <button type="submit" disabled={vaultStandIds.length === 0 || isSubmitting} className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-space-xl py-3.5 rounded-lg bg-primary text-on-primary text-label-lg hover:bg-primary-container shadow-md transition-all active:scale-[0.98] disabled:opacity-50">
            <Icon name="bolt" className="text-[20px]" />
            {isSubmitting ? 'Saving…' : 'Save & Provision Stand'}
          </button>
        </div>
      </form>
    </section>
  );
}

function StandPreview({ standId }: { readonly standId: string }) {
  return (
    <section className="bg-surface-container-lowest rounded-xl shadow-sm p-space-lg" aria-labelledby="preview-heading">
      <div className="flex items-center justify-between mb-space-md">
        <div>
          <span className="text-label-sm uppercase tracking-wider text-outline">Hardware Visual Node</span>
          <h3 id="preview-heading" className="text-headline-sm text-on-surface">
            Stand Preview
          </h3>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-secondary-container text-on-secondary-container text-label-sm font-semibold flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-secondary" aria-hidden="true" />
          In vault
        </span>
      </div>
      <div className="rounded-xl bg-surface-container-low p-space-lg flex flex-col items-center text-center">
        <div className="w-52 bg-surface-container-lowest rounded-2xl p-space-md shadow-lg flex flex-col items-center">
          <span className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center mb-2">
            <Icon name="nfc" className="text-[24px]" />
          </span>
          <span className="w-full bg-surface-container-high py-1 px-2 rounded text-label-sm text-on-surface font-bold mb-2">Tap Phone or Scan</span>
          {standId ? (
            <img src={`/api/admin/stands/${encodeURIComponent(standId)}/qr.png`} alt={`QR code for ${standId}`} className="w-32 h-32 rounded-lg" width={128} height={128} />
          ) : (
            <span className="w-32 h-32 rounded-lg bg-surface-container flex items-center justify-center text-outline text-label-sm">No stand</span>
          )}
          <span className="mt-3 text-label-sm font-bold text-primary tracking-widest uppercase font-mono">{standId || '—'}</span>
          <span className="block text-[10px] text-outline">Dhoraji · TapReview</span>
        </div>
        <div className="w-36 h-2 rounded-full bg-on-surface/10 blur-sm mt-3" aria-hidden="true" />
      </div>
    </section>
  );
}

function RecentDeployments({ recent }: { readonly recent: DashboardResponse['recent'] }) {
  return (
    <section className="bg-surface-container-lowest rounded-xl shadow-sm p-space-lg" aria-labelledby="recent-heading">
      <div className="flex items-center justify-between mb-space-md">
        <div>
          <h3 id="recent-heading" className="text-headline-sm text-on-surface">
            Recent Deployments
          </h3>
          <p className="text-body-sm text-on-surface-variant">Last {recent.length} stands bound to a merchant</p>
        </div>
        <Link to="/admin/stands" className="text-label-sm text-primary font-semibold">
          View all
        </Link>
      </div>
      {recent.length === 0 ? (
        <p className="text-body-sm text-on-surface-variant">No merchants onboarded yet.</p>
      ) : (
        <ul className="flex flex-col gap-space-sm">
          {recent.map((stand) => (
            <StandRow key={stand.id} stand={stand} />
          ))}
        </ul>
      )}
    </section>
  );
}

function DashboardHeader() {
  return (
    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md">
      <div>
        <div className="flex items-center gap-space-sm mb-1">
          <span className="inline-flex items-center gap-1.5 px-space-sm py-0.5 rounded-full bg-surface-container text-primary text-label-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-primary" aria-hidden="true" />
            Hardware Deployment Grid
          </span>
          <span className="text-label-sm text-on-surface-variant">Dhoraji Commercial Territory</span>
        </div>
        <h1 className="text-headline-lg-mobile sm:text-headline-lg text-on-surface tracking-tight">Stand Provisioning &amp; Merchant Registry</h1>
        <p className="text-body-md text-on-surface-variant max-w-3xl">Onboard counter merchants, bind an NFC/QR stand from the vault, and set where 1–3★ and 4–5★ customers are sent.</p>
      </div>
      <div className="flex items-center gap-space-sm shrink-0">
        <Link to="/admin/stands" className="inline-flex items-center gap-2 px-space-md py-space-sm rounded-lg bg-surface-container-high text-on-surface text-label-md hover:bg-surface-variant transition-colors shadow-sm">
          <Icon name="inventory_2" className="text-[18px]" />
          Hardware Vault
        </Link>
        <Link to="/admin/stands#import" className="inline-flex items-center gap-2 px-space-md py-space-sm rounded-lg bg-primary text-on-primary text-label-md hover:bg-primary-container transition-all shadow-md">
          <Icon name="add_circle" className="text-[18px]" />
          Batch Import Stands
        </Link>
      </div>
    </div>
  );
}

function DashboardPage({ requestedStandId }: { readonly requestedStandId: string | null }) {
  useDocumentTitle('Stand Provisioning & Merchant Registry');
  const dashboard = useLoaderData<DashboardResponse>();
  const [values, setValues] = useState<Values>(() => initialValues(dashboard, requestedStandId));
  const { stats, vaultStandIds, recent } = dashboard;

  // The previewed stand must always be one the select can submit: after a bind conflict the vault is reloaded
  // and a stand that is no longer free is swapped for the first free one.
  useEffect(() => {
    setValues((current) => (vaultStandIds.includes(current.standId) ? current : { ...current, standId: vaultStandIds[0] ?? '' }));
  }, [vaultStandIds]);

  const update = (id: keyof Values, value: string) => setValues((current) => ({ ...current, [id]: value }));

  return (
    <>
      <DashboardHeader />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md">
        <KpiCard label="Active Counter Stands" value={stats.deployedStands} icon="contactless" tone="bg-primary-fixed text-primary" note="Deployed at a counter" />
        <KpiCard label="Active Merchants" value={stats.activeMerchants} icon="storefront" tone="bg-surface-container-high text-secondary" note="Cafes, sweet shops, salons & clinics" />
        <KpiCard label="Monthly Recurring (MRR)" value={formatPkrCompact(stats.mrrPkr)} icon="payments" tone="bg-tertiary-fixed text-tertiary" note="Active subscriptions" />
        <KpiCard label="Provisioning Queue" value={stats.provisioningQueue} icon="pending_actions" tone="bg-surface-container-highest text-primary-container" note={`${stats.standsInVault} stands left in the vault`} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
        <OnboardingForm dashboard={dashboard} values={values} onChange={update} onReset={() => setValues(initialValues(dashboard, null))} />
        <div className="lg:col-span-5 flex flex-col gap-space-lg">
          <StandPreview standId={values.standId} />
          <RecentDeployments recent={recent} />
        </div>
      </div>
    </>
  );
}

/** Remounts the page when `?stand=` changes, so a new deep link always resets the form to that stand. */
export function DashboardRoute() {
  const [search] = useSearchParams();
  const requestedStandId = search.get('stand');
  return <DashboardPage key={requestedStandId ?? ''} requestedStandId={requestedStandId} />;
}
