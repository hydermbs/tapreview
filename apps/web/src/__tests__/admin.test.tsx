import type { DashboardResponse } from '@tapreview/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../router';

type Reply = { status: number; body: unknown } | ((init: RequestInit | undefined) => { status: number; body: unknown });

const AGENT = { agent: { name: 'Central Supervisor', email: 'agent@tapreview.test', role: 'admin' } };

function dashboard(vaultStandIds: string[]): DashboardResponse {
  return {
    stats: { deployedStands: 2, provisioningQueue: 1, standsInVault: vaultStandIds.length, activeMerchants: 2, mrrPkr: 4000 },
    vaultStandIds,
    recent: [],
    defaults: { billingDay: 6, monthlyFeePkr: 2000, setupFeePkr: 5000 },
  };
}

/** Routes keyed by "METHOD path-prefix"; each entry is a reply or a queue of replies (one per call). */
function mockApi(table: Record<string, Reply | Reply[]>) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const path = url.replace(/^https?:\/\/[^/]+/, '');
      const method = init?.method ?? 'GET';
      calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      const key = Object.keys(table).find((candidate) => `${method} ${path}`.startsWith(candidate));
      const entry = key ? table[key] : undefined;
      const reply = Array.isArray(entry) ? (entry.length > 1 ? entry.shift() : entry[0]) : entry;
      const resolved = typeof reply === 'function' ? reply(init) : (reply ?? { status: 404, body: { error: 'not_found' } });
      const text = typeof resolved.body === 'string' ? resolved.body : JSON.stringify(resolved.body);
      return new Response(text, { status: resolved.status });
    }),
  );
  return calls;
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

afterEach(() => vi.unstubAllGlobals());

describe('agent sign-in and sign-out', () => {
  it('returns to the requested admin page after signing in', async () => {
    mockApi({ 'POST /api/auth/login': { status: 200, body: AGENT }, 'GET /api/auth/me': { status: 200, body: AGENT }, 'GET /api/admin/stands': { status: 200, body: { stands: [] } } });
    const router = renderAt('/login?next=%2Fadmin%2Fstands');
    await userEvent.type(await screen.findByLabelText('Email'), 'agent@tapreview.test');
    await userEvent.type(screen.getByLabelText('Password'), 'secret');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/stands'));
  });

  it('shows the API message, and a rate-limit message even for a plain-text 429', async () => {
    mockApi({ 'POST /api/auth/login': [{ status: 401, body: { error: 'That email and password do not match.' } }, { status: 429, body: 'Too many requests, please try again later.' }] });
    renderAt('/login');
    await userEvent.type(await screen.findByLabelText('Email'), 'agent@tapreview.test');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('do not match');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Too many attempts'));
  });

  it('stays signed in and says so when logout fails', async () => {
    mockApi({ 'GET /api/auth/me': { status: 200, body: AGENT }, 'GET /api/admin/stands': { status: 200, body: { stands: [] } }, 'POST /api/auth/logout': { status: 502, body: '<html>Bad gateway</html>' } });
    const router = renderAt('/admin/stands');
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText(/still signed in/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/stands');
  });
});

describe('onboarding form', () => {
  it('after a 409, previews and submits a stand that is still free', async () => {
    const calls = mockApi({
      'GET /api/auth/me': { status: 200, body: AGENT },
      'GET /api/admin/dashboard': [{ status: 200, body: dashboard(['DHRJ-STAND-013', 'DHRJ-STAND-014']) }, { status: 200, body: dashboard(['DHRJ-STAND-014']) }],
      'POST /api/admin/merchants': [
        { status: 409, body: { error: 'stand_unavailable', fields: { standId: 'DHRJ-STAND-013 was just bound by someone else.' } } },
        { status: 201, body: { merchantId: '6f1c2b8e-0a4d-4c55-9a51-2f5e8d1b7c09' } },
      ],
    });
    renderAt('/admin');
    expect(await screen.findByRole('img', { name: 'QR code for DHRJ-STAND-013' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Save & Provision Stand/ }));
    expect(await screen.findByText(/just bound by someone else/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/Stand from the vault/)).toHaveValue('DHRJ-STAND-014'));
    expect(screen.getByRole('img', { name: 'QR code for DHRJ-STAND-014' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Save & Provision Stand/ }));
    await waitFor(() => expect(calls.filter((call) => call.method === 'POST')).toHaveLength(2));
    expect(calls.filter((call) => call.method === 'POST')[1]?.body).toMatchObject({ standId: 'DHRJ-STAND-014' });
  });

  it('resets the selected stand when a new ?stand= deep link opens', async () => {
    mockApi({ 'GET /api/auth/me': { status: 200, body: AGENT }, 'GET /api/admin/dashboard': { status: 200, body: dashboard(['DHRJ-STAND-013', 'DHRJ-STAND-016', 'DHRJ-STAND-017']) } });
    const router = renderAt('/admin?stand=DHRJ-STAND-016');
    await waitFor(() => expect(screen.getByLabelText(/Stand from the vault/)).toHaveValue('DHRJ-STAND-016'));
    await router.navigate('/admin?stand=DHRJ-STAND-017');
    await waitFor(() => expect(screen.getByLabelText(/Stand from the vault/)).toHaveValue('DHRJ-STAND-017'));
  });
});
