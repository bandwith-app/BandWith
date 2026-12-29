/**
 * The rules of the stage plot, as in the app (src/lib/stagePlot.ts): what an item brings to the input list and where
 * its channels go. Used by the demo on /features/stage-plot-rider/ (ui/demos/stage-plot-rider.ts) and by the free
 * maker (ui/plotMaker/). No page, no script library: only arithmetic.
 *
 * Where everybody stands and how each instrument is drawn are not copied: they are the app's own files.
 */
import { monitorSpot, spotsFor } from '../../../src/lib/stageLayout';
import type { PlotItem } from '../../../src/lib/stageTypes';
import { INSTRUMENT_GLYPHS, type InstrumentIconKey } from '../../../src/app/components/icons/instrumentDrawings';
import type { DotSpec } from '../../../src/app/components/icons/geometry';
export type Kind = 'player' | 'wedge' | 'speaker' | 'di';
export interface Item { id: string; kind: Kind; code?: string; label?: string; x: number; y: number; lead?: boolean; instrument?: string; of?: string }
export interface Channel { id: string; source: string; mic: string; itemId: string }
export interface Plot { items: Item[]; inputs: Channel[] }

let seq = 0;
const nid = (p: string) => `${p}${++seq}`;

export const PRESET_NAME: Record<string, string> = { vocals: 'Vocals', guitar: 'Guitar', bass: 'Bass', keys: 'Keys', drums: 'Drums', percussion: 'Percussion', sax: 'Sax', trumpet: 'Trumpet' };
export const CODE: Record<string, string> = { drums: 'DR', percussion: 'PC', bass: 'BS', guitar: 'GT', keys: 'KY', vocals: 'VX', sax: 'SX', trumpet: 'TP' };

/** The maker's own instruments, by the app's key: their place on stage and their drawing follow it. */
const APP_KEY: Record<string, string> = { acoustic: 'guitar', upright: 'double-bass' };
const DRAWING: Record<string, InstrumentIconKey> = { acoustic: 'guitar', upright: 'cello' };
export const appKey = (key: string | undefined) => (key ? APP_KEY[key] ?? key : undefined);
export const drawingOf = (key: string | undefined): DotSpec => INSTRUMENT_GLYPHS[(DRAWING[key ?? ''] ?? (key && key in INSTRUMENT_GLYPHS ? key : 'other')) as InstrumentIconKey];
/** The same drawing as an SVG, in the colour of what holds it. */
export function iconSvg(key: string | undefined): string {
  const g = drawingOf(key);
  const line = (d: string, w: number) => `<path d="${d}" stroke-width="${w}"/>`;
  return `<svg class="inst" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${g.d ? line(g.d, 2) : ''}${g.bold ? line(g.bold, 2 * (g.boldScale ?? 2)) : ''}${(g.solid ?? []).map(([x, y, r]) => line(`M${x} ${y}h0`, r * 2 + 2)).join('')}</svg>`;
}

/** An item as the app's layout rules read it. */
export const asPlotItem = (i: { id: string; kind: string; x: number; y: number; lead?: boolean; instrument?: string; sings?: boolean; of?: string }): PlotItem => ({
  ...(i.of ? { of: i.of } : {}),
  id: i.id, kind: (i.kind === 'amp' ? 'stand' : i.kind) as PlotItem['kind'], x: i.x, y: i.y,
  ...(i.kind === 'player' ? { instrument: appKey(i.instrument), lead: i.lead, sings: i.sings || i.instrument === 'vocals' } : {}),
});
/** A musician's usual place among the others (app: spotsFor), on a stage of W × D metres. */
export function usualSpot(items: Item[], who: Item, width = 7.3, depth = 4.9): { x: number; y: number } {
  const players = [...items, who].filter((i) => i.kind === 'player').map(asPlotItem);
  return spotsFor(players, width, depth).get(who.id) ?? { x: who.x, y: who.y };
}

/** A musician circle from a preset (app: presetItem). */
export function presetItem(key: string): Item {
  return { id: nid('i'), kind: 'player', code: CODE[key], label: PRESET_NAME[key] ?? key, x: 0.5, y: 0.5, instrument: key };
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
/** The monitor a musician brings, just downstage of them (app: monitorSpot). */
export function addMonitor(p: Plot, m: Item): Plot {
  if (p.items.length >= 40) return p;
  const to = monitorSpot(p.items.map(asPlotItem), asPlotItem(m), 7.3, 4.9);
  return addItem(p, { id: nid('i'), kind: 'wedge', of: m.id, ...to });
}
/** Removing an item removes its channels, and a musician takes their own monitor. */
export const removeItem = (p: Plot, id: string): Plot => ({ items: p.items.filter((i) => i.id !== id && i.of !== id), inputs: p.inputs.filter((c) => c.itemId !== id) });
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const moveItem = (p: Plot, id: string, x: number, y: number): Plot => ({ ...p, items: p.items.map((i) => (i.id === id ? { ...i, x: clamp01(x), y: clamp01(y) } : i)) });

/** Lead vocal and bass already placed, a wedge in front, a speaker each side. */
export function initialPlot(): Plot {
  let p: Plot = { items: [], inputs: [] };
  const vox = { ...presetItem('vocals'), label: 'Lead vox', lead: true }, bass = presetItem('bass');
  p = addItem(p, { ...vox, ...usualSpot([bass], vox) });
  p = addItem(p, { ...bass, ...usualSpot([vox], bass) });
  for (const m of p.items.filter((i) => i.kind === 'player')) p = addMonitor(p, m);
  p = addItem(p, { id: nid('i'), kind: 'speaker', x: 0.03, y: 0.8 });
  p = addItem(p, { id: nid('i'), kind: 'speaker', x: 0.97, y: 0.8 });
  return p;
}
