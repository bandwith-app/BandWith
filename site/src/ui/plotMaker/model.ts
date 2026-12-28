/**
 * The free stage plot maker (/stage-plot-maker/): what a plot is, what every
 * action does to it, and how it travels in a link. Pure: no page, no storage,
 * no translator import (it comes in as a function, so the names an item starts with are
 * in the reader's language and become theirs to edit).
 *
 * The desk order and the usual channels are the app's (ui/stagePlotRules.ts).
 * Whatever comes from a link or from storage goes through clean(): counts,
 * lengths, numbers and names are checked there and nowhere else.
 */
import type { Say } from '../maker/about';
import { arr, line, linkTo, num, ODD, pack, unpack } from '../maker/code';
import { asPlotItem, channelsForItem, deskGroup, freeSpot, insertChannels, PRESET_NAME } from '../stagePlotRules';
import { arrange, monitorSpot, spotsFor } from '../../../../src/lib/stageLayout';

export const KINDS = ['player', 'wedge', 'iem', 'speaker', 'di', 'amp', 'riser', 'power'] as const;
export type MakerKind = (typeof KINDS)[number];

export interface PlotThing {
  id: string; kind: MakerKind; x: number; y: number;
  /** Eighths of a turn. */
  rot: number;
  label: string;
  /** Instrument of a player ('' for "Other musician"). */
  key: string;
  lead?: boolean; sings?: boolean;
  /** A wedge or an in-ear pack is a monitor mix: who hears it and what they want in it. */
  who?: string; wants?: string;
  /** The musician this monitor or pack came with: taken off the stage with them. */
  of?: string;
}
export interface PlotChannel { id: string; source: string; mic: string; itemId: string; group: number }
export interface PlotSheet {
  band: string; event: string; contact: string; notes: string;
  /** Centimeters. */
  width: number; depth: number;
  items: PlotThing[]; inputs: PlotChannel[];
}

export const MAX = { items: 40, inputs: 48, text: 40, line: 60, notes: 300, noteLines: 6, code: 64000 } as const;
export const SIZE = { min: 200, max: 3000 } as const;

/** Musicians beyond the site's eight presets: the name, their channels and their place at the desk. */
const MORE: Record<string, { name: string; group: number; channels: [string, string][] }> = {
  acoustic: { name: 'Acoustic guitar', group: 2, channels: [['Acoustic guitar', 'DI']] },
  upright: { name: 'Double bass', group: 1, channels: [['Double bass', 'DI']] },
  trombone: { name: 'Trombone', group: 4, channels: [['Trombone', 'SM57']] },
  violin: { name: 'Violin', group: 4, channels: [['Violin', 'DI']] },
  dj: { name: 'DJ', group: 4, channels: [['DJ L', 'DI'], ['DJ R', 'DI']] },
  tracks: { name: 'Laptop', group: 4, channels: [['Tracks L', 'DI'], ['Tracks R', 'DI']] },
};
/** The musicians you can add, in the order of the buttons ('' = other). */
export const MUSICIANS: [key: string, name: string][] = [
  ...(['vocals', 'guitar', 'acoustic', 'bass', 'upright', 'keys', 'drums', 'percussion', 'sax', 'trumpet', 'trombone', 'violin', 'dj', 'tracks'] as const).map((k): [string, string] => [k, MORE[k]?.name ?? PRESET_NAME[k]]),
  ['', 'Other musician'],
];
export const GEAR: [kind: MakerKind, name: string][] = [
  ['wedge', 'Wedge'], ['iem', 'IEM pack'], ['amp', 'Amp'], ['di', 'DI box'], ['riser', 'Riser'], ['power', 'Power drop'], ['speaker', 'PA speaker'],
];
const GEAR_SPOT: Record<string, [number, number]> = { wedge: [0.5, 0.9], iem: [0.62, 0.6], amp: [0.5, 0.12], di: [0.5, 0.5], riser: [0.5, 0.26], power: [0.94, 0.08], speaker: [0.96, 0.9] };
/** A drum riser: 8 × 8 ft, drawn to scale. */
export const RISER = 244;

