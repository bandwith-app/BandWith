/**
 * Where everybody stands: the usual place of each instrument on a small-band
 * stage, the room each one needs with their gear, and what follows when
 * somebody is moved by hand. The rules come from about 35 real riders (duos to
 * ten-piece bands): drums at the back in the middle, the singer at the front in
 * the middle, bass by the drums, horns together, keys at the side.
 *
 * Only arithmetic: the plot editor, the first plot of a lineup, the PDF and the
 * venue's page all read it.
 */
import type { InputChannel, PlotItem, StagePlot } from './stageTypes';

export interface Spot { x: number; y: number }
type Player = PlotItem;

// ------------------------------------------------------------------- room --

/** Metres (width × depth) a musician takes, gear included. Drums and singers from stage guides, the others estimated. */
const ROOM: Record<string, [number, number]> = {
  drums: [2, 2],
  percussion: [1.5, 1.2],
  keys: [1.5, 1],
  dj: [1.6, 1.2],
  'double-bass': [1.2, 1.2],
  bass: [1.1, 1.1],
  guitar: [1.1, 1.1],
  cello: [1.2, 1.2],
};
/** A 12-inch floor monitor, lying on its long side. */
const WEDGE: [number, number] = [0.6, 0.4];
const PA: [number, number] = [0.5, 0.5];

/** The room an item takes on stage; a size set by hand wins. */
export const roomOf = (p: Pick<PlotItem, 'kind' | 'instrument' | 'widthM' | 'depthM'>): [number, number] => {
  const [w, d] = p.kind === 'wedge' ? WEDGE : p.kind === 'speaker' ? PA : ROOM[p.instrument ?? ''] ?? [1, 1];
  return [p.widthM ?? w, p.depthM ?? d];
};
/** What takes room on the floor. */
export const takesRoom = (i: Pick<PlotItem, 'kind'>): boolean => i.kind === 'player' || i.kind === 'wedge' || i.kind === 'speaker';

/**
 * Who has no room of their own: over someone else, or past the stage's edge, by more than 15 cm. Monitors are
 * left out: one each is how a stage is drawn, and it goes wherever there is a gap.
 */
export function cramped(items: PlotItem[], W: number, D: number): Set<string> {
  const spare = 0.15;
  const out = new Set<string>();
  const boxes = items.filter((i) => takesRoom(i) && i.kind !== 'wedge').map((p) => {
    const [w, d] = roomOf(p);
    return { id: p.id, l: p.x * W - w / 2, r: p.x * W + w / 2, t: p.y * D - d / 2, b: p.y * D + d / 2 };
  });
  boxes.forEach((a, i) => {
    if (a.l < -spare || a.t < -spare || a.r > W + spare || a.b > D + spare) out.add(a.id);
    for (const c of boxes.slice(i + 1)) {
      if (Math.min(a.r, c.r) - Math.max(a.l, c.l) > spare && Math.min(a.b, c.b) - Math.max(a.t, c.t) > spare) {
        out.add(a.id);
        out.add(c.id);
      }
    }
  });
  return out;
}

// ----------------------------------------------------------- usual places --

const HORNS = ['sax', 'trumpet', 'trombone', 'bass-clarinet'];
const STRINGS = ['violin', 'cello', 'viola'];
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const stageOf = (plot: StagePlot): [number, number] => [plot.widthM ?? 6, plot.depthM ?? 4];
/**
 * Where a musician's monitor goes: just downstage of them (the front edge for who stands at the front), clear of
 * every circle and, where there is room, of the names and number boxes, as a 360 px phone draws the stage, with
 * the monitor at its real size on it.
 */
