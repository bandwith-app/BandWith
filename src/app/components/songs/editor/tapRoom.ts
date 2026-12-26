/** The narrowest place a finger finds. */
const TAP = 44;
/** What stays of a chord's own room beside its letters when the next one needs some. */
const KEEP = 2;

/**
 * Where a finger can touch each chord of a line, 44 px wide where the line has
 * the room: neighbors split the space between them, and one that is still too
 * narrow takes what the next one can spare, never its letters. Nothing overlaps.
 * `letters`: where each chord is drawn, left to right; `min` and `max`: the line's edges.
 */
export function tapRoom(letters: [left: number, right: number][], min: number, max: number): { x: number; w: number }[] {
  const n = letters.length;
  const mid = (i: number) => (letters[i][1] + letters[i + 1][0]) / 2;
  const a = letters.map(([l, r], i) => Math.max(i ? mid(i - 1) : min, Math.min(l - KEEP, (l + r - TAP) / 2)));
  const b = letters.map(([l, r], i) => Math.min(i < n - 1 ? mid(i) : max, Math.max(r + KEEP, (l + r + TAP) / 2)));
  /** Over what it needs; below zero, what it still lacks. */
  const spare = (i: number) => b[i] - a[i] - TAP;
  /** Moves one edge out by up to `need`; says how much. `way`: 1 the right edge, -1 the left one. */
  const grow = (i: number, need: number, way: 1 | -1): number => {
    const next = i + way;
    let got: number;
    if (next < 0 || next >= n) got = way > 0 ? max - b[i] : a[i] - min;
    else {
      const free = way > 0 ? a[next] - b[i] : a[i] - b[next];
      const own = way > 0 ? letters[next][0] - KEEP - a[next] : b[next] - letters[next][1] - KEEP;
      const want = Math.min(need - free, own);
      if (want > 0) {
        if (want > spare(next)) grow(next, want - spare(next), way);
        const gives = Math.min(want, Math.max(0, spare(next)));
        if (way > 0) a[next] += gives;
        else b[next] -= gives;
      }
      got = way > 0 ? a[next] - b[i] : a[i] - b[next];
    }
    got = Math.max(0, Math.min(need, got));
    if (way > 0) b[i] += got;
    else a[i] -= got;
    return got;
  };
  for (let i = 0; i < n; i++) {
    const need = TAP - (b[i] - a[i]);
    if (need > 0) grow(i, need - grow(i, need, 1), -1);
  }
  return a.map((x, i) => ({ x, w: b[i] - x }));
}
