/**
 * A song's recording, listened to on the device: its bytes (the file just picked, the copy saved here, or
 * the band's), decoded once at a low rate, and its tempo found without stopping the screen. Nothing is
 * uploaded and the file is never changed. When it can't, it says why.
 */
import type { TranslateVars } from '@/lib/i18n';
import { useEffect, useRef, useState } from 'react';
import type { MonoSound } from '../audioDecode';
import { decodeWithin } from '../audioLength';
import { savedAudioUrl } from '../regiaAudio';
import { tempoLines } from '../songClock';
import { isStoredSongFile, resolveSongFileUrl } from '../services/songFiles';
import { playableSound } from '../oggOpus';
import { finding, type FoundTempo, type Known } from './find';
import { LISTEN_RATE } from './hear';

/**
 * link: only a link (YouTube, Spotify…), the app can't hear it. offline: not on this device, and no internet.
 * gone: the file didn't come. unreadable: this device can't play that kind of file. quiet: no steady beat in it.
 * long: over 15 minutes, too much to decode on a phone.
 */
export type NotHeard = 'link' | 'offline' | 'gone' | 'unreadable' | 'quiet' | 'long';

export class SoundError extends Error {
  /** `startOnly`: too long to open by itself, but its start can be asked for. */
  constructor(readonly why: NotHeard, readonly startOnly = false) {
    super(why);
  }
}

const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;

/** The file's bytes. Throws a SoundError. */
export async function soundBytes(source: File | string): Promise<ArrayBuffer> {
  if (typeof source !== 'string') {
    try {
      return await source.arrayBuffer();
    } catch {
      throw new SoundError('gone');
    }
  }
  if (!isStoredSongFile(source)) throw new SoundError('link');
  const here = await savedBytes(source);
  if (here) return here;
  if (!online()) throw new SoundError('offline');
  const theirs = await linkBytes(source).catch((e: SoundError) => e);
  if (!(theirs instanceof SoundError)) return theirs;
  const some = await savedBytes(source, true);
  if (some) return some;
  throw theirs;
}

/** The copy on this device; a cut one only when the link failed. */
async function savedBytes(ref: string, linkFailed = false): Promise<ArrayBuffer | null> {
  const saved = await savedAudioUrl(ref, linkFailed).catch(() => null);
  if (!saved) return null;
  try {
    const res = await fetch(saved);
    return res.ok ? await res.arrayBuffer() : null;
  } catch {
    // Not readable here: the band's, then.
    return null;
  } finally {
    if (saved.startsWith('blob:')) URL.revokeObjectURL(saved);
  }
}

async function linkBytes(ref: string): Promise<ArrayBuffer> {
  const url = await resolveSongFileUrl(ref).catch(() => null);
  if (!url) throw new SoundError(online() ? 'gone' : 'offline');
  try {
    const res = await fetch(url);
    if (!res.ok) throw new SoundError('gone');
    return await res.arrayBuffer();
  } catch (e) {
    if (e instanceof SoundError) throw e;
    throw new SoundError(online() ? 'gone' : 'offline');
  }
}

/** An address to play it from: the copy on this device first, so it plays with no internet too; a cut one if there is no link. */
export async function playableUrl(source: File | string): Promise<string | null> {
  if (typeof source !== 'string') return playableSound(URL.createObjectURL(source), source.name);
  const url = await storedUrl(source);
  return url ? playableSound(url, source) : null;
}

async function storedUrl(source: string): Promise<string | null> {
  return (
    (await savedAudioUrl(source).catch(() => null)) ??
    (await resolveSongFileUrl(source).catch(() => null)) ??
    (await savedAudioUrl(source, true).catch(() => null))
  );
}

/** Decoded once for all: played with the click, drawn, and listened to. */
export const SOUND_RATE = 2 * LISTEN_RATE;

/** Of a long recording, its first minutes (`startOnly`); with `whole`, asked for by nobody yet, nothing. */
export async function openSound(source: File | string, { whole = false } = {}): Promise<MonoSound> {
  const { sound, long, startOnly } = await decodeWithin(await soundBytes(source), SOUND_RATE, { whole });
  if (!sound) throw long && (whole || !startOnly) ? new SoundError('long', startOnly) : new SoundError('unreadable');
  return startOnly ? { ...sound, startOnly } : sound;
}

/** Down to the rate the beats are looked for at. */
export function forListening({ samples, sampleRate }: Pick<MonoSound, 'samples' | 'sampleRate'>): { samples: Float32Array; rate: number } {
  const by = Math.max(1, Math.floor(sampleRate / LISTEN_RATE));
  if (by === 1) return { samples: samples.slice(), rate: sampleRate };
  const out = new Float32Array(Math.floor(samples.length / by));
  for (let i = 0; i < out.length; i++) {
    let v = 0;
    for (let k = 0; k < by; k++) v += samples[i * by + k];
    out[i] = v / by;
  }
  return { samples: out, rate: sampleRate / by };
}