function wedgeSpot(p: Spot & { label?: string }, players: (Spot & { label?: string })[], plot: StagePlot, taken: Spot[]): Spot {
  const [wm, dm] = stageOf(plot);
  const W = 295, H = W / (plot.widthM && plot.depthM ? Math.min(2.1, Math.max(1.3, wm / dm)) : 1.6);
  const size = roomOf({ kind: 'wedge' } as PlotItem);
  const w = Math.max(22, (size[0] / wm) * W), h = Math.max(13, (size[1] / dm) * H);
  type Box = [number, number, number, number]; // centre, width, height
  const at = (s: Spot): Box => [s.x * W, s.y * H, w, h];
  const hit = (a: Box, b: Box) => Math.abs(a[0] - b[0]) * 2 < a[2] + b[2] - 2 && Math.abs(a[1] - b[1]) * 2 < a[3] + b[3] - 2;
  // The app draws a musician 44 px across (the touch size), the venue's page a little smaller: clear of the
  // larger where the stage allows it, always of the smaller.
  const rings = (d: number) => players.map((q): Box => [q.x * W, q.y * H, d, d]);
  const circles = rings(36), wide = rings(44);
  const words = players.flatMap((q): Box[] => [[q.x * W, q.y * H + 27, (q.label ?? '').length * 7, 13], [q.x * W + 20, q.y * H - 17, 30, 15]]);
  const usual = p.y > 0.55 ? 0.94 : p.y + 0.25;
  const lowest = Math.min(1 - h / 2 / H, 0.95);
  // Nearest to the usual place first: a step closer or further, then to one side.
  const spots = [0, -0.04, 0.04, -0.07, 0.07, -0.1, 0.1, -0.13, 0.13, -0.16, 0.16]
    .flatMap((dx) => [0, -0.03, 0.03, -0.06, 0.06, -0.09, 0.09, -0.12, 0.12].map((dy) => ({ x: r3(Math.min(1 - w / 2 / W, Math.max(w / 2 / W, p.x + dx))), y: r3(Math.min(lowest, usual + dy)), far: Math.abs(dy) + Math.abs(dx) * 1.5 })))
    .filter((s) => s.y > p.y + 0.05)
    .sort((a, b) => a.far - b.far);
  const free = (avoid: Box[]) => spots.find((s) => !avoid.some((b) => hit(at(s), b)));
  const wedges = taken.map(at);
  const best = free([...wide, ...wedges, ...words]) ?? free([...circles, ...wedges, ...words]) ?? free([...wide, ...wedges]) ?? free([...circles, ...wedges]) ?? free(circles) ?? spots[0] ?? { x: p.x, y: lowest };
  return { x: best.x, y: best.y };
}

/** The musicians who sing: marked on the plot, or with a vocal channel (older plots, any language of the app). */
export function withSingers(plot: StagePlot, inputs: InputChannel[]): StagePlot {
  const vox = new Set(inputs.filter((c) => c.itemId && /vox|bvx|vocal|\b(voce|voci|voz|voix|chant|cori|coros?|ch(œ|oe)urs?|gesang|stimme)\b/i.test(c.source)).map((c) => c.itemId));
  if (!plot.items.some((i) => i.kind === 'player' && !i.sings && (vox.has(i.id) || i.instrument === 'vocals'))) return plot;
  return { ...plot, items: plot.items.map((i) => (i.kind === 'player' && !i.sings && (vox.has(i.id) || i.instrument === 'vocals') ? { ...i, sings: true } : i)) };
}

