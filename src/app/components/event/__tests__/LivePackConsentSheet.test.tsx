import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

const m = vi.hoisted(() => ({
  refreshPack: vi.fn(async () => ({ eventId: 'ev-1' })),
  chooseAutomatic: vi.fn(),
  chooseThisEvent: vi.fn(),
  chooseNotNow: vi.fn(),
  toCome: vi.fn(async () => ({ bytes: 0, unknown: 0 })),
  reset: vi.fn(),
}));
vi.mock('@/lib/pages/store', () => ({ scoresToCome: m.toCome, resetScoreTries: m.reset }));
vi.mock('@/lib/livePackStore', () => ({ refreshPack: m.refreshPack, resetFileRetries: () => undefined }));
vi.mock('@/lib/livePackConsent', () => ({
  chooseAutomatic: m.chooseAutomatic,
  chooseThisEvent: m.chooseThisEvent,
  chooseNotNow: m.chooseNotNow,
}));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn() } }));

import { LivePackConsentSheet, downloadPackNow } from '../LivePackConsentSheet';

const songs = [
  { id: 's1', title: 'New York State of Mind', artist: 'Billy Joel', lyrics: 'Late train over the bridge…' },
  { id: 's2', title: 'Empire State of Mind', artist: 'Jay-Z' },
] as never[];

const props = () => ({
  open: true,
  onClose: vi.fn(),
  userId: 'u-1',
  event: { id: 'ev-1', band_id: 'b-1', title: 'Rooftop Session', venue_name: 'The Loft, Brooklyn' },
  songs,
  onAnswered: vi.fn(),
});

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('LivePackConsentSheet (plan §3.3)', () => {
  it('says what, where and how much, in plain words', () => {
    render(<LivePackConsentSheet {...props()} />);
    expect(screen.getByRole('dialog', { name: /Have the setlist with you, even without signal/ })).toBeTruthy();
    expect(screen.getByText(/No fees, no contracts\./)).toBeTruthy();
    expect(screen.getByText(/Only on this device, private to you/)).toBeTruthy();
    expect(screen.getByText(/About 0[.,]1 MB, plus your own files\./)).toBeTruthy();
    expect(screen.getByText(/Band › App settings › Offline & live/)).toBeTruthy();
  });

  it('"Download and keep it automatic" saves the answer and downloads now', () => {
    const p = props();
    render(<LivePackConsentSheet {...p} />);
    fireEvent.click(screen.getByRole('button', { name: 'Download and keep it automatic' }));
    expect(m.chooseAutomatic).toHaveBeenCalledWith('u-1', 'ev-1');
    expect(m.refreshPack).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u-1', withFiles: true }));
    expect(p.onAnswered).toHaveBeenCalledWith('auto', expect.any(Promise));
    expect(p.onClose).toHaveBeenCalled();
  });

  it('"Only this gig" keeps this one only', () => {
    render(<LivePackConsentSheet {...props()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Only this gig' }));
    expect(m.chooseThisEvent).toHaveBeenCalledWith('u-1', 'ev-1');
    expect(m.chooseAutomatic).not.toHaveBeenCalled();
    expect(m.refreshPack).toHaveBeenCalledTimes(1);
  });

  it('"Not now" downloads nothing', () => {
    const p = props();
    render(<LivePackConsentSheet {...p} />);
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(m.chooseNotNow).toHaveBeenCalledWith('u-1');
    expect(m.refreshPack).not.toHaveBeenCalled();
    expect(p.onAnswered).toHaveBeenCalledWith('notNow', undefined);
  });

  it('rehearsals say rehearsal', () => {
    render(<LivePackConsentSheet {...props()} rehearsal />);
    expect(screen.getByRole('button', { name: 'Only this rehearsal' })).toBeTruthy();
    expect(screen.getByText(/songs of this rehearsal/)).toBeTruthy();
  });
});

describe('downloadPackNow (review #273 round 6)', () => {
  const args = { userId: 'u-1', event: { id: 'ev-1' }, unknownTitle: 'Unknown Song' };
  it('a pack that came back partial (a file or a part did not load) is a failed download', async () => {
    m.refreshPack.mockResolvedValueOnce({ eventId: 'ev-1', partial: true } as never);
    expect(await downloadPackNow(args)).toBe(false);
  });
  it('a complete pack is a success; no pack or an error is a failure', async () => {
    m.refreshPack.mockResolvedValueOnce({ eventId: 'ev-1' } as never);
    expect(await downloadPackNow(args)).toBe(true);
    m.refreshPack.mockResolvedValueOnce(null as never);
    expect(await downloadPackNow(args)).toBe(false);
    m.refreshPack.mockRejectedValueOnce(new Error('offline'));
    expect(await downloadPackNow(args)).toBe(false);
  });

  it('the scores on paper weigh most: their size is in what it says', async () => {
    const scored = { songs: [{ id: 's1', songId: 'one', title: 'Harbor Lights', score: 'sb://band-files/b-1/one.pdf' }] as never[] };
    m.toCome.mockResolvedValueOnce({ bytes: 42_000_000, unknown: 0 });
    render(<LivePackConsentSheet {...props()} {...scored} />);
    expect(screen.getByText('Checking…')).toBeTruthy();
    expect(await screen.findByText('About 42.0 MB, plus your own files.')).toBeTruthy();
    cleanup();
    m.toCome.mockResolvedValueOnce({ bytes: 42_000_000, unknown: 1 });
    render(<LivePackConsentSheet {...props()} {...scored} />);
    expect(await screen.findByText('At least 42.0 MB: some files don’t say their size.')).toBeTruthy();
  });

  it('asked by hand: a score that just failed is tried again at once', async () => {
    await downloadPackNow({ userId: 'u-1', event: { id: 'ev-1' }, unknownTitle: '?' });
    expect(m.reset).toHaveBeenCalled();
  });
});
