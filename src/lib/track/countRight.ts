/**
 * The count-in on the right, where the track's click goes, for the person who runs it. And, on Android, any count
 * that is heard (Live's too): sent through a player, as the track is.
 */
import { contextTimeAt, wallNow } from '@/lib/liveAudio';
import { playThroughSilentSwitch } from '@/lib/playbackSession';
import { noteCount } from '@/lib/trackStatus';
import { countedBy, leadOf, measureStart, remember, startOutput, startsLate, uncounted, type Counted } from '@/lib/trackStart';

/** How the click sounds. */
export const CLICK = { one: { hz: 1600, level: 0.9 }, other: { hz: 1050, level: 0.55 } } as const;

let countContext: AudioContext | null = null;
/** Silence before the first tick in its file, where there is time for it: how its start went is known before the song's. */
const HEAD_MS = 1000;
const RATE = 44100;
/** A tick this much too close to be said on time is left out (as close as a start is left alone). */
const CLOSE_MS = 20;
/** A tick is heard out this long after its moment. */
const TICK_MS = 100;

export interface Tick {
  /** From now. */
  inMs: number;
  hz: number;
  level: number;
  wave?: 'triangle';
}

/** In the tap on Play: a phone lets the page sound later only so. */
export function readyCount(): void {
  countContext ??= new AudioContext();
  void countContext.resume();
}

/** The ticks as a sound file, `ms` long: the click on the right, and on the left too where there is no track beside it. */
function soundFile(ticks: (Omit<Tick, 'inMs'> & { at: number })[], ms: number, left: boolean): Blob {
  const length = Math.ceil((ms / 1000) * RATE);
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
  for (const { at, hz, level, wave } of ticks) {
    const peak = Math.max(0.0005, Math.min(1, level));
    const from = Math.round((at / 1000) * RATE);
    for (let i = 0; i < RATE * 0.05 && from + i < length; i++) {
      // As the oscillator's: down to nothing in 45 ms.
      const gain = peak * Math.pow(0.0005 / peak, Math.min(1, i / (RATE * 0.045)));
      const sine = Math.sin((2 * Math.PI * hz * i) / RATE);
      const value = Math.round((wave === 'triangle' ? (2 / Math.PI) * Math.asin(sine) : sine) * gain * 32767);
      if (left) v.setInt16(44 + (from + i) * 4, value, true);
      v.setInt16(46 + (from + i) * 4, value, true);
    }
  }
  // (`bytes` beside it: jsdom's Blob can't be read back at once.)
  return Object.assign(new Blob([bytes], { type: 'audio/wav' }), { bytes });
}

/** A count sent out as a file. Each is stopped by who started it, and only it. */
export interface Said {
  stop(): void;
  /** When each tick of its list is heard (performance.now), where this file says it. */
  at: (number | undefined)[];
}

/**
 * Android: the ticks go out as the track does, through a player, told as long before its moment as such a file takes.
 * What the phone adds to one it adds to both: Web Audio there is heard later than it says (Samsung, 12-29: 63 ms
 * after the track). `was`: the same count made before (the leader's clock was learned since): it says what is too
 * close for this one to say, and no tick is said twice or lost.
 */