/** Each musician's usual place on a stage of W × D metres. */
export function spotsFor(players: Player[], W: number, D: number, standIn = true): Map<string, Spot> {
  const out = new Map<string, Spot>();
  const is = (...k: string[]) => players.filter((p) => k.includes(p.instrument ?? ''));
  const put = (p: Player, xm: number, y: number) => out.set(p.id, { x: r3(xm / W), y: r3(y) });
  const BACK = 0.24, MID = D > 4.4 ? 0.44 : 0.41, FRONT = 0.67, C = W / 2, EDGE = 0.98, STEP = Math.min(2.6, W * 0.32);
  const drums = is('drums'), dj = is('dj'), perc = is('percussion'), keys = is('keys');
  const bass = [...is('bass'), ...is('double-bass')], guitars = is('guitar');
  const horns = HORNS.flatMap((k) => is(k)), strings = STRINGS.flatMap((k) => is(k));
  const vocals = [...is('vocals')].sort((a, b) => Number(!!b.lead) - Number(!!a.lead));
  const known = new Set([...drums, ...dj, ...perc, ...keys, ...bass, ...guitars, ...horns, ...strings, ...vocals].map((p) => p.id));
  const others = players.filter((p) => !known.has(p.id));

  // Who has the middle at the front: the singer, else who sings and plays, else the first horn or string.
  // Percussion stands at the back beside the drums or the DJ. With only two at the front, one each side.
  const frontCount = players.length - drums.length - dj.length - (drums.length || dj.length ? perc.length : 0);
  const pair = players.length === 2 && !drums.length && !dj.length; // two people: side by side, one lane each
  let lead: Player | undefined = pair ? undefined : vocals.shift();
  const singer = !!lead;
  if (!lead && standIn && frontCount >= 3) lead = guitars.find((g) => g.sings) ?? keys.find((k) => k.sings) ?? horns[0] ?? strings[0];
  if (pair) {
    const [a, b] = [...players].sort((p, q) => Number(p.instrument === 'vocals') - Number(q.instrument === 'vocals'));
    put(a, C - 1.3, FRONT); put(b, C + 1.3, FRONT);
    return out;
  }
  const free = (l: Player[]) => l.filter((p) => p.id !== lead?.id);
  const G = free(guitars), H = free(horns), S = free(strings), K = free(keys);

  const L: Player[] = [], R: Player[] = [], BL: Player[] = [], BR: Player[] = []; // from the middle out
  const middle = drums[0] ?? dj[0] ?? perc[0];
  let centre: Player | undefined = middle;

  // Piano, double bass, drums: the jazz set-up.
  const jazz = bass.some((b) => b.instrument === 'double-bass') && K.length > 0 && drums.length > 0;
  if (jazz) {
    centre = bass.find((b) => b.instrument === 'double-bass')!;
    BL.push(K.shift()!); BR.push(drums[0]);
  }
  // Guitars: one side each, the first across from the bass. Horns stay together, on the bass side.
  G.forEach((g, i) => (i % 2 === 1 && H.length < 2 ? R : L).push(g));
  R.push(...H);
  S.forEach((v) => (L.length <= R.length || drums.length ? L : R).push(v));
  // Second singers beside the lead, on the lighter side.
  for (const v of vocals) (L.length <= R.length ? L : R).unshift(v);
  for (const o of others) (L.length <= R.length ? L : R).push(o);
  // Percussion beside the drums.
  for (const p of perc) if (p !== centre) BL.push(p);
  // Bass: at the front when its side is free, else beside the drums.
  for (const b of bass) if (b !== centre) (R.length === 0 ? R : BR.length <= BL.length + 1 ? BR : BL).push(b);
  // Keys: at the front when their side is free, else at the back, across from the bass.
  K.forEach((k) => (L.length === 0 ? L : R.length === 0 ? R : BL.length <= BR.length ? BL : BR).push(k));
  for (const d of [...drums, ...dj]) if (d !== centre && ![...BL, ...BR].includes(d)) (BR.length <= BL.length ? BR : BL).push(d);

  // No singer, and whoever took the middle leaves a side empty: one each side instead.
  if (lead && !singer && (L.length === 0) !== (R.length === 0)) return spotsFor(players, W, D, false);

  // Front row.
  const half = C - EDGE;
  if (lead) {
    const need = Math.max(L.length, R.length);
    if (need && half / need < 1.05 && L.length !== R.length) {
      const row = [...[...L].reverse(), lead, ...R], step = (W - EDGE * 2) / (row.length - 1);
      // A crowded front row: every other one half a step back, so nobody touches.
      const at = row.indexOf(lead!);
      row.forEach((p, i) => put(p, EDGE + step * i, step < 1.25 && Math.abs(i - at) % 2 === 1 ? FRONT - 0.1 : FRONT));
    } else {
      const side = (l: Player[], s: number) => { const step = Math.min(STEP, half / Math.max(1, l.length)); l.forEach((p, i) => put(p, C + s * step * (i + 1), FRONT)); };
      put(lead, C, FRONT);
      side(L, -1); side(R, 1);
    }
  } else {
    const row = [...[...L].reverse(), ...R], n = row.length;
    const step = n > 1 ? Math.min(2.6, (W - EDGE * 2) / (n - 1)) : 0;
    row.forEach((p, i) => put(p, C + (i - (n - 1) / 2) * step, FRONT));
  }
  // Back row: each beside the last, as far as their gear asks; a third one steps forward, an open arc round the drums.
  const deep = (p: Player) => Math.max(BACK, roomOf(p)[1] / 2 / D);
  if (centre) put(centre, C, deep(centre));
  const back = (l: Player[], s: number) => {
    let edge = centre ? roomOf(centre)[0] / 2 : 0;
    l.forEach((p, i) => {
      const w = roomOf(p)[0], most = C - Math.max(EDGE, w / 2);
      const off = l.length === 1 ? Math.max(Math.min(STEP, half), edge + w / 2) : edge + w / 2 + 0.1;
      put(p, C + s * Math.min(most, off), i === 1 ? MID : deep(p));
      edge = off + w / 2;
    });
  };
  back(BL, -1); back(BR, 1);
  return out;
}


