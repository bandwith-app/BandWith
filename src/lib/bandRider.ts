/**
 * The band rider (plan R6, migration 208, table band_stage): one rider per
 * band that every new gig starts from.
 *
 * Copied, never linked (decision D2): a gig keeps its own copy in
 * event_stage, so a rider already sent to a venue does not change when the
 * band rider does. These helpers make the copy in both directions, say how a
 * gig's copy differs ("2 changes for this gig") and what a sent rider needs
 * before its gig is updated (a new version).
 */
import { asStageData, playersOf, toStageRow, type StageData, type StageRow } from './stagePlot';
import { stageSizeIn, type StageUnits } from './stageUnits';

export interface BandRider {
  /** Same shape as a gig's stage; venue agreed and the day of show stay empty. */
  stage: StageData;
  /**
   * The band's usual hospitality / notes: the starting "Notes & terms" of a
   * gig's rider. Admin-only, like the text of a contract: kept in
   * band_stage_terms, apart from the row members read. '' for members.
   */
  terms: string;
}

/** The parts a gig's copy can differ in, in page order. */
export type RiderSection = 'plot' | 'inputs' | 'monitors' | 'mixer' | 'brings' | 'provides';

export const TERMS_MAX = 8000;

/** Hospitality & notes as kept: trimmed, at most TERMS_MAX. */
export const cleanTerms = (v: unknown): string => (typeof v === 'string' ? v.trim().slice(0, TERMS_MAX) : '');

/** A band_stage row, sanitised, with the admin-only terms read apart from it (band_stage_terms). */
export function asBandRider(row: Partial<StageRow> | null | undefined, terms: unknown = ''): BandRider {
  const stage = asStageData(row ? { ...row, plot_extras: row.plot_extras ?? {}, venue_agreed: false, show_info: undefined } : { plot_extras: {} });
  // `monitor_mixes` is absent on a database before 209: then the mixes are not loaded, and not written.
  return { stage, terms: cleanTerms(terms) };
}

/** What gets written to band_stage: every column, so emptying a section sticks. Never the terms (band_stage_terms). */
export function toBandStageRow(rider: BandRider): Record<string, unknown> {
  const { venue_agreed: _agreed, show_info: _show, ...row } = toStageRow({ ...templateOf(rider.stage), extrasLoaded: true });
  return {
    ...row,
    input_details: row.input_details ?? {},
    plot_extras: row.plot_extras ?? {},
  };
}

/** A stage without what belongs to one gig or one lineup. */
const templateOf = (stage: StageData): StageData => {
  const { showInfo: _show, ...rest } = stage;
  return {
    ...rest,
    venueAgreed: false,
    plots: rest.plots.map((p) => ({ ...p, items: p.items.map((i) => ({ ...i })) })),
    inputs: rest.inputs.map(({ auto: _auto, ...c }) => ({ ...c })),
    bandBrings: [...rest.bandBrings],
    venueProvides: [...rest.venueProvides],
    inputDetails: rest.inputDetails ? Object.fromEntries(Object.entries(rest.inputDetails).map(([k, v]) => [k, { ...v }])) : undefined,
    ...(rest.monitorMixes ? { monitorMixes: rest.monitorMixes.map((m) => ({ ...m, itemIds: [...m.itemIds] })) } : {}),
  };
};

/** "Save this gig's rider as the band rider". */
export function bandRiderFromGig(gig: StageData, terms = ''): BandRider {
  return { stage: { ...templateOf(gig), extrasLoaded: true }, terms };
}

/**
 * A gig's copy of the band rider. `keep` is the gig's current stage on
 * "Update gigs coming up": its day of show stays, "the venue agreed" starts
 * again (what was agreed has changed).
 */
export function gigFromBandRider(band: StageData, keep?: StageData | null): StageData {
  const copy = templateOf(band);
  return {
    ...copy,
    inputDetails: copy.inputDetails ?? {},
    extrasLoaded: true,
    venueAgreed: false,
    ...(keep?.showInfo !== undefined ? { showInfo: keep.showInfo } : {}),
  };
}