export function sayTicks(ticks: Tick[], left: boolean, otherwise: () => void, was?: Said | null): Said {
  const own = leadOf(undefined, 'count');
  const lead = own ?? 0;
  const now = performance.now();
  const onTime = ticks.map((t) => t.inMs >= lead - CLOSE_MS);
  const before = (i: number) => was?.at[i];
  // The last one still to come that only the file playing now can say.
  let kept = -1;
  ticks.forEach((_, i) => {
    if (!onTime[i] && before(i) != null && before(i)! > now) kept = i;
  });
  if (was && kept < 0) was.stop();
  const ending = was && kept >= 0 ? setTimeout(() => was.stop(), before(kept)! + TICK_MS - now) : undefined;

  const mine = ticks.map((t, i) => ({ t, i })).filter(({ i }) => i > kept && onTime[i] && !(before(i) != null && before(i)! <= now));
  const at: Said['at'] = [];
  // Also what was heard already: forgotten here, the next one made would say it again.
  ticks.forEach((_, i) => {
    if (i <= kept || (before(i) != null && before(i)! <= now)) at[i] = before(i);
  });
  let el: HTMLAudioElement | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let told: Counted | null = null;
  let isOver: () => void = () => {};
  const said: Said = {
    at,
    stop() {
      clearTimeout(timer);
      clearTimeout(ending);
      was?.stop();
      if (told) uncounted(told);
      isOver();
      if (!el) return;
      const url = el.getAttribute?.('src') ?? el.src;
      el.pause();
      el.removeAttribute('src');
      el.load();
      URL.revokeObjectURL(url);
      el = null;
    },
  };
  if (!mine.length) return said;
  mine.forEach(({ t, i }) => (at[i] = now + t.inMs));
  const first = mine[0].t.inMs;
  const head = Math.max(0, Math.min(HEAD_MS, first - lead));
  const firstAt = now + first;
  const file = mine.map(({ t: { inMs, ...t } }) => ({ ...t, at: head + inMs - first }));
  const player = new Audio();
  player.preload = 'auto';
  player.src = URL.createObjectURL(soundFile(file, file[file.length - 1].at + 600, left));
  el = player;
  const song = leadOf();
  const output = startOutput();
  const shift = new Promise<number>((resolve) => {
    isOver = () => resolve(0);
    timer = setTimeout(() => {
      const measured = measureStart(player);
      const asked = performance.now();
      void Promise.resolve(player.play()).then(
        async () => {
          const got = await measured();
          const late = got ? Math.round(asked + got.ms + head - firstAt) : 0;
          // Learnt apart from the song's: the two can start differently.
          if (got?.usual && output === startOutput()) remember(got.ms, output, 'count');
          if (import.meta.env.VITE_TRACK_STATUS === '1' && got) noteCount(late);
          resolve(late);
        },
        () => {
          if (el === player) otherwise();
          resolve(0);
        },
      );
    }, Math.max(0, first - head - lead));
  });
  told = { lead: song, shift };
  countedBy(told);
  return said;
}

/** Stops this count. `said`: its file, on Android. */
export type RightCount = (() => void) & { said?: Said };

/**
 * Heard on the right, where the click goes. `inMs`: from now. `hushed`: not ours to say (the recording's drums are
 * there); it keeps its place, so every beat does. `was`: this count as laid before: on Android a beat too close for a
 * new file stays with the one playing (as `sayTicks`).
 */
export function countRight(beats: { inMs: number; one: boolean; hushed?: boolean }[], level: number, was?: RightCount): RightCount {
  const due = () => beats.filter((b) => !b.hushed && b.inMs >= 0);
  if (due().length) playThroughSilentSwitch();
  if (!was?.said) {
    was?.();
    was = undefined;
    if (!due().length) return () => {};
    if (!startsLate()) return onContext(due(), level);
  }
  const from = performance.now();
  let instead: (() => void) | undefined;
  const ticks = beats.map(({ inMs, one, hushed }) => {
    const its = one ? CLICK.one : CLICK.other;
    return { inMs, hz: its.hz, level: hushed ? 0 : its.level * level };
  });
  const said: Said = sayTicks(
    ticks,
    false,
    () => {
      stop.said = undefined; // on the page's own clock from here: nothing for the next one to leave to a file
      said.stop();
      instead = onContext(due().map((b) => ({ ...b, inMs: b.inMs - (performance.now() - from) })), level);
    },
    was?.said,
  );
  const stop: RightCount = () => {
    said.stop();
    instead?.();
  };
  stop.said = said;
  return stop;
}
function onContext(beats: { inMs: number; one: boolean }[], level: number): () => void {
  readyCount();
  const c = countContext!;
  const pan = c.createStereoPanner();
  pan.pan.value = 1;
  pan.connect(c.destination);
  const now = wallNow();
  const counting: OscillatorNode[] = [];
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
  return () =>
    counting.forEach((o) => {
      try {
        o.stop();
      } catch {
        // Over already.
      }
    });
}
