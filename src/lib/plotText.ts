import type { PlotItem } from '@/lib/stagePlot';

/**
 * Where the words of a drawn stage go (2.0: never under 12 px, never one over the other). Each desk channel or mix
 * takes a free corner of its mark. The captions of a kind stay in the drawing only when all of them have a free
 * place: otherwise they are read under it, and the drawing keeps its codes and numbers.
 */
export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface PlotMarkBox {
  id: string;
  kind: PlotItem['kind'];
  /** The mark as drawn, in px from the stage's corner. */
  box: Rect;
  /** Its desk channels, "1–3", or its mix, "M2". */
  badge?: string;
  /** A monitor's mix hangs off its outer side. */
  side?: 'left' | 'right';
  caption?: string;
}

/** One letter of the caption's font, as wide and as tall as the text size makes it. */
export interface Letter {
  width: number;
  height: number;
}

export interface PlotTextPlaces {
  badges: Record<string, Rect>;
  /** `null`: read under the drawing. */
  captions: Record<string, Rect | null>;
}

const shared = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));

const BADGE_H = 16;
/** Its padding and border. */
const BADGE_PAD = 10;

export function placePlotText(marks: PlotMarkBox[], stage: { width: number; height: number }, letter: Letter, badgeLetter: Letter = letter): PlotTextPlaces {
  const inside = (r: Rect): Rect => ({ ...r, left: Math.min(Math.max(r.left, 1), Math.max(1, stage.width - r.width - 1)) });
  const solid = marks.filter((m) => m.kind !== 'riser');
  const taken: { id: string; box: Rect }[] = solid.map((m) => ({ id: m.id, box: m.box }));
  const over = (r: Rect, own?: string) =>
    taken.reduce((sum, x) => sum + (x.id === own ? 0 : shared(r, x.box)), 0) +
    // Past the front or the back of the stage.
    r.width * (Math.max(0, -BADGE_H / 2 - r.top) + Math.max(0, r.top + r.height - stage.height - 2));

  const badges: PlotTextPlaces['badges'] = {};
  for (const m of solid) {
    if (!m.badge) continue;
    const width = m.badge.length * badgeLetter.width + BADGE_PAD;
    const height = Math.max(BADGE_H, badgeLetter.height + 2);
    const { left, top } = m.box;
    const right = left + m.box.width;
    const bottom = top + m.box.height;
    // A small mark is barely touched, so what it is stays readable; a circle has room for a corner.
    const bite = m.side ? 4 : m.kind === 'player' ? 10 : 6;
    const xs = [right - bite, left + bite - width];
    if (m.side === 'left') xs.reverse();
    const spots = [top - height / 2, bottom - height / 2].flatMap((y) => xs.map((x) => inside({ left: x, top: y, width, height })));
    const best = spots.map((r, i) => ({ r, i, o: over(r, m.id) })).sort((a, b) => a.o - b.o || a.i - b.i)[0].r;
    badges[m.id] = best;
    taken.push({ id: `${m.id}:badge`, box: best });
  }

  const captions: PlotTextPlaces['captions'] = {};
  // The band first: whose place is whose matters more than the outlets.
  for (const kinds of [['player'], ['riser'], ['iem', 'stand', 'di', 'wedge', 'speaker'], ['power']] as PlotItem['kind'][][]) {
    const group = marks.filter((m) => kinds.includes(m.kind) && m.caption);
    const before = taken.length;
    let fits = true;
    for (const m of group) {
      const width = m.caption!.length * letter.width + (m.kind === 'riser' ? 8 : 2);
      const { height } = letter;
      const { left, top } = m.box;
      const right = left + m.box.width;
      const bottom = top + m.box.height;
      const mid = (left + right) / 2 - width / 2;
      const level = (top + bottom) / 2 - height / 2;
      const spots: Rect[] = (
        m.kind === 'riser'
          ? // On its edge, like a tab.
            [top, bottom].flatMap((y) => [mid, left + 4, right - 4 - width].map((x) => [x, y - height / 2]))
          : [[mid, bottom + 2], [mid, top - height - 2], [right + 3, level], [left - width - 3, level]]
      ).map(([x, y]) => ({ left: x, top: y, width, height }));
      const free = spots
        .map((r, i) => (m.kind !== 'riser' && i > 1 ? r : inside(r)))
        .find((r) => r.left >= 0 && r.left + r.width <= stage.width && over(r) === 0);
      if (!free) {
        fits = false;
        break;
      }
      captions[m.id] = free;
      taken.push({ id: `${m.id}:caption`, box: free });
    }
    if (!fits) {
      taken.length = before;
      for (const m of group) captions[m.id] = null;
    }
  }
  return { badges, captions };
}
