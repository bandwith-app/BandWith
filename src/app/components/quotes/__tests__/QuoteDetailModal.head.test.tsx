/**
 * 2.0: one quote opens like the gig's page (ASPETTO.md): the day first, in dots,
 * then its name, then plain facts; each thing said once.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

const seen = vi.hoisted(() => ({ link: null as Record<string, unknown> | null }));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: null, error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: new Proxy({}, { get: () => () => chain }), getSafeUser: vi.fn() };
});
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Velvet Static' }, bands: [] }),
  useOptionalBand: () => null,
}));
vi.mock('@/app/components/quotes/QuoteShareModal', () => ({ QuoteShareModal: () => null }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/quotes/QuoteClientLink', () => ({
  QuoteClientLink: (p: Record<string, unknown>) => {
    seen.link = p;
    return null;
  },
}));
const pose = vi.hoisted(() => ({ laptop: false }));
vi.mock('@/app/components/duo/FoldSplit', async (orig) => ({ ...(await orig<typeof import('@/app/components/duo/FoldSplit')>()), useLaptopPose: () => pose.laptop }));
vi.mock('@/app/components/dashboard/DateHoldAnswers', () => ({ DateHoldAnswers: () => null }));
vi.setConfig({ testTimeout: 60_000 });

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuoteDetailModal } from '../QuoteDetailModal';

const quote = {
  id: '00000000-0000-4000-8000-000000000157', bandId: 'b1', quoteNumber: 'Q-2026-0013', status: 'NEGOTIATING',
  eventTitle: 'Year-end gala', eventType: 'corporate', eventDate: '2027-01-07', currency: 'USD', total: 4700, subtotal: 4700,
  clientName: 'Dana Wells', clientCompany: 'Northwind Conferences', venueName: 'Liberty Hall', venueCity: 'Jersey City', musicians: [],
} as any;

afterEach(cleanup);

describe('one quote: the head of the gig page', () => {
  it('the day in dots comes first, then the name, then who, what and where it stands', () => {
    render(<QuoteDetailModal quote={quote} onClose={() => {}} />);
    const day = screen.getByRole('img', { name: 'Thursday, January 7, 2027' });
    const name = screen.getByRole('heading', { level: 1 });
    expect(name.textContent).toBe('Year-end gala');
    expect(day.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect([...screen.getByTestId('quote-facts').querySelectorAll('span span span')].map((s) => s.textContent)).toEqual(['Northwind Conferences', 'Quote', 'Discussing']);
    expect(screen.getByTestId('quote-total').textContent).toBe('$4,700');
  });

  it('Back and More are in a bar of their own that stays while the page scrolls, as on the gig', () => {
    render(<QuoteDetailModal quote={quote} onClose={() => {}} />);
    const bar = screen.getByTestId('quote-top-bar');
    expect(bar.classList.contains('sticky')).toBe(true);
    // Never the next step's class: on the Duo as a laptop its rules would flatten that bar (or this one).
    expect(bar.classList.contains('bw-quote-bar')).toBe(false);
    expect(bar.contains(screen.getByRole('button', { name: 'Options' }))).toBe(true);
    expect(bar.contains(screen.getByTestId('quote-day'))).toBe(false);
    // The name joins them only once the page's own is under the bar.
    expect(screen.queryByTestId('quote-bar-title')).toBeNull();
    vi.spyOn(bar, 'getBoundingClientRect').mockReturnValue({ bottom: 100 } as DOMRect);
    vi.spyOn(screen.getByTestId('quote-facts'), 'getBoundingClientRect').mockReturnValue({ top: 60 } as DOMRect);
    fireEvent.scroll(bar.parentElement!);
    expect(screen.getByTestId('quote-bar-title').textContent).toBe(screen.getByRole('heading', { level: 1 }).textContent);
  });

  it('the day is said once, and the kind of event is with the client and the event', () => {
    const { container } = render(<QuoteDetailModal quote={quote} onClose={() => {}} />);
    const header = container.querySelector('header')!;
    expect(header.textContent).not.toMatch(/Jan 7|2027/);
    expect(header.textContent).not.toContain('Corporate');
  });

  it('with only the client’s name and no day: the name once, "Date TBD"', () => {
    const { container } = render(<QuoteDetailModal quote={{ ...quote, eventTitle: 'Dana Wells', clientCompany: '', eventDate: '', venueName: '', venueCity: '' }} onClose={() => {}} />);
    expect(container.querySelector('header')!.textContent!.match(/Dana Wells/g)).toHaveLength(1);
    expect(screen.getByRole('img', { name: 'Date TBD' })).toBeTruthy();
  });

  it('on the Duo as a laptop the upright half has a place for what the client said, under the facts', () => {
    render(<QuoteDetailModal quote={quote} onClose={() => {}} />);
    expect(seen.link!.top).toBeNull();
    cleanup();
    pose.laptop = true;
    const { container } = render(<QuoteDetailModal quote={quote} onClose={() => {}} />);
    pose.laptop = false;
    const top = seen.link!.top as HTMLElement;
    expect(container.ownerDocument.querySelector('.bw-quote-page > header')!.contains(top)).toBe(true);
    expect(screen.getByTestId('quote-total').compareDocumentPosition(top) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
