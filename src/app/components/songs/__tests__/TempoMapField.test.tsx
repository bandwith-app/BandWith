import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
const flags = vi.hoisted(() => ({ v2: true }));
vi.mock('@/lib/liveV2', () => ({ useLiveV2: () => flags.v2 }));
const svc = vi.hoisted(() => ({
  load: vi.fn(),
  save: vi.fn(async () => ({ error: null as unknown })),
}));
vi.mock('@/lib/services/tempoMaps', () => ({ loadTempoMap: svc.load, saveTempoMap: svc.save }));
vi.mock('@/lib/services/songFiles', () => ({
  isStoredSongFile: (v?: string | null) => !!v && v.startsWith('song-files/'),
  resolveSongFileUrl: async () => null,
}));

import { TempoMapField } from '../TempoMapField';
import { audioKey } from '@/lib/tempoMap';
import { meterOf } from '@/lib/meter';

const AUDIO = 'song-files/band-1/hudson-line.mp3';
const map = { v: 1 as const, audio: audioKey(AUDIO), source: 'midi' as const, segments: [{ at: 0, bpm: 120 }, { at: 8000, bpm: 92 }] };

beforeEach(() => {
  flags.v2 = true;
  svc.load.mockReset();
  svc.load.mockResolvedValue({ tempoMap: map, firstDownbeatMs: 0, error: null });
  svc.save.mockClear();
});
afterEach(cleanup);

const field = (over: Partial<React.ComponentProps<typeof TempoMapField>> = {}) =>
  render(
    <TempoMapField bandId="band-1" isAdmin songId="song-1" songTitle="Hudson Line" audio={AUDIO} pendingAudio={false} bpm={120} meter={meterOf('4/4')} onBpm={vi.fn()} {...over} />,
  );

describe('Song form › Tempo map (plan part T)', () => {
  it('an admin, live v2, a stored track: the row says what the song has', async () => {
    field();
    await waitFor(() => expect(screen.getByRole('button', { name: /Tempo changes/ })).toHaveTextContent('1 tempo change'));
  });

  it('live v2 off, a member, a new song, or no stored track (a link): no row', () => {
    flags.v2 = false;
    const { unmount } = field();
    expect(screen.queryByRole('button', { name: /Tempo changes/ })).toBeNull();
    unmount();
    flags.v2 = true;
    for (const over of [{ isAdmin: false }, { songId: undefined }, { audio: 'https://example.com/song.mp3' }, { audio: undefined }]) {
      const r = field(over);
      expect(screen.queryByRole('button', { name: /Tempo changes/ })).toBeNull();
      r.unmount();
    }
  });

  it('a new track picked in this edit: save the song first', async () => {
    field({ pendingAudio: true });
    const row = await screen.findByRole('button', { name: /Tempo changes/ });
    expect(row).toHaveTextContent('Save the song with its new track first.');
    expect(row).toBeDisabled();
  });

  it('a map made for the old track: says so', async () => {
    svc.load.mockResolvedValue({ tempoMap: { ...map, audio: audioKey('song-files/band-1/old.mp3') }, firstDownbeatMs: 0, error: null });
    field();
    await waitFor(() => expect(screen.getByRole('button', { name: /Tempo changes/ })).toHaveTextContent('Made for another track'));
  });

  it('opens the review screen; Save writes it on the song and the row follows', async () => {
    svc.load.mockResolvedValue({ tempoMap: null, firstDownbeatMs: null, error: null });
    field();
    await waitFor(() => expect(screen.getByRole('button', { name: /Tempo changes/ })).toHaveTextContent('None'));
    fireEvent.click(screen.getByRole('button', { name: /Tempo changes/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add the first tempo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(svc.save).toHaveBeenCalledWith({ songId: 'song-1', audio: AUDIO, tempoMap: { v: 1, audio: audioKey(AUDIO), source: 'tap', segments: [{ at: 0, bpm: 120 }] }, firstDownbeatMs: 0 }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Tempo changes/ })).toHaveTextContent('One tempo all through'));
  });
});

describe('Song form › Tempo map: bar 1 alone (live-ready songs §6)', () => {
  it('no map but bar 1 set: the row says where bar 1 is', async () => {
    svc.load.mockResolvedValue({ tempoMap: null, firstDownbeatMs: 2500, bar1On: audioKey(AUDIO), error: null });
    field();
    await waitFor(() => expect(screen.getByRole('button', { name: /Tempo changes/ })).toHaveTextContent('Bar 1 at 0:02.500'));
  });
});
