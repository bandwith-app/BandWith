/**
 * Two versions of one section of a stage, in words that tell them apart (case 260): who was added or is gone by
 * name, what changed, what moved. Both sides are read against the stage my editor opened with, else against each
 * other. They never read the same: where the short words would, each thing is said in full, with where it stands.
 */
import { asKept, type StageField } from './stageMerge';
import { detailOf, type MicStand } from './inputDetails';
import { presetName, type PlotItem, type StageData } from './stagePlot';
import { stageSizeIn, type StageUnits } from './stageUnits';
import { powerText, riserSize } from './showSchedule';

type T = (key: string, vars?: Record<string, string | number>) => string;

/** One thing of a section: a layout, an item on it, a channel, a mix. */
interface Entry {
  id: string;
  /** What it is called. */
  name: string;
  /** All that can be read of it but where it stands. */
  full: string;
  at?: { x: number; y: number };
}

/** The sections told entry by entry; the others are short enough to be read whole. */
export type ListedField = Extract<StageField, 'plots' | 'inputs' | 'inputDetails' | 'monitorMixes'>;
export const isListed = (f: StageField): f is ListedField => f === 'plots' || f === 'inputs' || f === 'inputDetails' || f === 'monitorMixes';

const kindName = (i: PlotItem, t: T): string => {
  switch (i.kind) {
    case 'wedge': return t('Wedge');
    case 'speaker': return t('Speaker');
    case 'di': return t('DI box');
    case 'riser': return t('Riser');
    case 'power': return t('Power drop');
    case 'stand': return t('Mic stand');
    case 'iem': return t('IEM pack');
    default: return i.instrument ? presetName(i.instrument, t) : i.code || t('Musician');
  }
};

function itemEntry(i: PlotItem, all: PlotItem[], prefix: string, units: StageUnits, t: T): Entry {
  const owner = i.of ? all.find((x) => x.id === i.of) : undefined;
  const called = i.label || (owner ? `${kindName(i, t)} (${owner.label || kindName(owner, t)})` : kindName(i, t));
  const room = i.kind === 'riser' ? '' : stageSizeIn(i, units);
  const more = [
    i.label && i.kind !== 'player' && i.label !== kindName(i, t) ? kindName(i, t) : '',
    i.kind === 'player' && i.label && i.instrument ? presetName(i.instrument, t) : '',
    i.kind === 'riser' ? riserSize(i, units) : '',
    i.kind === 'power' ? powerText(i) : '',
    i.lead ? t('Lead vocal') : '',
    i.sings ? t('Sings') : '',
    room,
  ].filter((x) => x && x !== called);
  const name = prefix + called;
  return { id: i.id, name, full: more.length ? `${name} (${[...new Set(more)].join(', ')})` : name, at: { x: i.x, y: i.y } };
}

const standName = (s: MicStand, t: T) => (s === 'tall' ? t('Tall') : s === 'short' ? t('Short') : s === 'clip' ? t('Clip') : t('None', { context: 'stand' } as never));

/** The entries of one side; `other` says which layouts both have (an added or removed one is said once, whole). */
function entries(f: ListedField, s: StageData, other: StageData, units: StageUnits, t: T): Entry[] {
  switch (f) {
    case 'plots': {
      const shared = new Set(other.plots.map((p) => p.id));
      const several = s.plots.length > 1 || other.plots.length > 1;
      return s.plots.flatMap((p) => {
        const size = stageSizeIn(p, units);
        const layout: Entry = { id: p.id, name: p.name, full: size ? `${p.name} (${size})` : p.name };
        return shared.has(p.id) ? [layout, ...p.items.map((i) => itemEntry(i, p.items, several ? `${p.name}: ` : '', units, t))] : [layout];
      });
    }
    case 'inputs':
      return s.inputs.map((c) => {
        const name = c.source || c.mic;
        return { id: c.id, name, full: [name, c.source ? c.mic : '', c.who].filter(Boolean).join(' · ') };
      });
    case 'inputDetails':
      // Every channel either side has details for, as each reads it: a default is read too.
      return s.inputs
        .filter((c) => s.inputDetails?.[c.id] || other.inputDetails?.[c.id])
        .map((c) => {
          const d = detailOf(c, s.inputDetails);
          const name = c.source || c.mic;
          const words = [`${t('Stand')}: ${standName(d.stand, t)}`, d.phantom ? '48 V' : '', d.notes].filter(Boolean).join(', ');
          return { id: c.id, name, full: `${name} (${words})` };
        });
    case 'monitorMixes': {
      const items = s.plots.flatMap((p) => p.items);
      return (s.monitorMixes ?? []).map((m) => {
        const name = m.who || t(m.kind === 'iem' ? 'IEM' : 'Wedge');
        const on = m.itemIds.map((id) => items.find((i) => i.id === id)).filter((i): i is PlotItem => !!i).map((i) => itemEntry(i, items, '', units, t).name);
        const words = [m.who ? t(m.kind === 'iem' ? 'IEM' : 'Wedge') : '', m.wants, ...on].filter(Boolean).join(', ');
        return { id: m.id, name, full: words ? `${name} (${words})` : name };
      });
    }
  }
}

