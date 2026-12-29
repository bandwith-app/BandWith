/**
 * Sounds on the band's shared clock (count-in in headphones §6.1, the
 * audible click §7): Web Audio, scheduled ahead on the AudioContext's own
 * clock, so a beat is on time to the millisecond even when the screen is
 * busy ("A tale of two clocks").
 *
 * A small look-ahead loop asks the caller for the sounds due in the next
 * LOOKAHEAD_MS (times in this phone's wall clock, ms since epoch: the shared
 * time minus the measured offset) and hands each one to the audio clock once.
 * The caller can change its mind (a new offset, Stop) until then.
 *
 * Sounds: a synthesised click (bar / beat / tick), or a counted number
 * spoken by a short recorded voice (public/audio/count/<lang>/<n>.mp3); a
 * voice not loaded yet plays as a click.
 */

import { playThroughSilentSwitch } from '@/lib/playbackSession';

export type LiveSound = { kind: 'bar' | 'beat' | 'tick' } | { kind: 'voice'; word: string; lang: string };

export interface ScheduledSound {
  /** Unique per sound (scheduled once). */
  key: string;
  /** When, in this phone's wall clock (ms since epoch). */
  at: number;
  sound: LiveSound;
}

const LOOKAHEAD_MS = 160;
const TICK_MS = 25;

/** Wall-clock ms with sub-ms steps (as useStageLive). */
export const wallNow = () => performance.timeOrigin + performance.now();

let ctx: AudioContext | null = null;
const voices = new Map<string, AudioBuffer | 'loading' | 'missing'>();