const isKey = (k: unknown): k is string => typeof k === 'string' && MUSICIANS.some(([m]) => m === k);
export const nameOf = (key: string) => MUSICIANS.find(([k]) => k === key)?.[1] ?? 'Other musician';
const gearName = (kind: MakerKind) => GEAR.find(([k]) => k === kind)?.[1] ?? '';
/** What an item is called on the page, to the eye and to a screen reader. */
export const calledOf = (i: PlotThing, say: Say) => i.label || say(i.kind === 'player' ? nameOf(i.key) : gearName(i.kind));
let seq = 0;
const nid = () => `p${++seq}`;

export const emptySheet = (metric = false): PlotSheet => ({ band: '', event: '', contact: '', notes: '', ...stageOf(24, 16, metric), items: [], inputs: [] });
/** The US and its territories read feet. The visitor's region says; without one, the page's language (English: feet). */
export function metricFor(langs: readonly string[], page: string): boolean {
  for (const l of langs) {
    const region = /[-_]([A-Za-z]{2})\b/.exec(l || '')?.[1]?.toUpperCase();
    if (region) return !['US', 'PR', 'VI', 'GU', 'MP', 'AS'].includes(region);
  }
  return page !== 'en';
}
/** Feet to centimeters; in a metric country the nearest half meter. */
export function stageOf(widthFt: number, depthFt: number, metric: boolean) {
  const cm = (ft: number) => (metric ? Math.round((ft * 30.48) / 50) * 50 : Math.round(ft * 30.48));
  return { width: cm(widthFt), depth: cm(depthFt) };
}
/** Centimeters as the reader writes them: half feet, or meters with one decimal. */
export const lengthOf = (cm: number, metric: boolean) => (metric ? Math.round(cm / 10) / 10 : Math.round((cm / 30.48) * 2) / 2);
export const cmOf = (n: number, metric: boolean) => Math.min(SIZE.max, Math.max(SIZE.min, Math.round(metric ? n * 100 : n * 30.48)));

const clamp = (v: number) => Math.min(0.97, Math.max(0.03, v));
/** As a link keeps it. */
const spot = (v: number) => Math.round(clamp(v) * 1000) / 1000;
/** The monitor mixes, in the order they were added: the number on the wedge is its place here. */
export const mixes = (s: PlotSheet) => s.items.filter((i) => i.kind === 'wedge' || i.kind === 'iem');
export const mixNumber = (s: PlotSheet, id: string) => mixes(s).findIndex((i) => i.id === id) + 1;

const groupOf = (i: PlotThing) => MORE[i.key]?.group ?? deskGroup({ id: i.id, kind: 'player', x: 0, y: 0, instrument: i.key || undefined, lead: i.lead });
const voice = (i: PlotThing, say: Say): PlotChannel => ({
  id: nid(), itemId: i.id, group: i.lead ? 5 : 6,
  ...(i.lead ? { source: say('Lead vox'), mic: 'Beta 58' } : { source: `${say('Vox')} (${calledOf(i, say)})`.slice(0, MAX.text), mic: 'SM58' }),
});
/** The usual channels of an item, as the app adds them, plus the microphone of a musician who sings. */
function channelsOf(i: PlotThing, say: Say): PlotChannel[] {
  if (i.kind === 'di') return [{ id: nid(), source: say('DI box'), mic: 'DI', itemId: i.id, group: 4 }];
  if (i.kind !== 'player') return [];
  const own = MORE[i.key]?.channels.map(([source, mic]) => ({ source, mic })) ?? (i.key ? channelsForItem({ id: i.id, kind: 'player', x: 0, y: 0, instrument: i.key, lead: i.lead }) : []);
  const list = own.map(({ source, mic }) => ({ id: nid(), source: say(source), mic, itemId: i.id, group: groupOf(i) }));
  return i.sings ? [...list, voice(i, say)] : list;
}
const insert = (inputs: PlotChannel[], added: PlotChannel[]) =>
  added.reduce((list, c) => (list.length >= MAX.inputs ? list : insertChannels(list, [c], c.group, (x) => x.group)), inputs);

