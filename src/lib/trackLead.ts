/**
 * Before a counted-in Play on Android: how much earlier the file is told to play on the output in use (trackStart).
 * Never measured there, and with time to spare: a silent start of the same file first, so the first Play is in time too.
 */
import { currentAudioOutput, onAudioOutputChange, type AudioOutput } from './audioOutput';
import { noteKnown } from './trackStatus';
import { leadOf, MAX_LEAD_MS, rehearse, startsKnown, startsLate, startsOn } from './trackStart';

/** A first Play with this long to wait tries silent starts first. */
const REHEARSE_MS = 1400;

const take = (o: AudioOutput | null) => startsOn(o ? `${o.kind}:${o.name}` : 'default');
const lookNow = async () => take(await currentAudioOutput().catch(() => null));

/** While a screen that plays is up: a start is read and learned for the output the sound goes to. */
export function followStartOutput(): () => void {
  if (!startsLate()) return () => {};
  void lookNow();
  return onAudioOutputChange(take);
}

/** How much before its moment the file is told to play. `waitMs`: how long there is until that moment. */
export async function startLead(src: string | null, waitMs: number): Promise<number> {
  if (!startsLate()) return 0;
  await lookNow();
  if (import.meta.env.VITE_TRACK_STATUS === '1') noteKnown(startsKnown());
  // Two starts before a long lead is believed (leadOf), in whatever time there is.
  const until = performance.now() + waitMs - MAX_LEAD_MS;
  for (let i = startsKnown(); i < 2 && src && waitMs >= REHEARSE_MS && performance.now() < until; i++) await rehearse(src, until - performance.now());
  return leadOf() ?? 0;
}
