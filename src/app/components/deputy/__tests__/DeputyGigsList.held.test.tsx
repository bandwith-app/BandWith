/** A card with live buttons is never swapped for another request's by itself. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { DeputyGigsList } from '../DeputyGigsList';
import { forgetSubPolls } from '../useOpenPolls';
import { DeputyGigsBeside } from '../DeputyGigsBeside';
import { answerDeputyGig, type DeputyGig } from '@/lib/services/deputies';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';

const wide = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/deviceRegions', async (orig) => {
  const real = await orig<typeof import('@/lib/deviceRegions')>();
  return { ...real, useRailLayout: () => (wide.on ? { ...real.useRailLayout(), wide: true, rail: false, twoPane: true, navDock: 'left' as const } : real.useRailLayout()) };
});
vi.mock('@/lib/services/deputies', async (orig) => ({ ...(await orig<typeof import('@/lib/services/deputies')>()), answerDeputyGig: vi.fn() }));
vi.mock('@/lib/services/rehearsalSubs', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/rehearsalSubs')>()),
  listSubPolls: vi.fn(async () => ({ data: [], error: null })),
}));

const gig = (id: string, event_title: string, over: Partial<DeputyGig> = {}): DeputyGig => ({
  id, token: `t-${id}`, status: 'pending', deputy_name: 'Sam Rivera', role: 'Bass', fee: 250, currency: 'USD',
  reply_note: null, responded_at: null, band_name: 'The Hudson Line', event_title, event_type: 'gig',
  event_date: '2099-01-05', start_time: '19:00', end_time: '23:00', load_in_time: null, soundcheck_time: null,
  venue_name: 'Pier 13', venue_city: 'Hoboken', venue_address: null, event_cancelled: false, changes: [], before: {}, closed: false, ...over,
});
const start = () => [gig('g1', 'Jazz Brunch'), gig('g2', 'Harbor Lights')];

let load!: (g: DeputyGig[]) => void;
const One = () => {
  const [gigs, setGigs] = React.useState(start);
  load = setGigs;
  return <DeputyGigsList gigs={gigs} onChanged={(g) => setGigs((all) => all.map((x) => (x.id === g.id ? g : x)))} />;
};
const Two = () => {
  const [gigs, setGigs] = React.useState(start);
  load = setGigs;
  return <DeputyGigsBeside notices={null} data={{ bands: [], gigs }} error={false} onRetry={() => {}} onBack={() => {}} onChanged={(g) => setGigs((all) => all.map((x) => (x.id === g.id ? g : x)))} />;
};

beforeEach(() => {
  localStorage.clear();
  setOfflineQueueUser('u-1');
});
afterEach(() => {
  cleanup();
  forgetSubPolls();
  wide.on = false;
  vi.restoreAllMocks();
});

const card = () => screen.getByRole('article');
const live = () => screen.queryAllByRole('button', { name: "I'm in" });

describe.each([['one column', One, false], ['two columns', Two, true]] as const)('Sub gigs on %s: the card held', (_name, Screen, two) => {
  const show = async () => {
    wide.on = two;
    render(<Screen />);
    await screen.findByRole('article');
    expect(card()).toHaveAccessibleName(/Jazz Brunch/);
  };

  it('stays after “I’m in”, and says it is booked', async () => {
    vi.mocked(answerDeputyGig).mockResolvedValue({ data: { status: 'available' } as never, error: null });
    await show();
    await act(async () => void fireEvent.click(live()[0]));
    expect(card()).toHaveAccessibleName(/Jazz Brunch/);
    expect(card()).toHaveTextContent('You\'re booked');
    expect(live()).toHaveLength(0);
  });

  it('stays with an answer kept for later', async () => {
    await show();
    act(() => load(start().map((g) => (g.id === 'g1' ? { ...g, waiting: 'available' } : g))));
    expect(card()).toHaveAccessibleName(/Jazz Brunch/);
    expect(card()).toHaveTextContent('Saved on this device');
    expect(live()).toHaveLength(0);
  });

  it('is not pushed away by an earlier request read later', async () => {
    await show();
    act(() => load([gig('g0', 'Early Bird'), ...start()]));
    expect(card()).toHaveAccessibleName(/Jazz Brunch/);
    expect(screen.getByRole('button', { name: /^Early Bird/ })).toBeTruthy();
  });

  it('withdrawn, it stays and says so, with nothing to answer', async () => {
    await show();
    act(() => load(start().slice(1)));
    expect(card()).toHaveAccessibleName(/Jazz Brunch/);
    expect(card()).toHaveTextContent('Request withdrawn');
    expect(live()).toHaveLength(0);
  });

  it('covered by another sub, the same', async () => {
    await show();
    act(() => load(start().map((g) => (g.id === 'g1' ? { ...g, status: 'cancelled', covered: true, closed: true } : g))));
    expect(card()).toHaveAccessibleName(/Jazz Brunch/);
    expect(card()).toHaveTextContent('Already covered');
    expect(live()).toHaveLength(0);
  });
});
