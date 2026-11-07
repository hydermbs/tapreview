import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Visit } from '../lib/paths';
import { RatingPage } from '../pages/public/RatingPage';
import { STAND } from './fixtures';

const beacon = vi.fn((_url: string, _data: Blob) => true);

function renderRating(visit: Visit = { source: 'nfc', isPreview: false }) {
  const router = createMemoryRouter([{ path: '/', element: <RatingPage stand={STAND} visit={visit} /> }]);
  render(<RouterProvider router={router} />);
}

async function sentEvents(): Promise<{ type: string; eventId: string; stars: number; tags: string[] }[]> {
  return Promise.all(beacon.mock.calls.map(async ([, blob]) => JSON.parse(await blob.text())));
}

const cta = () => screen.getByTestId('primary-cta');

beforeEach(() => {
  beacon.mockClear();
  Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true });
});

describe('RatingPage', () => {
  it('starts with no star selected and the button disabled', () => {
    renderRating();
    expect(screen.getAllByRole('radio').every((star) => star.getAttribute('aria-checked') === 'false')).toBe(true);
    expect(cta()).toHaveAttribute('aria-disabled', 'true');
    expect(cta()).not.toHaveAttribute('href');
    expect(screen.getByText('NFC Tap')).toBeInTheDocument();
  });

  it('sends 4–5★ to Google and shows the highlights', async () => {
    renderRating();
    await userEvent.click(screen.getByRole('radio', { name: '5 stars' }));
    expect(cta()).toHaveAttribute('href', STAND.reviewUrl);
    expect(cta()).toHaveTextContent('Continue to Google Reviews');
    expect(screen.getByRole('button', { name: 'Fresh Mithai' })).toBeInTheDocument();
  });

  it('sends 1–3★ to the private page with the rating, keeping the visit', async () => {
    renderRating();
    await userEvent.click(screen.getByRole('radio', { name: '2 stars' }));
    expect(cta()).toHaveAttribute('href', '/r/DHRJ-STAND-012/feedback?s=n&stars=2');
    expect(cta()).toHaveTextContent('Tell the Owner Privately');
    expect(screen.queryByRole('button', { name: 'Fresh Mithai' })).not.toBeInTheDocument();
  });

  it('moves and selects with the arrow keys, with one tab stop', async () => {
    renderRating();
    screen.getByRole('radio', { name: '1 star' }).focus();
    await userEvent.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}');
    expect(screen.getByRole('radio', { name: '3 stars' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getAllByRole('radio').filter((star) => star.tabIndex === 0)).toHaveLength(1);
  });

  it('records a double tap once: the same event IDs are sent again', async () => {
    renderRating();
    await userEvent.click(screen.getByRole('radio', { name: '5 stars' }));
    await userEvent.click(screen.getByRole('button', { name: 'Fresh Mithai' }));
    cta().addEventListener('click', (event) => event.preventDefault());
    await userEvent.click(cta());
    await userEvent.click(cta());
    const events = await sentEvents();
    expect(events.map((event) => event.type)).toEqual(['rating', 'google_click', 'rating', 'google_click']);
    expect(new Set(events.map((event) => event.eventId)).size).toBe(2);
    expect(events[0]).toMatchObject({ stars: 5, tags: ['Fresh Mithai'] });
  });

  it('records nothing in preview mode', async () => {
    renderRating({ source: 'qr', isPreview: true });
    await userEvent.click(screen.getByRole('radio', { name: '5 stars' }));
    cta().addEventListener('click', (event) => event.preventDefault());
    await userEvent.click(cta());
    expect(beacon).not.toHaveBeenCalled();
    expect(screen.getByText('Preview — taps are not recorded')).toBeInTheDocument();
  });
});