const counted = (words: string[]): string =>
  [...new Set(words)]
    .map((w) => {
      const n = words.filter((x) => x === w).length;
      return n > 1 ? `${n} × ${w}` : w;
    })
    .join(', ');

/** With no id in common (a first save from a suggestion has new ones), things are known by name. */
function byName(list: Entry[]): Entry[] {
  const seen: Record<string, number> = {};
  return list.map((e) => {
    seen[e.name] = (seen[e.name] ?? 0) + 1;
    return { ...e, id: `${e.name}\n${seen[e.name]}` };
  });
}

const spot = (e: Entry) => (e.at ? `${Math.round(e.at.x * 1000)},${Math.round(e.at.y * 1000)}` : '');
const percent = (n: number) => Math.round(n * 1000) / 10;

function compare(side: Entry[], ref: Entry[]) {
  const apart = side.length > 0 && ref.length > 0 && !side.some((a) => ref.some((b) => b.id === a.id));
  const [a, b] = apart ? [byName(side), byName(ref)] : [side, ref];
  const before = new Map(b.map((e) => [e.id, e]));
  const now = new Set(a.map((e) => e.id));
  const added = a.filter((e) => !before.has(e.id));
  const gone = b.filter((e) => !now.has(e.id));
  const changed = a.filter((e) => before.has(e.id) && before.get(e.id)!.full !== e.full);
  const moved = a.filter((e) => before.has(e.id) && spot(before.get(e.id)!) !== spot(e));
  const order = (list: Entry[], has: Set<string>) => list.filter((e) => has.has(e.id)).map((e) => e.id).join();
  const reordered = order(a, new Set(before.keys())) !== order(b, now);
  return { a, added, gone, changed, moved, reordered };
}

function words(f: ListedField, c: ReturnType<typeof compare>, t: T): string {
  return [
    c.added.length ? t('Added: {list}', { list: counted(c.added.map((e) => e.full)) }) : '',
    c.gone.length ? t('Without {list}', { list: counted(c.gone.map((e) => e.name)) }) : '',
    c.changed.length ? t('Changed: {title}', { title: counted(c.changed.map((e) => e.full)) }) : '',
    c.moved.length === 1 ? t('1 thing moved: {list}', { list: c.moved[0].name }) : '',
    c.moved.length > 1 ? t('{count} things moved: {list}', { count: c.moved.length, list: counted(c.moved.map((e) => e.name)) }) : '',
    c.reordered && f === 'inputs' ? t('New order: {list}', { list: c.a.map((e) => e.name).join(', ') }) : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** In full: what this side has that the other doesn't, each with where it stands. */
function inFull(side: Entry[], other: Entry[], t: T): string {
  const theirs = new Set(other.map((e) => `${e.full}|${spot(e)}`));
  return side
    .filter((e) => !theirs.has(`${e.full}|${spot(e)}`))
    .map((e) => (e.at ? t('{name}: {x}% from the left, {y}% from the back', { name: e.full, x: percent(e.at.x), y: percent(e.at.y) }) : e.full))
    .join(' · ');
}

/**
 * Both sides of one section. null: nothing that can be read differs. `from`: the stage my editor opened with,
 * null when there is none to read against (offline).
 */
export function stageSides(f: ListedField, from: StageData | null, theirs: StageData, mine: StageData, units: StageUnits, t: T): { theirs: string; mine: string } | null {
  // As each would read once stored, or a dragged item's rounding would read as a move.
  const [was, a, b] = [from && asKept(from), asKept(theirs), asKept(mine)];
  // A suggestion's layouts are not always the stored ones: with none in common, there is nothing to read against.
  const base = was && (!was.plots.length || !a.plots.length || was.plots.some((p) => a.plots.some((q) => q.id === p.id))) ? was : null;
  const side = (s: StageData, other: StageData) => {
    const ref = base ?? other;
    return words(f, compare(entries(f, s, ref, units, t), entries(f, ref, s, units, t)), t) || t('As it was');
  };
  const short = { theirs: side(a, b), mine: side(b, a) };
  if (short.theirs !== short.mine) return short;
  const [ea, eb] = [entries(f, a, b, units, t), entries(f, b, a, units, t)];
  const full = { theirs: inFull(ea, eb, t) || t('As it was'), mine: inFull(eb, ea, t) || t('As it was') };
  return full.theirs !== full.mine ? full : null;
}
