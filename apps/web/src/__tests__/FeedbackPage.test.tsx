import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedbackPage } from '../pages/public/FeedbackPage';
import { STAND } from './fixtures';

const beacon = vi.fn((_url: string, _data: Blob) => true);

function renderFeedback() {
  const router = createMemoryRouter([{ path: '/', element: <FeedbackPage stand={STAND} visit={{ source: 'qr', isPreview: false }} stars={2} /> }]);
  render(<RouterProvider router={router} />);
}

const whatsappText = () => new URL(screen.getByTestId('whatsapp-cta').getAttribute('href') ?? '').searchParams.get('text');

beforeEach(() => {
  beacon.mockClear();
  Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true });
});

describe('FeedbackPage', () => {
  it('opens the owner chat with the rating, chosen issues and details', async () => {
    renderFeedback();
    expect(screen.getByText('Your rating: 2★')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Wait Time/ }));
    await userEvent.type(screen.getByLabelText(/Additional details/), 'Waited 20 minutes');

    const link = screen.getByTestId('whatsapp-cta').getAttribute('href') ?? '';
    expect(link.startsWith('https://wa.me/923000000001?text=')).toBe(true);
    expect(whatsappText()).toContain('rated it 2★');
    expect(whatsappText()).toContain('Issue(s): Wait Time');
    expect(whatsappText()).toContain('Details: Waited 20 minutes');
  });

  it('has no link to Google, only back to the rating', () => {
    renderFeedback();
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href') ?? '');
    expect(hrefs.some((href) => /google|maps\.app|g\.page/.test(href))).toBe(false);
    expect(hrefs).toContain('/r/DHRJ-STAND-012?s=q');
  });

  it('records the WhatsApp tap with the issues', async () => {
    renderFeedback();
    await userEvent.click(screen.getByRole('button', { name: /Pricing/ }));
    screen.getByTestId('whatsapp-cta').addEventListener('click', (event) => event.preventDefault());
    await userEvent.click(screen.getByTestId('whatsapp-cta'));
    const [[, blob]] = beacon.mock.calls as unknown as [[string, Blob]];
    expect(JSON.parse(await blob.text())).toMatchObject({ type: 'whatsapp_click', stars: 2, tags: ['Pricing'], source: 'qr' });
  });
});
