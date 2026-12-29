/**
 * The file of a song, read on the device for its Track page: the sound in full, its waveform, and its click when one
 * side of it is a click. Nothing is uploaded.
 */
import React from 'react';
import { secondsOf, LONG_S } from '@/lib/audioLength';
import { waveformPeaks } from '@/lib/audioDecode';
import { clickBeats } from '@/lib/tempoSources';
import { soundBytes } from '@/lib/tempoFinder/listen';

/** Peaks a second: enough for the widest zoom. */
export const PEAKS_PER_S = 40;

export interface TrackClick {
  side: 'left' | 'right';
  /** ms into the file. */
  at: number[];
  levels: number[];
}
export interface TrackSound {
  ms: number;
  stereo: boolean;
  buffer: AudioBuffer;
  /** The music's; without the click's side. */
  peaks: Float32Array;
  click: TrackClick | null;
  /** No file: silence, as long as the song's bars. */
  silent?: boolean;
}

/** One side that is mostly silence, with short, even hits. */
function clickIn(x: Float32Array, rate: number, side: TrackClick['side']): TrackClick | null {
  let peak = 0;
  for (let i = 0; i < x.length; i += 7) peak = Math.max(peak, Math.abs(x[i]));
  if (peak < 0.05) return null;
  const size = 441;
  const frames = Math.floor(x.length / size);
  let quiet = 0;
  for (let f = 0; f < frames; f++) {
    let loudest = 0;
    for (let i = f * size; i < (f + 1) * size; i += 3) loudest = Math.max(loudest, Math.abs(x[i]));
    if (loudest < peak * 0.05) quiet++;
  }
  if (quiet < frames * 0.6) return null;
  const beats = clickBeats(x, rate);
  if (beats.length < 12) return null;
  const gaps = beats.slice(1).map((b, i) => b.at - beats[i].at);
  const usual = [...gaps].sort((a, b) => a - b)[gaps.length >> 1];
  if (gaps.filter((g) => Math.abs(g - usual) < usual * 0.12).length < gaps.length * 0.85) return null;
  return { side, at: beats.map((b) => b.at), levels: beats.map((b) => b.level) };
}

/** Decodes a file whole, in stereo. Null: this device can't, or it is longer than a song (15 minutes). */
export async function decodeTrack(bytes: ArrayBuffer): Promise<TrackSound | null> {
  if (typeof OfflineAudioContext === 'undefined') return null;
  const seconds = await secondsOf(bytes).catch(() => null);
  if (seconds != null && seconds > LONG_S) return null;
  const buffer = await new OfflineAudioContext(2, 44100, 44100).decodeAudioData(bytes);
  if (buffer.duration > LONG_S) return null;
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const click = right && (clickIn(right, buffer.sampleRate, 'right') ?? clickIn(left, buffer.sampleRate, 'left'));
  const music = click?.side === 'left' ? right! : left;
  return { buffer, ms: buffer.duration * 1000, stereo: !!right, click, peaks: waveformPeaks(music, Math.ceil(buffer.duration * PEAKS_PER_S)) };
}

/** A song with no file: silence to count its bars over. */
export function silentSound(ms: number): TrackSound {
  const rate = 8000;
  const buffer = new AudioBuffer({ length: Math.max(1, Math.ceil((ms / 1000) * rate)), numberOfChannels: 1, sampleRate: rate });
  return { buffer, ms: buffer.duration * 1000, stereo: false, click: null, peaks: new Float32Array(0), silent: true };
}

/** The side the music is on, where the other is a click; undefined: both. */
export const musicSide = (s: Pick<TrackSound, 'click'>): number | undefined => (s.click ? (s.click.side === 'left' ? 1 : 0) : undefined);

const monos = new WeakMap<AudioBuffer, Float32Array>();
/** The music, both sides in one, without its click. */
export function monoOf(s: Pick<TrackSound, 'buffer' | 'click'>): Float32Array {
  const side = musicSide(s);
  if (side != null || s.buffer.numberOfChannels < 2) return s.buffer.getChannelData(side ?? 0);
  const was = monos.get(s.buffer);
  if (was) return was;
  const [a, b] = [s.buffer.getChannelData(0), s.buffer.getChannelData(1)];
  const both = new Float32Array(a.length);
  for (let i = 0; i < both.length; i++) both[i] = (a[i] + b[i]) / 2;
  monos.set(s.buffer, both);
  return both;
}

/** One file at a time in memory: a song in full is tens of MB. */
let kept: { key: string; sound: Promise<TrackSound | null> } | null = null;

/** Lets go of the file kept in memory; whoever still shows it keeps its own. */
export const forgetTrack = () => {
  kept = null;
};

/** `key`: which file; `source`: the picked file, or its stored address. */
export function readTrack(key: string, source: File | string): Promise<TrackSound | null> {
  if (kept?.key === key) return kept.sound;
  const mine = { key, sound: soundBytes(source).then(decodeTrack).catch(() => null) };
  kept = mine;
  // Not read (no signal, say): asked again the next time.
  void mine.sound.then((s) => {
    if (!s && kept === mine) kept = null;
  });
  return mine.sound;
}

/** undefined: still reading. null: nothing to read, or this device can't. */
export function useTrackSound(file: { id: string; source: File | string } | null, on = true): TrackSound | null | undefined {
  const [got, setGot] = React.useState<{ key: string; sound: TrackSound | null } | null>(null);
  const key = on ? (file?.id ?? null) : null;
  const source = file?.source;
  React.useEffect(() => {
    if (!key || !source) return;
    let live = true;
    void readTrack(key, source).then((sound) => live && setGot({ key, sound }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key says which file
  }, [key]);
  if (!key) return null;
  return got?.key === key ? got.sound : undefined;
}
