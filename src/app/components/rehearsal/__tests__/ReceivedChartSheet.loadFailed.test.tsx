import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';

// Dec 20 feedback, case 66: with the songs read failing, the sheet said
// "Could not load the songs. Try again." with no button, plus a false
// "No songs in the repertoire yet." With the network back nothing changed.
const m = vi.hoisted(() => ({ fail: 1, calls: 0 }));
const chart = { title: 'Coney Island Baby', sections: [] };
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: { id: 'b1' }, isAdmin: true }) }));
vi.mock('@/lib/chartInbox', () => ({
  onReceivedChart: () => () => {},
  peekReceivedChart: () => chart,
  receivedFileProblem: () => null,
  setReceivedFileProblem: vi.fn(),
  takeReceivedChart: vi.fn(),
}));
vi.mock('@/lib/services/songs', () => ({
  getSongs: async () => {
    m.calls++;
    if (m.fail > 0) {
      m.fail--;
      return { data: null, error: new Error('Failed to fetch') };
    }
    return { data: [{ id: 's1', band_id: 'b1', title: 'Coney Island Baby', artist: 'The Ferry Lights', status: 'ready' }], error: null };
  },
  updateSong: vi.fn(),
}));
vi.mock('@/lib/services/songSuggestions', () => ({ suggestSongChange: vi.fn() }));
vi.mock('@/app/components/ui/ChordChart', () => ({ chartSource: () => '', chartSummary: () => '', WrittenForNote: () => null }));
vi.mock('@/lib/ireal', () => ({ chartBarCount: () => 8, keyText: (key?: string) => key }));

import { ReceivedChartSheet } from '../ReceivedChartSheet';

afterEach(() => {
  cleanup();
  m.fail = 1;
  m.calls = 0;
});

describe('a chart from another app, the songs could not load', () => {
  it('says so with a real Try again, never "No songs in the repertoire yet"', async () => {
    render(<ReceivedChartSheet />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Couldn’t load your songs');
    expect(screen.queryByText('No songs in the repertoire yet.')).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Try again' })));
    expect(await screen.findByRole('button', { name: /Coney Island Baby/ })).toBeTruthy();
    expect(screen.queryByText(/Couldn’t load your songs/)).toBeNull();
    expect(m.calls).toBe(2);
  });
});
