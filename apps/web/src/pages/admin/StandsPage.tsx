import { formatDateTime, type ImportResponse, type StandSummary, type StandsResponse } from '@tapreview/shared';
import { useState, type FormEvent } from 'react';
import { Link, useLoaderData, useRevalidator, type LoaderFunctionArgs } from 'react-router';
import { Notice, plainInputClass } from '../../components/admin';
import { Icon } from '../../components/Icon';
import { ApiError, adminGet, apiPost } from '../../lib/api';
import { standStatusBadge } from '../../lib/badges';
import { useDocumentTitle } from '../../lib/useDocumentTitle';

const SKIPPED_SHOWN = 10;

export async function standsLoader({ request }: LoaderFunctionArgs): Promise<StandsResponse> {
  return adminGet<StandsResponse>('/api/admin/stands', new URL(request.url));
}

function isImportResponse(body: unknown): body is ImportResponse {
  return typeof body === 'object' && body !== null && 'errors' in body && 'added' in body;
}

function ImportOutcome({ outcome }: { readonly outcome: ImportResponse }) {
  if (outcome.errors.length > 0) {
    return (
      <Notice tone="error">
        <p className="font-semibold">Nothing was imported. Fix these and try again:</p>
        <ul className="list-disc pl-5 mt-1">
          {outcome.errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      </Notice>
    );
  }
  const skipped = outcome.skipped.length;
  return (
    <Notice>
      Added {outcome.added.length} stand{outcome.added.length === 1 ? '' : 's'} to the vault.
      {skipped > 0 && ` Skipped ${skipped} that already exist: ${outcome.skipped.slice(0, SKIPPED_SHOWN).join(', ')}${skipped > SKIPPED_SHOWN ? '…' : ''}`}
    </Notice>
  );
}

function MerchantCell({ stand }: { readonly stand: StandSummary }) {
  if (stand.merchantId) {
    return (
      <Link className="text-on-surface hover:text-primary" to={`/admin/merchants/${encodeURIComponent(stand.merchantId)}`}>
        {stand.merchantName}
      </Link>
    );
  }
  if (stand.status !== 'in_vault') return <span className="text-on-surface-variant">—</span>;
  return (
    <Link className="text-primary text-label-sm" to={`/admin?stand=${encodeURIComponent(stand.id)}`}>
      Onboard a merchant
    </Link>
  );
}

export function StandsPage() {
  useDocumentTitle('Stands & Hardware');
  const { stands } = useLoaderData<StandsResponse>();
  const revalidator = useRevalidator();
  const [range, setRange] = useState({ prefix: 'DHRJ', from: '1', to: '50' });
  const [csv, setCsv] = useState('');
  const [outcome, setOutcome] = useState<ImportResponse | null>(null);
  const [isBusy, setBusy] = useState(false);
  const countOf = (status: string) => stands.filter((stand) => stand.status === status).length;

  async function submitImport(path: string, body: unknown, onSuccess: () => void): Promise<void> {
    setBusy(true);
    try {
      setOutcome(await apiPost<ImportResponse>(path, body));
      onSuccess();
      await revalidator.revalidate();
    } catch (error) {
      setOutcome(error instanceof ApiError && isImportResponse(error.body) ? error.body : { added: [], skipped: [], errors: ['The import did not reach the server. Try again.'] });
    } finally {
      setBusy(false);
    }
  }

  const generate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitImport('/api/admin/stands/generate', range, () => undefined);
  };
  const importList = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitImport('/api/admin/stands/import', { csv }, () => setCsv(''));
  };

  return (
    <>
      <div>
        <h1 className="text-headline-lg-mobile sm:text-headline-lg text-on-surface tracking-tight">Stands &amp; Hardware</h1>
        <p className="text-body-md text-on-surface-variant">
          {stands.length} stands · {countOf('in_vault')} in the vault · {countOf('assigned')} waiting for delivery · {countOf('deployed')} deployed
        </p>
      </div>

      {outcome && <ImportOutcome outcome={outcome} />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
        <section className="lg:col-span-8 bg-surface-container-lowest rounded-xl shadow-sm p-space-lg" aria-labelledby="vault-heading">
          <h2 id="vault-heading" className="text-headline-sm text-on-surface mb-space-md">
            Hardware Vault
          </h2>
          {stands.length === 0 ? (
            <p className="text-body-sm text-on-surface-variant">No stands yet. Generate or import them on the right.</p>
          ) : (
            <div className="overflow-x-auto -mx-space-lg px-space-lg">
              <table className="w-full text-left text-body-sm">
                <thead className="text-label-sm uppercase tracking-wider text-on-surface-variant">
                  <tr>
                    <th className="py-2 pr-space-md font-medium">Stand</th>
                    <th className="py-2 pr-space-md font-medium">Status</th>
                    <th className="py-2 pr-space-md font-medium">Merchant</th>
                    <th className="py-2 pr-space-md font-medium">Taps</th>
                    <th className="py-2 pr-space-md font-medium">Last tap</th>
                    <th className="py-2 font-medium">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {stands.map((stand) => {
                    const status = standStatusBadge(stand.status);
                    return (
                      <tr key={stand.id} className="border-t border-surface-container">
                        <td className="py-3 pr-space-md font-mono text-primary tracking-wider whitespace-nowrap">
                          {stand.id}
                          {stand.locationNote && <span className="block font-sans tracking-normal text-label-sm text-on-surface-variant">{stand.locationNote}</span>}
                        </td>
                        <td className="py-3 pr-space-md">
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-label-sm whitespace-nowrap ${status.className}`}>{status.label}</span>
                        </td>
                        <td className="py-3 pr-space-md">
                          <MerchantCell stand={stand} />
                        </td>
                        <td className="py-3 pr-space-md">{stand.scanCount}</td>
                        <td className="py-3 pr-space-md whitespace-nowrap text-on-surface-variant">{formatDateTime(stand.lastScanAt)}</td>
                        <td className="py-3 text-right whitespace-nowrap">
                          <a href={`/api/admin/stands/${encodeURIComponent(stand.id)}/insert.pdf`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-label-sm text-on-surface-variant hover:text-primary">
                            <Icon name="print" className="text-[16px]" />
                            Insert
                          </a>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="lg:col-span-4 flex flex-col gap-space-lg" id="import">
          <section className="bg-surface-container-lowest rounded-xl shadow-sm p-space-lg" aria-labelledby="generate-heading">
            <h2 id="generate-heading" className="text-headline-sm text-on-surface">
              Generate a batch
            </h2>
            <p className="text-body-sm text-on-surface-variant mb-space-md">Creates IDs like DHRJ-STAND-001. Existing IDs are skipped.</p>
            <form onSubmit={generate} className="flex flex-col gap-space-sm">
              <label className="text-label-md" htmlFor="prefix">
                Area prefix
              </label>
              <input className={`${plainInputClass} uppercase`} id="prefix" value={range.prefix} onChange={(event) => setRange({ ...range, prefix: event.target.value })} maxLength={6} required />
              <div className="grid grid-cols-2 gap-space-sm">
                <div>
                  <label className="text-label-md" htmlFor="from">
                    From
                  </label>
                  <input className={plainInputClass} id="from" type="number" min={1} value={range.from} onChange={(event) => setRange({ ...range, from: event.target.value })} required />
                </div>
                <div>
                  <label className="text-label-md" htmlFor="to">
                    To
                  </label>
                  <input className={plainInputClass} id="to" type="number" min={1} value={range.to} onChange={(event) => setRange({ ...range, to: event.target.value })} required />
                </div>
              </div>
              <button type="submit" disabled={isBusy} className="mt-space-sm inline-flex items-center justify-center gap-2 px-space-md py-3 rounded-lg bg-primary text-on-primary text-label-md hover:bg-primary-container shadow-md disabled:opacity-50">
                <Icon name="add_circle" className="text-[18px]" />
                Add to vault
              </button>
            </form>
          </section>

          <section className="bg-surface-container-lowest rounded-xl shadow-sm p-space-lg" aria-labelledby="csv-heading">
            <h2 id="csv-heading" className="text-headline-sm text-on-surface">
              Import a list
            </h2>
            <p className="text-body-sm text-on-surface-variant mb-space-md">
              One stand per line: <code>ID</code> or <code>ID,counter position</code>.
            </p>
            <form onSubmit={importList} className="flex flex-col gap-space-sm">
              <label className="sr-only" htmlFor="csv">
                Stand list
              </label>
              <textarea className={`${plainInputClass} font-mono text-body-sm`} id="csv" rows={6} value={csv} onChange={(event) => setCsv(event.target.value)} placeholder={'DHRJ-STAND-051,Front counter\nDHRJ-STAND-052'} />
              <button type="submit" disabled={isBusy} className="inline-flex items-center justify-center gap-2 px-space-md py-3 rounded-lg bg-surface-container-high text-on-surface text-label-md hover:bg-surface-variant shadow-sm disabled:opacity-50">
                <Icon name="upload" className="text-[18px]" />
                Import
              </button>
            </form>
          </section>
        </div>
      </div>
    </>
  );
}
