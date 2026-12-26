import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
const flags = vi.hoisted(() => ({ v2: true }));
vi.mock('@/lib/liveV2', () => ({ useLiveV2: () => flags.v2 }));
const svc = vi.hoisted(() => ({
  load: vi.fn(),
  save: vi.fn(async () => ({ error: null as unknown })),
}));
vi.mock('@/lib/services/arrangements', () => ({ loadTrackArrangement: svc.load, saveTrackArrangement: svc.save }));
vi.mock('@/lib/services/songFiles', () => ({
  isStoredSongFile: (v?: string | null) => !!v && v.startsWith('song-files/'),
}));

import { TrackSectionsField } from '../TrackSectionsField';
import { audioKey } from '@/lib/tempoMap';

const AUDIO = 'song-files/band-1/hudson-cut.m4a';
const LYRICS = '[Verse]\nRiver up the line\nLights along the shore\n\n[Chorus]\nHudson, carry me\nHome\n\n[Verse 2]\nMorning on the train\nCoffee in the cold\n\n[Chorus]\nHudson, carry me\nHome';
const cut = { v: 1, audio: audioKey(AUDIO), order: [{ at: 1, label: 'Chorus' }, { at: 3, label: 'Chorus' }] };

beforeEach(() => {
  flags.v2 = true;
  svc.load.mockReset();
  svc.load.mockResolvedValue({ value: null, error: null });
  svc.save.mockClear();
});
afterEach(cleanup);

const field = (over: Partial<React.ComponentProps<typeof TrackSectionsField>> = {}) =>
  render(<TrackSectionsField bandId="band-1" isAdmin songId="song-1" songTitle="Hudson Line" audio={AUDIO} pendingAudio={false} lyrics={LYRICS} chart={null} timeSignature={null} {...over} />);
const row = () => screen.getByRole('button', { name: /Song parts on the recording/ });

// Live-ready songs, part 4 (docs/plans/live-ready-songs.md §6, D4).
describe('Song form › Sections on this track (D4)', () => {
  it('an admin, live v2, a stored track: "As written" until sections are marked', async () => {
    field();
    await waitFor(() => expect(row()).toHaveTextContent('As written'));
  });

  it('sections marked on this track: they are listed', async () => {
    svc.load.mockResolvedValue({ value: cut, error: null });
    field();
    await waitFor(() => expect(row()).toHaveTextContent('Chorus · Chorus'));
  });

  it('marked on another file: says so, as written for this one', async () => {
    svc.load.mockResolvedValue({ value: { ...cut, audio: 'deadbeef' }, error: null });
    field();
    await waitFor(() => expect(row()).toHaveTextContent('Marked on another track'));
  });

  it('live v2 off, a member, a new song, no stored track, or one section only: no row', () => {
    flags.v2 = false;
    const { unmount } = field();
    expect(screen.queryByRole('button', { name: /Song parts on the recording/ })).toBeNull();
    unmount();
    flags.v2 = true;
    for (const over of [{ isAdmin: false }, { songId: undefined }, { audio: 'https://example.com/song.mp3' }, { audio: undefined }, { lyrics: 'Just one line' }]) {
      const r = field(over);
      expect(screen.queryByRole('button', { name: /Song parts on the recording/ })).toBeNull();
      r.unmount();
    }
  });

  it('it can’t be read (215 not on this database yet, offline): no row', async () => {
    svc.load.mockResolvedValue({ value: null, error: { message: 'column songs.track_arrangement does not exist' } });
    field();
    await waitFor(() => expect(svc.load).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole('button', { name: /Song parts on the recording/ })).toBeNull());
  });

  it('a new track picked in this edit: save the song first', async () => {
    field({ pendingAudio: true });
    await waitFor(() => expect(row()).toHaveTextContent('Save the song with its new track first.'));
    expect(row()).toBeDisabled();
  });

  it('marks the sections the track plays and saves them on the song, tied to this file', async () => {
    const onSaved = vi.fn();
    field({ onSaved });
    await waitFor(() => expect(row()).toBeEnabled());
    fireEvent.click(row());
    const sheet = await screen.findByRole('dialog', { name: /Song parts on the recording/ });
    const list = within(sheet).getByRole('list', { name: 'Order' });
    fireEvent.click(within(list).getAllByRole('button', { name: /^Remove Verse/ })[0]);
    fireEvent.click(within(list).getAllByRole('button', { name: /^Remove Verse/ })[0]);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(svc.save).toHaveBeenCalledWith({ songId: 'song-1', audio: AUDIO, value: cut }));
    await waitFor(() => expect(row()).toHaveTextContent('Chorus · Chorus'));
    // The form's Sync lines row reads the song again.
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('"As written" clears it', async () => {
    svc.load.mockResolvedValue({ value: cut, error: null });
    field();
    await waitFor(() => expect(row()).toHaveTextContent('Chorus · Chorus'));
    fireEvent.click(row());
    const sheet = await screen.findByRole('dialog', { name: /Song parts on the recording/ });
    fireEvent.click(within(sheet).getByRole('button', { name: 'As written' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(svc.save).toHaveBeenCalledWith({ songId: 'song-1', audio: AUDIO, value: null }));
    await waitFor(() => expect(row()).toHaveTextContent('As written'));
  });
});
