/**
 * Rider & stage for a gig (migration 092, table event_stage): the stage plot
 * (one or more layouts, "Full band" / "Trio"), the input list, what the band
 * brings and what the venue provides.
 *
 * Pure helpers shared by the app, the rider PDF and the venue's web page
 * (/rider.html). Rows read from the database are sanitised here, so a bad
 * row never breaks a screen.
 */
import { instrumentKeys } from './instruments';
import { asInputDetails, type InputDetails } from './inputDetails';
import { firstPlot } from './stageLayout';

export type PlotItemKind = 'player' | 'wedge' | 'speaker' | 'di' | ExtraKind;

/**
 * What a venue acts on (plan R4, migration 206): a drum riser, a power drop,
 * a mic stand, an in-ear pack. Drawn and edited like the other items, but
 * stored in event_stage.plot_extras (keyed by plot id), never in `plots`:
 * the apps already installed rebuild `plots` with the kinds they know and
 * would turn a riser into a musician; they never write plot_extras.
 */
export type ExtraKind = 'riser' | 'power' | 'stand' | 'iem';
export const EXTRA_KINDS: readonly ExtraKind[] = ['riser', 'power', 'stand', 'iem'];
export const isExtraKind = (k: PlotItemKind): k is ExtraKind => (EXTRA_KINDS as readonly string[]).includes(k);

export interface PlotItem {
  id: string;
  kind: PlotItemKind;
  /** Two letters, "DR", "VX": drawn by the apps before the icons, and read out. */
  code?: string;
  /** Caption under it: "Drums", "Double bass". */
  label?: string;
  /** 0 = left, 1 = right, seen from the audience side (stage left on the right). */
  x: number;
  /** 0 = back of the stage, 1 = front (the audience is below). */
  y: number;
  /** Highlighted (lead vocal). */
  lead?: boolean;
  /** Instrument key of a player added from a preset ('drums', 'bass'…, src/lib/instruments.ts). */
  instrument?: string;
  /** Sings, whatever they play: has a monitor wherever they stand (src/lib/stageLayout.ts). */
  sings?: boolean;
  /** Wedge: the musician it is for (a player's id); it moves along with them. */
  of?: string;
  /**
   * Riser: size and height in meters (shown in the band's units). A musician, a wedge or the PA: the room they
   * take, when it isn't the usual one (roomOf in src/lib/stageLayout.ts).
   */
  widthM?: number;
  depthM?: number;
  heightM?: number;
  /** Power drop: outlets and the circuit's amps. */
  count?: number;
  amps?: number;
}

export interface StagePlot {
  id: string;
  name: string;
  widthM?: number | null;
  depthM?: number | null;
  items: PlotItem[];
}

export type InputKind = 'mic' | 'di';

export interface InputChannel {
  id: string;
  source: string;
  /** Mic model or "DI". */
  mic: string;
  kind: InputKind;
  /** Who plays it (first name). */
  who: string;
  /** The plot item it was made for: removing the item removes its channels. */
  itemId?: string;
  /**
   * Built from the lineup (lineupKey) and not touched since: "<key>:<index>/<count>".
   * Editing the channel drops it; "<key>:-" marks a list kept after the lineup changed.
   */
  auto?: string;
}

export interface StageData {
  plots: StagePlot[];
  inputs: InputChannel[];
  mixer: string;
  bandBrings: string[];
  venueProvides: string[];
  venueAgreed: boolean;
  /** Stand / 48 V / notes per channel id (migration 205). Absent when none are set. */
  inputDetails?: InputDetails;
  /**
   * Read with the plot_extras column (206): saving writes it even when empty,
   * so removing the last riser sticks. Absent: written only if extras exist.
   */
  extrasLoaded?: boolean;
  /** Day-of-show contact, doors and curfew (206, show_info). Absent: not loaded, not written. */
  showInfo?: ShowInfo;
  /** Monitor mixes (209, monitor_mixes); mix # is the place in the list. Absent: not loaded, not written. */
  monitorMixes?: MonitorMix[];
}

export type MixKind = 'wedge' | 'iem';

/** One monitor mix (plan R7): who hears it, through what, and what they want in it. */
export interface MonitorMix {
  id: string;
  kind: MixKind;
  /** First name, as in the input list's WHO. */
  who: string;
  /** Free text: "More vox, kick". */
  wants: string;
  /** The wedges / IEM packs on the plots that carry this mix (their badge shows its number). */
  itemIds: string[];
}

/** Who the venue calls on the day, and the times the event row doesn't have. */
export interface ShowInfo {
  contactName?: string;
  contactPhone?: string;
  contactRole?: string;
  /** "19:30" */
  doors?: string;
  curfew?: string;
}

/** The database row (snake case). */
export interface StageRow {
  plots: unknown;
  inputs: unknown;
  mixer?: string | null;
  band_brings: unknown;
  venue_provides: unknown;
  venue_agreed?: boolean | null;
  /** Own column (205), only written when there are details. */
  input_details?: unknown;
  /** Own column (206): { "<plot id>": [riser | power | stand | iem, …] }. */
  plot_extras?: unknown;
  /** Own column (206): day-of-show contact, doors, curfew. */
  show_info?: unknown;
  /** Own column (209): [{ id, kind: 'wedge' | 'iem', who, wants, items: [plot item ids] }]. */
  monitor_mixes?: unknown;
}

