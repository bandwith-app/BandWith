/** Which bars two charts of a song don't share, by the name each has where it is drawn ("section:bar", as data-cell). */
import type { SongChart } from '../ireal';
import { playableChart } from '../practiceFollow';
import { diffLines } from '../songSuggestions';

export interface ChartChanges {
  from: ReadonlySet<string>;
  to: ReadonlySet<string>;
  /** Bars changed, added or taken away. */
  bars: number;
}

/** The database hands a chart back with its keys in another order. */
const sorted = (_k: string, v: unknown) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v;

/** One line for each heading and bar, and what each is called (a heading isn't called). */
const lines = (chart: SongChart) => {
  const text: string[] = [];
  const cells: (string | null)[] = [];
  chart.sections.forEach((s, i) => {
    text.push(`# ${s.label ?? ''}`.replace(/\s+/g, ' '));
    cells.push(null);
    s.bars.forEach((b, j) => {
      text.push(JSON.stringify(b, sorted));
      cells.push(`${i}:${j}`);
    });
  });
  return { text: text.join('\n'), cells };
};

export function chartChanges(from: SongChart | null | undefined, to: SongChart | null | undefined): ChartChanges {
  const [a, b] = [new Set<string>(), new Set<string>()];
  if (!from || !to || !playableChart(from) || !playableChart(to)) return { from: a, to: b, bars: 0 };
  const [x, y] = [lines(from), lines(to)];
  let [i, j] = [0, 0];
  for (const d of diffLines(x.text, y.text)) {
    const [left, right] = [d.op !== 'add' ? x.cells[i++] : null, d.op !== 'del' ? y.cells[j++] : null];
    if (d.op === 'del' && left) a.add(left);
    if (d.op === 'add' && right) b.add(right);
  }
  return { from: a, to: b, bars: Math.max(a.size, b.size) };
}
