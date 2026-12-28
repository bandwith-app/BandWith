// The coordinator's decisions after the input list walk (12-28). Made-up people.
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const api = vi.hoisted(() => ({ getBandStage: vi.fn(), getBandTerms: vi.fn(), saveBandStage: vi.fn(), saveBandTerms: vi.fn(), listGigsToUpdate: vi.fn(), applyBandRiderToGig: vi.fn() }));
const plugs = vi.hoisted(() => ({ getBandPlugs: vi.fn() }));
vi.mock('@/lib/services/bandStage', async (orig) => ({ ...(await orig<typeof import('@/lib/services/bandStage')>()), ...api }));
vi.mock('@/lib/services/plugIns', async (orig) => ({ ...(await orig<typeof import('@/lib/services/plugIns')>()), ...plugs }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), confirm: vi.fn(), selection: vi.fn(), success: vi.fn(), warning: vi.fn() } }));

import { BandRiderScreen } from '../BandRider';
import { asStageData } from '@/lib/stagePlot';
import type { GigToUpdate } from '@/lib/services/bandStage';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView = vi.fn();

const lineup = [{ id: '00000000-0000-4000-8000-000000000001', name: 'Leo M.', instrument: 'Keys' }];
const made = { id: 'm.00000001.keys.keysl', source: 'Keys L', mic: 'DI', kind: 'di', who: 'Leo' };
const stage = asStageData({ plots: [{ id: 'p1', name: 'Stage', items: [] }], inputs: [made] });
const gig = (n: number): GigToUpdate => ({ eventId: `g${n}`, title: ['Brooklyn Bowl', 'Hudson Valley Wedding', 'Mercury Lounge'][n], date: `2027-01-1${n}`, venue: 'New York', stage: asStageData(null), changes: ['inputs', 'brings'], rider: null });
const page = () => <BandRiderScreen bandId="b1" bandName="The Hudson Line" lineup={lineup} units="imperial" onClose={vi.fn()} />;

let gigs: GigToUpdate[];
beforeEach(() => {
  gigs = [gig(0), gig(1), gig(2)];
  api.getBandStage.mockReset().mockResolvedValue({ data: { stage, terms: '' }, error: null, available: true, mixes: true });
  api.getBandTerms.mockReset().mockResolvedValue({ data: '', error: null });
  api.listGigsToUpdate.mockReset().mockImplementation(async () => ({ data: gigs, same: 3 - gigs.length, error: null }));
  api.applyBandRiderToGig.mockReset().mockImplementation(async (_b: string, g: GigToUpdate) => {
    gigs = gigs.filter((x) => x.eventId !== g.eventId);
    return { error: null, newVersion: null };
  });
  plugs.getBandPlugs.mockReset().mockResolvedValue({ data: { plugs: new Map(), asked: new Set(), available: true }, error: null });
});

const use = async () => {
  const button = await screen.findByRole('button', { name: 'Use the band rider' });
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false), { timeout: 2000 });
  await act(async () => { fireEvent.click(button); });
};

describe('coming gigs: differences, one after the other', () => {
  it('the row says differences, the sheet says from what', async () => {
    render(page());
    const list = await screen.findByTestId('band-rider-gigs');
    expect(within(list).getAllByText('2 differences')).toHaveLength(3);
    fireEvent.click(within(list).getByRole('button', { name: /Hudson Valley Wedding/ }));
    expect(await screen.findByText('2 differences from the band rider · 1 of 3')).toBeTruthy();
  });

  it('after “Use the band rider” the next one that differs, and a close at any time', async () => {
    render(page());
    fireEvent.click(within(await screen.findByTestId('band-rider-gigs')).getByRole('button', { name: /Hudson Valley Wedding/ }));
    await use();
    expect(await screen.findByText('2 differences from the band rider · 2 of 3')).toBeTruthy();
    expect(screen.getAllByRole('dialog').some((d) => d.textContent?.includes('Mercury Lounge'))).toBe(true);
    await use();
    expect(await screen.findByText('2 differences from the band rider · 3 of 3')).toBeTruthy();
    expect(screen.getAllByRole('dialog').some((d) => d.textContent?.includes('Brooklyn Bowl'))).toBe(true);
    expect(screen.getAllByRole('button', { name: 'Close' }).length).toBeGreaterThan(0);
    await use();
    expect(api.applyBandRiderToGig.mock.calls.map((c) => c[1].eventId)).toEqual(['g1', 'g2', 'g0']);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Use the band rider' })).toBeNull());
    expect(within(screen.getByTestId('band-rider-gigs')).getAllByText('Same as the band rider')).toHaveLength(3);
  });

  it('one gig alone is not counted', async () => {
    gigs = [gig(0)];
    render(page());
    fireEvent.click(within(await screen.findByTestId('band-rider-gigs')).getByRole('button', { name: /Brooklyn Bowl/ }));
    expect(await screen.findByText('2 differences from the band rider')).toBeTruthy();
  });
});

describe('what is still to check in the input list', () => {
  it('the folded row and Share rider say it, with the way there, and nothing is blocked', async () => {
    render(page());
    expect(await screen.findByText('1 channel · 1 to check')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Share rider/ }));
    expect((screen.getByRole('button', { name: /Send the PDF/ }) as HTMLButtonElement).disabled).toBe(false);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '1 to check in the input list' })); });
    expect(await screen.findByTestId('plug-ins')).toBeTruthy();
    expect(screen.queryByTestId('share-rider')).toBeNull();
  });

  it('nothing to check: nothing said', async () => {
    plugs.getBandPlugs.mockResolvedValue({ data: { plugs: new Map([[lineup[0].id, { keys: { picks: ['stereo'], by: 'self' } }]]), asked: new Set(), available: true }, error: null });
    render(page());
    expect(await screen.findByText('1 channel')).toBeTruthy();
    expect(screen.queryByText(/to check/)).toBeNull();
  });
});