/* ── where everybody stands: the app's rules (src/lib/stageLayout.ts), not a copy ── */

const ruled = (i: PlotThing) => ({ ...asPlotItem({ ...i, instrument: i.key }), ...(i.kind === 'riser' ? { widthM: RISER / 100, depthM: RISER / 100 } : {}) });
/** Every musician at their usual place still: nobody was moved by hand. */
function untouched(s: PlotSheet) {
  const players = s.items.filter((i) => i.kind === 'player').map(ruled);
  const to = spotsFor(players, s.width / 100, s.depth / 100);
  return players.every((p) => Math.abs(p.x - to.get(p.id)!.x) < 0.004 && Math.abs(p.y - to.get(p.id)!.y) < 0.004);
}
/** Musicians to their usual places, their monitors and riser with them; an amp stays by whoever it was beside. */
function inPlace(s: PlotSheet): PlotSheet {
  const placed = new Map(arrange({ id: 'm', name: '', widthM: s.width / 100, depthM: s.depth / 100, items: s.items.map(ruled) }).items.map((i) => [i.id, i]));
  const players = s.items.filter((i) => i.kind === 'player');
  const items = s.items.map((i) => {
    if (i.kind !== 'amp') { const to = placed.get(i.id)!; return { ...i, x: spot(to.x), y: spot(to.y) }; }
    const by = [...players].sort((a, b) => Math.hypot(a.x - i.x, a.y - i.y) - Math.hypot(b.x - i.x, b.y - i.y))[0];
    const to = by && placed.get(by.id);
    if (!to) return i;
    let x = i.x + to.x - by.x;
    // (and inside the drawing: an amp at the very back was cut by its edge).
    const y = Math.max(0.07, i.y + to.y - by.y);
    // Not on somebody's monitor: towards the middle until it has 90 cm to itself.
    const taken = () => [...placed.values()].some((p) => p.id !== i.id && p.kind !== 'riser' && p.kind !== 'stand' && Math.hypot(((p.x - x) * s.width) / 100, ((p.y - y) * s.depth) / 100) < 0.9);
    for (let n = 0; n < 6 && taken(); n++) x += x < 0.5 ? 0.03 : -0.03;
    return { ...i, x: spot(x), y: spot(y) };
  });
  return { ...s, items };
}

