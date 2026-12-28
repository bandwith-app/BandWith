/**
 * How a backing track sounds: in the key the song is played in and, for the person who runs it, the track on the left and
 * a click on the right. Made on the device from the file as it is; the file is never changed. Everyone else hears it as it is.
 */
import { msOfTicks } from '@/lib/syncLines';
import type { Meter } from '@/lib/meter';
import { clockOf, ticksPerBeat, type TrackPlan } from './plan';
import { CLICK } from './countRight';
import { clicksIn, signOf, type Playing } from './playing';
import { decodeTrack, musicSide, type TrackSound } from './sound';

const WINDOW = 2048;
const HOP = WINDOW / 2;
/** How far a piece can be looked for, samples. */
const REACH = 480;

/** Other pitch, same length: overlapping pieces laid where they match, then read faster or slower. `only`: one side of it. */
export async function pitched(b: AudioBuffer, semitones: number, only?: number): Promise<Float32Array[]> {
  const channels = only != null ? [b.getChannelData(only)] : Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, i) => b.getChannelData(i));
  if (!semitones) return channels;
  const ratio = 2 ** (semitones / 12);
  const length = Math.ceil(b.length * ratio) + WINDOW;
  const stretched = channels.map(() => new Float32Array(length + WINDOW));
  const fade = Float32Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW));
  const x = channels[0];
  let last = 0;
  for (let k = 0; k * HOP < length; k++) {
    const want = Math.round((k * HOP) / ratio);
    let at = want;
    if (k) {
      // The piece that goes on best from the one before.
      const goesOn = last + HOP;
      let best = -Infinity;
      for (let d = -REACH; d <= REACH; d += 4) {
        const from = want + d;
        if (from < 0) continue;
        let match = 0;
        let energy = 1e-6;
        for (let i = 0; i < HOP; i += 8) {
          const v = x[from + i] || 0;
          match += v * (x[goesOn + i] || 0);
          energy += v * v;
        }
        match /= Math.sqrt(energy);
        if (match > best) {
          best = match;
          at = from;
        }
      }
    }
    channels.forEach((c, j) => {
      const out = stretched[j];
      for (let i = 0; i < WINDOW; i++) out[k * HOP + i] += (c[at + i] || 0) * fade[i];
    });
    last = at;
    // The screen goes on meanwhile.
    if (k % 400 === 399) await new Promise((done) => setTimeout(done));
  }
  return stretched.map((s) => {
    const y = new Float32Array(b.length);
    for (let i = 0; i < y.length; i++) {
      const p = i * ratio;
      const q = Math.floor(p);
      y[i] = s[q] * (1 - (p - q)) + (s[q + 1] || 0) * (p - q);
    }
    return y;
  });
}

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

/** The last ones made, newest last: a song in full is tens of MB, and Live wants the next one ready. */
const KEPT = 2;
const made = new Map<string, Promise<Blob | null>>();

/** The file as it has to sound; null: it can't be made here. `bytes`: how to read it. */
export function mixed(ref: string, bytes: () => Promise<ArrayBuffer>, how: Playing): Promise<Blob | null> {
  const sign = signOf(ref, how);
  const was = made.get(sign);
  if (was) return was;
  const job = bytes()
    .then(decodeTrack)
    .then((sound) => sound && mixOf(sound, how))
    .catch(() => null);
  made.set(sign, job);
  while (made.size > KEPT) made.delete(made.keys().next().value!);
  // Not made (no signal, say): tried again the next time.
  void job.then((b) => !b && made.get(sign) === job && made.delete(sign));
  return job;
}

/** The address the mini player has. */
let shown: { sign: string; url: string } | null = null;
export async function mixedUrl(ref: string, bytes: () => Promise<ArrayBuffer>, how: Playing): Promise<string | null> {
  const sign = signOf(ref, how);
  if (shown?.sign === sign) return shown.url;
  const blob = await mixed(ref, bytes, how);
  if (!blob) return null;
  if (shown) URL.revokeObjectURL(shown.url);
  shown = { sign, url: URL.createObjectURL(blob) };
  return shown.url;
}

export async function mixOf(sound: TrackSound, how: Playing): Promise<Blob> {
  const rate = sound.buffer.sampleRate;
  const music = await pitched(sound.buffer, how.shift, musicSide(sound));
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