// ------------------------------------------------------------- the editor --

/** The monitors of this musician, to move along: tied to them, else the ones right in front. */
export function wedgesOf(plot: StagePlot, p: PlotItem): Set<string> {
  const [W, D] = stageOf(plot);
  const players = plot.items.filter((i) => i.kind === 'player');
  const cost = (q: PlotItem, w: PlotItem) => Math.abs(q.x - w.x) * W * 3 + (w.y > q.y ? (w.y - q.y) * D : 9);
  return new Set(
    plot.items
      .filter((w) => w.kind === 'wedge' && (w.of ? w.of === p.id : cost(p, w) < 2.4 && players.every((q) => q.id === p.id || cost(q, w) >= cost(p, w))))
      .map((w) => w.id),
  );
}

/** A riser somebody stands on goes where they go. */
function withRisers(was: PlotItem[], items: PlotItem[], W: number, D: number): PlotItem[] {
  return items.map((r) => {
    if (r.kind !== 'riser') return r;
    const [w, d] = [r.widthM ?? 2, r.depthM ?? 2];
    const far = (p: PlotItem) => Math.hypot((p.x - r.x) * W, (p.y - r.y) * D);
    const on = was.filter((p) => p.kind === 'player' && Math.abs(p.x - r.x) * W <= w / 2 && Math.abs(p.y - r.y) * D <= d / 2).sort((a, b) => far(a) - far(b))[0];
    const now = on && items.find((i) => i.id === on.id);
    return now ? { ...r, x: r3(Math.min(1, Math.max(0, r.x + now.x - on.x))), y: r3(Math.min(1, Math.max(0, r.y + now.y - on.y))) } : r;
  });
}