const hasLead = (s: PlotSheet) => s.items.some((i) => i.lead);
type Extra = Partial<Pick<PlotThing, 'x' | 'y' | 'rot' | 'lead' | 'sings' | 'label' | 'who' | 'wants' | 'of'>>;
/** A musician ("bass") or a piece of gear ("wedge") on the stage, with its channels. Without a place it takes the nearest free one. */
export function add(s: PlotSheet, what: { key: string } | { kind: MakerKind }, say: Say, extra: Extra = {}, gap = 0): { sheet: PlotSheet; id: string } | null {
  if (s.items.length >= MAX.items) return null;
  const kind: MakerKind = 'key' in what ? 'player' : what.kind, key = 'key' in what ? what.key : '';
  const [px, py] = kind === 'player' ? [0.5, 0.5] : GEAR_SPOT[kind];
  // A riser goes under somebody: it takes its place without looking for a free one.
  const others = s.items.filter((i) => i.kind !== 'riser');
  const given = extra.x != null && extra.y != null;
  let spot = given ? { x: extra.x!, y: extra.y! } : kind === 'player' || kind === 'riser' ? { x: px, y: py } : freeSpot(others, { x: px, y: py }, s.width / s.depth, gap);
  let item: PlotThing = {
    id: nid(), kind, key, rot: 0, label: kind === 'player' && key ? say(nameOf(key)) : '',
    ...(key === 'vocals' && !hasLead(s) ? { lead: true } : {}), ...(kind === 'wedge' || kind === 'iem' ? { who: '', wants: '' } : {}), ...extra, ...spot,
  };
  if (item.lead && key === 'vocals' && !extra.label) item.label = say('Lead vox');
  if (!item.lead) delete item.lead;
  if (!item.sings) delete item.sings;
  const sheet = { ...s, inputs: insert(s.inputs, channelsOf(item, say)) };
  // A musician: everyone in place again while nobody was moved by hand, else only the new one, at theirs or beside it.
  if (kind === 'player' && !given) {
    if (untouched(s)) return { id: item.id, sheet: withMonitor(inPlace({ ...sheet, items: [...s.items, item] }), item, say) };
    const want = spotsFor([...s.items, item].filter((i) => i.kind === 'player').map(ruled), s.width / 100, s.depth / 100).get(item.id)!;
    spot = freeSpot(others, want, s.width / s.depth, gap);
    item = { ...item, ...spot };
  }
  const added = { ...sheet, items: [...s.items, item] };
  return { id: item.id, sheet: kind === 'player' && !given ? withMonitor(added, item, say) : added };
}
/** A musician added by hand brings their monitor, just downstage of them. */
function withMonitor(s: PlotSheet, p: PlotThing, say: Say): PlotSheet {
  if (s.items.length >= MAX.items) return s;
  const to = monitorSpot(s.items.map(ruled), ruled(p), s.width / 100, s.depth / 100);
  return { ...s, items: [...s.items, { id: nid(), kind: 'wedge', key: '', label: '', rot: 0, who: calledOf(p, say), wants: '', of: p.id, x: spot(to.x), y: spot(to.y) }] };
}
export const remove = (s: PlotSheet, id: string): PlotSheet => ({ ...s, items: s.items.filter((i) => i.id !== id && i.of !== id), inputs: s.inputs.filter((c) => c.itemId !== id) });
const patch = (s: PlotSheet, id: string, p: Partial<PlotThing>): PlotSheet => ({ ...s, items: s.items.map((i) => (i.id === id ? { ...i, ...p } : i)) });
export const move = (s: PlotSheet, id: string, x: number, y: number) => patch(s, id, { x: clamp(x), y: clamp(y) });
export const turn = (s: PlotSheet, id: string) => patch(s, id, { rot: ((s.items.find((i) => i.id === id)?.rot ?? 0) + 1) % 8 });
export const setMix = (s: PlotSheet, id: string, p: { who?: string; wants?: string }) => patch(s, id, p);
/** A new name also goes on the microphone and on the mix that carried the old one: "Vox (Guitar)" → "Vox (Nico)". */
export function rename(s: PlotSheet, id: string, label: string, say: Say): PlotSheet {
  const was = s.items.find((i) => i.id === id);
  if (!was) return s;
  const mic = (i: PlotThing) => `${say('Vox')} (${calledOf(i, say)})`.slice(0, MAX.text);
  const now: PlotThing = { ...was, label: label.slice(0, MAX.text) };
  const old = calledOf(was, say), mine = was.kind === 'player' && s.items.filter((i) => i.kind === 'player' && calledOf(i, say) === old).length === 1;
  const items = s.items.map((i) => (i.id === id ? now : mine && i.who === old ? { ...i, who: calledOf(now, say) } : i));
  return { ...s, items, inputs: s.inputs.map((c) => (c.itemId === id && c.source === mic(was) ? { ...c, source: mic(now) } : c)) };
}
/** A player who also sings gets a microphone; the first voice on the stage is the lead. */
export function setSings(s: PlotSheet, id: string, on: boolean, say: Say): PlotSheet {
  const it = s.items.find((i) => i.id === id);
  if (!it || it.kind !== 'player' || it.key === 'vocals' || !!it.sings === on) return s;
  if (!on) return { ...patch(s, id, { sings: undefined, lead: undefined }), inputs: s.inputs.filter((c) => !(c.itemId === id && (c.group === 5 || c.group === 6))) };
  const lead = !hasLead(s), now = { ...it, sings: true, lead };
  return { ...patch(s, id, { sings: true, lead }), inputs: insert(s.inputs, [voice(now, say)]) };
}

