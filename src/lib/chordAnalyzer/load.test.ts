/**
 * The chord analyzer's file: the musician's own, picked on the device, read
 * in memory only, refused before decoding when it is too long or too big.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { chordAnalyzerOn, CHORD_ANALYZER_KEY } from './flag';
import { loadForAnalysis, MAX_BYTES } from './load';

afterEach(() => {
  localStorage.removeItem(CHORD_ANALYZER_KEY);
  vi.unstubAllEnvs();
});

describe('chordAnalyzerOn', () => {
  it('off unless a developer turns it on, and always off in a production build', () => {
    expect(chordAnalyzerOn()).toBe(false);
    localStorage.setItem(CHORD_ANALYZER_KEY, '1');
    expect(chordAnalyzerOn()).toBe(true);
    vi.stubEnv('DEV', false);
    expect(chordAnalyzerOn()).toBe(false);
  });
});

const file = (bytes: number, type = 'audio/mpeg') => new File([new Uint8Array(bytes)], 'take.mp3', { type });
const decoded = (seconds: number, channels = 2, rate = 44100) => ({
  samples: new Float32Array(Math.round(seconds * 11025)),
  sampleRate: 11025,
  buffer: { numberOfChannels: channels, sampleRate: rate, duration: seconds } as AudioBuffer,
});

describe('loadForAnalysis', () => {
  it('reads a short file into mono samples at 11025 Hz', async () => {
    const decode = vi.fn(async () => decoded(24));
    const r = await loadForAnalysis(file(1000), { probeDuration: async () => 24, decode });
    expect(r).toMatchObject({ ok: true, durationMs: 24000 });
    expect(decode).toHaveBeenCalledWith(expect.any(ArrayBuffer), 11025);
  });

  it('refuses before decoding: too big, too long, length unknown, not audio', async () => {
    const decode = vi.fn(async () => decoded(24));
    const probe = async () => 24;
    expect(await loadForAnalysis(file(MAX_BYTES + 1), { probeDuration: probe, decode })).toEqual({ ok: false, reason: 'too_big' });
    expect(await loadForAnalysis(file(1000), { probeDuration: async () => 61, decode })).toEqual({ ok: false, reason: 'too_long' });
    expect(await loadForAnalysis(file(1000), { probeDuration: async () => null, decode })).toEqual({ ok: false, reason: 'unknown_length' });
    expect(await loadForAnalysis(file(1000, 'application/pdf'), { probeDuration: probe, decode })).toEqual({ ok: false, reason: 'not_audio' });
    expect(decode).not.toHaveBeenCalled();
  });

  it('checks what came out of the decoder too', async () => {
    const probe = async () => 24;
    expect(await loadForAnalysis(file(1000), { probeDuration: probe, decode: async () => null })).toEqual({ ok: false, reason: 'cant_decode' });
    expect(await loadForAnalysis(file(1000), { probeDuration: probe, decode: async () => decoded(75) })).toEqual({ ok: false, reason: 'too_long' });
    expect(await loadForAnalysis(file(1000), { probeDuration: probe, decode: async () => decoded(24, 6) })).toEqual({ ok: false, reason: 'cant_decode' });
  });
});
