import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
const detect = vi.hoisted(() => ({ fn: vi.fn(async () => 96 as number | null), why: 'quiet' }));
vi.mock('@/lib/tempoFinder/listen', async (orig) => {
  const real = await orig<typeof import('@/lib/tempoFinder/listen')>();
  const findTempoOf = async () => {
    const bpm = await detect.fn();
    if (!bpm) throw new real.SoundError(detect.why as 'quiet');
    return { bpm };
  };
  const useFoundTempo = (source: File | null) => {
    const [found, setFound] = React.useState<{ bpm: number } | null>(null);
    React.useEffect(() => {
      if (source) findTempoOf().then(setFound, () => {});
    }, [source]);
    return { busy: false, found, why: null };
  };
  return { ...real, findTempoOf, useFoundTempo };
});
vi.mock('@/lib/services/songFiles', () => ({
  isStoredSongFile: (v?: string | null) => !!v && v.startsWith('song-files/'),
  resolveSongFileUrl: async () => null,
}));

import { TempoKeyTools } from '../TempoKeyTools';

beforeEach(() => {
  detect.fn.mockClear();
  detect.fn.mockResolvedValue(96);
});
afterEach(cleanup);

const file = () => {
  const f = new File([new Uint8Array(16)], 'take.m4a', { type: 'audio/mp4' });
  // jsdom's File has no arrayBuffer in some versions.
  Object.defineProperty(f, 'arrayBuffer', { value: async () => new ArrayBuffer(16) });
  return f;
};

const tools = (over: Partial<React.ComponentProps<typeof TempoKeyTools>> = {}) => {
  const onBpm = vi.fn();
  const r = render(<TempoKeyTools bpm="" onBpm={onBpm} audioFile={null} canTranspose={false} moved={0} onTranspose={vi.fn()} {...over} />);
  return { ...r, onBpm };
};

// Live-ready songs, part 4 (docs/plans/live-ready-songs.md §6): a track attached to a song with no BPM proposes one.
describe('Song form › a track attached to a song with no BPM', () => {
  it('the BPM found in the recording is proposed, marked estimated; Use it fills the field', async () => {
    const { onBpm, rerender } = tools();
    rerender(<TempoKeyTools bpm="" onBpm={onBpm} audioFile={file()} canTranspose={false} moved={0} onTranspose={vi.fn()} />);
    expect(await screen.findByText('From the recording: about 96 BPM (estimated).')).toBeTruthy();
    expect(onBpm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Use 96 BPM' }));
    expect(onBpm).toHaveBeenCalledWith('96');
  });

  it('the song has a BPM: nothing is analysed on its own', async () => {
    const { onBpm, rerender } = tools({ bpm: '120' });
    rerender(<TempoKeyTools bpm="120" onBpm={onBpm} audioFile={file()} canTranspose={false} moved={0} onTranspose={vi.fn()} />);
    await new Promise((r) => setTimeout(r, 20));
    expect(detect.fn).not.toHaveBeenCalled();
    expect(screen.queryByText(/From the recording: about/)).toBeNull();
  });

  it('no clear beat: nothing proposed, the field stays empty', async () => {
    detect.fn.mockResolvedValue(null);
    const { onBpm, rerender } = tools();
    rerender(<TempoKeyTools bpm="" onBpm={onBpm} audioFile={file()} canTranspose={false} moved={0} onTranspose={vi.fn()} />);
    await waitFor(() => expect(detect.fn).toHaveBeenCalled());
    expect(screen.queryByText(/From the recording: about/)).toBeNull();
    expect(onBpm).not.toHaveBeenCalled();
  });
});

describe('BPM from the recording, asked for', () => {
  const ask = () => fireEvent.click(screen.getByRole('button', { name: 'BPM from the recording' }));

  it('the song has another BPM: both are shown, nothing changes until I say so', async () => {
    const { onBpm } = tools({ bpm: '120', storedAudio: 'song-files/a.mp3' });
    ask();
    expect(await screen.findByText('The recording is about 96 BPM. The song says 120.')).toBeTruthy();
    expect(onBpm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Use 96 BPM' }));
    expect(onBpm).toHaveBeenCalledWith('96');
  });

  it('it can’t be opened: it says why, never that there is no beat', async () => {
    detect.fn.mockResolvedValue(null);
    detect.why = 'offline';
    tools({ storedAudio: 'song-files/a.mp3' });
    ask();
    expect(await screen.findByText(/You’re offline and this recording isn’t on this device yet/)).toBeTruthy();
    detect.why = 'quiet';
  });
});