type Ctor = typeof AudioContext;
const AudioCtor = (): Ctor | null =>
  typeof window === 'undefined' ? null : ((window.AudioContext || (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext) ?? null);

/** A tap has asked for sound here (iOS gives it to nothing else): from then on it can be asked to go on. */
let unlocked = false;
let wokenAt = -Infinity;
const WAKE_AGAIN_MS = 500;

/**
 * A call or Siri takes the sound on an iPhone: the context is "interrupted", its clock stands still, and it stays so
 * until it is asked to go on. Asked as soon as it says so, when the app is seen again, and while a count or a click is
 * due. It makes no sound of its own, and what was stopped meanwhile stays stopped.
 */
function wakeAudio(): void {
  if (!ctx || !unlocked || (ctx.state !== 'suspended' && (ctx.state as string) !== 'interrupted') || document.hidden) return;
  void ctx.resume().catch(() => {});
}
const wakeSometimes = () => {
  const now = performance.now();
  if (now - wokenAt < WAKE_AGAIN_MS) return;
  wokenAt = now;
  wakeAudio();
};
let watching = false;
function watchAudio() {
  if (watching || typeof document === 'undefined') return;
  watching = true;
  document.addEventListener('visibilitychange', wakeAudio);
  window.addEventListener('pageshow', wakeAudio);
  window.addEventListener('focus', wakeAudio);
}

/** The shared AudioContext, created on first use. Null where there is no Web Audio. */
export function audioContext(): AudioContext | null {
  if (ctx) return ctx;
  const C = AudioCtor();
  if (!C) return null;
  try {
    ctx = new C({ latencyHint: 'interactive' });
    ctx.addEventListener?.('statechange', wakeAudio);
    watchAudio();
  } catch {
    ctx = null;
  }
  return ctx;
}

/** The output delay the phone declares, ms; null until the sound runs. For the try-out status line: it starts nothing. */
export const declaredDelayMs = (): number | null => (ctx?.state === 'running' && typeof ctx.outputLatency === 'number' ? Math.round(ctx.outputLatency * 1000) : null);

/** Call from a tap: browsers start audio only after a user gesture. */
export function unlockAudio(): void {
  const c = audioContext();
  unlocked = !!c;
  if (c && c.state !== 'running') void c.resume().catch(() => {});
}

/** A timestamp this far behind the clock is stale (just resumed), not a long way out: no output is that far. */
const STALE_S = 0.5;

/**
 * A wall-clock time (ms) on the AudioContext's clock (s), output latency included. Chrome's output timestamp is
 * already what is leaving the device: the latency taken off it again made every click sound early by a whole
 * output delay (12-29). Other engines' timestamp doesn't count it: the earlier of the two holds for both.
 */
export function contextTimeAt(c: Pick<AudioContext, 'currentTime' | 'getOutputTimestamp'> & { outputLatency?: number }, wallMs: number, now = wallNow()): number {
  const latency = typeof c.outputLatency === 'number' && Number.isFinite(c.outputLatency) ? c.outputLatency : 0;
  /** What is heard now, on the context's clock. */
  let heard = c.currentTime - latency;
  const ts = typeof c.getOutputTimestamp === 'function' ? c.getOutputTimestamp() : null;
  if (ts && typeof ts.contextTime === 'number' && typeof ts.performanceTime === 'number' && ts.performanceTime > 0) {
    const out = ts.contextTime + (now - performance.timeOrigin - ts.performanceTime) / 1000;
    if (out < heard && heard - out < STALE_S) heard = out;
  }
  return heard + (wallMs - now) / 1000;
}

/** The track goes out on the left and the click on the right (track/playing.ts): counts and clicks go with the click, never to the PA. */
let onRight = false;
let right: StereoPannerNode | null = null;
export const setClickRight = (on: boolean) => {
  onRight = on;
};
export const clickIsRight = () => onRight;
function outOf(c: AudioContext): AudioNode {
  if (!onRight || typeof c.createStereoPanner !== 'function') return c.destination;
  if (right?.context !== c) {
    right = c.createStereoPanner();
    right.pan.value = 1;
    right.connect(c.destination);
  }
  return right;
}

export const CLICK = { bar: { hz: 1760, gain: 0.9 }, beat: { hz: 1175, gain: 0.65 }, tick: { hz: 880, gain: 0.25 } } as const;

export function playClick(c: AudioContext, when: number, kind: 'bar' | 'beat' | 'tick') {
  const { hz, gain } = CLICK[kind];
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(hz, when);
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(gain, when + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.06);
  osc.connect(g).connect(outOf(c));
  osc.start(when);
  osc.stop(when + 0.08);
  return () => {
    try {
      osc.stop();
    } catch {
      /* already stopped */
    }
  };
}

const voiceKey = (lang: string, word: string) => `${lang}/${word}`;
const voiceUrl = (lang: string, word: string) => `/audio/count/${lang}/${word}.mp3`;

/** Loads the spoken numbers for a count (1…12) ahead of time. */
export function preloadVoice(lang: string, words: string[]): void {
  const c = audioContext();
  if (!c || typeof fetch !== 'function') return;
  for (const word of words) {
    const key = voiceKey(lang, word);
    if (voices.has(key)) continue;
    voices.set(key, 'loading');
    void fetch(voiceUrl(lang, word))
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((data) => c.decodeAudioData(data))
      .then((buf) => voices.set(key, buf))
      .catch(() => voices.set(key, 'missing'));
  }
}

function playSound(c: AudioContext, when: number, sound: LiveSound): () => void {
  if (sound.kind !== 'voice') return playClick(c, when, sound.kind);
  const buf = voices.get(voiceKey(sound.lang, sound.word));
  if (!buf || typeof buf === 'string') return playClick(c, when, 'beat');
  const src = c.createBufferSource();
  src.buffer = buf;
  src.connect(outOf(c));
  src.start(when);
  return () => {
    try {
      src.stop();
    } catch {
      /* already stopped */
    }
  };
}

/**
 * Plays the sounds `due(from, to)` returns, each at its time, until the
 * returned function is called (which also silences what was scheduled).
 */
export function startAudioScheduler(due: (from: number, to: number) => ScheduledSound[]): () => void {
  // Only started when a count or a click is to be heard: from here it takes the sound, silent switch or not.
  playThroughSilentSwitch();
  const c = audioContext();
  if (!c) return () => {};
  const done = new Map<string, { at: number; stop: () => void }>();
  let horizon = wallNow();
  const pump = () => {
    const now = wallNow();
    const to = now + LOOKAHEAD_MS;
    if (c.state !== 'running') {
      // Its clock stands still: what is laid on it would sound late, all together. Taken back, and laid again if there is still time.
      wakeSometimes();
      for (const [key, s] of done) {
        if (s.at <= now) continue;
        s.stop();
        done.delete(key);
      }
      horizon = now;
      if ((c.state as string) !== 'running') return;
    }
    for (const s of due(Math.min(horizon, now), to)) {
      if (done.has(s.key) || s.at < now - 5 || s.at > to) continue;
      done.set(s.key, { at: s.at, stop: playSound(c, Math.max(c.currentTime, contextTimeAt(c, s.at, now)), s.sound) });
    }
    horizon = to;
  };
  pump();
  const timer = setInterval(pump, TICK_MS);
  return () => {
    clearInterval(timer);
    done.forEach((s) => s.stop());
    done.clear();
  };
}

/** Test hook: forget the context and voices. */
export function __resetLiveAudio() {
  ctx = null;
  unlocked = false;
  wokenAt = -Infinity;
  voices.clear();
}
