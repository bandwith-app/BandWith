/** The count-in on the right, where the track's click goes, for the person who runs it. */
import { contextTimeAt, wallNow } from '@/lib/liveAudio';
import { playThroughSilentSwitch } from '@/lib/playbackSession';

/** How the click sounds. */
export const CLICK = { one: { hz: 1600, level: 0.9 }, other: { hz: 1050, level: 0.55 } } as const;

let countContext: AudioContext | null = null;
let counting: OscillatorNode[] = [];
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
}
/** Heard on the right, where the click goes. `inMs`: from now. */
export function countRight(beats: { inMs: number; one: boolean }[], level: number): void {
  stopCount();
  if (beats.length) playThroughSilentSwitch();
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
