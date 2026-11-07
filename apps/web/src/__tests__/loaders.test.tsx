import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../router';
import { STAND } from './fixtures';

function mockApi(responses: Record<string, { status: number; body: unknown }>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const path = url.replace(/^https?:\/\/[^/]+/, '');
    const match = Object.entries(responses).find(([prefix]) => path.startsWith(prefix));
    const { status, body } = match?.[1] ?? { status: 404, body: { error: 'not_found' } };
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

afterEach(() => vi.unstubAllGlobals());

describe('route loaders', () => {
  it('shows the rating page for an active stand and asks the API for the rating view', async () => {
    const fetchMock = mockApi({ '/api/public/stands/DHRJ-STAND-012': { status: 200, body: STAND } });
    renderAt('/r/DHRJ-STAND-012?s=n');
    expect(await screen.findByText('How was your experience today?')).toBeInTheDocument();
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe('/api/public/stands/DHRJ-STAND-012?s=n&view=rating');
  });

  it.each([
    [404, { state: 'not_found' }, "We couldn't find this stand"],
    [200, { state: 'paused' }, 'Thank you for visiting'],
    [200, { state: 'not_activated' }, 'This stand is being set up'],
  ])('API %s %j → state page', async (status, body, text) => {
    mockApi({ '/api/public/stands/': { status, body } });
    renderAt('/r/DHRJ-STAND-002');
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('shows a retry page when the API is down', async () => {
    mockApi({ '/api/public/stands/': { status: 503, body: { error: 'unavailable' } } });
    renderAt('/r/DHRJ-STAND-012');
    expect(await screen.findByText('Something went wrong')).toBeInTheDocument();
  });

  it('sends the feedback page back to the rating page when stars are not 1–3', async () => {
    mockApi({ '/api/public/stands/DHRJ-STAND-012': { status: 200, body: STAND } });
    const router = renderAt('/r/DHRJ-STAND-012/feedback?s=q&stars=5');
    expect(await screen.findByText('How was your experience today?')).toBeInTheDocument();
    expect(router.state.location.pathname + router.state.location.search).toBe('/r/DHRJ-STAND-012?s=q');
  });

  it('sends a signed-out agent to sign-in, remembering the page', async () => {
    mockApi({ '/api/auth/me': { status: 401, body: { error: 'unauthorized' } } });
    const router = renderAt('/admin/stands');
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('?next=%2Fadmin%2Fstands');
  });
});
