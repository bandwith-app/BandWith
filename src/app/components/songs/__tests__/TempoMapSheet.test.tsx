import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

// jsdom has no Web Audio: the click stem "decodes" to clicks made here (22.05 kHz); the track to nothing.
const stem = vi.hoisted(() => ({ times: [] as number[], accent: [] as number[], track: null as Float32Array | null }));
vi.mock('@/lib/audioDecode', async (orig) => {
  const actual = await orig<typeof import('@/lib/audioDecode')>();
  return {
    ...actual,
    decodeMono: vi.fn(async (_data: ArrayBuffer, rate: number) => {
      // The song's track (8 kHz for the waveform): made here when a test sets it.
      if (rate === 8000) return stem.track ? { samples: stem.track, sampleRate: 8000, buffer: {} as AudioBuffer } : null;
      if (rate !== 22050) return null;
      if (!stem.times.length) return { samples: new Float32Array(2000), sampleRate: 22050, buffer: {} as AudioBuffer };
      const sr = 22050;
      const out = new Float32Array(Math.ceil(((stem.times[stem.times.length - 1] + 500) * sr) / 1000));
      stem.times.forEach((t, k) => {
        const at = Math.round((t * sr) / 1000);
        const amp = stem.accent.includes(k) ? 0.9 : 0.45;
        for (let j = 0; j < 200; j++) out[at + j] = amp * Math.sin(j / 2) * Math.exp(-j / 60);
      });
      return { samples: out, sampleRate: sr, buffer: {} as AudioBuffer };
    }),
  };
});

import { TempoMapSheet, clockMs } from '../TempoMapSheet';
import { audioKey } from '@/lib/tempoMap';
import { meterOf } from '@/lib/meter';

afterEach(cleanup);
beforeEach(() => {
  stem.track = null;
});

const AUDIO = 'song-files/band-1/hudson-line.mp3';
const saved = { v: 1, audio: audioKey(AUDIO), source: 'click', segments: [{ at: 1000, bpm: 120 }, { at: 17000, bpm: 92 }] };

const sheet = (over: Partial<React.ComponentProps<typeof TempoMapSheet>> = {}) => {
  const onSave = vi.fn(async () => null as unknown);
  const onClose = vi.fn();
  const onBpm = vi.fn();
  render(
    <TempoMapSheet
      songTitle="Hudson Line"
      audio={AUDIO}
      loadTrack={async () => null}
      songBpm={120}
      meter={meterOf('4/4')}
      stored={{ tempoMap: saved, firstDownbeatMs: 1000 }}
      onClose={onClose}
      onSave={onSave}
      onBpm={onBpm}
      {...over}
    />,
  );
  return { onSave, onClose, onBpm };
};
const changes = () => within(screen.getByRole('region', { name: 'Tempo changes' })).queryAllByRole('listitem');

// A MIDI file: 4 bars at 120, then 92.
const midiFile = () => {
  const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const tempo = (bpm: number) => {
    const us = Math.round(60_000_000 / bpm);
    return [0xff, 0x51, 0x03, (us >> 16) & 255, (us >> 8) & 255, us & 255];
  };
  // delta 7680 ticks (16 beats at 480 PPQ) as a variable-length number: 0xbc 0x00.
  const body = [0, ...tempo(120), 0xbc, 0x00, ...tempo(92), 0, 0xff, 0x2f, 0];
  const bytes = new Uint8Array([0x4d, 0x54, 0x68, 0x64, ...u32(6), 0, 0, 0, 1, 0x01, 0xe0, 0x4d, 0x54, 0x72, 0x6b, ...u32(body.length), ...body]);
  return new File([bytes], 'hudson-line-tempo.mid', { type: 'audio/midi' });
};