/** Musicians to their usual places, each with their monitor and riser; the rest stays. */
export function arrange(plot: StagePlot): StagePlot {
  const [W, D] = stageOf(plot);
  const players = plot.items.filter((i) => i.kind === 'player');
  if (!players.length) return plot;
  const to = spotsFor(players, W, D);
  const has = new Set(plot.items.filter((i) => i.kind === 'wedge' && players.some((p) => p.id === i.of)).map((i) => i.of));
  const placed = players.map((p) => ({ ...p, ...to.get(p.id)! }));
  const taken: Spot[] = [];
  const items = plot.items.map((i) => {
    if (i.kind === 'player') return { ...i, ...to.get(i.id)! };
    if (i.kind !== 'wedge') return i;
    // Tied to someone, else to the nearest one right behind it who has none. One placed by hand moves with
    // that musician and stays nobody's (`of`: only the monitor that came with them).
    const near = (p: PlotItem) => Math.hypot((p.x - i.x) * W, Math.max(0, p.y - i.y) * 9 + Math.abs(i.y - p.y) * D * 0.5) + (i.y < p.y + 0.1 ? 5 : 0);
    const own = players.find((p) => p.id === i.of) ?? players.filter((p) => !has.has(p.id)).sort((a, b) => near(a) - near(b)).filter((p) => near(p) <= 1.6)[0];
    if (!own) return i;
    has.add(own.id);
    const at = wedgeSpot(placed.find((p) => p.id === own.id)!, placed, plot, taken);
    taken.push(at);
    return { ...i, ...at };
  });
  return { ...plot, items: withRisers(plot.items, items, W, D) };
}

export const sameSpots = (a: StagePlot, b: StagePlot): boolean =>
  a.items.every((i) => {
    const o = b.items.find((x) => x.id === i.id);
    return !!o && Math.abs(o.x - i.x) < 0.004 && Math.abs(o.y - i.y) < 0.004;
  });

/** Where the monitor of a musician already on the plot goes, among the monitors already there. */
export const monitorSpot = (items: PlotItem[], p: PlotItem, widthM?: number, depthM?: number): Spot =>
  wedgeSpot(p, items.filter((i) => i.kind === 'player'), { widthM, depthM } as StagePlot, items.filter((i) => i.kind === 'wedge'));

/** A monitor for each of these musicians who has none of their own. */
function withWedges(plot: StagePlot, who: (p: PlotItem) => boolean, id: () => string): StagePlot {
  const players = plot.items.filter((i) => i.kind === 'player');
  const items = [...plot.items];
  for (const p of players) {
    if (!who(p) || items.some((i) => i.kind === 'wedge' && i.of === p.id)) continue;
    const at = wedgeSpot(p, players, plot, items.filter((i) => i.kind === 'wedge'));
    items.push({ id: id(), kind: 'wedge', of: p.id, ...at });
  }
  return items.length > plot.items.length ? { ...plot, items } : plot;
}

/** A first plot: everyone in place, each with their monitor. `inEars`: who hears themselves in in-ears, so none. */
export const firstPlot = (plot: StagePlot, id: () => string, inEars?: ReadonlySet<string>): StagePlot =>
  withWedges(arrange(plot), (p) => !inEars?.has(p.id), id);

/** The usual stage sizes, in metres: whole feet for the bands that read feet. */
const SIZES = {
  metric: [[6, 4], [7, 5], [8, 6], [10, 6], [12, 8]],
  imperial: [[20, 13], [24, 16], [28, 18], [32, 20], [40, 24]].map(([w, d]) => [w * 0.3048, d * 0.3048]),
} as const;
const everyoneFits = (plot: StagePlot, W: number, D: number) => {
  let n = 0;
  const alone = { ...plot, widthM: W, depthM: D, items: plot.items.filter((i) => i.kind === 'player') };
  return cramped(firstPlot(alone, () => `w${n++}`).items, W, D).size === 0;
};
/** The first usual size with room for everyone. Null when this stage is enough (or no usual one is). */
export function roomier(plot: StagePlot, units: 'metric' | 'imperial'): [number, number] | null {
  const [W, D] = stageOf(plot);
  if (plot.items.filter((i) => i.kind === 'player').length < 2 || everyoneFits(plot, W, D)) return null;
  // Never smaller either way, and more one way at least: a shallow stage may only need depth.
  const size = SIZES[units].find(([w, d]) => w > W - 0.1 && d > D - 0.1 && (w > W + 0.1 || d > D + 0.1) && everyoneFits(plot, w, d));
  return size ? [size[0], size[1]] : null;
}

const SNAP = 0.03;
const within = (v: number, half: number) => Math.min(1 - half, Math.max(half, v));

