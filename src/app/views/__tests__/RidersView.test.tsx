/** Riders & stage (2.0): one thing to do now, each gig once, and what the venue answered. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

const laptop = vi.hoisted(() => ({ on: false }));
const wide = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/deviceRegions', async (orig) => {
  const real = await orig<typeof import('@/lib/deviceRegions')>();
  return { ...real, useRailLayout: () => (wide.on ? { ...real.useRailLayout(), wide: true, rail: false, twoPane: true, navDock: 'left' as const } : real.useRailLayout()) };
});
vi.mock('@/app/components/duo/FoldSplit', () => ({ useLaptopPose: () => laptop.on }));
const h = vi.hoisted(() => ({ answer: { data: [] as unknown[], error: null as unknown } }));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/services/bandRiders', () => ({ listRiderGigs: vi.fn(async () => h.answer) }));
vi.mock('@/lib/offline/keptCopy', () => ({ keptRead: (_n: string, _b: string, read: () => unknown) => Promise.resolve(read()) }));
vi.mock('@/app/hooks/useBackOnline', () => ({ useBackOnline: () => {} }));
vi.mock('@/app/components/event/rider/BandRider', () => ({ BandRiderScreen: () => <p>the band rider</p> }));
vi.mock('@/app/components/event/rider/RiderStage', () => ({ RiderStageScreen: ({ eventTitle }: { eventTitle: string }) => <p>rider of {eventTitle}</p> }));
const stage = vi.hoisted(() => ({ settled: true, asked: [] as Array<{ preview?: boolean }> }));
vi.mock('@/app/components/event/rider/useEventStage', () => ({ useEventStage: (o: { preview?: boolean }) => (stage.asked.push(o), { settled: stage.settled }) }));
vi.mock('@/app/components/event/useEventMembers', () => ({ useEventMembers: () => ({ members: [], loading: false }) }));

import { RidersView } from '../RidersView';

const gig = (id: string, title: string, date: string, rider: unknown = null, leftOut = false) => ({ id, title, date, venue: 'The Rooftop, Brooklyn', createdAt: null, createdBy: null, times: {}, leftOut, rider });
const band = { id: 'b1', name: 'Velvet Static', members: [] } as never;
const show = async (rows: unknown[], over: Partial<React.ComponentProps<typeof RidersView>> = {}) => {
  h.answer = { data: rows, error: null };
  render(<RidersView onBack={() => {}} band={band} isAdmin userId="me" askWho="Ask Leo M." onNewGig={() => {}} {...over} />);
  await screen.findByRole('region', { name: 'Coming gigs' }).catch(() => null);
};
afterEach(cleanup);

describe('Riders & stage', () => {
  it('the soonest gig with no rider is the one thing to do, and it isn’t listed twice', async () => {
    await show([gig('g1', 'Rooftop Session', '2099-01-05'), gig('g2', 'Harbor Lights', '2099-01-20')]);
    const next = screen.getByTestId('rider-next');
    expect(next).toHaveTextContent('Rooftop Session');
    expect(within(screen.getByRole('region', { name: 'Coming gigs' })).queryByText('Rooftop Session')).toBeNull();
    // The page's main button, at its foot: with whose rider it is over it, as the card can scroll away.
    const prepare = screen.getByRole('button', { name: 'Prepare the rider' });
    expect(prepare.closest('[data-page-action]')).toHaveTextContent('Rooftop Session');
    expect(within(next).queryByRole('button')).toBeNull();
    fireEvent.click(prepare);
    expect(await screen.findByText('rider of Rooftop Session')).toBeTruthy();
  });

  it('a gig that goes without one asks for nothing', async () => {
    await show([gig('g1', 'Rooftop Session', '2099-01-05', null, true)]);
    expect(screen.queryByTestId('rider-next')).toBeNull();
    expect(screen.getByText(/Not needed for this one/)).toBeTruthy();
  });

  it('a member sees how each stands and who sends them, with nothing to press', async () => {
    await show([gig('g1', 'Rooftop Session', '2099-01-05')], { isAdmin: false });
    expect(screen.queryByTestId('rider-next')).toBeNull();
    expect(screen.getByText(/Admins prepare and send the riders: ask Leo M\./)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Band rider/ })).toBeNull();
  });

  it('no gigs: says what comes here, with New gig', async () => {
    await show([]);
    expect(await screen.findByText('No gigs coming up')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'New gig' }).closest('[data-page-action]')).toBeTruthy();
  });

  it('not loaded is not "no gigs"', async () => {
    h.answer = { data: [], error: new Error('x') };
    render(<RidersView onBack={() => {}} band={band} isAdmin userId="me" askWho="Ask Leo M." />);
    expect(await screen.findByText('Couldn’t load the riders')).toBeTruthy();
    expect(screen.queryByText('No gigs coming up')).toBeNull();
  });

  it('the next gig’s card keeps the plot’s place while it is read, and only reads', async () => {
    stage.settled = false;
    stage.asked.length = 0;
    await show([gig('g1', 'Rooftop Session', '2099-01-05')]);
    const next = await screen.findByTestId('rider-next');
    expect(within(next).getByTestId('stage-preview')).toBeTruthy();
    expect(stage.asked.length).toBeGreaterThan(0);
    expect(stage.asked.every((o) => o.preview)).toBe(true);
    stage.settled = true;
  });

  it('with no plot to draw, the place says so', async () => {
    await show([gig('g1', 'Rooftop Session', '2099-01-05')]);
    expect(within(await screen.findByTestId('rider-next')).getByText('No stage plot yet.')).toBeTruthy();
  });
});

describe('Riders & stage on the iPhone Duo as a laptop', () => {
  it('the gig is on the Display once, its button on the Deck', async () => {
    laptop.on = true;
    await show([gig('g1', 'Rooftop Session', '2099-01-05')]);
    laptop.on = false;
    const name = screen.getAllByText('Rooftop Session');
    expect(name).toHaveLength(1);
    expect(name[0].closest('.bw-hub-fold')).toBeTruthy();
    const button = screen.getByRole('button', { name: 'Prepare the rider' });
    expect(button.closest('.bw-hub-fold')).toBeNull();
    fireEvent.click(button);
    expect(await screen.findByText('rider of Rooftop Session')).toBeTruthy();
  });
});

describe('Riders & stage on two columns', () => {
  it('the next gig is open beside the list with its one button, and the gig row tapped takes its place', async () => {
    wide.on = true;
    const onOpenGig = vi.fn();
    await show([gig('g1', 'Rooftop Session', '2099-01-05'), gig('g2', 'Harbor Lights', '2099-01-20')], { onOpenGig });
    const page = await screen.findByTestId('rider-pane');
    expect(page).toHaveTextContent('Rooftop Session');
    expect(screen.queryByTestId('rider-next')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Prepare the rider' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /^Harbor Lights/ }));
    expect(screen.getByTestId('rider-pane')).toHaveTextContent('Harbor Lights');
    fireEvent.click(screen.getByRole('button', { name: 'Open gig' }));
    expect(onOpenGig).toHaveBeenCalledWith('g2', '2099-01-20');
    fireEvent.click(screen.getByRole('button', { name: 'Prepare the rider' }));
    expect(await screen.findByText('rider of Harbor Lights')).toBeTruthy();
    wide.on = false;
  });
});