describe('Tempo map review screen (plan T4)', () => {
  it('opens on the saved map: bar 1 and each tempo change', () => {
    sheet();
    expect(screen.getByText(clockMs(1000))).toBeTruthy();
    expect(changes()).toHaveLength(2);
    expect(screen.getAllByRole('spinbutton', { name: 'BPM' }).map((i) => (i as HTMLInputElement).value)).toEqual(['120', '92']);
  });

  it('bar 1 a little later, then Save: the map for this track and where bar 1 is', async () => {
    const { onSave, onClose } = sheet();
    fireEvent.click(screen.getByRole('button', { name: 'Later by 10 ms' }));
    fireEvent.click(screen.getByRole('button', { name: 'Later by 100 ms' }));
    expect(screen.getByText(clockMs(1110))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ v: 1, audio: audioKey(AUDIO), source: 'click', segments: saved.segments }, 1110));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('a change fixed by hand: the BPM and where it starts', async () => {
    const { onSave } = sheet();
    fireEvent.change(screen.getAllByRole('spinbutton', { name: 'BPM' })[1], { target: { value: '90' } });
    fireEvent.change(screen.getAllByRole('spinbutton', { name: 'From (seconds)' })[1], { target: { value: '16.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect((onSave.mock.calls[0] as unknown as [{ segments: unknown }])[0].segments).toEqual([{ at: 1000, bpm: 120 }, { at: 16500, bpm: 90 }]);
  });

  it('a change out of order, or a BPM out of range: no Save, and it says why', () => {
    sheet();
    fireEvent.change(screen.getAllByRole('spinbutton', { name: 'BPM' })[1], { target: { value: '900' } });
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.getByText('Each change comes after the one before, between 20 and 400 BPM.')).toBeTruthy();
  });

  it('a change taken out, one added after the last', () => {
    sheet();
    fireEvent.click(screen.getByRole('button', { name: `Remove the change at ${clockMs(17000)}` }));
    expect(changes()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Add a tempo change' }));
    expect(screen.getAllByRole('spinbutton', { name: 'From (seconds)' }).map((i) => (i as HTMLInputElement).value)).toEqual(['1', '9']);
  });

  it('from a MIDI file: its tempo changes, saved as a MIDI map', async () => {
    const { onSave } = sheet({ stored: { tempoMap: null, firstDownbeatMs: null } });
    expect(changes()).toHaveLength(0);
    fireEvent.change(screen.getByLabelText('MIDI file'), { target: { files: [midiFile()] } });
    await waitFor(() => expect(changes()).toHaveLength(2));
    expect(screen.getByText('Read from the MIDI file. Listen to check it.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const [map] = onSave.mock.calls[0] as unknown as [{ source: string; segments: { at: number; bpm: number }[] }];
    expect(map.source).toBe('midi');
    expect(map.segments.map((s) => [s.at, Math.round(s.bpm)])).toEqual([
      [0, 120],
      [8000, 92],
    ]);
  });

  it('not a MIDI file: it says so, nothing changes', async () => {
    sheet();
    fireEvent.change(screen.getByLabelText('MIDI file'), { target: { files: [new File([new Uint8Array([1, 2, 3])], 'notes.txt')] } });
    await waitFor(() => expect(screen.getByText('That is not a MIDI file we can read. Export it as a standard MIDI file.')).toBeTruthy());
    expect(changes()).toHaveLength(2);
  });

  it('a map saved for another track: says so and starts empty; no Remove', () => {
    sheet({ stored: { tempoMap: { ...saved, audio: audioKey('song-files/band-1/old-mix.mp3') }, firstDownbeatMs: 0 } });
    expect(screen.getByText('The saved map was made for another track. Make it again for this one.')).toBeTruthy();
    expect(changes()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Remove the tempo changes' })).toBeNull();
  });

  it('Remove the tempo map: none saved, bar 1 kept', async () => {
    const { onSave } = sheet();
    const remove = screen.getByRole('button', { name: 'Remove the tempo changes' });
    // The window is as light or dark as the app: nothing in it is white by itself (it was a black window in a light editor).
    const dialog = remove.closest('[role="dialog"]')!;
    expect(dialog.className).toContain('bg-background');
    expect(dialog.outerHTML).not.toMatch(/text-white|bg-white|border-white|#fff|\bdark\b/);
    fireEvent.click(remove);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(null, 1000));
  });

  it('a save that fails says so and stays open', async () => {
    const { onClose } = sheet({ onSave: vi.fn(async () => new Error('denied')) });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByText(/Couldn’t save the tempo changes|denied/)).toBeTruthy());
    expect(onClose).not.toHaveBeenCalled();
  });

  it('the track can\'t be loaded here: still made and saved', async () => {
    sheet();
    await waitFor(() => expect(screen.getByText('The track can’t be loaded here; the map can still be made and saved.')).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Listen with the click' })).toBeDisabled();
  });

  it('from a click stem: bar 1 on the accented click, a change where the clicks slow down; the empty BPM field gets the first tempo', async () => {
    // Two count-in clicks, then 8 beats at 120 (accent on each 1), then 92.
    const steady = Array.from({ length: 10 }, (_, i) => 1000 + i * 500);
    const slow = Array.from({ length: 8 }, (_, i) => 6000 + i * (60000 / 92));
    stem.times = [...steady, ...slow];
    stem.accent = [2, 6];
    const { onSave, onBpm } = sheet({ stored: { tempoMap: null, firstDownbeatMs: null }, songBpm: null });
    fireEvent.change(screen.getByLabelText('Click track file'), { target: { files: [new File([new Uint8Array(8)], 'click.wav', { type: 'audio/wav' })] } });
    await waitFor(() => expect(changes()).toHaveLength(2));
    expect(screen.getByText(clockMs(2000))).toBeTruthy();
    expect(onBpm).toHaveBeenCalledWith(120);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const [map, downbeat] = onSave.mock.calls[0] as unknown as [{ source: string; segments: { at: number; bpm: number }[] }, number];
    expect(map.source).toBe('click');
    expect(map.segments.map((s) => [Math.round(s.at / 10) * 10, Math.round(s.bpm)])).toEqual([
      [1000, 120],
      [6000, 92],
    ]);
    expect(Math.abs(downbeat - 2000)).toBeLessThanOrEqual(2);
    stem.times = [];
    stem.accent = [];
  });

  it('a file with no clicks in it: it says so, nothing changes', async () => {
    sheet();
    fireEvent.change(screen.getByLabelText('Click track file'), { target: { files: [new File([new Uint8Array(8)], 'mix.mp3')] } });
    await waitFor(() => expect(screen.getByText('No clicks found in that file. Pick the click track on its own.')).toBeTruthy());
    expect(changes()).toHaveLength(2);
  });
});

// Live-ready songs, part 4 (docs/plans/live-ready-songs.md §6): bar 1 found in the track, confirmed by ear.
/** 8 kHz: sticks at `hits` s, then the band from `entry` s (sustained, an accent every half second). */
function countInTrack(hits: number[], entry: number, length = 10) {
  const sr = 8000;
  const out = new Float32Array(length * sr);
  let seed = 3;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (const h of hits) for (let i = 0; i < 0.03 * sr; i++) out[Math.round(h * sr) + i] += 0.8 * noise() * (1 - i / (0.03 * sr));
  for (let i = Math.round(entry * sr); i < out.length; i++) {
    const t = i / sr;
    const since = (t - entry) % 0.5;
    out[i] += 0.25 * Math.sin(2 * Math.PI * 220 * t) + 0.15 * Math.sin(2 * Math.PI * 330 * t) + (since < 0.04 ? 0.5 * (1 - since / 0.04) * noise() : 0);
  }
  return out;
}

describe('Tempo map › bar 1 from the track (live-ready songs §6)', () => {
  const noBar1 = { tempoMap: null, firstDownbeatMs: null };

  it('bar 1 not set: the count-in found in the track is proposed; Use it moves bar 1 there; Save stores it with no map', async () => {
    stem.track = countInTrack([0.5, 1, 1.5, 2], 2.5);
    const { onSave } = sheet({ stored: noBar1, loadTrack: async () => new ArrayBuffer(8) });
    const found = await screen.findByText(/Count-in found: 4 hits\./);
    expect(found.textContent).toContain('where the band comes in');
    fireEvent.click(screen.getByRole('button', { name: 'Use it' }));
    expect(screen.getByText(/Listen with the click to check it/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Listen with the click' })).not.toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const [map, ms] = onSave.mock.calls[0] as unknown as [unknown, number];
    expect(map).toBeNull();
    expect(Math.abs(ms - 2500)).toBeLessThan(30);
  });

  it('the band from the first sound: proposed as where it starts', async () => {
    stem.track = countInTrack([], 1.2);
    sheet({ stored: noBar1, loadTrack: async () => new ArrayBuffer(8) });
    expect(await screen.findByText(/The band starts at 0:01\.2/)).toBeTruthy();
  });

  it('bar 1 already set: nothing proposed', async () => {
    stem.track = countInTrack([0.5, 1, 1.5, 2], 2.5);
    sheet({ stored: { tempoMap: null, firstDownbeatMs: 2500 }, loadTrack: async () => new ArrayBuffer(8) });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Listen with the click' })).not.toBeDisabled());
    expect(screen.queryByRole('button', { name: 'Use it' })).toBeNull();
  });

  it('bar 1 at the very start of the file can be confirmed: Save with no map stores 0', async () => {
    const { onSave } = sheet({ stored: noBar1 });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(null, 0));
  });

  it('removing the map never sets a bar 1 that wasn’t', async () => {
    const { onSave } = sheet({ stored: { tempoMap: saved, firstDownbeatMs: null } });
    fireEvent.click(screen.getByRole('button', { name: 'Remove the tempo changes' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(null, null));
  });
});

it('what can be pressed has an edge: the two ways in, the listening, the next change', () => {
  sheet();
  for (const name of ['From a click track', 'From a MIDI file', 'Listen with the click', 'Add a tempo change']) expect(screen.getByRole('button', { name }).className, name).toContain('border-');
});
