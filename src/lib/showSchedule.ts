/**
 * Plan R3: what the one-page tech pack (and the venue page) says about the
 * day of the show: who to call, when things happen, which version of the
 * rider this is, and how many monitors and how much power the plot asks for.
 * Pure functions; `tr` translates into the document's language.
 */
import type { Locale } from './i18n';
import type { PlotItem, ShowInfo } from './stagePlot';
import { lengthUnit, toDisplayLength, type StageUnits } from './stageUnits';

type Tr = (source: string, vars?: Record<string, string | number>) => string;

/** The gig's own times (events row). */
export interface ShowTimes {
  loadIn?: string | null;
  soundcheck?: string | null;
  show?: string | null;
  end?: string | null;
}

/**
 * "17:30:00" → "5:30 PM" in English, "17:30" in the other languages (the
 * app's clock per language, as on the event page). Empty when unset.
 */
export const clockFor = (time: string | null | undefined, lang: Locale): string => {
  const m = String(time ?? '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return '';
  const h24 = parseInt(m[1], 10);
  if (lang !== 'en') return `${String(h24).padStart(2, '0')}:${m[2]}`;
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  return m[2] === '00' ? `${h} ${ampm}` : `${h}:${m[2]} ${ampm}`;
};

/** [label, time] for load-in, soundcheck, doors, show (start–end) and curfew, only those set. */
export const scheduleCells = (times: ShowTimes, info: ShowInfo | undefined, lang: Locale, tr: Tr): [string, string][] => {
  const c = (v?: string | null) => clockFor(v, lang);
  const show = c(times.show) ? [c(times.show), c(times.end)].filter(Boolean).join('–') : '';
  const cells: [string, string][] = [
    [tr('Load-in'), c(times.loadIn)],
    [tr('Soundcheck'), c(times.soundcheck)],
    [tr('Doors'), c(info?.doors)],
    [tr('Show'), show],
    [tr('Curfew'), c(info?.curfew)],
  ];
  return cells.filter(([, v]) => !!v);
};

/** "Leo M. · Band leader · +1 (914) 555-0142" */
export const contactLine = (info: ShowInfo | undefined): string =>
  [info?.contactName, info?.contactRole, info?.contactPhone].filter(Boolean).join(' · ');

/** "v4 · replaces v3"; "v1"; empty without a version. */
export const versionLabel = (version: number | null | undefined, tr: Tr): string => {
  if (!version) return '';
  return version > 1 ? tr('v{version} · replaces v{previous}', { version, previous: version - 1 }) : `v${version}`;
};

/** "2 wedges · 1 IEM pack" */
export const monitorsLine = (items: PlotItem[], tr: Tr): string => {
  const wedges = items.filter((i) => i.kind === 'wedge').length;
  const iems = items.filter((i) => i.kind === 'iem').length;
  return [
    wedges ? (wedges === 1 ? tr('1 wedge') : tr('{count} wedges', { count: wedges })) : '',
    iems ? (iems === 1 ? tr('1 IEM pack') : tr('{count} IEM packs', { count: iems })) : '',
  ]
    .filter(Boolean)
    .join(' · ');
};

/** "2 drops · 6 outlets, 20 A (Back wall: 2 × 20 A)" */
export const powerLine = (items: PlotItem[], tr: Tr): string => {
  const drops = items.filter((i) => i.kind === 'power');
  if (!drops.length) return '';
  const outlets = drops.reduce((s, d) => s + (d.count ?? 1), 0);
  const amps = new Set(drops.map((d) => d.amps ?? 0));
  const sameAmps = amps.size === 1 && !amps.has(0) ? ` ${[...amps][0]} A` : '';
  const head = [
    drops.length === 1 ? tr('1 drop') : tr('{count} drops', { count: drops.length }),
    (outlets === 1 ? tr('1 outlet') : tr('{count} outlets', { count: outlets })) + (sameAmps ? `,${sameAmps}` : ''),
  ].join(' · ');
  const placed = drops
    .filter((d) => d.label)
    .map((d) => `${d.label}: ${d.count ?? 1}${d.amps ? ` × ${d.amps} A` : ''}`);
  return placed.length ? `${head} (${placed.join('; ')})` : head;
};

/** "RISER 8 × 8 ft · 1 ft" (size and height in the band's units, when set). */
export const riserText = (item: PlotItem, units: StageUnits, tr: Tr): string => [tr('RISER'), riserSize(item, units)].filter(Boolean).join(' ');

/** "8 × 8 ft · 1 ft", or nothing. */
export const riserSize = (item: PlotItem, units: StageUnits): string => {
  const w = toDisplayLength(item.widthM, units);
  const d = toDisplayLength(item.depthM, units);
  const h = toDisplayLength(item.heightM, units);
  const u = lengthUnit(units);
  return [w && d ? `${w} × ${d} ${u}` : '', h ? `${h} ${u}` : ''].filter(Boolean).join(' · ');
};

/** "2 × 20 A"; "2" without amps. */
export const powerText = (item: PlotItem): string => `${item.count ?? 1}${item.amps ? ` × ${item.amps} A` : ''}`;