export const LIMITS = { plots: 6, items: 40, inputs: 96, lines: 40, text: 80, mixes: 24 } as const;
/** What is kept of a plot. `LIMITS.items` is where the editor stops adding; the wedges that come by themselves go on top of it. */
const KEPT = LIMITS.items * 2;

export const EMPTY_STAGE: StageData = {
  plots: [],
  inputs: [],
  mixer: '',
  bandBrings: [],
  venueProvides: [],
  venueAgreed: false,
};

let seq = 0;
/** Short random id for plots, items and channels. */
export const newId = (): string =>
  `${Date.now().toString(36)}${(seq++ % 1296).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const str = (v: unknown, max: number = LIMITS.text): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num01 = (v: unknown, fallback: number): number => {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(1, Math.max(0, n));
};
const metres = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && n > 0 && n <= 100 ? Math.round(n * 10) / 10 : null;
};
const KINDS: PlotItemKind[] = ['player', 'wedge', 'speaker', 'di'];

/** The plots saved before the instrument was written have only its two letters. */
const CODE_KEY: Record<string, string | undefined> = { DR: 'drums', PC: 'percussion', BS: 'bass', DB: 'double-bass', GT: 'guitar', KY: 'keys', VX: 'vocals', SX: 'sax', TP: 'trumpet', TB: 'trombone', VN: 'violin', VC: 'cello', DJ: 'dj' };

const asItem = (v: unknown): PlotItem | null => {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const kind = KINDS.includes(o.kind as PlotItemKind) ? (o.kind as PlotItemKind) : 'player';
  return {
    id: str(o.id, 40) || newId(),
    kind,
    code: str(o.code, 3).toUpperCase() || undefined,
    label: str(o.label, 40) || undefined,
    x: num01(o.x, 0.5),
    y: num01(o.y, 0.5),
    lead: o.lead === true || undefined,
    instrument: kind === 'player' ? str(o.instrument, 20).toLowerCase() || CODE_KEY[str(o.code, 3).toUpperCase()] : undefined,
    ...(kind === 'player' && o.sings === true ? { sings: true } : {}),
    ...(kind === 'wedge' && str(o.of, 40) ? { of: str(o.of, 40) } : {}),
    ...sizeOf(kind === 'di' ? {} : o),
  };
};
/** The room set by hand. */
const sizeOf = (o: Record<string, unknown>): Pick<PlotItem, 'widthM' | 'depthM'> => {
  const widthM = metresUpTo(o.width_m ?? o.widthM, 20);
  const depthM = metresUpTo(o.depth_m ?? o.depthM, 20);
  return { ...(widthM ? { widthM } : {}), ...(depthM ? { depthM } : {}) };
};

const metresUpTo = (v: unknown, max: number): number | undefined => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && n > 0 && n <= max ? Math.round(n * 100) / 100 : undefined;
};
const intIn = (v: unknown, min: number, max: number): number | undefined => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : undefined;
};

const asExtra = (v: unknown): PlotItem | null => {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (!EXTRA_KINDS.includes(o.kind as ExtraKind)) return null;
  const kind = o.kind as ExtraKind;
  const amps = typeof o.amps === 'number' && o.amps >= 5 && o.amps <= 100 ? Math.round(o.amps) : undefined;
  return {
    id: str(o.id, 40) || newId(),
    kind,
    label: str(o.label, 40) || undefined,
    x: num01(o.x, 0.5),
    y: num01(o.y, 0.5),
    ...(kind === 'riser'
      ? { widthM: metresUpTo(o.width_m ?? o.widthM, 20), depthM: metresUpTo(o.depth_m ?? o.depthM, 20), heightM: metresUpTo(o.height_m ?? o.heightM, 3) }
      : {}),
    ...(kind === 'power' ? { count: intIn(o.count, 1, 12) ?? 1, amps } : {}),
  };
};

const asPlot = (v: unknown): StagePlot | null => {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const items = Array.isArray(o.items) ? o.items.map(asItem).filter((i): i is PlotItem => !!i).slice(0, KEPT) : [];
  return {
    id: str(o.id, 40) || newId(),
    name: str(o.name, 30) || 'Full band',
    widthM: metres(o.width_m ?? o.widthM),
    depthM: metres(o.depth_m ?? o.depthM),
    items,
  };
};

const asInput = (v: unknown): InputChannel | null => {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const source = str(o.source, 40);
  const mic = str(o.mic, 30);
  if (!source && !mic) return null;
  const kind: InputKind = o.kind === 'di' || /^di\b/i.test(mic) ? 'di' : 'mic';
  const itemId = str(o.itemId ?? o.item_id, 40);
  const auto = str(o.auto, 24);
  return { id: str(o.id, 40) || newId(), source, mic, kind, who: str(o.who, 30), ...(itemId ? { itemId } : {}), ...(auto ? { auto } : {}) };
};

const asLines = (v: unknown): string[] =>
  Array.isArray(v) ? v.map((x) => str(x)).filter(Boolean).slice(0, LIMITS.lines) : [];

/** A row from event_stage (or the rider page's `stage`), sanitised. */
export function asStageData(row: Partial<StageRow> | null | undefined): StageData {
  if (!row) return { ...EMPTY_STAGE };
  const inputs = Array.isArray(row.inputs) ? row.inputs.map(asInput).filter((i): i is InputChannel => !!i).slice(0, LIMITS.inputs) : [];
  const inputDetails = asInputDetails(row.input_details, inputs.map((c) => c.id));
  const extrasLoaded = !!row.plot_extras && typeof row.plot_extras === 'object' && !Array.isArray(row.plot_extras);
  const extras = extrasLoaded ? (row.plot_extras as Record<string, unknown>) : {};
  const plots = (Array.isArray(row.plots) ? row.plots.map(asPlot).filter((p): p is StagePlot => !!p).slice(0, LIMITS.plots) : []).map((p) => {
    const more = Array.isArray(extras[p.id]) ? (extras[p.id] as unknown[]).map(asExtra).filter((i): i is PlotItem => !!i) : [];
    return more.length ? { ...p, items: [...p.items, ...more].slice(0, KEPT) } : p;
  });
  const showInfo = row.show_info !== undefined && row.show_info !== null ? asShowInfo(row.show_info) : undefined;
  const monitorMixes = row.monitor_mixes !== undefined && row.monitor_mixes !== null ? asMonitorMixes(row.monitor_mixes) : undefined;
  return {
    plots,
    inputs,
    mixer: str(row.mixer, 60),
    bandBrings: asLines(row.band_brings),
    venueProvides: asLines(row.venue_provides),
    venueAgreed: row.venue_agreed === true,
    ...(Object.keys(inputDetails).length ? { inputDetails } : {}),
    ...(extrasLoaded ? { extrasLoaded: true } : {}),
    ...(showInfo ? { showInfo } : {}),
    ...(monitorMixes ? { monitorMixes } : {}),
  };
}

/** The monitor mixes of a row (snake or camel case), sanitised. */
export function asMonitorMixes(v: unknown): MonitorMix[] {
  if (!Array.isArray(v)) return [];
  const out: MonitorMix[] = [];
  for (const x of v) {
    if (!x || typeof x !== 'object') continue;
    const o = x as Record<string, unknown>;
    const who = str(o.who, 30);
    const wants = str(o.wants, 80);
    const ids = Array.isArray(o.items) ? o.items : Array.isArray(o.itemIds) ? o.itemIds : [];
    const itemIds = [...new Set(ids.map((i) => str(i, 40)).filter(Boolean))].slice(0, 12);
    if (!who && !wants && itemIds.length === 0) continue;
    out.push({ id: str(o.id, 40) || newId(), kind: o.kind === 'iem' ? 'iem' : 'wedge', who, wants, itemIds });
    if (out.length >= LIMITS.mixes) break;
  }
  return out;
}

const mixesRow = (list: MonitorMix[]): Record<string, unknown>[] =>
  asMonitorMixes(list).map((m) => ({ id: m.id, kind: m.kind, who: m.who, wants: m.wants, items: m.itemIds }));

/** "M2": the mix a wedge or IEM pack carries, for its badge on the plot. '' when none. */
export function mixBadge(itemId: string, mixes: MonitorMix[] | undefined): string {
  const nums = (mixes ?? []).map((m, i) => (m.itemIds.includes(itemId) ? i + 1 : 0)).filter(Boolean);
  return nums.map((n) => `M${n}`).join(', ');
}

/**
 * Which edge of a wedge / IEM pack its mix badge hangs off: the outer one, away
 * from the centre of the stage where the lead vocal and their caption usually
 * stand (the demo's IEM pack, just left of "Lead vox", covered it).
 */
export const mixBadgeSide = (item: Pick<PlotItem, 'x'>): 'left' | 'right' => (item.x < 0.5 ? 'left' : 'right');

/** The mixes without links to monitors that are no longer on any plot. */
export function pruneMixes(mixes: MonitorMix[] | undefined, plots: StagePlot[]): MonitorMix[] | undefined {
  if (!mixes) return mixes;
  const ids = new Set(plots.flatMap((p) => p.items.filter((i) => i.kind === 'wedge' || i.kind === 'iem').map((i) => i.id)));
  return mixes.map((m) => ({ ...m, itemIds: m.itemIds.filter((id) => ids.has(id)) }));
}

/** The wedges, then the IEM packs of a plot, each left to right. */
export const monitorsOf = (plot: StagePlot | undefined): PlotItem[] => {
  const of = (kind: PlotItemKind) => (plot?.items ?? []).filter((i) => i.kind === kind).sort((a, b) => a.x - b.x || a.y - b.y);
  return [...of('wedge'), ...of('iem')];
};

/**
 * A first mix list from a plot: one mix per wedge and per IEM pack. An IEM
 * pack is named by its caption; a wedge by who stands nearest to it (the WHO
 * of that musician's first channel).
 */
export function mixesFromPlot(plot: StagePlot | undefined, inputs: InputChannel[]): MonitorMix[] {
  const players = playersOf(plot);
  const whoOf = (p: PlotItem | undefined) => (p ? inputs.find((c) => c.itemId === p.id && c.who)?.who ?? '' : '');
  return monitorsOf(plot)
    .slice(0, LIMITS.mixes)
    .map((m) => {
      const near = [...players].sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y))[0];
      return {
        id: newId(),
        kind: m.kind === 'iem' ? ('iem' as const) : ('wedge' as const),
        who: m.kind === 'iem' && m.label ? m.label.slice(0, 30) : whoOf(near),
        wants: '',
        itemIds: [m.id],
      };
    });
}

/** "1 · Wedge · Leo: More vox, kick" (the PDF and the venue's page; `tr` gets 'Wedge' / 'IEM'). */
export function mixText(mix: MonitorMix, index: number, tr: (s: string) => string = (s) => s): string {
  const head = [String(index + 1), tr(mix.kind === 'iem' ? 'IEM' : 'Wedge'), mix.who].filter(Boolean).join(' · ');
  return mix.wants ? `${head}: ${mix.wants}` : head;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The day-of-show details, sanitised (camel or snake case). */
export function asShowInfo(v: unknown): ShowInfo {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const o = v as Record<string, unknown>;
  const time = (x: unknown) => (typeof x === 'string' && TIME.test(x.trim()) ? x.trim() : undefined);
  const out: ShowInfo = {
    contactName: str(o.contact_name ?? o.contactName, 40) || undefined,
    contactPhone: str(o.contact_phone ?? o.contactPhone, 30) || undefined,
    contactRole: str(o.contact_role ?? o.contactRole, 40) || undefined,
    doors: time(o.doors),
    curfew: time(o.curfew),
  };
  return Object.fromEntries(Object.entries(out).filter(([, x]) => x !== undefined)) as ShowInfo;
}

const showInfoRow = (s: ShowInfo): Record<string, string> => {
  const c = asShowInfo(s);
  const out: Record<string, string | undefined> = {
    contact_name: c.contactName,
    contact_phone: c.contactPhone,
    contact_role: c.contactRole,
    doors: c.doors,
    curfew: c.curfew,
  };
  return Object.fromEntries(Object.entries(out).filter(([, x]) => x !== undefined)) as Record<string, string>;
};

const extraRow = (i: PlotItem): Record<string, unknown> => ({
  id: i.id,
  kind: i.kind,
  ...(i.label ? { label: i.label } : {}),
  x: Math.round(i.x * 1000) / 1000,
  y: Math.round(i.y * 1000) / 1000,
  ...(i.widthM ? { width_m: i.widthM } : {}),
  ...(i.depthM ? { depth_m: i.depthM } : {}),
  ...(i.heightM ? { height_m: i.heightM } : {}),
  ...(i.count ? { count: i.count } : {}),
  ...(i.amps ? { amps: i.amps } : {}),
});

/** What gets written to event_stage. */
export function toStageRow(d: StageData): StageRow {
  const extras: Record<string, Record<string, unknown>[]> = {};
  for (const p of d.plots) {
    const list = p.items.filter((i) => isExtraKind(i.kind)).map(extraRow);
    if (list.length) extras[p.id] = list;
  }
  const writeExtras = d.extrasLoaded || Object.keys(extras).length > 0;
  const clean = asStageData({
    plots: d.plots.map((p) => ({ ...p, width_m: p.widthM, depth_m: p.depthM, items: p.items.filter((i) => !isExtraKind(i.kind)) })),
    inputs: d.inputs,
    mixer: d.mixer,
    band_brings: d.bandBrings,
    venue_provides: d.venueProvides,
    venue_agreed: d.venueAgreed,
    input_details: d.inputDetails,
  });
  return {
    plots: clean.plots.map((p) => ({
      id: p.id,
      name: p.name,
      width_m: p.widthM ?? null,
      depth_m: p.depthM ?? null,
      items: p.items.map((i) => ({
        id: i.id,
        kind: i.kind,
        ...(i.code ? { code: i.code } : {}),
        ...(i.label ? { label: i.label } : {}),
        x: Math.round(i.x * 1000) / 1000,
        y: Math.round(i.y * 1000) / 1000,
        ...(i.lead ? { lead: true } : {}),
        ...(i.instrument ? { instrument: i.instrument } : {}),
        // Read by this version on; the apps before it drop them.
        ...(i.sings ? { sings: true } : {}),
        ...(i.of ? { of: i.of } : {}),
        ...(i.widthM ? { width_m: i.widthM } : {}),
        ...(i.depthM ? { depth_m: i.depthM } : {}),
      })),
    })),
    inputs: clean.inputs.map((c) => ({
      id: c.id,
      source: c.source,
      mic: c.mic,
      kind: c.kind,
      who: c.who,
      ...(c.itemId ? { itemId: c.itemId } : {}),
      ...(c.auto ? { auto: c.auto } : {}),
    })),
    mixer: clean.mixer || null,
    band_brings: clean.bandBrings,
    venue_provides: clean.venueProvides,
    venue_agreed: clean.venueAgreed,
    ...(clean.inputDetails ? { input_details: clean.inputDetails } : {}),
    ...(writeExtras ? { plot_extras: asStageDataExtras(d, extras) } : {}),
    ...(d.showInfo !== undefined ? { show_info: showInfoRow(d.showInfo) } : {}),
    ...(d.monitorMixes !== undefined ? { monitor_mixes: mixesRow(d.monitorMixes) } : {}),
  };
}

/** Extras of the plots that are kept (limits applied as on reading). */
const asStageDataExtras = (d: StageData, extras: Record<string, Record<string, unknown>[]>): Record<string, Record<string, unknown>[]> => {
  const ids = new Set(d.plots.slice(0, LIMITS.plots).map((p) => p.id));
  const out: Record<string, Record<string, unknown>[]> = {};
  for (const [id, list] of Object.entries(extras)) {
    if (!ids.has(id)) continue;
    const clean = list.map(asExtra).filter((i): i is PlotItem => !!i).map(extraRow).slice(0, KEPT);
    if (clean.length) out[id] = clean;
  }
  return out;
};

/**
 * The desk channels of a plot item, for its badge on the drawing: "1–3",
 * "5, 7"; runs of three or more joined with a dash. '' when it has none.
 */
export function channelNumbers(itemId: string, inputs: InputChannel[]): string {
  const nums = inputs.map((c, i) => (c.itemId === itemId ? i + 1 : 0)).filter(Boolean);
  const parts: string[] = [];
  for (let i = 0; i < nums.length; ) {
    let j = i;
    while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++;
    if (j - i >= 2) parts.push(`${nums[i]}–${nums[j]}`);
    else for (let k = i; k <= j; k++) parts.push(String(nums[k]));
    i = j + 1;
  }
  return parts.join(', ');
}

/** True when nothing has been filled in. */
export const isStageEmpty = (d: StageData): boolean =>
  d.plots.every((p) => p.items.length === 0) && d.inputs.length === 0 && d.bandBrings.length === 0 && d.venueProvides.length === 0;

/** "01", "02"… */
export const channelLabel = (index: number): string => String(index + 1).padStart(2, '0');

/** Players on a plot. */
export const playersOf = (plot: StagePlot | undefined): PlotItem[] => (plot?.items ?? []).filter((i) => i.kind === 'player');

/** "6 × 4 m" or ''. */
export const stageSize = (plot: StagePlot | undefined): string =>
  plot?.widthM && plot?.depthM ? `${fmtM(plot.widthM)} × ${fmtM(plot.depthM)} m` : '';
const fmtM = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** Moves an item to a new spot, kept inside the stage. */
export function moveItem(plot: StagePlot, itemId: string, x: number, y: number): StagePlot {
  return {
    ...plot,
    items: plot.items.map((i) => (i.id === itemId ? { ...i, x: num01(x, i.x), y: num01(y, i.y) } : i)),
  };
}

/** Moves a channel from one position to another. */
export function moveInput(list: InputChannel[], from: number, to: number): InputChannel[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = list.slice();
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it);
  return next;
}

// ------------------------------------------------------- starter from lineup --

type Tr = (english: string, vars?: Record<string, string | number>) => string;
const plain: Tr = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? '')) : s);

/** Two-letter code for an instrument key. */
export function instrumentCode(key: string | null | undefined): string {
  switch (key) {
    case 'drums': return 'DR';
    case 'percussion': return 'PC';
    case 'bass': return 'BS';
    case 'double-bass': return 'DB';
    case 'guitar': return 'GT';
    case 'keys': return 'KY';
    case 'vocals': return 'VX';
    case 'sax': return 'SX';
    case 'trumpet': return 'TP';
    case 'trombone': return 'TB';
    case 'violin': return 'VN';
    case 'cello': return 'VC';
    case 'dj': return 'DJ';
    default: return (key || '?').replace(/[^a-z]/gi, '').slice(0, 2).toUpperCase() || '?';
  }
}

export interface LineupPlayer {
  /** "Marta C." */
  name: string;
  /** Free text: "Guitar / Backing vocals", "Keys · Band leader". */
  instrument?: string | null;
}

/** First name, for the WHO column. */
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/**
 * A first plot and input list from the gig's lineup (admins see it as a
 * suggestion until they save it). Everyone stands where their instrument
 * usually does, with a monitor for who is at the front or sings
 * (src/lib/stageLayout.ts). No PA: it is the venue's, or added by hand.
 */
export function starterStage(lineup: LineupPlayer[], t: Tr = plain, size: { widthM: number; depthM: number } = { widthM: 6, depthM: 4 }): StageData {
  const items: PlotItem[] = [];
  // Channels in the usual desk order: drums, bass, guitars, keys, others, vocals.
  const inputs: { c: InputChannel; group: number }[] = [];
  let group = 4;
  // Channels made for the player being placed (linked to its circle).
  let itemId = '';
  const ch = (source: string, mic: string, who: string, kind: InputKind = /^di\b/i.test(mic) ? 'di' : 'mic') =>
    inputs.push({ c: { id: newId(), source, mic, kind, who, itemId }, group });

  // Lead vocal first in front, the drummer centre back, then the rest.
  const players = lineup.map((p) => ({ ...p, keys: instrumentKeys(p.instrument) }));
  const order = [...players].sort((a, b) => rank(a.keys[0]) - rank(b.keys[0]));
  let leadTaken = false;
  let guitars = 0;
  for (const p of order) {
    const key = p.keys[0] ?? '';
    const who = firstName(p.name);
    const sings = p.keys.includes('vocals');
    let lead = false;
    const typed = p.instrument ? p.instrument.split(/[·/,]/)[0].trim() : '';
    // The instrument's own short name; what the band wrote, when the app doesn't know it.
    const label = PLOT_NAMES.includes(key) ? presetName(key, t) : typed;
    itemId = newId();
    group = key === 'drums' ? 0 : key === 'bass' || key === 'double-bass' ? 1 : key === 'guitar' ? 2 : key === 'keys' ? 3 : 4;
    if (key === 'drums') {
      ch(t('Kick'), 'Beta 52', who);
      ch(t('Snare'), 'SM57', who);
      ch(t('OH L'), 'C414', who);
      ch(t('OH R'), 'C414', who);
    } else if (key === 'bass' || key === 'double-bass') {
      ch(t('Bass'), 'DI', who);
    } else if (key === 'guitar') {
      guitars += 1;
      ch(guitars === 1 ? t('Guitar') : t('Guitar 2'), 'SM57', who);
    } else if (key === 'keys') {
      ch(t('Keys L'), 'DI', who);
      ch(t('Keys R'), 'DI', who);
    } else if (key === 'vocals' && !leadTaken) {
      leadTaken = true;
      lead = true;
    } else if (key && key !== 'vocals') {
      ch(typed || key, key === 'dj' ? 'DI' : 'SM57', who);
    }
    items.push({ id: itemId, kind: 'player', code: instrumentCode(key), label: label || undefined, x: 0.5, y: 0.5, ...(lead ? { lead: true } : {}), ...(key ? { instrument: key } : {}), ...(sings ? { sings: true } : {}) });
    if (sings) {
      group = lead ? 5 : 6;
      if (lead) ch(t('Lead vox'), 'Beta 58', who);
      else ch(t('Bvx {n}', { n: inputs.filter((x) => x.group === 6).length + 1 }), 'SM58', who);
    }
  }
  // Remembers the lineup it was built from (lineupInputsOffer).
  const key = lineupKey(lineup);
  const list = inputs.sort((a, b) => a.group - b.group).map((x) => x.c);
  return {
    ...EMPTY_STAGE,
    plots: items.length > 0 ? [{ id: newId(), name: t('Full band'), widthM: size.widthM, depthM: size.depthM, items }].map((p) => firstPlot(p, newId)) : [],
    inputs: list.map((c, i) => ({ ...c, auto: `${key}:${i}/${list.length}` })),
  };
}

/**
 * Short fingerprint of who plays what on the lineup (first names and
 * instruments, in any order). The input list built from a lineup keeps it,
 * so a later change of the lineup can be noticed.
 */
export function lineupKey(lineup: LineupPlayer[]): string {
  const parts = lineup.map((p) => `${firstName(p.name).toLowerCase()}=${instrumentKeys(p.instrument).join('+')}`).sort();
  let h = 0x811c9dc5;
  for (const ch of parts.join(',')) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

/**
 * The input list made from the lineup's instruments (the channels of the
 * starter stage, in desk order), linked to the players of `plot` that have
 * the same instrument, so removing one from the plot still removes them.
 */
export function inputsFromLineup(lineup: LineupPlayer[], t: Tr = plain, plot?: StagePlot): InputChannel[] {
  const starter = starterStage(lineup, t);
  const made = new Map((starter.plots[0]?.items ?? []).map((i) => [i.id, i] as const));
  const free = playersOf(plot).filter((p) => p.instrument);
  const relink = new Map<string, string | undefined>();
  return starter.inputs.map(({ itemId, ...c }) => {
    if (!itemId) return c;
    if (!relink.has(itemId)) {
      const inst = made.get(itemId)?.instrument;
      const at = inst ? free.findIndex((p) => p.instrument === inst) : -1;
      relink.set(itemId, at >= 0 ? free.splice(at, 1)[0].id : undefined);
    }
    const id = relink.get(itemId);
    return id ? { ...c, itemId: id } : c;
  });
}

const autoParts = (c: InputChannel) => {
  const m = /^(\w+):(?:(\d+)\/(\d+)|-)$/.exec(c.auto ?? '');
  return m ? { key: m[1], index: m[2] != null ? Number(m[2]) : -1, count: m[3] != null ? Number(m[3]) : -1 } : null;
};

/**
 * True when the list is not exactly the one built from a lineup: a channel
 * was edited, added, removed or moved by hand (or the list predates the
 * lineup fingerprint). An empty list has nothing to lose.
 */
export function inputsEditedByHand(inputs: InputChannel[]): boolean {
  if (inputs.length === 0) return false;
  const first = autoParts(inputs[0]);
  return !inputs.every((c, i) => {
    const a = autoParts(c);
    return !!a && !!first && a.key === first.key && a.index === i && a.count === inputs.length;
  });
}

/** A channel the user changed: it no longer counts as built from the lineup. */
export const handEdited = (c: InputChannel): InputChannel => {
  if (!c.auto) return c;
  const { auto: _auto, ...rest } = c;
  return rest;
};

/**
 * What the input list can offer from the lineup:
 * - `build`: the list is empty and the lineup has instruments with channels;
 * - `update`: the list was built from an earlier lineup and differs from the
 *   current one (`edited`: hand edits would be replaced, so ask first);
 * - `none`: nothing to offer (already the lineup's list, kept on purpose,
 *   or no way to tell).
 */
export function lineupInputsOffer(
  inputs: InputChannel[],
  lineup: LineupPlayer[],
  t: Tr = plain,
): { kind: 'none' | 'build' | 'update'; edited: boolean } {
  const edited = inputsEditedByHand(inputs);
  const fresh = starterStage(lineup, t).inputs;
  if (fresh.length === 0) return { kind: 'none', edited };
  if (inputs.length === 0) return { kind: 'build', edited: false };
  const builtFrom = inputs.map(autoParts).find(Boolean)?.key;
  if (!builtFrom || builtFrom === lineupKey(lineup)) return { kind: 'none', edited };
  const same =
    fresh.length === inputs.length &&
    fresh.every((c, i) => c.source === inputs[i].source && c.mic === inputs[i].mic && c.kind === inputs[i].kind && c.who === inputs[i].who);
  return { kind: same ? 'none' : 'update', edited };
}

/** Keeps the list as it is after the lineup changed: no more offers until the lineup changes again. */
export const keepInputs = (inputs: InputChannel[], lineup: LineupPlayer[]): InputChannel[] => {
  const key = lineupKey(lineup);
  return inputs.map((c) => ({ ...c, auto: `${key}:-` }));
};

/** Lead vocal first, then the drummer, then everyone else. */
const rank = (key: string | undefined) =>
  key === 'vocals' ? 0 : key === 'drums' ? 1 : key === 'bass' || key === 'double-bass' ? 2 : key === 'guitar' ? 3 : key === 'keys' ? 4 : 5;

/**
 * A name for a new layout no other layout has (case 314): `base` when free,
 * else "Trio 2", "Trio 3"… Names are compared trimmed and case-blind; a
 * base that already ends in a number counts on from it ("Trio 2" → "Trio 3").
 */
export function nextLayoutName(taken: string[], base: string): string {
  const used = new Set(taken.map((n) => n.trim().toLowerCase()));
  const clean = base.trim() || base;
  if (!used.has(clean.toLowerCase())) return clean;
  const m = clean.match(/^(.*?)\s+(\d+)$/);
  const stem = m ? m[1] : clean;
  for (let n = m ? Number(m[2]) + 1 : 2; n < 1000; n++) {
    const name = `${stem} ${n}`.slice(0, 30);
    if (!used.has(name.toLowerCase())) return name;
  }
  return clean;
}

/** A copy of a plot under a new name ("Trio"). */
export function duplicatePlot(plot: StagePlot, name: string): StagePlot {
  const ids = new Map(plot.items.map((i) => [i.id, newId()]));
  return { ...plot, id: newId(), name, items: plot.items.map((i) => ({ ...i, id: ids.get(i.id)!, ...(i.of ? { of: ids.get(i.of) } : {}) })) };
}

// ------------------------------------------------- instrument presets --

/** Instruments offered when adding a musician to the plot (keys of src/lib/instruments.ts). */
export const PLOT_PRESETS = ['vocals', 'guitar', 'bass', 'double-bass', 'keys', 'drums', 'percussion', 'sax', 'trumpet', 'trombone', 'violin', 'dj'] as const;
export type PlotPreset = (typeof PLOT_PRESETS)[number];
/** The instruments with a name of the app's own (presetName). */
const PLOT_NAMES: readonly string[] = [...PLOT_PRESETS, 'cello'];

/** Name of a preset in the add menu. */
export function presetName(key: string, t: Tr = plain): string {
  switch (key) {
    case 'vocals': return t('Vocals');
    case 'guitar': return t('Guitar');
    case 'bass': return t('Bass');
    case 'keys': return t('Keys');
    case 'drums': return t('Drums');
    case 'percussion': return t('Percussion');
    case 'sax': return t('Sax');
    case 'trumpet': return t('Trumpet');
    case 'double-bass': return t('Double bass');
    case 'trombone': return t('Trombone');
    case 'violin': return t('Violin');
    case 'cello': return t('Cello');
    case 'dj': return t('DJ');
    default: return key;
  }
}

/** Where a preset goes when added without a spot, before the editor finds its place among the others (followEdit). */
const PRESET_SPOT: Record<string, { x: number; y: number }> = {
  drums: { x: 0.5, y: 0.2 },
  bass: { x: 0.25, y: 0.3 },
  guitar: { x: 0.75, y: 0.3 },
  keys: { x: 0.2, y: 0.66 },
  vocals: { x: 0.5, y: 0.66 },
  percussion: { x: 0.8, y: 0.3 },
};

/** A musician from a preset, with the instrument's name under it, still editable. */
export function presetItem(key: string, t: Tr = plain, at?: { x: number; y: number }): PlotItem {
  const spot = at ?? PRESET_SPOT[key] ?? { x: 0.5, y: 0.5 };
  return { id: newId(), kind: 'player', code: instrumentCode(key), label: presetName(key, t), x: spot.x, y: spot.y, instrument: key, ...(key === 'vocals' ? { sings: true } : {}) };
}

/** Closer than this (share of the stage width) and two circles overlap. */
const CROWD = 0.12;

/**
 * The nearest spot to `want` that no item already covers: added from the chip
 * row, a sax or a second guitar used to land on the circle already at its
 * usual place. Steps out in rings and stays on the stage; falls back to
 * `want` when the stage is full.
 */
export function freeSpot(
  items: ReadonlyArray<Pick<PlotItem, 'x' | 'y'>>,
  want: { x: number; y: number },
  /**
   * The drawn stage: `ratio` its width / depth (x and y are fractions of
   * each, so a wide stage packs y tighter), `gap` the least distance between
   * centres as a fraction of its width (a circle and a bit, at its size).
   */
  stage: { ratio?: number; gap?: number } = {},
): { x: number; y: number } {
  const ratio = stage.ratio && stage.ratio > 0 ? stage.ratio : 1;
  const gap = Math.max(CROWD, stage.gap ?? 0);
  const clamp = (v: number) => Math.min(0.94, Math.max(0.06, v));
  // Room under a circle for its caption ("Sax"), inside the stage's edge.
  const clampY = (v: number) => Math.min(0.86, Math.max(0.08, v));
  // Distances in stage widths: y is a fraction of the depth (width / ratio).
  const far = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, (ay - by) / ratio);
  const free = (x: number, y: number) => items.every((i) => far(i.x, i.y, x, y) >= gap);
  if (free(want.x, want.y)) return want;
  for (let ring = 1; ring <= 8; ring++) {
    const r = ring * gap;
    const steps = ring * 8;
    for (let k = 0; k < steps; k++) {
      // Sideways first (same row of the stage), then forward and back.
      const a = (k % 2 ? -1 : 1) * Math.ceil(k / 2) * ((2 * Math.PI) / steps);
      const x = clamp(want.x + r * Math.cos(a));
      const y = clampY(want.y + r * ratio * Math.sin(a));
      if (free(x, y)) return { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 };
    }
  }
  return want;
}

/** Desk order: drums, bass, guitars, keys, others, lead vocal, other vocals; DI boxes with the others. */
const deskGroup = (item: PlotItem | undefined): number => {
  const key = item?.instrument;
  if (!item) return 4;
  if (key === 'drums') return 0;
  if (key === 'bass' || key === 'double-bass') return 1;
  if (key === 'guitar') return 2;
  if (key === 'keys') return 3;
  if (key === 'vocals') return item.lead ? 5 : 6;
  return 4;
};

/**
 * The usual channels for an item: a preset musician's instrument, or a DI box.
 * A generic musician (no instrument), a wedge or a speaker has none.
 */
export function channelsForItem(item: PlotItem, t: Tr = plain): InputChannel[] {
  const make = (source: string, mic: string): InputChannel => ({
    id: newId(),
    source,
    mic,
    kind: /^di\b/i.test(mic) ? 'di' : 'mic',
    who: '',
    itemId: item.id,
  });
  if (item.kind === 'di') return [make(item.label || t('DI box'), 'DI')];
  if (item.kind !== 'player') return [];
  switch (item.instrument) {
    case 'drums':
      return [make(t('Kick'), 'Beta 52'), make(t('Snare'), 'SM57'), make(t('OH L'), 'C414'), make(t('OH R'), 'C414')];
    case 'bass':
    case 'double-bass':
      return [make(t('Bass'), 'DI')];
    case 'guitar':
      return [make(t('Guitar'), 'SM57')];
    case 'keys':
      return [make(t('Keys L'), 'DI'), make(t('Keys R'), 'DI')];
    case 'vocals':
      return [item.lead ? make(t('Lead vox'), 'Beta 58') : make(t('Vox'), 'SM58')];
    case 'dj':
      return [make(t('DJ L'), 'DI'), make(t('DJ R'), 'DI')];
    case undefined:
    case '':
      return [];
    default:
      return [make(item.label || presetName(item.instrument, t), 'SM57')];
  }
}

/**
 * The input list after a plot is saved: the channels of items removed from the
 * plot go, items added get their usual channels in desk order, and every other
 * channel stays exactly as edited (so it stays editable by hand).
 */
export function syncInputs(prev: StagePlot | undefined, next: StagePlot, inputs: InputChannel[], t: Tr = plain): InputChannel[] {
  const before = new Set((prev?.items ?? []).map((i) => i.id));
  const now = new Map(next.items.map((i) => [i.id, i] as const));
  const removed = new Set([...before].filter((id) => !now.has(id)));
  let list = inputs.filter((c) => !c.itemId || !removed.has(c.itemId));
  const added = next.items.filter((i) => !before.has(i.id));
  const linked = new Set(list.map((c) => c.itemId).filter(Boolean));
  for (const item of added) {
    if (linked.has(item.id)) continue;
    const channels = channelsForItem(item, t);
    if (!channels.length) continue;
    const g = deskGroup(item);
    // Before the first channel of a later group (of this plot), else at the end.
    const at = list.findIndex((c) => c.itemId && now.has(c.itemId) && deskGroup(now.get(c.itemId)) > g);
    list = at < 0 ? [...list, ...channels] : [...list.slice(0, at), ...channels, ...list.slice(at)];
  }
  return list.slice(0, LIMITS.inputs);
}