export const addChannel = (s: PlotSheet): PlotSheet => (s.inputs.length >= MAX.inputs ? s : { ...s, inputs: [...s.inputs, { id: nid(), source: '', mic: '', itemId: '', group: 9 }] });
export const removeChannel = (s: PlotSheet, id: string): PlotSheet => ({ ...s, inputs: s.inputs.filter((c) => c.id !== id) });
export const editChannel = (s: PlotSheet, id: string, p: { source?: string; mic?: string }): PlotSheet => ({ ...s, inputs: s.inputs.map((c) => (c.id === id ? { ...c, ...p } : c)) });

/* ── the bands to start from ── */

type Put = [what: string, x: number, y: number, more?: Extra & { mix?: string }];
const G = (k: string) => (KINDS as readonly string[]).includes(k);
export const TEMPLATES: { id: string; name: string; size: [number, number]; put: Put[] }[] = [
  { id: 'rock4', name: '4-piece rock', size: [24, 16], put: [
    ['riser', 0.5, 0.27], ['drums', 0.5, 0.25], ['amp', 0.16, 0.15], ['bass', 0.16, 0.4], ['amp', 0.84, 0.15], ['guitar', 0.84, 0.4, { sings: true, lead: false }], ['vocals', 0.5, 0.64, { lead: true }],
    ['wedge', 0.5, 0.88, { mix: 'vocals' }], ['wedge', 0.84, 0.7, { mix: 'guitar' }], ['wedge', 0.16, 0.7, { mix: 'bass' }], ['wedge', 0.5, 0.45, { mix: 'drums' }]] },
  { id: 'rock5', name: '5-piece with keys', size: [28, 18], put: [
    ['riser', 0.5, 0.25], ['drums', 0.5, 0.23], ['amp', 0.27, 0.12], ['bass', 0.27, 0.35], ['amp', 0.86, 0.15], ['guitar', 0.86, 0.38], ['keys', 0.11, 0.56, { sings: true, lead: false }], ['vocals', 0.5, 0.63, { lead: true }],
    ['wedge', 0.5, 0.88, { mix: 'vocals' }], ['wedge', 0.86, 0.68, { mix: 'guitar' }], ['wedge', 0.3, 0.64, { mix: 'bass' }], ['wedge', 0.11, 0.84, { mix: 'keys' }], ['wedge', 0.5, 0.45, { mix: 'drums' }]] },
  { id: 'trio', name: 'Power trio', size: [20, 14], put: [
    ['drums', 0.5, 0.26], ['amp', 0.17, 0.16], ['guitar', 0.25, 0.52, { sings: true, lead: true }], ['amp', 0.83, 0.16], ['bass', 0.75, 0.52, { sings: true, lead: false }],
    ['wedge', 0.25, 0.84, { mix: 'guitar' }], ['wedge', 0.75, 0.84, { mix: 'bass' }], ['wedge', 0.5, 0.48, { mix: 'drums' }]] },
  { id: 'duo', name: 'Acoustic duo', size: [16, 12], put: [
    ['acoustic', 0.33, 0.45, { sings: true, lead: false }], ['vocals', 0.67, 0.45, { lead: true }], ['wedge', 0.33, 0.78, { mix: 'acoustic' }], ['wedge', 0.67, 0.78, { mix: 'vocals' }]] },
  { id: 'solo', name: 'Solo with guitar', size: [12, 8], put: [
    ['acoustic', 0.5, 0.42, { sings: true, lead: true }], ['wedge', 0.5, 0.78, { mix: 'acoustic' }], ['power', 0.1, 0.14]] },
  { id: 'jazz', name: 'Jazz quartet', size: [20, 14], put: [
    ['keys', 0.17, 0.42], ['upright', 0.43, 0.3], ['drums', 0.76, 0.32], ['sax', 0.5, 0.62], ['wedge', 0.5, 0.87, { mix: 'sax' }], ['wedge', 0.17, 0.74, { mix: 'keys' }], ['wedge', 0.76, 0.55, { mix: 'drums' }], ['wedge', 0.43, 0.55, { mix: 'upright' }]] },
  { id: 'party', name: 'Wedding band with horns', size: [32, 20], put: [
    ['riser', 0.5, 0.23], ['drums', 0.5, 0.21], ['amp', 0.3, 0.1], ['bass', 0.3, 0.32], ['amp', 0.7, 0.1], ['guitar', 0.7, 0.32], ['keys', 0.1, 0.42], ['sax', 0.81, 0.46], ['trumpet', 0.92, 0.46], ['vocals', 0.42, 0.62, { lead: true }], ['vocals', 0.58, 0.62, { lead: false }],
    ['wedge', 0.42, 0.88, { mix: 'vocals' }], ['wedge', 0.58, 0.88, { mix: 'vocals2' }], ['wedge', 0.72, 0.62, { mix: 'guitar' }], ['wedge', 0.28, 0.62, { mix: 'bass' }], ['wedge', 0.1, 0.74, { mix: 'keys' }], ['wedge', 0.865, 0.76, { mix: 'sax' }], ['wedge', 0.92, 0.72, { mix: 'trumpet' }], ['iem', 0.6, 0.16, { mix: 'drums' }]] },
  { id: 'blank', name: 'Empty stage', size: [24, 16], put: [] },
];
/** The band of a template on its stage. What you already wrote (band, event, contact, notes) stays. */
export function fromTemplate(id: string, say: Say, metric: boolean, keep?: PlotSheet): PlotSheet {
  const t = TEMPLATES.find((x) => x.id === id) ?? TEMPLATES[0];
  let s: PlotSheet = { ...emptySheet(metric), ...stageOf(t.size[0], t.size[1], metric) };
  if (keep) s = { ...s, band: keep.band, event: keep.event, contact: keep.contact, notes: keep.notes };
  const names: Record<string, string> = {}, ids: Record<string, string> = {};
  for (const [what, x, y, { mix, ...more } = {}] of t.put) {
    const to = add(s, G(what) ? { kind: what as MakerKind } : { key: what }, say, { x, y, ...more, ...(mix ? { who: names[mix], of: ids[mix] } : {}) });
    if (!to) break;
    s = to.sheet;
    const it = s.items[s.items.length - 1];
    if (it.kind === 'player') {
      const k = names[what] ? `${what}2` : what;
      names[k] = it.label;
      ids[k] = it.id;
    }
  }
  // Who stands where, and each one's monitor just downstage of them, are the app's.
  return inPlace(s);
}