/** JSON with sorted keys, so the same content compares equal however it was built. */
const stable = (v: unknown): string =>
  JSON.stringify(v, (_k, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : x,
  );

const parts = (stage: StageData): Record<RiderSection, string> => {
  const row = toStageRow({ ...templateOf(stage), extrasLoaded: true });
  return {
    plot: stable([row.plots, row.plot_extras ?? {}]),
    inputs: stable([row.inputs, row.input_details ?? {}]),
    monitors: stable(row.monitor_mixes ?? []),
    mixer: stable(row.mixer ?? ''),
    brings: stable(row.band_brings),
    // The stage's size is the plot's (withStageSize): written another way here, it isn't one more change.
    provides: stable(stage.venueProvides.map((x) => x.replace(STAGE_LINE, '$1'))),
  };
};

/** The sections of a gig's stage that differ from the band rider ("2 changes for this gig"). */
export function riderChanges(band: StageData, gig: StageData): RiderSection[] {
  const a = parts(band);
  const b = parts(gig);
  return (Object.keys(a) as RiderSection[]).filter((k) => a[k] !== b[k]);
}

/** True when the band rider has something a gig could start from. */
export const hasBandRider = (rider: BandRider | null | undefined): rider is BandRider =>
  !!rider &&
  (rider.stage.plots.some((p) => p.items.length > 0) || rider.stage.inputs.length > 0 || rider.stage.bandBrings.length > 0 || rider.stage.venueProvides.length > 0);

type Tr = (english: string, vars?: Record<string, string | number>) => string;

export function sectionName(section: RiderSection, t: Tr): string {
  switch (section) {
    case 'plot': return t('Stage plot');
    case 'inputs': return t('Input list');
    case 'monitors': return t('Monitor mixes');
    case 'mixer': return t('Mixer');
    case 'brings': return t('Band brings');
    case 'provides': return t('Venue provides');
  }
}

/** What a gig has instead, in a few words ("Lights, on top of the usual"): never "different" alone when it can be said. */
export function changeDetail(section: RiderSection, band: StageData, gig: StageData, units: StageUnits, t: Tr): string {
  const own = (a: string[], b: string[]) => a.filter((x) => !b.includes(x));
  const count = (g: number, b: number, other: string) => (g === b ? other : t('{count} here, {usual} in the band rider', { count: g, usual: b }));
  switch (section) {
    case 'plot': {
      const more = own(gig.plots.map((p) => p.name), band.plots.map((p) => p.name));
      if (more.length) return t('Also {list}', { list: more.join(', ') });
      const [g, b] = [stageSizeIn(gig.plots[0], units), stageSizeIn(band.plots[0], units)];
      if (g && b && g !== b) return t('{size} here, {usual} in the band rider', { size: g, usual: b });
      return count(playersOf(gig.plots[0]).length, playersOf(band.plots[0]).length, t('Placed another way'));
    }
    case 'inputs': return count(gig.inputs.length, band.inputs.length, t('Some channels are different'));
    case 'monitors': return count(gig.monitorMixes?.length ?? 0, band.monitorMixes?.length ?? 0, t('Some mixes are different'));
    case 'mixer': return gig.mixer || t('None');
    default: {
      const [g, b] = section === 'brings' ? [gig.bandBrings, band.bandBrings] : [gig.venueProvides, band.venueProvides];
      const [more, less] = [own(g, b), own(b, g)];
      return [more.length ? t('Also {list}', { list: more.join(', ') }) : '', less.length ? t('Without {list}', { list: less.join(', ') }) : ''].filter(Boolean).join(' · ') || t('In another order');
    }
  }
}

/**
 * A line that gives the stage's size: the word for stage, then the size ("Stage 20 × 13 ft, covered").
 * Anything between them makes it the band's own words ("Drum riser 8 × 8 ft on stage", "Stage at least …").
 */
const STAGE_LINE = /^(\s*(?:stage|palco|escenario|sc[eè]ne|bühne|podium)(?:\s+size)?\s*[:\-–]?\s*)\d+(?:[.,]\d+)?\s*(?:[×xX]|by)\s*\d+(?:[.,]\d+)?\s*(?:ft|feet|m|mt)\b\.?/i;
/** One stage size: the line of "Venue provides" that gives it ("Stage 20 × 13 ft") says the stage plot's. */
export function withStageSize(stage: StageData, units: StageUnits): StageData {
  const size = stageSizeIn(stage.plots[0], units);
  if (!size || !stage.venueProvides.some((x) => STAGE_LINE.test(x))) return stage;
  return { ...stage, venueProvides: stage.venueProvides.map((x) => x.replace(STAGE_LINE, (_line, word: string) => `${word}${size}`)) };
}

/** "2 changes for this gig" */
export const changesLabel = (count: number, t: Tr): string =>
  count === 1 ? t('1 change for this gig') : t('{count} changes for this gig', { count });

/** "2 differences": a coming gig and the band rider. Either of the two may be the one that moved. */
export const differencesLabel = (count: number, t: Tr): string => (count === 1 ? t('1 difference') : t('{count} differences', { count }));
export const differencesFromLabel = (count: number, t: Tr): string =>
  count === 1 ? t('1 difference from the band rider') : t('{count} differences from the band rider', { count });

/**
 * What to write on a gig's rider document before its stage is updated: one
 * already sent (or seen) becomes the next version, back in draft, so the
 * version the venue has is never edited in place. Null: never sent, nothing
 * to do.
 */
export function riderNewVersion(
  rider: { version?: number | null; status?: string | null; sentAt?: string | null } | null | undefined,
): { version: number; status: 'draft'; sent_at: null; viewed_at: null } | null {
  if (!rider) return null;
  const sent = !!rider.sentAt || (!!rider.status && rider.status !== 'draft');
  if (!sent) return null;
  return { version: Math.min(999, (rider.version ?? 1) + 1), status: 'draft', sent_at: null, viewed_at: null };
}

/**
 * The stage a technical rider document prints (Contacts & docs, the
 * contracts list): its gig's saved stage, else the band rider as that gig
 * would start from it, else nothing.
 *
 * Partner feedback 12-02 (#3): a rider filed in Contacts & docs printed the
 * contract layout (terms only) whenever its gig had no saved stage, or it
 * had no gig at all, while the Rider section printed the tech pack from the
 * band rider. Both now print the same document.
 */
export function riderDocumentStage(gig: { data: StageData | null; saved: boolean } | null | undefined, band: BandRider | null | undefined): StageData | null {
  if (gig?.saved && gig.data) return gig.data;
  if (hasBandRider(band)) return gigFromBandRider(band.stage, gig?.data ?? null);
  return null;
}
