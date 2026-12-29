/**
 * How a backing track sounds: in the key the song is played in and, for the person who runs it, the track on the left and
 * a click on the right. Made on the device from the file as it is; the file is never changed. Everyone else hears it as it is.
 * The other key is keyChange's: the click never goes through it.
 */
import { deviceAccount, onDeviceAccountLeaves, sameAccount } from '@/lib/deviceAccount';
import { KeyChangeError, pitched, type KeyChangeOptions } from '@/lib/keyChange';
import { release } from '@/lib/keyChange/release';
import { msOfTicks } from '@/lib/syncLines';
import type { Meter } from '@/lib/meter';
import { clockOf, ticksPerBeat, type TrackPlan } from './plan';
import { CLICK } from './countRight';
import { LONGEST_MS } from './longest';
import { clicksIn, mustBeMade, signOf, type Playing } from './playing';
import { secondsOf } from '@/lib/audioLength';
import { decodeTrack, forgetTrack, musicSide, type TrackSound } from './sound';
import { keepFile, keptFile } from './store';

export { pitched };

/** The click of the whole file, on its bars. `part`: only those samples of it. */
export function clickTrack(p: Pick<TrackPlan, 'bpm' | 'bar1' | 'segments'>, m: Meter, ms: number, rate: number, part?: { from: number; length: number }): Float32Array {
  const whole = Math.ceil((ms / 1000) * rate);
  const first = part?.from ?? 0;
  const y = new Float32Array(part?.length ?? whole);
  const end = Math.min(whole, first + y.length);
  const clock = clockOf(p, m);
  const perBeat = ticksPerBeat(m);
  const long = Math.round(rate * 0.035);
  for (let k = 0; k < 6000; k++) {
    const at = msOfTicks(k * perBeat, clock);
    if (!(at < ms)) break;
    const { hz, level } = (k * perBeat) % m.num === 0 ? CLICK.one : CLICK.other;
    const from = Math.round((at / 1000) * rate);
    for (let i = Math.max(0, first - from); i < long && from + i < end; i++) y[from + i - first] = Math.sin((2 * Math.PI * hz * i) / rate) * Math.exp((-i / rate) * 130) * level;
  }
  return y;
}

/** Why a file couldn't be made: said in plain words where Play is. */
export type MixFailure = 'unsupported' | 'failed' | 'long';
export { LONGEST_MS };

/**
 * One in memory: a song in full is tens of MB, the others are kept on the device (store.ts). A job may be wanted by
 * several (Play, the setlist's next ones, the Regia): it is stopped only when every one of them has given up.
 */
interface Job {
  blob: Promise<Blob | null>;
  stop: AbortController;
  /** Those who may still give up, and have not. */
  waiting: number;
  /** Somebody asked with no way to give up. */
  kept: boolean;
  made?: boolean;
}
const made = new Map<string, Job>();
const failures = new Map<string, MixFailure>();
export const whyNot = (ref: string, how: Playing): MixFailure | null => failures.get(signOf(ref, how)) ?? null;

/** The one in memory is this, and it is made. */
export const inMemory = (ref: string, how: Playing): boolean => made.get(signOf(ref, how))?.made === true;

/** A song in full takes hundreds of MB while it is made: two at once (the setlist's next one and a Play) is one too many. */
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const mine = turn.then(job);
  turn = mine.catch(() => {});
  return mine;
}

function start(sign: string, bytes: () => Promise<ArrayBuffer>, how: Playing): Job {
  failures.delete(sign);
  const account = deviceAccount();
  const stop = new AbortController();
  const { signal } = stop;
  const blob: Promise<Blob | null> = (async () => {
    const kept = mustBeMade(how) ? await keptFile(sign) : null;
    if (kept) return kept;
    const read = await bytes();
    return inTurn(async () => {
      // Given up on while it waited its turn.
      if (signal.aborted) return null;
      const long = () => {
        failures.set(sign, 'long');
        return null;
      };
      // Said before the file takes its memory.
      if (how.shift && ((await secondsOf(read).catch(() => null)) ?? 0) > LONGEST_MS / 1000) return long();
      // The one the Track page read is of no use here.
      forgetTrack();
      const sound = await decodeTrack(read);
      if (!sound) throw new KeyChangeError('unsupported', 'the file can’t be read here');
      if (how.shift && sound.ms > LONGEST_MS) return long();
      const blob = await mixOf(sound, how, { signal });
      if (mustBeMade(how)) await keepFile(sign, blob, account);
      return blob;
    });
  })().catch((e) => {
    // Given up on: nothing went wrong.
    if (!signal.aborted) failures.set(sign, e instanceof KeyChangeError ? e.reason : 'failed');
    return null;
  });
  return { blob, stop, waiting: 0, kept: false };
}

