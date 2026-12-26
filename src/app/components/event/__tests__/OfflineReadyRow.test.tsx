import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, screen } from '@testing-library/react';

vi.mock('../LivePackConsentSheet', () => ({ downloadPackNow: vi.fn(async () => true) }));
vi.mock('../WaitingChangesTag', () => ({ WaitingChangesTag: () => null }));

const m = vi.hoisted(() => ({ toCome: { bytes: 0, unknown: 0 } }));
vi.mock('@/lib/pages/store', () => ({ scoresToCome: async () => m.toCome, resetScoreTries: () => undefined, LARGE_SCORE_BYTES: 5 * 1024 * 1024 }));

import { noteDeviceFull } from '@/lib/deviceRoom';
import { OfflineReadyRow } from '../OfflineReadyRow';

const file = (id: string, name: string, unavailable?: boolean) => ({ id, song_id: 's1', name, kind: 'pdf', ref: id, ...(unavailable ? { unavailable: true, tries: 3 } : {}) });
const pack = (files: ReturnType<typeof file>[]) => ({
  v: 1 as const,
  eventId: 'e1',
  bandId: 'b1',
  userId: 'u1',
  setlistId: 'sl',
  event: { id: 'e1', band_id: 'b1', setlist_id: 'sl', event_date: '2026-11-28', title: 'The Loft, Brooklyn' },
  songs: [{ id: 'ss1', songId: 's1', setNumber: 1, title: 'Paper Boats' }],
  personal: { s1: { notes: [], files } },
  version: 'v',
  savedAt: new Date().toISOString(),
  expiresAt: '',
});
afterEach(cleanup);

// Review #273 round 8 (item 4): a file of mine missing keeps the pack from
// "Offline ready", also a round 7 pack that gave up on a dead link.
describe('Offline ready only with every file of mine', () => {
  it('a file it gave up on (round 7): not ready, Download offered', () => {
    render(<OfflineReadyRow pack={pack([file('f1', 'Horns.pdf', true), file('f2', 'Bass.pdf')]) as never} userId="u1" event={{ id: 'e1' }} online />);
    expect(screen.queryByText(/^Offline ready/)).toBeNull();
    expect(screen.getByText('Download for offline')).toBeTruthy();
    expect(screen.queryByText(/^Except/)).toBeNull();
  });

  it('every file there: ready, no "except" line', () => {
    render(<OfflineReadyRow pack={pack([file('f2', 'Bass.pdf')]) as never} userId="u1" event={{ id: 'e1' }} online />);
    expect(screen.getByText(/^Offline ready/)).toBeTruthy();
    expect(screen.queryByText(/^Except/)).toBeNull();
  });
});

describe('Scores that wait for a yes', () => {
  const scored = () => ({ ...pack([]), partial: true, songs: [{ id: 'ss1', songId: 's1', setNumber: 1, title: 'Paper Boats', score: 'sb://band-files/b1/one.pdf' }] });
  afterEach(() => void (m.toCome = { bytes: 0, unknown: 0 }));
  it('it says how much they are before the tap', async () => {
    m.toCome = { bytes: 23_000_000, unknown: 0 };
    render(<OfflineReadyRow pack={scored() as never} userId="u1" event={{ id: 'e1' }} online />);
    expect(await screen.findByText(/The scores to download are about 23\.0 MB\./)).toBeTruthy();
  });
  it('small ones, or ready: nothing about it', async () => {
    m.toCome = { bytes: 300_000, unknown: 0 };
    render(<OfflineReadyRow pack={scored() as never} userId="u1" event={{ id: 'e1' }} online />);
    await act(async () => undefined);
    expect(screen.queryByText(/The scores to download/)).toBeNull();
  });
});

describe('Offline ready says what it leaves out', () => {
  it('a score that is a link to another site opens only online', () => {
    const p = pack([]);
    render(<OfflineReadyRow pack={{ ...p, songs: [{ id: 'r1', songId: 's1', title: 'Paper Boats', score: 'https://drive.example/one' }] } as never} userId="u1" event={{ id: 'e1' }} online />);
    expect(screen.getByText(/1 score is a link: it opens only online/)).toBeTruthy();
  });
  it('the device is full: said, with what to do', async () => {
    render(<OfflineReadyRow pack={null} userId="u1" event={{ id: 'e1' }} online pending={Promise.resolve().then(() => (noteDeviceFull(), false))} />);
    expect(await screen.findByText('This device is full. Free up some space, then try again.')).toBeTruthy();
  });
});

// Part U · U1.8, one clock per language: "Offline ready · updated 9:41 AM" in English (live-offline-ready capture).
describe('Offline ready: when it was saved', () => {
  it('English: the 12-hour clock', () => {
    const at = new Date();
    at.setHours(9, 41, 0, 0);
    render(<OfflineReadyRow pack={{ ...pack([file('f2', 'Bass.pdf')]), savedAt: at.toISOString() } as never} userId="u1" event={{ id: 'e1' }} online />);
    expect(screen.getByText('Offline ready · updated 9:41 AM')).toBeTruthy();
  });

  // Audit 12-15 C-19: offline and not saved, the row told you to download with no button to do it.
  it('offline, not on this device: says to connect, no Download', () => {
    render(<OfflineReadyRow pack={null} userId="u1" event={{ id: 'e1' }} online={false} />);
    expect(screen.getByText('Not on this device yet')).toBeTruthy();
    expect(screen.getByText('Connect to the internet to save it for Live.')).toBeTruthy();
    expect(screen.queryByText(/^Download lyrics/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Download for offline/ })).toBeNull();
  });
});
