import type { PlotItem } from '@/lib/stagePlot';

/**
 * Where the words of a drawn stage go (2.0: never under 12 px, never one over the other). Each desk channel or mix
 * takes a free corner of its mark. On a full stage and a narrow phone a channel may have no free corner: then it is
 * read under the drawing beside its code, "DI 18, 19". The captions of a kind stay in the drawing only when all of
 * them have a free place: otherwise they are read under it too, and the drawing keeps its codes and numbers.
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
  /** The floor it takes, drawn under everything: a musician's own room (a riser's is itself). The words of others stay off it while they have another place. */
  area?: Rect;
  /** Its desk channels, "1–3", or its mix, "M2". */
  badge?: string;
  /** A monitor's mix hangs off its outer side. */
  side?: 'left' | 'right';
  caption?: string;
  /** How wide its words are, when the caller knows (the PDF measures its letters). */
  captionWidth?: number;
  badgeWidth?: number;
}

/** One letter of the caption's font, as wide and as tall as the text size makes it. */
export interface Letter {
  width: number;
  height: number;
}

export interface PlotTextPlaces {
  /** `null`: read under the drawing. A monitor's mix always has a place: nothing else on the drawing says which it is. */
  badges: Record<string, Rect | null>;
  /** `null`: read under the drawing. */
  captions: Record<string, Rect | null>;
}

const shared = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));

/** Over each other by more than a hair's breadth. */
const covers = (a: Rect, b: Rect) =>
  Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left) > 1 && Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top) > 1;

const BADGE_H = 16;
/** Its padding and border. */
const BADGE_PAD = 10;

export function placePlotText(marks: PlotMarkBox[], stage: { width: number; height: number }, letter: Letter, badgeLetter: Letter = letter): PlotTextPlaces {
  const inside = (r: Rect): Rect => ({ ...r, left: Math.min(Math.max(r.left, 1), Math.max(1, stage.width - r.width - 1)) });
  const solid = marks.filter((m) => m.kind !== 'riser');
  const taken: { id: string; box: Rect }[] = [];
  const over = (r: Rect, own?: string) =>
    taken.reduce((sum, x) => sum + (x.id === own ? 0 : shared(r, x.box)), 0) +
    // Past the front or the back of the stage.
    r.width * (Math.max(0, -BADGE_H / 2 - r.top) + Math.max(0, r.top + r.height - stage.height - 2));

  const areas = marks.flatMap((m) => (m.area ?? (m.kind === 'riser' ? m.box : undefined) ? [{ m, box: m.area ?? m.box }] : []));
  const standsOn = (m: PlotMarkBox, a: Rect) => {
    const [x, y] = [m.box.left + m.box.width / 2, m.box.top + m.box.height / 2];
    return x > a.left && x < a.left + a.width && y > a.top && y < a.top + a.height;
  };
  /** How much of somebody else's floor its words would lie on. The drummer's own riser, and who is on a riser, don't count. */
  const onFloor = (r: Rect, own: PlotMarkBox) =>
    areas.reduce((sum, a) => (a.m === own || (own.kind === 'player' && standsOn(own, a.box)) || (own.kind === 'riser' && standsOn(a.m, own.box)) || !covers(r, a.box) ? sum : sum + shared(r, a.box)), 0);

  const spotsOf = (m: PlotMarkBox): Rect[] => {
    const width = m.badgeWidth ?? m.badge!.length * badgeLetter.width + BADGE_PAD;
    const height = Math.max(BADGE_H, badgeLetter.height + 2);
    const { left, top } = m.box;
    const right = left + m.box.width;
    const bottom = top + m.box.height;
    // A small mark is barely touched, so what it is stays readable; a circle has room for a corner.
    const bite = m.side ? 4 : m.kind === 'player' ? 10 : 6;
    const xs = [right - bite, left + bite - width];
    if (m.side === 'left') xs.reverse();
    return [top - height / 2, bottom - height / 2].flatMap((y) => xs.map((x) => inside({ left: x, top: y, width, height })));
  };
  const placeBadges = (under: Set<string>): Record<string, Rect | null> => {
    taken.splice(0, taken.length, ...solid.map((m) => ({ id: m.id, box: m.box })));
    const placed: Record<string, Rect | null> = {};
    for (const m of solid) {
      if (!m.badge) continue;
      if (under.has(m.id)) {
        placed[m.id] = null;
        continue;
      }
      const best = spotsOf(m)
        .map((r, i) => ({ r, i, o: over(r, m.id), f: onFloor(r, m) }))
        .sort((a, b) => a.o - b.o || a.f - b.f || a.i - b.i)[0].r;
      placed[m.id] = best;
      taken.push({ id: `${m.id}:badge`, box: best });
    }
    return placed;
  };

  // A channel with no free place goes under the drawing, one at a time, and what is left is placed again with the room
  // it leaves: the DI boxes first, then the longest.
  const mayGo = solid
    .filter((m) => m.badge && (m.kind === 'player' || m.kind === 'di'))
    .sort((a, b) => Number(b.kind === 'di') - Number(a.kind === 'di') || b.badge!.length - a.badge!.length);
  const under = new Set<string>();
  let badges = placeBadges(under);
  for (;;) {
    const crowded = mayGo.find((m) => {
      const own = badges[m.id];
      return own && taken.some((x) => x.id !== m.id && x.id !== `${m.id}:badge` && covers(own, x.box));
    });
    if (!crowded) break;
    under.add(crowded.id);
    badges = placeBadges(under);
  }

  const captions: PlotTextPlaces['captions'] = {};
  // The band first: whose place is whose matters more than the outlets.
  for (const kinds of [['player'], ['riser'], ['iem', 'stand', 'di', 'wedge', 'speaker'], ['power']] as PlotItem['kind'][][]) {
    const group = marks.filter((m) => kinds.includes(m.kind) && m.caption);
    const before = taken.length;
    // Off everybody's floor first; where that leaves one of them with no place, wherever nothing is covered.
    for (const offFloor of [true, false]) {
      let fits = true;
      for (const m of group) {
        const width = m.captionWidth ?? m.caption!.length * letter.width + (m.kind === 'riser' ? 8 : 2);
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
            : // Under it, over it, beside it; then under or over again, slid to one of its edges.
              [[mid, bottom + 2], [mid, top - height - 2], [right + 3, level], [left - width - 3, level],
                ...[bottom + 2, top - height - 2].flatMap((y) => [[left, y], [right - width, y]])]
        ).map(([x, y]) => ({ left: x, top: y, width, height }));
        const free = spots
          .map((r, i) => (m.kind !== 'riser' && (i === 2 || i === 3) ? r : inside(r)))
          // A hair's breadth is not "over": three quarters of a px sent every name under the drawing.
          .filter((r) => r.left >= 0 && r.left + r.width <= stage.width && r.top + r.height <= stage.height + 2 && r.top >= -BADGE_H / 2 && !taken.some((x) => covers(r, x.box)));
        if (!free.length) {
          fits = false;
          break;
        }
        const best = offFloor ? free.reduce((a, b) => (onFloor(b, m) < onFloor(a, m) ? b : a)) : free[0];
        captions[m.id] = best;
        taken.push({ id: `${m.id}:caption`, box: best });
      }
      if (fits) break;
      taken.length = before;
      for (const m of group) captions[m.id] = null;
    }
  }
  return { badges, captions };
}