/** The file as it has to sound; null: it couldn't be made (whyNot), or `signal` gave up on it. `bytes`: how to read it. */
export function mixed(ref: string, bytes: () => Promise<ArrayBuffer>, how: Playing, signal?: AbortSignal): Promise<Blob | null> {
  if (signal?.aborted) return Promise.resolve(null);
  const sign = signOf(ref, how);
  let job = made.get(sign);
  // One given up on is never handed to somebody new.
  if (!job || job.stop.signal.aborted) {
    job = start(sign, bytes, how);
    made.delete(sign);
    made.set(sign, job);
    while (made.size > 1) made.delete(made.keys().next().value!);
    const its = job;
    // Not made (no signal, say): tried again the next time.
    void its.blob.then((b) => {
      if (b) its.made = true;
      else if (made.get(sign) === its) made.delete(sign);
    });
  }
  const its = job;
  if (!signal) {
    its.kept = true;
    return its.blob;
  }
  its.waiting++;
  const leave = () => {
    if (!--its.waiting && !its.kept) its.stop.abort();
  };
  signal.addEventListener('abort', leave, { once: true });
  return its.blob.then((b) => {
    signal.removeEventListener('abort', leave);
    return signal.aborted ? null : b;
  });
}

/** The address the mini player has. */
let shown: { sign: string; url: string } | null = null;
export async function mixedUrl(ref: string, bytes: () => Promise<ArrayBuffer>, how: Playing, signal?: AbortSignal): Promise<string | null> {
  const sign = signOf(ref, how);
  if (shown?.sign === sign) return shown.url;
  const stillHere = sameAccount();
  const blob = await mixed(ref, bytes, how, signal);
  if (!blob || !stillHere()) return null;
  if (shown) URL.revokeObjectURL(shown.url);
  shown = { sign, url: URL.createObjectURL(blob) };
  return shown.url;
}
// With its account: the next one starts with none in memory either.
onDeviceAccountLeaves(() => {
  made.clear();
  failures.clear();
  if (shown) URL.revokeObjectURL(shown.url);
  shown = null;
});

/**
 * The WAV is written as the music comes, a part at a time: a song in full is never held twice, neither the new key's
 * samples nor the file (on a phone that is what gets the app closed).
 */
export async function mixOf(sound: TrackSound, how: Playing, change?: KeyChangeOptions): Promise<Blob> {
  const b = sound.buffer;
  const rate = b.sampleRate;
  const level = how.plan?.track ?? 1;
  // A file with its own click keeps it, count and all, at its own pitch: only the music changes key. As it is, on its
  // side; "Click on the right" puts it there, never the app's click over the count.
  const its = sound.click ? b.getChannelData(sound.click.side === 'left' ? 0 : 1) : null;
  const wav = wavParts(b.length, rate);
  /** `music`: the samples from `from` on, in the key played. */
  const write = (music: Float32Array[], from: number) => {
    for (let o = 0; o < music[0].length; o += PART) {
      const [a, z] = music.map((c) => c.subarray(o, o + PART));
      const at = from + o;
      const theirs = its?.subarray(at, at + a.length);
      if (theirs) {
        if (how.split) wav.add(a, theirs, level, how.plan?.click ?? 1);
        else if (sound.click!.side === 'left') wav.add(theirs, a, 1, level);
        else wav.add(a, theirs, level, 1);
      } else if (!how.split) wav.add(a, z ?? a, level, level);
      else {
        const left = z ? a.map((v, i) => (v + z[i]) / 2) : a;
        const right = clicksIn(how) ? clickTrack(how.plan!, how.meter, sound.ms, rate, { from: at, length: a.length }) : new Float32Array(a.length);
        wav.add(left, right, level, how.plan?.click ?? 1);
        // Made here for this part only (with one channel, `left` is the recording's own).
        release(right, ...(z ? [left] : []));
      }
    }
  };
  // The new key comes in pieces; no change gives the recording's own samples, whole.
  const whole = await pitched(b, how.shift, musicSide(sound), { ...change, onPiece: write });
  if (whole.length) write(whole, 0);
  return wav.blob();
}

/** Samples written at a time, about 1.5 s: under 300 KB of the file. */
const PART = 65_536;

/** Two channels, 16 bit, handed to the browser part by part: it keeps them off this page's memory. */
function wavParts(n: number, rate: number) {
  const view = new DataView(new ArrayBuffer(44));
  const word = (at: number, text: string) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  word(0, 'RIFF');
  view.setUint32(4, 36 + n * 4, true);
  word(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  word(36, 'data');
  view.setUint32(40, n * 4, true);
  const parts: Blob[] = [new Blob([view.buffer])];
  const clip = (v: number) => Math.max(-1, Math.min(1, v)) * 32767;
  return {
    add(a: Float32Array, b: Float32Array, la: number, lb: number) {
      const out = new Int16Array(a.length * 2);
      for (let i = 0; i < a.length; i++) {
        out[i * 2] = clip(a[i] * la);
        out[i * 2 + 1] = clip((b[i] ?? 0) * lb);
      }
      parts.push(new Blob([out]));
      release(out);
    },
    blob: () => new Blob(parts, { type: 'audio/wav' }),
  };
}
