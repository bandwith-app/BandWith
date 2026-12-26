/** The older viewer (`song_pages` or the new song page switched off): with no signal, a score kept beside the pack shows. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ native: false, copy: null as Blob | null, freed: [] as string[] }));
vi.mock('@capacitor/core', async (orig) => ({ ...(await orig<object>()), Capacitor: { isNativePlatform: () => h.native, getPlatform: () => (h.native ? 'ios' : 'web'), convertFileSrc: (u: string) => u } }));
vi.mock('@/lib/songPageV2', () => ({ useSongPageV2: () => false }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/lib/offline/networkState', () => ({ getIsNetworkOnline: () => false }));
vi.mock('@/lib/livePackStore', () => ({ bandChartFromPacks: async () => null }));
vi.mock('@/lib/bandChartOpen', () => ({ openBandChart: async () => 'opened', CHART_OFFLINE_MISSING: 'Not on this device' }));
vi.mock('@/lib/pages/store', () => ({ keptScore: async () => h.copy }));
import { ScoreView } from '../ScoreView';

beforeEach(() => {
  h.copy = null;
  h.freed = [];
  URL.createObjectURL = () => 'blob:kept';
  URL.revokeObjectURL = (u) => void h.freed.push(u);
});
afterEach(cleanup);

describe.each([true, false])('no signal (phone: %s)', (native) => {
  beforeEach(() => void (h.native = native));
  it('a PDF from the band’s files shows from the copy, which is let go after', async () => {
    h.copy = new Blob(['%PDF']);
    const r = render(<ScoreView score="sb://band-files/b1/real-book.pdf" songId="s1" />);
    expect((await screen.findByTitle('Score')).getAttribute('src')).toBe('blob:kept');
    r.unmount();
    expect(h.freed).toEqual(['blob:kept']);
  });
  it('a picture too', async () => {
    h.copy = new Blob(['x']);
    render(<ScoreView score="sb://band-files/b1/page.jpg" songId="s1" />);
    expect((await screen.findByRole('img', { name: 'Score' })).getAttribute('src')).toBe('blob:kept');
  });
  it('no copy: it says so', async () => {
    render(<ScoreView score="sb://band-files/b1/real-book.pdf" songId="s1" />);
    await waitFor(() => expect(screen.getByText('Not on this device')).toBeTruthy());
  });
});
