/**
 * The rules of the stage plot, as in the app (src/lib/stagePlot.ts): what an item brings to the input list and where
 * its channels go. Used by the demo on /features/stage-plot-rider/ (ui/demos/stage-plot-rider.ts) and by the free
 * maker (ui/plotMaker/). No page, no script library: only arithmetic.
 */
export type Kind = 'player' | 'wedge' | 'speaker' | 'di';
export interface Item { id: string; kind: Kind; code?: string; label?: string; x: number; y: number; lead?: boolean; instrument?: string }
export interface Channel { id: string; source: string; mic: string; itemId: string }
export interface Plot { items: Item[]; inputs: Channel[] }

let seq = 0;
const nid = (p: string) => `${p}${++seq}`;

export const PRESET_NAME: Record<string, string> = { vocals: 'Vocals', guitar: 'Guitar', bass: 'Bass', keys: 'Keys', drums: 'Drums', percussion: 'Percussion', sax: 'Sax', trumpet: 'Trumpet' };
export const CODE: Record<string, string> = { drums: 'DR', percussion: 'PC', bass: 'BS', guitar: 'GT', keys: 'KY', vocals: 'VX', sax: 'SX', trumpet: 'TP' };
const PRESET_SPOT: Record<string, { x: number; y: number }> = {
  drums: { x: 0.5, y: 0.2 }, bass: { x: 0.25, y: 0.3 }, guitar: { x: 0.75, y: 0.3 },
  keys: { x: 0.2, y: 0.66 }, vocals: { x: 0.5, y: 0.66 }, percussion: { x: 0.8, y: 0.3 },
};

/** A musician circle from a preset (app: presetItem). */
export function presetItem(key: string): Item {
  const spot = PRESET_SPOT[key] ?? { x: 0.5, y: 0.5 };
  const label = key === 'drums' ? 'Drums · riser' : key === 'bass' ? 'Bass amp' : key === 'guitar' ? 'Guitar amp' : PRESET_NAME[key] ?? key;
  return { id: nid('i'), kind: 'player', code: CODE[key], label, x: spot.x, y: spot.y, instrument: key };
}
/** Gear and "Other musician" from the second chip row (app: StagePlotView add). */
export function gearItem(kind: Kind): Item {
  return { id: nid('i'), kind, x: kind === 'speaker' ? 0.97 : 0.5, y: kind === 'wedge' ? 0.9 : kind === 'speaker' ? 0.8 : 0.5, ...(kind === 'player' ? { code: '??', label: '' } : {}) };
}

/** The nearest spot no item covers (app: freeSpot), on a 24 × 16 ft stage (7.3 × 4.9 m). */
export function freeSpot(items: Pick<Item, 'x' | 'y'>[], want: { x: number; y: number }, ratio = 1.5, gapIn = 0): { x: number; y: number } {
  const gap = Math.max(0.12, gapIn);
  const clamp = (v: number) => Math.min(0.94, Math.max(0.06, v));
  const clampY = (v: number) => Math.min(0.86, Math.max(0.08, v));
  const far = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, (ay - by) / ratio);
  const free = (x: number, y: number) => items.every((i) => far(i.x, i.y, x, y) >= gap);
  if (free(want.x, want.y)) return want;
  for (let ring = 1; ring <= 8; ring++) {
    const r = ring * gap;
    const steps = ring * 8;
    for (let k = 0; k < steps; k++) {
      const a = (k % 2 ? -1 : 1) * Math.ceil(k / 2) * ((2 * Math.PI) / steps);
      const x = clamp(want.x + r * Math.cos(a));
      const y = clampY(want.y + r * ratio * Math.sin(a));
      if (free(x, y)) return { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 };
    }
  }
  return want;
}

/** Desk order: drums, bass, guitars, keys, others (DI boxes too), lead vocal, other vocals. */
export const deskGroup = (item: Item | undefined): number => {
  const key = item?.instrument;
  if (!item) return 4;
  if (key === 'drums') return 0;
  if (key === 'bass') return 1;
  if (key === 'guitar') return 2;
  if (key === 'keys') return 3;
  if (key === 'vocals') return item.lead ? 5 : 6;
  return 4;
};

/** The usual channels for an item (app: channelsForItem). Wedges, speakers and Other musician have none. */
export function channelsForItem(item: Item): Channel[] {
  const make = (source: string, mic: string): Channel => ({ id: nid('c'), source, mic, itemId: item.id });
  if (item.kind === 'di') return [make(item.label || 'DI box', 'DI')];
  if (item.kind !== 'player' || !item.instrument) return [];
  switch (item.instrument) {
    case 'drums': return [make('Kick', 'Beta 52'), make('Snare', 'SM57'), make('OH L', 'C414'), make('OH R', 'C414')];
    case 'bass': return [make('Bass', 'DI')];
    case 'guitar': return [make('Guitar', 'SM57')];
    case 'keys': return [make('Keys L', 'DI'), make('Keys R', 'DI')];
    case 'vocals': return [item.lead ? make('Lead vox', 'Beta 58') : make('Vox', 'SM58')];
    default: return [make(item.label || PRESET_NAME[item.instrument] || item.instrument, 'SM57')];
  }
}

/** Adds an item; its channels go before the first channel of a later desk group (app: syncInputs). */
export function addItem(p: Plot, item: Item): Plot {
  const items = [...p.items, item];
  const now = new Map(items.map((i) => [i.id, i] as const));
  return { items, inputs: insertChannels(p.inputs, channelsForItem(item), deskGroup(item), (c) => deskGroup(now.get(c.itemId))) };
}
/** New channels go before the first one of a later desk group, or at the end. */
export function insertChannels<C>(inputs: C[], added: C[], group: number, groupOf: (c: C) => number): C[] {
  if (!added.length) return inputs;
  const at = inputs.findIndex((c) => groupOf(c) > group);
  return at < 0 ? [...inputs, ...added] : [...inputs.slice(0, at), ...added, ...inputs.slice(at)];
}
/** Removing an item removes its channels. */
export const removeItem = (p: Plot, id: string): Plot => ({ items: p.items.filter((i) => i.id !== id), inputs: p.inputs.filter((c) => c.itemId !== id) });
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const moveItem = (p: Plot, id: string, x: number, y: number): Plot => ({ ...p, items: p.items.map((i) => (i.id === id ? { ...i, x: clamp01(x), y: clamp01(y) } : i)) });

/** Lead vocal and bass already placed, a wedge in front, a speaker each side. */
export function initialPlot(): Plot {
  let p: Plot = { items: [], inputs: [] };
  p = addItem(p, { ...presetItem('vocals'), label: 'Lead vox', lead: true });
  p = addItem(p, presetItem('bass'));
  p = addItem(p, { id: nid('i'), kind: 'wedge', x: 0.5, y: 0.9 });
  p = addItem(p, { id: nid('i'), kind: 'speaker', x: 0.03, y: 0.8 });
  p = addItem(p, { id: nid('i'), kind: 'speaker', x: 0.97, y: 0.8 });
  return p;
}
