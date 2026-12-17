/**
 * The musician's recording for the chord analyzer: a file they picked, read
 * in memory on the device (never uploaded, never logged, no name or sample in
 * analytics). Its length and size are checked before decoding, since
 * decodeAudioData decodes the whole file; what the decoder returns is checked
 * again.
 */
import { decodeMono } from '@/lib/audioDecode';
import { LIMIT_SECONDS, RATE } from './triads';

export const MAX_BYTES = 10 * 1024 * 1024;

export type LoadResult =
  | { ok: true; samples: Float32Array; durationMs: number }
  | { ok: false; reason: 'too_big' | 'too_long' | 'unknown_length' | 'not_audio' | 'cant_decode' };

export interface LoadDeps {
  /** Seconds, from the recording's metadata; null when it can't be read. */
  probeDuration?: (audio: Blob) => Promise<number | null>;
  decode?: typeof decodeMono;
}

/**
 * The length an <audio> element reads from the recording's header, without
 * decoding it. It gets a blob: URL of bytes already read in memory, never the
 * picked File itself, and only ever a blob: URL.
 */
export function probeDuration(audio: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') return resolve(null);
    const url = URL.createObjectURL(audio);
    if (!url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
      return resolve(null);
    }
    const el = document.createElement('audio');
    let timer = 0;
    const done = (v: number | null) => {
      window.clearTimeout(timer);
      el.removeAttribute('src');
      el.load();
      URL.revokeObjectURL(url);
      resolve(v);
    };
    timer = window.setTimeout(() => done(null), 8000);
    el.preload = 'metadata';
    el.onloadedmetadata = () => done(Number.isFinite(el.duration) && el.duration > 0 ? el.duration : null);
    el.onerror = () => done(null);
    el.src = url;
  });
}

/** The file's bytes (FileReader where Blob.arrayBuffer is missing: older WebViews, jsdom). */
function readBytes(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') return file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as ArrayBuffer);
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(file);
  });
}

export async function loadForAnalysis(file: File, deps: LoadDeps = {}): Promise<LoadResult> {
  const probe = deps.probeDuration ?? probeDuration;
  const decode = deps.decode ?? decodeMono;
  if (file.type && !file.type.startsWith('audio/')) return { ok: false, reason: 'not_audio' };
  if (file.size > MAX_BYTES) return { ok: false, reason: 'too_big' };
  // Read once (at most MAX_BYTES): the length is probed on these bytes, then the same bytes are decoded.
  let bytes: ArrayBuffer | null = await readBytes(file);
  const seconds = await probe(new Blob([bytes], { type: file.type || 'audio/*' }));
  if (seconds === null) return { ok: false, reason: 'unknown_length' };
  if (seconds > LIMIT_SECONDS) return { ok: false, reason: 'too_long' };
  const out = await decode(bytes, RATE);
  bytes = null;
  if (!out || out.sampleRate !== RATE || !out.samples.length) return { ok: false, reason: 'cant_decode' };
  const { numberOfChannels, sampleRate } = out.buffer;
  if (numberOfChannels < 1 || numberOfChannels > 2 || sampleRate < 8000 || sampleRate > 96000) return { ok: false, reason: 'cant_decode' };
  if (out.samples.length > RATE * LIMIT_SECONDS) return { ok: false, reason: 'too_long' };
  // Only the mono copy is kept; the decoded AudioBuffer goes with `out`.
  return { ok: true, samples: out.samples, durationMs: (out.samples.length / RATE) * 1000 };
}
