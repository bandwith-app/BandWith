/**
 * Audio for the tempo map's review screen (plan part T4): the song's track
 * (or a click stem) decoded on the device, mono, at a lower rate; its
 * waveform; and the beats a map plays, for the ticks on the waveform and
 * the preview click. Nothing is uploaded.
 */
import { msForBeats, type TempoSegment } from './tempoMap';

/** File bytes → mono samples at `rate`. Null: the platform can't decode it. Browser / WebView only. */
export async function decodeMono(data: ArrayBuffer, rate = 22050): Promise<{ samples: Float32Array; sampleRate: number; buffer: AudioBuffer } | null> {
  const Ctx: typeof AudioContext | undefined =
    (globalThis as { AudioContext?: typeof AudioContext }).AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx || typeof OfflineAudioContext === 'undefined') return null;
  const ctx = new Ctx();
  try {
    const decoded = await ctx.decodeAudioData(data.slice(0));
    const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * rate)), rate);
    const src = off.createBufferSource();
    src.buffer = decoded;
    src.connect(off.destination);
    src.start(0);
    const rendered = await off.startRendering();
    return { samples: rendered.getChannelData(0), sampleRate: rate, buffer: decoded };
  } catch {
    return null;
  } finally {
    void ctx.close().catch(() => {});
  }
}

/** The loudest sample in each of `buckets` slices, 0…1 of the loudest overall. */
export function waveformPeaks(samples: Float32Array, buckets: number): Float32Array {
  const out = new Float32Array(Math.max(1, buckets));
  if (!samples.length) return out;
  const per = samples.length / out.length;
  let max = 0;
  for (let b = 0; b < out.length; b++) {
    let m = 0;
    for (let i = Math.floor(b * per), end = Math.min(samples.length, Math.floor((b + 1) * per)); i < end; i++) {
      const a = Math.abs(samples[i]);
      if (a > m) m = a;
    }
    out[b] = m;
    if (m > max) max = m;
  }
  if (max > 0) for (let b = 0; b < out.length; b++) out[b] /= max;
  return out;
}

/** Every beat the map plays from bar 1 (`from` ms) up to `until` ms, the first of each bar marked. */
export function beatTimes(segments: TempoSegment[], from: number, beatsPerBar: number, until: number): { at: number; bar: boolean }[] {
  if (!segments.length) return [];
  const out: { at: number; bar: boolean }[] = [];
  const per = Math.max(1, Math.round(beatsPerBar));
  for (let k = 0; out.length < 20000; k++) {
    const at = Math.round(msForBeats(segments, from, k) * 10) / 10;
    if (at > until) break;
    out.push({ at, bar: k % per === 0 });
  }
  return out;
}
