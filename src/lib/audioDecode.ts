/**
 * The song's track (or a click stem) decoded on the device, mono, at a lower
 * rate, and its waveform. Nothing is uploaded. Its beats: songSound.ts.
 */

/** A sound on the device: one channel, at a low rate, ready to look at and to play. */
export interface MonoSound {
  samples: Float32Array;
  sampleRate: number;
  buffer: AudioBuffer;
  /** Only the first minutes of a long recording (audioLength.ts). */
  startOnly?: boolean;
}

/** The platform decodes straight at the rate asked where it can: ten minutes at full rate are 200 MB on a phone. */
async function decodeAt(data: ArrayBuffer, rate: number): Promise<AudioBuffer> {
  for (const r of [rate, 22050, 44100]) {
    let ctx: OfflineAudioContext;
    try {
      ctx = new OfflineAudioContext(1, 1, r);
    } catch {
      continue; // This rate isn't taken here (older WebViews).
    }
    return ctx.decodeAudioData(data);
  }
  throw new Error('no audio');
}

/** A recording goes through decodeWithin (audioLength.ts), which knows how much of it a phone can hold. File bytes → mono samples near `rate` (it says at which). The bytes are used up: read them again to decode them again. Null: the platform can't decode them. */
export async function decodeMono(data: ArrayBuffer, rate = 22050): Promise<MonoSound | null> {
  if (typeof OfflineAudioContext === 'undefined') return null;
  try {
    const decoded = await decodeAt(data, rate);
    const n = decoded.length;
    const channels = decoded.numberOfChannels;
    if (channels === 1 && decoded.sampleRate < 1.5 * rate) return { samples: decoded.getChannelData(0), sampleRate: decoded.sampleRate, buffer: decoded };
    // One channel, and down to the rate asked where the platform decoded higher.
    const by = Math.max(1, Math.round(decoded.sampleRate / rate));
    const sampleRate = decoded.sampleRate / by;
    const buffer = new AudioBuffer({ length: Math.max(1, Math.floor(n / by)), numberOfChannels: 1, sampleRate });
    const samples = buffer.getChannelData(0);
    for (let c = 0; c < channels; c++) {
      const from = decoded.getChannelData(c);
      for (let i = 0; i < samples.length; i++) {
        let v = 0;
        for (let k = 0; k < by; k++) v += from[i * by + k] ?? 0;
        samples[i] += v / by / channels;
      }
    }
    return { samples, sampleRate, buffer };
  } catch {
    return null;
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
