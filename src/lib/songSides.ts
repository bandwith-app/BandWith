/**
 * "Yours" and "theirs" of one field of a song, never in the same words: where the few words of a chart, a track or a
 * file read alike, or a long text differs below what the box shows, each box says the part that differs.
 */
import { chartSectionChords } from './songFormat';
import type { SongChart } from './ireal';
import type { DraftField, FileSlot } from './songDraft';
import type { TrackPlan } from './track/plan';

type T = (key: string, vars?: Record<string, string | number>) => string;

/** Each text from the line before the first one that differs, so the box shows it. */
function fromTheDifference(a: string, b: string): [string, string] {
  const [x, y] = [a.split('\n'), b.split('\n')];
  let i = 0;
  while (i < x.length && i < y.length && x[i] === y[i]) i++;
  if (i < 2) return [a, b];
  const cut = (lines: string[]) => ['…', ...lines.slice(Math.min(i - 1, lines.length - 1))].join('\n');
  return [cut(x), cut(y)];
}

const chartLines = (c: SongChart): string =>
  [
    [c.title, c.composer].filter(Boolean).join(' · '),
    ...c.sections.map((s) => `${s.label ? `${s.label} ` : ''}| ${chartSectionChords(s).map((bar) => bar.join(' ')).join(' | ')} |`),
  ].join('\n');

const seconds = (ms: number) => `${Math.round(ms / 100) / 10} s`;
const planLines = (p: TrackPlan, t: T): string =>
  [
    `${p.bpm} BPM`,
    ...p.sections.map((s) => `${s.name} ${s.bars}`),
    `${t('Bar 1')}: ${seconds(p.bar1)}`,
    `${t('Track')} ${Math.round(p.track * 100)}% · ${t('Click')} ${Math.round(p.click * 100)}%`,
  ].join('\n');

/** A picked file says its size, which a stored one of the same name doesn't. */
const sized = (v: unknown, name: string) => {
  const file = (v as FileSlot | null)?.file;
  return file ? `${name} · ${(file.size / 1_000_000).toFixed(1)} MB` : name;
};

/**
 * `shownMine` and `shownTheirs`: the field as the sheet would show it. `same`: nothing that can be read differs.
 */
export function songSides(k: DraftField, mine: unknown, theirs: unknown, shownMine: string, shownTheirs: string, t: T): { mine: string; theirs: string; same: boolean } {
  let [a, b] = [shownMine, shownTheirs];
  if (k === 'lyrics' || k === 'bandNotes') [a, b] = fromTheDifference(a, b);
  else if (k === 'plan' || a === b) {
    if (k === 'chart' && mine && theirs) {
      const [x, y] = fromTheDifference(chartLines(mine as SongChart), chartLines(theirs as SongChart));
      if (x !== y) [a, b] = [x, y];
    } else if (k === 'plan') {
      const [x, y] = [mine, theirs].map((p) => (p ? planLines(p as TrackPlan, t) : t('None')));
      [a, b] = fromTheDifference(x, y);
    } else if (k === 'audio' || k === 'track' || k === 'score') [a, b] = [sized(mine, a), sized(theirs, b)];
  }
  return { mine: a, theirs: b, same: a === b };
}