/** A starting point nobody has changed yet, whatever is written around the stage. */
export const isExample = (s: PlotSheet, say: Say, metric: boolean) => TEMPLATES.some((t) => encode(fromTemplate(t.id, say, metric, s)) === encode(s));

/* ── in a link, in this browser ── */

/** Notes: six lines at most, so they always fit on the page. What comes after the sixth joins it: nobody's words are dropped. */
export const cleanNotes = (v: unknown) => {
  if (typeof v !== 'string') return '';
  const lines = v.slice(0, MAX.notes * 4).replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(ODD, '').split('\n'), top = lines.slice(0, MAX.noteLines - 1);
  if (lines.length > top.length) top.push(lines.slice(top.length).filter((x, i) => !i || x).join(' '));
  return [...top.join('\n')].slice(0, MAX.notes).join('');
};
/** A sheet as a short list: positions in thousandths, a channel's item by its place. */
const short = (s: PlotSheet) => [1, s.band, s.event, s.contact, s.notes, s.width, s.depth,
  s.items.map((i) => [KINDS.indexOf(i.kind), i.key, i.label, Math.round(i.x * 1000), Math.round(i.y * 1000), i.rot, (i.lead ? 1 : 0) + (i.sings ? 2 : 0), ...(i.kind === 'wedge' || i.kind === 'iem' ? [i.who ?? '', i.wants ?? '', ...(i.of && s.items.some((o) => o.id === i.of) ? [s.items.findIndex((o) => o.id === i.of)] : [])] : [])]),
  s.inputs.map((c) => [c.source, c.mic, s.items.findIndex((i) => i.id === c.itemId), c.group])];