export interface FindOpts {
  known?: Known;
  onPart?: (part: number) => void;
  signal?: AbortSignal;
}

const stopped = () => new DOMException('Stopped', 'AbortError');

/** Called by the tempo it starts with, as the list under it says: the number the song gets and its first line are one. */
function named(found: FoundTempo | null): FoundTempo | null {
  const first = found && tempoLines(found.segments, found.bar1.ms)[0]?.bpm;
  if (!found || !first || first === Math.round(found.bpm)) return found;
  return { ...found, bpm: first, heard: found.bpm, others: found.others.map((x) => (x * first) / found.bpm) };
}

/** In a worker; where there is none, in short steps with the screen free in between. Null: no steady beat. */
export async function findIn(sound: Pick<MonoSound, 'samples' | 'sampleRate'>, { known = {}, onPart, signal }: FindOpts = {}): Promise<FoundTempo | null> {
  const { samples, rate } = forListening(sound);
  if (signal?.aborted) throw stopped();
  if (typeof Worker !== 'undefined') {
    try {
      return named(await inWorker(samples, rate, known, onPart, signal));
    } catch (e) {
      if (signal?.aborted) throw e;
      // No worker on this device: here, a little at a time.
    }
  }
  const steps = finding(forListening(sound).samples, rate, known);
  let step = steps.next();
  while (!step.done) {
    onPart?.(step.value);
    await new Promise((r) => setTimeout(r, 0));
    if (signal?.aborted) throw stopped();
    step = steps.next();
  }
  return named(step.value);
}

function inWorker(samples: Float32Array, rate: number, known: Known, onPart: FindOpts['onPart'], signal: AbortSignal | undefined): Promise<FoundTempo | null> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    const end = (then: () => void) => {
      worker.terminate();
      signal?.removeEventListener('abort', abort);
      then();
    };
    const abort = () => end(() => reject(stopped()));
    signal?.addEventListener('abort', abort);
    worker.onerror = () => end(() => reject(new Error('worker')));
    worker.onmessageerror = worker.onerror as () => void;
    worker.onmessage = ({ data }: MessageEvent<{ part?: number; found?: FoundTempo | null }>) => {
      if (data.found !== undefined) end(() => resolve(data.found as FoundTempo | null));
      else if (data.part) onPart?.(data.part);
    };
    // Given away, not copied: it isn't needed here any more.
    worker.postMessage({ samples, rate, known }, [samples.buffer]);
  });
}

/** From the recording to its tempo, in one go. Throws a SoundError that says why not. */
export async function findTempoOf(source: File | string, opts: FindOpts = {}): Promise<FoundTempo> {
  const found = await findIn(await openSound(source), opts);
  if (!found) throw new SoundError('quiet');
  return found;
}

/** What to tell the musician, and what they can do instead. */
export const notHeardText = (why: NotHeard, t: (key: string, vars?: TranslateVars) => string): string =>
  ({
    link: t('The app can’t listen to a link. Tap the tempo, or add the recording as a file.'),
    offline: t('You’re offline and this recording isn’t on this device yet. Tap the tempo, or try again with a connection.'),
    gone: t('The recording didn’t open. Try again.'),
    unreadable: t('This device can’t read this kind of file. Tap the tempo, or add the recording as MP3 or M4A.'),
    long: t('This recording is longer than 15 minutes, too long for the app to listen to. Tap the tempo along with it.'),
    quiet: t('No steady beat in this recording. Tap the tempo along with it.'),
  })[why];

export const whyNot = (e: unknown): NotHeard => (e instanceof SoundError ? e.why : 'gone');

/**
 * The tempo of a recording picked for a song that has none, looked for on its own as soon as it is there.
 * `source` null: nothing to look for.
 */
export function useFoundTempo(source: File | string | null, known?: Known): { busy: boolean; found: FoundTempo | null; why: NotHeard | null } {
  const [state, setState] = useState<{ busy: boolean; found: FoundTempo | null; why: NotHeard | null }>({ busy: false, found: null, why: null });
  const knownRef = useRef(known);
  knownRef.current = known;
  useEffect(() => {
    setState({ busy: !!source, found: null, why: null });
    if (!source) return;
    const stop = new AbortController();
    findTempoOf(source, { known: knownRef.current, signal: stop.signal })
      .then((found) => !stop.signal.aborted && setState({ busy: false, found, why: null }))
      .catch((e: unknown) => !stop.signal.aborted && setState({ busy: false, found: null, why: whyNot(e) }));
    return () => stop.abort();
  }, [source]);
  return state;
}
