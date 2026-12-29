// Walk C3: the gig of tonight in my other band was nowhere on Home, because another band was on screen.
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

const h = vi.hoisted(() => ({ admin: false, bands: [{ id: 'b1', name: 'Velvet Static' }, { id: 'b2', name: 'Copper Line' }] }));
vi.mock('@/lib/BandContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/BandContext')>()),
  useBand: () => ({ isAdmin: h.admin, selectedBand: h.bands[0], bands: h.bands }),
  useOptionalBand: () => ({ isAdmin: h.admin, selectedBand: h.bands[0], bands: h.bands }),
}));
vi.mock('@/app/components/duo', async (orig) => ({
  ...(await orig<typeof import('@/app/components/duo')>()),
  BandDeskMode: ({ nextGig }: { nextGig?: { title: string; lineup?: string[]; fee?: unknown } | null }) => <i data-testid="desk">{nextGig ? `${nextGig.title}|${nextGig.lineup?.join()}|${nextGig.fee}` : 'none'}</i>,
}));

import { HomeView } from '../HomeView';
import { toLocalDateString } from '@/lib/dates';

globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
afterEach(() => { cleanup(); h.admin = false; });

const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return toLocalDateString(d); };
const ev = (id: string, title: string, band: string, days: number, over: Record<string, unknown> = {}) => ({ id, title, band_id: band, event_type: 'gig', status: 'confirmed', event_date: inDays(days), start_time: '23:58', end_time: '23:59', venue_name: 'Harbor Bar', fee: 1400, ...over });
const NONE: never[] = [];
const home = (days: number, status = 'confirmed') => {
  const go = { onSelectEvent: vi.fn(), onGoLive: vi.fn() };
  const other = { ...ev('o1', 'Harbor Bar Late Set', 'b2', days), bandName: 'Copper Line' };
  const props = {
    dashboardData: { upcomingEvents: [ev('m1', 'Rooftop Session', 'b1', 3), ev('m2', 'Winter Ball', 'b1', 9)], recentQuotes: [] },
    eventMembersMap: { o1: [{ name: 'Leo', userId: 'u1', status }], m1: [{ name: 'Leo', userId: 'u1', status: 'confirmed' }], m2: [{ name: 'Leo', userId: 'u1', status: 'confirmed' }] },
    elsewhere: { events: [other], polls: [] },
    userFeeMap: { o1: 120 },
  };
  render(<HomeView selectedBand={h.bands[0] as never} expandedCard={null as never} setExpandedCard={() => {}} upcomingRehearsals={NONE} isHidden={false} isAdmin={h.admin} isSolo={false} currentUserId="u1" {...(props as never as object)} {...go} />);
  return go;
};
const next = () => screen.getByTestId('next-up');
const coming = () => screen.getByTestId('coming-up');

describe('a date I said yes to in my other band', () => {
  it.each([[0], [1]])('in %i days: Next up, with its band, my fee and never its price; it opens there', (days) => {
    const go = home(days);
    expect(next().textContent).toMatch(/Copper Line/);
    expect(next().textContent).toMatch(/Harbor Bar Late Set/);
    expect(document.body.textContent).not.toMatch(/1[,.]?400/);
    expect(coming().textContent).toMatch(/Rooftop Session/);
    expect(screen.getByTestId('desk').textContent).toBe('Harbor Bar Late Set|Copper Line|null');
    fireEvent.click(within(next()).getByRole('button', { name: /^Open/ }));
    expect(go.onSelectEvent).toHaveBeenCalledWith('o1', inDays(days));
  });

  it('later: Next up stays this band’s, and it is in Coming up with its band written', () => {
    home(2);
    expect(next().textContent).toMatch(/Rooftop Session/);
    const row = within(coming()).getByText('Harbor Bar Late Set').closest('li')!;
    expect(row.querySelector('[data-part="meta"]')!.textContent).toMatch(/Copper Line/);
    expect(within(coming()).getByText('Winter Ball').closest('li')!.querySelector('[data-part="meta"]')?.textContent ?? '').not.toMatch(/Velvet/);
  });

  it('for whoever runs the band on screen too: not the other band’s tools nor its price', () => {
    h.admin = true;
    home(0);
    expect(next().textContent).toMatch(/Copper Line/);
    expect(document.body.textContent).toMatch(/120/);
    expect(next().textContent).not.toMatch(/1[,.]?400/);
  });

  it('not answered yet: a question in Your turn, not a date of mine', () => {
    home(0, 'pending');
    expect(next().textContent).toMatch(/Rooftop Session/);
    expect(coming().textContent).not.toMatch(/Harbor Bar Late Set/);
  });
});
