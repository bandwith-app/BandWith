/**
 * How a backing track sounds: in the key the song is played in and, for the person who runs it, the track on the left and
 * a click on the right. Made on the device from the file as it is; the file is never changed. Everyone else hears it as it is.
 * The other key is keyChange's: the click never goes through it.
 */
import { deviceAccount, onDeviceAccountLeaves, sameAccount } from '@/lib/deviceAccount';
import { KeyChangeError, pitched, type KeyChangeOptions } from '@/lib/keyChange';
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

/** The click of the whole file, on its bars. */
export function clickTrack(p: Pick<TrackPlan, 'bpm' | 'bar1' | 'segments'>, m: Meter, ms: number, rate: number): Float32Array {
  const y = new Float32Array(Math.ceil((ms / 1000) * rate));
  const clock = clockOf(p, m);
  const perBeat = ticksPerBeat(m);
  const long = Math.round(rate * 0.035);
  for (let k = 0; k < 6000; k++) {
    const at = msOfTicks(k * perBeat, clock);
    if (!(at < ms)) break;
    const { hz, level } = (k * perBeat) % m.num === 0 ? CLICK.one : CLICK.other;
    const from = Math.round((at / 1000) * rate);
    for (let i = 0; i < long && from + i < y.length; i++) y[from + i] = Math.sin((2 * Math.PI * hz * i) / rate) * Math.exp((-i / rate) * 130) * level;
  }
  return y;
}

/** Why a file couldn't be made: said in plain words where Play is. */
export type MixFailure = 'unsupported' | 'failed' | 'long';
export { LONGEST_MS };

/** One in memory: a song in full is tens of MB, the others are kept on the device (store.ts). */
const made = new Map<string, Promise<Blob | null>>();
const failures = new Map<string, MixFailure>();
export const whyNot = (ref: string, how: Playing): MixFailure | null => failures.get(signOf(ref, how)) ?? null;

/** A song in full takes hundreds of MB while it is made: two at once (the setlist's next one and a Play) is one too many. */
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const mine = turn.then(job);
  turn = mine.catch(() => {});
  return mine;
}

/** The file as it has to sound; null: it couldn't be made (whyNot). `bytes`: how to read it. */
export function mixed(ref: string, bytes: () => Promise<ArrayBuffer>, how: Playing, signal?: AbortSignal): Promise<Blob | null> {
  const sign = signOf(ref, how);
  const was = made.get(sign);
  if (was) return was;
  failures.delete(sign);
  const account = deviceAccount();
  const job: Promise<Blob | null> = (async () => {
    const kept = mustBeMade(how) ? await keptFile(sign) : null;
    if (kept) return kept;
    const read = await bytes();
    return inTurn(async () => {
      // Given up on while it waited its turn.
      if (signal?.aborted) return null;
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
    if (!signal?.aborted) failures.set(sign, e instanceof KeyChangeError ? e.reason : 'failed');
    return null;
  });
  made.set(sign, job);
  while (made.size > 1) made.delete(made.keys().next().value!);
  // Not made (no signal, say): tried again the next time.
  void job.then((b) => !b && made.get(sign) === job && made.delete(sign));
  return job;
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

export async function mixOf(sound: TrackSound, how: Playing, change?: KeyChangeOptions): Promise<Blob> {
  const rate = sound.buffer.sampleRate;
  const music = await pitched(sound.buffer, how.shift, musicSide(sound), change);
  const level = how.plan?.track ?? 1;
  // A file with its own click keeps it, count and all, at its own pitch: only the music changes key. As it is, on its
  // side; "Click on the right" puts it there, never the app's click over the count.
  if (sound.click) {
    const its = sound.buffer.getChannelData(sound.click.side === 'left' ? 0 : 1);
    if (how.split) return wavOf([music[0], its], [level, how.plan?.click ?? 1], rate);
    const both: Float32Array[] = sound.click.side === 'left' ? [its, music[0]] : [music[0], its];
    return wavOf(both, sound.click.side === 'left' ? [1, level] : [level, 1], rate);
  }
  if (!how.split) return wavOf(music, level === 1 ? undefined : [level, level], rate);
  const left = music[1] ? music[0].map((v, i) => (v + music[1][i]) / 2) : music[0];
  const right = clicksIn(how) ? clickTrack(how.plan!, how.meter, sound.ms, rate) : new Float32Array(left.length);
  return wavOf([left, right], [level, how.plan?.click ?? 1], rate);
}

/** Two channels, 16 bit. */
function wavOf(channels: Float32Array[], levels: [number, number] | undefined, rate: number): Blob {
  const [a, b = channels[0]] = channels;
  const [la, lb] = levels ?? [1, 1];
  const n = a.length;
  const view = new DataView(new ArrayBuffer(44 + n * 4));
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
  const out = new Int16Array(view.buffer, 44);
  const clip = (v: number) => Math.max(-1, Math.min(1, v)) * 32767;
  for (let i = 0; i < n; i++) {
    out[i * 2] = clip(a[i] * la);
    out[i * 2 + 1] = clip((b[i] ?? 0) * lb);
  }
  return new Blob([view.buffer], { type: 'audio/wav' });
}
