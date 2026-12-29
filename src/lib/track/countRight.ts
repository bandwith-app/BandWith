/** The count-in on the right, where the track's click goes, for the person who runs it. */
import { contextTimeAt, wallNow } from '@/lib/liveAudio';
import { playThroughSilentSwitch } from '@/lib/playbackSession';
import { noteCount } from '@/lib/trackStatus';
import { countedBy, leadOf, measureStart, startsLate } from '@/lib/trackStart';

/** How the click sounds. */
export const CLICK = { one: { hz: 1600, level: 0.9 }, other: { hz: 1050, level: 0.55 } } as const;

let countContext: AudioContext | null = null;
let counting: OscillatorNode[] = [];
/** Android: the count's own player, and when it is told. */
let said: HTMLAudioElement | null = null;
let saying: ReturnType<typeof setTimeout> | undefined;
/** Silence before the first tick in its file, where there is time for it. */
const HEAD_MS = 300;
const RATE = 44100;
/** In the tap on Play: a phone lets the page sound later only so. */
export function readyCount(): void {
  countContext ??= new AudioContext();
  void countContext.resume();
}
export function stopCount(): void {
  for (const o of counting) {
    try {
      o.stop();
    } catch {
      // Over already.
    }
  }
  counting = [];
  clearTimeout(saying);
  countedBy(null);
  if (!said) return;
  said.pause();
  URL.revokeObjectURL(said.getAttribute?.('src') ?? said.src);
  said = null;
}

/** The ticks as a sound file: left silent, right the click. */
function ticksFile(beats: { at: number; one: boolean }[], level: number): Blob {
  const length = Math.ceil(((beats[beats.length - 1].at + 600) / 1000) * RATE);
  const bytes = new ArrayBuffer(44 + length * 4);
  const v = new DataView(bytes);
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  v.setUint32(4, 36 + length * 4, true);
  text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 2, true);
  v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * 4, true);
  v.setUint16(32, 4, true);
  v.setUint16(34, 16, true);
  text(36, 'data');
  v.setUint32(40, length * 4, true);
  for (const { at, one } of beats) {
    const its = one ? CLICK.one : CLICK.other;
    const peak = Math.max(0.0005, Math.min(1, its.level * level));
    const from = Math.round((at / 1000) * RATE);
    for (let i = 0; i < RATE * 0.05 && from + i < length; i++) {
      // As the oscillator's: down to nothing in 45 ms.
      const gain = peak * Math.pow(0.0005 / peak, Math.min(1, i / (RATE * 0.045)));
      v.setInt16(46 + (from + i) * 4, Math.round(Math.sin((2 * Math.PI * its.hz * i) / RATE) * gain * 32767), true);
    }
  }
  // (`bytes` beside it: jsdom's Blob can't be read back at once.)
  return Object.assign(new Blob([bytes], { type: 'audio/wav' }), { bytes });
}

/**
 * Android: the ticks go out as the track does, through a player, told as long before its moment. What the phone adds
 * to one it adds to both: Web Audio there is heard later than it says (Samsung, 12-29: 63 ms after the track).
 * How late this count really is goes to the track's start, which goes with it.
 */
function sayAsFile(beats: { inMs: number; one: boolean }[], level: number, otherwise: () => void): void {
  const lead = leadOf() ?? 0;
  const first = beats[0].inMs;
  const head = Math.max(0, Math.min(HEAD_MS, first - lead));
  const firstAt = performance.now() + first;
  const el = new Audio();
  el.preload = 'auto';
  el.src = URL.createObjectURL(ticksFile(beats.map((b) => ({ at: head + b.inMs - first, one: b.one })), level));
  said = el;
  countedBy(
    new Promise<number>((resolve) => {
      saying = setTimeout(() => {
        const measured = measureStart(el);
        const told = performance.now();
        void el.play().then(
          async () => {
            const got = await measured();
            const shift = got ? Math.round(told + got.ms + head - firstAt) : 0;
            if (import.meta.env.VITE_TRACK_STATUS === '1' && got) noteCount(shift);
            resolve(shift);
          },
          () => {
            if (said === el) otherwise();
            resolve(0);
          },
        );
      }, Math.max(0, first - head - lead));
    }),
  );
}

/** Heard on the right, where the click goes. `inMs`: from now. */
export function countRight(beats: { inMs: number; one: boolean }[], level: number): void {
  stopCount();
  if (beats.length) playThroughSilentSwitch();
  const due = beats.filter((b) => b.inMs >= 0);
  if (!due.length) return;
  const from = performance.now();
  if (startsLate()) return sayAsFile(due, level, () => onContext(due.map((b) => ({ ...b, inMs: b.inMs - (performance.now() - from) })), level));
  onContext(due, level);
}
function onContext(beats: { inMs: number; one: boolean }[], level: number): void {
  readyCount();
  const c = countContext!;
  const pan = c.createStereoPanner();
  pan.pan.value = 1;
  pan.connect(c.destination);
  const now = wallNow();
  for (const { inMs, one } of beats) {
    if (inMs < 0) continue;
    // Heard then, not handed over then: the output's own delay counted, as Live's count does.
    const at = Math.max(c.currentTime, contextTimeAt(c, now + inMs, now));
    const its = one ? CLICK.one : CLICK.other;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.frequency.value = its.hz;
    gain.gain.setValueAtTime(Math.max(0.0005, its.level * level), at);
    gain.gain.exponentialRampToValueAtTime(0.0005, at + 0.045);
    osc.connect(gain).connect(pan);
    osc.start(at);
    osc.stop(at + 0.05);
    counting.push(osc);
  }
}