/** Whatever came in, as a sheet that keeps to the limits; null when it is no plot at all. */
export function clean(v: unknown): PlotSheet | null {
  if (!Array.isArray(v) || v[0] !== 1 || !Array.isArray(v[7]) || !Array.isArray(v[8])) return null;
  const items: PlotThing[] = [];
  const at: (string | undefined)[] = [];
  const owners: [PlotThing, number][] = [];
  for (const raw of arr(v[7]).slice(0, MAX.items)) {
    const [k, key, label, x, y, rot, flags, who, wants, of] = arr(raw);
    const kind = typeof k === 'number' ? KINDS[k] : undefined;
    if (!kind) { at.push(undefined); continue; }
    const player = kind === 'player', inst = player && isKey(key) ? key : '', f = num(flags, 0, 3, 0) | 0;
    const item: PlotThing = { id: nid(), kind, key: inst, label: line(label, MAX.text), x: clamp(num(x, 0, 1000, 500) / 1000), y: clamp(num(y, 0, 1000, 500) / 1000), rot: num(rot, 0, 7, 0) | 0 };
    if (player && f & 1) item.lead = true;
    if (player && f & 2 && inst !== 'vocals') item.sings = true;
    if (kind === 'wedge' || kind === 'iem') { item.who = line(who, MAX.text); item.wants = line(wants, MAX.line); }
    if ((kind === 'wedge' || kind === 'iem') && typeof of === 'number') owners.push([item, of]);
    items.push(item);
    at.push(item.id);
  }
  for (const [item, n] of owners) if (at[n]) item.of = at[n];
  const inputs = arr(v[8]).slice(0, MAX.inputs).map((raw): PlotChannel => {
    const [source, mic, n, group] = arr(raw);
    return { id: nid(), source: line(source, MAX.text), mic: line(mic, MAX.text), itemId: (typeof n === 'number' && at[n]) || '', group: num(group, 0, 9, 9) | 0 };
  });
  return { band: line(v[1], MAX.line), event: line(v[2], MAX.line), contact: line(v[3], MAX.line), notes: cleanNotes(v[4]), width: Math.round(num(v[5], SIZE.min, SIZE.max, 732)), depth: Math.round(num(v[6], SIZE.min, SIZE.max, 488)), items, inputs };
}

export const encode = (s: PlotSheet) => pack(short(s));
export const decode = (code: unknown): PlotSheet | null => clean(unpack(code, MAX.code));
/** "#plot=…" is the plot itself. A browser never sends what follows a # to the server; the page's first script (content/render.ts, own-link) takes it off the address before anything else runs. */
export const HASH = '#plot=';
export const linkOf = (page: string, s: PlotSheet) => linkTo(page, HASH, encode(s));
export const fromHash = (hash: unknown) => (typeof hash === 'string' && hash.startsWith(HASH) ? decode(hash.slice(HASH.length)) : null);
