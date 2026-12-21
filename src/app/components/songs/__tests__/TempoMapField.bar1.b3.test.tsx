/**
 * Case 67 (12-20 feedback, K708A): the recording was replaced and bar 1
 * stayed where it was in the old file ("Bar 1 at 0:08.000"): Practice and
 * Live then followed the new take from the wrong place. Now bar 1 belongs
 * to the file it was tapped on, and the row asks to tap it again.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/liveV2', () => ({ useLiveV2: () => true }));
const svc = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn(async () => ({ error: null as unknown })) }));
vi.mock('@/lib/services/tempoMaps', () => ({ loadTempoMap: svc.load, saveTempoMap: svc.save }));
vi.mock('@/lib/services/songFiles', () => ({
  isStoredSongFile: (v?: string | null) => !!v && v.startsWith('song-files/'),
  resolveSongFileUrl: async () => null,
}));

import { TempoMapField } from '../TempoMapField';
import { audioKey } from '@/lib/tempoMap';
import { meterOf } from '@/lib/meter';
import { bar1For, bar1Marker } from '@/lib/trackBar1';

const OLD = 'song-files/band-1/old-take.mp3';
const NEW = 'song-files/band-1/new-take.mp3';

beforeEach(() => {
  svc.load.mockReset();
  svc.save.mockClear();
});
afterEach(cleanup);

const field = () =>
  render(<TempoMapField bandId="band-1" isAdmin songId="song-1" songTitle="Ferry Lights" audio={NEW} pendingAudio={false} bpm={120} meter={meterOf('4/4')} onBpm={vi.fn()} />);

describe('67 a new recording: bar 1 is tapped again', () => {
  it('bar 1 belongs to the file it was tapped on', () => {
    const marker = bar1Marker(OLD);
    expect(marker).toEqual({ v: 1, audio: audioKey(OLD), source: 'tap', segments: [] });
    expect(bar1For(marker, 8000, OLD)).toBe(8000);
    expect(bar1For(marker, 8000, NEW)).toBeNull();
    // Saved before files were marked: kept as it was.
    expect(bar1For(null, 8000, NEW)).toBe(8000);
  });

  it('the row asks to tap bar 1 again for this file, with Play and tap', async () => {
    // As loadTempoMap gives it: bar 1 alone (no map), set on the old file.
    svc.load.mockResolvedValue({ tempoMap: null, firstDownbeatMs: 8000, bar1On: audioKey(OLD), error: null });
    field();
    const row = await screen.findByRole('group', { name: 'Bar 1' });
    await waitFor(() => expect(row).toHaveTextContent('Tap it again for this file'));
    expect(row).not.toHaveTextContent('0:08');
    // As wide as its words: full width, it squeezed the text beside it into one word a line.
    expect(screen.getByRole('button', { name: 'Play and tap' })).not.toHaveClass('w-full');
    fireEvent.click(screen.getByRole('button', { name: 'Play and tap' }));
    // The tempo screen opens on this file, to tap bar 1.
    expect(await screen.findByRole('dialog')).toBeTruthy();
  });

  it('review round 2: bar 1 saved before files were marked (no marker) reads as bar1For does: kept, like Ready for Live', async () => {
    svc.load.mockResolvedValue({ tempoMap: null, firstDownbeatMs: 8000, bar1On: null, error: null });
    field();
    await waitFor(() => expect(screen.getByRole('button', { name: /Tempo changes/ })).toHaveTextContent('Bar 1 at 0:08'));
    expect(screen.queryByRole('button', { name: 'Play and tap' })).toBeNull();
    // The same answer as readiness, Live and line timing (trackBar1.bar1For).
    expect(bar1For(null, 8000, NEW)).toBe(8000);
  });

  it('bar 1 tapped on this very file: where it is, as before', async () => {
    svc.load.mockResolvedValue({ tempoMap: null, firstDownbeatMs: 2500, bar1On: audioKey(NEW), error: null });
    field();
    await waitFor(() => expect(screen.getByRole('button', { name: /Tempo changes/ })).toHaveTextContent('Bar 1 at 0:02.500'));
    expect(screen.queryByRole('button', { name: 'Play and tap' })).toBeNull();
  });
});
