/**
 * The founders' piano and guitar on the home ("Made by two people who play").
 * A key goes down under a finger or the mouse button, stays down while it is held, and comes back up on release;
 * a slide goes from key to key, and each finger has its own. Every string between two points of a strum is plucked,
 * so a fast one skips none; a tap plucks the nearest. The sound is the caller's (`note`): silent until the visitor
 * turns it on (look3d/main.ts, "Play the pads").
 */
type Note = (hz: number, volume: number, seconds: number) => void;
type Options = {
  keys: HTMLElement;
  strings: HTMLElement;
  note: Note;
  /** The element under a point (a test has no layout). */
  at?: (x: number, y: number) => Element | null;
};

const WHITE_KEYS = 14;
/** The white keys of an octave, in semitones from C; a black key sits after each, except after E and B. */
const SEMITONES = [0, 2, 4, 5, 7, 9, 11];
const hasBlack = (i: number) => ![2, 6].includes(i % 7) && i < WHITE_KEYS - 1;
/** The six open strings of a guitar, low to high. */
export const OPEN = [82.41, 110, 146.83, 196, 246.94, 329.63];
const STRING_Y = OPEN.map((_, i) => 22 + i * 31);
const MIDDLE_C = 261.63;

const keyHtml = (i: number, black: boolean) =>
  `<i${black ? ` class="b" style="--n:${i + 1}"` : ''} data-s="${SEMITONES[i % 7] + 12 * Math.floor(i / 7) + (black ? 1 : 0)}"></i>`;

export function initInstruments({ keys, strings, note, at = (x, y) => document.elementFromPoint(x, y) }: Options) {
  /* ---- piano ---- */
  const whites = Array.from({ length: WHITE_KEYS }, (_, i) => i);
  keys.innerHTML = whites.map((i) => keyHtml(i, false)).join('') + whites.filter(hasBlack).map((i) => keyHtml(i, true)).join('');
  const white = [...keys.querySelectorAll<HTMLElement>('i:not(.b)')];
  /** Who holds which key: a finger, the mouse, or the little tune the page plays by itself. */
  const held = new Map<number | 'auto', { key: HTMLElement; since: number }>();

  const up = (who: number | 'auto') => {
    const h = held.get(who);
    if (!h) return;
    held.delete(who);
    // A quick tap still shows its key going down; a key another finger holds stays down.
    setTimeout(() => { if (![...held.values()].some((o) => o.key === h.key)) h.key.classList.remove('on'); }, Math.max(0, 120 - (performance.now() - h.since)));
  };
  const down = (who: number | 'auto', key: HTMLElement | null) => {
    if (held.get(who)?.key === key) return;
    up(who);
    if (!key) return;
    key.classList.add('on');
    held.set(who, { key, since: performance.now() });
    note(MIDDLE_C * 2 ** (Number(key.dataset.s) / 12), .3, 1.1);
  };
  const press = (i: number) => {
    const key = white[i];
    if (!key) return;
    down('auto', key);
    setTimeout(() => { if (held.get('auto')?.key === key) up('auto'); }, 200);
  };

  const keyAt = (e: PointerEvent) => {
    const key = at(e.clientX, e.clientY)?.closest<HTMLElement>('i[data-s]') ?? null;
    return key && keys.contains(key) ? key : null;
  };
  const playing = new Set<number>();
  keys.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    if (e.pointerType === 'mouse') e.preventDefault(); // no text selected while sliding
    playing.add(e.pointerId);
    down(e.pointerId, keyAt(e));
  });
  addEventListener('pointermove', (e) => { if (playing.has(e.pointerId)) down(e.pointerId, keyAt(e)); }, { passive: true });
  for (const type of ['pointerup', 'pointercancel'] as const) addEventListener(type, (e) => { if (playing.delete(e.pointerId)) up(e.pointerId); });
  addEventListener('blur', () => { playing.forEach(up); playing.clear(); });

  /* ---- guitar ---- */
  strings.innerHTML = `<svg viewBox="0 0 600 200" preserveAspectRatio="none">${OPEN.map((_, i) => `<path stroke-width="${5 - i * .65}"/>`).join('')}</svg>`;
  const paths = [...strings.querySelectorAll('path')];
  /** How far each string swings, and where along it. */
  const swing = OPEN.map(() => ({ a: 0, x: 300 }));
  const pluck = (i: number, x = 300) => {
    swing[i].a = 17;
    swing[i].x = x;
    note(OPEN[i], .3, 1.4);
  };
  let last = 0;
  /** One frame at `t` seconds. A string dies by the clock, not by the frame: the same on a 60 and on a 120 Hz screen. */
  const draw = (t: number) => {
    const fade = .063 ** Math.min(.034, Math.max(0, t - last));
    last = t;
    swing.forEach((s, i) => {
      s.a *= fade;
      const y = STRING_Y[i], off = s.a < .15 ? 0 : Math.sin(t * (46 + i * 7)) * s.a;
      paths[i].setAttribute('d', `M-10 ${y}Q${s.x} ${y + off * 2} 610 ${y}`);
    });
  };
  draw(0);

  const point = (e: PointerEvent) => {
    const b = strings.getBoundingClientRect();
    return [(e.clientX - b.left) / b.width * 600, (e.clientY - b.top) / b.height * 200];
  };
  /** Each finger over the strings: its last height, and the string it has just tapped (leaving that one is not a second pluck). */
  const from = new Map<number, { y: number; tapped: number }>();
  strings.addEventListener('pointerdown', (e) => {
    const [x, y] = point(e);
    let near = 0;
    STRING_Y.forEach((s, i) => { if (Math.abs(s - y) < Math.abs(STRING_Y[near] - y)) near = i; });
    pluck(near, x);
    from.set(e.pointerId, { y, tapped: near });
  });
  strings.addEventListener('pointermove', (e) => {
    const [x, y] = point(e), was = from.get(e.pointerId);
    if (was) STRING_Y.forEach((s, i) => { if (i !== was.tapped && (s > was.y) !== (s > y)) pluck(i, x); });
    from.set(e.pointerId, { y, tapped: was && was.tapped >= 0 && Math.abs(y - STRING_Y[was.tapped]) < 12 ? was.tapped : -1 });
  });
  for (const type of ['pointerleave', 'pointercancel'] as const) strings.addEventListener(type, (e) => from.delete(e.pointerId));

  return { press, pluck, draw, strings: OPEN.length, get moving() { return swing.some((s) => s.a > .15); } };
}