/**
 * What a change to the plot brings with it: the monitors go with their
 * musician, somebody dragged lines up with who is nearly in line, someone new
 * goes to their usual place. While nobody was moved by hand (`auto`), a new
 * musician or another stage size puts everyone in place again.
 */
export function followEdit(
  prev: StagePlot,
  next: StagePlot,
  o: { auto: boolean; dragged?: boolean; /** Monitors with a mix. */ mixed?: ReadonlySet<string>; free: (items: PlotItem[], want: Spot) => Spot; id: () => string },
): { plot: StagePlot; auto: boolean } {
  const was = new Map(prev.items.map((i) => [i.id, i]));
  const [W, D] = stageOf(next);
  const added = next.items.find((i) => !was.has(i.id));
  if (added?.kind === 'speaker') {
    // The band's own PA stands at the front corners: right first, then left.
    const [w, d] = roomOf(added);
    const right = prev.items.some((i) => i.kind === 'speaker' && i.x > 0.8);
    const at = { x: r3(right ? w / 2 / W : 1 - w / 2 / W), y: r3(1 - d / 2 / D) };
    return { plot: { ...next, items: next.items.map((i) => (i.id === added.id ? { ...i, ...at } : i)) }, auto: o.auto };
  }
  if (added && added.kind !== 'player') return { plot: next, auto: o.auto };
  if (added) {
    if (o.auto) return { plot: withWedges(arrange(next), (p) => p.id === added.id, o.id), auto: true };
    // The others stay: only the new one goes to their usual place, or beside it.
    const want = added.instrument ? spotsFor(next.items.filter((i) => i.kind === 'player'), W, D).get(added.id)! : added;
    const at = o.free(prev.items, { x: want.x, y: want.y });
    const plot = { ...next, items: next.items.map((i) => (i.id === added.id ? { ...i, ...at } : i)) };
    return { plot: withWedges(plot, (p) => p.id === added.id, o.id), auto: false };
  }
  const left = prev.items.find((i) => !next.items.some((n) => n.id === i.id));
  if (left) {
    // Only the monitor that came with them: one placed by hand stays.
    const plot = { ...next, items: next.items.filter((i) => !(left.kind === 'player' && i.kind === 'wedge' && i.of === left.id)) };
    return { plot: left.kind === 'player' && o.auto ? arrange(plot) : plot, auto: o.auto };
  }
  const moved = next.items.find((i) => was.get(i.id)!.x !== i.x || was.get(i.id)!.y !== i.y);
  if (moved) {
    const old = was.get(moved.id)!;
    let { x, y } = moved;
    if (o.dragged && moved.kind !== 'riser') {
      const near = next.items.filter((i) => i.id !== moved.id && i.kind === moved.kind);
      const line = (k: 'x' | 'y') =>
        near.map((i) => i[k]).filter((v) => Math.abs(v - moved[k]) < SNAP).sort((a, b) => Math.abs(a - moved[k]) - Math.abs(b - moved[k]))[0] ?? moved[k];
      x = line('x');
      y = line('y');
    }
    const own = moved.kind === 'player' ? wedgesOf(prev, old) : new Set<string>();
    const items = next.items.map((i) =>
      i.id === moved.id
        ? { ...i, x, y }
        : own.has(i.id)
          ? { ...i, x: within(i.x + x - old.x, roomOf(i)[0] / 2 / W), y: within(i.y + y - old.y, roomOf(i)[1] / 2 / D) }
          : i,
    );
    return { plot: { ...next, items: moved.kind === 'player' ? withRisers(prev.items, items, W, D) : items }, auto: o.auto && !takesRoom(moved) };
  }
  const resized = prev.widthM !== next.widthM || prev.depthM !== next.depthM;
  // A size half typed ("2" of "24") is left alone; one taken away places as with none.
  return { plot: resized && o.auto && (next.widthM ?? 6) > 2 && (next.depthM ?? 4) > 1.5 ? arrange(next) : next, auto: o.auto };
}
