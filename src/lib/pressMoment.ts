/**
 * When a button was touched, for what starts on the beat. A click comes as the finger is lifted, about 100 ms
 * after it landed: a song started there stays that much behind the band to its end.
 */
import { useEffect } from 'react';
import { wallNow } from './liveAudio';

/** Held longer than this, the finger was waiting: it is the lift that counts. */
const HELD_MS = 1000;
let down: number | null = null;

/** While `on`: every touch, and every key (a pedal), is noted. */
export function usePressMoment(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    const note = (e: Event) => {
      if ((e as KeyboardEvent).repeat) return;
      // The touch itself, however late a busy page hears of it.
      const ago = performance.now() - e.timeStamp;
      down = wallNow() - (ago > 0 && ago < HELD_MS ? ago : 0);
    };
    const drop = () => (down = null);
    window.addEventListener('pointerdown', note, true);
    window.addEventListener('keydown', note, true);
    window.addEventListener('pointercancel', drop, true);
    return () => {
      drop();
      window.removeEventListener('pointerdown', note, true);
      window.removeEventListener('keydown', note, true);
      window.removeEventListener('pointercancel', drop, true);
    };
  }, [on]);
}

/** On this phone's clock, when the press that leads here began. Used once. */
export function pressedAt(): number {
  const now = wallNow();
  const at = down;
  down = null;
  return at != null && at <= now && now - at < HELD_MS ? at : now;
}
