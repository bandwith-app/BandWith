/**
 * A stage changed on two sides: which sections are mine, and mine put over theirs (case 260).
 * Used by the gig's page (useEventStage) and by a stage saved with no signal (offline/keptActionReplay).
 */
import { asStageData, toStageRow, type StageData } from '@/lib/stagePlot';

/** Sections of a stage, for "Use mine" (what I changed goes over theirs) and See both. */
export const STAGE_FIELDS = ['plots', 'inputs', 'inputDetails', 'monitorMixes', 'mixer', 'bandBrings', 'venueProvides', 'venueAgreed', 'showInfo'] as const;
export type StageField = (typeof STAGE_FIELDS)[number];

/** Key order does not matter (as in jsonb). */
const stable = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(stable)
    : v && typeof v === 'object'
      ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, stable((v as Record<string, unknown>)[k])]))
      : v;
const same = (a: unknown, b: unknown) => JSON.stringify(stable(a ?? null)) === JSON.stringify(stable(b ?? null));
/** A section that is not there reads as its empty value (a stage leaves empty details out). */
const EMPTY_SECTION: Partial<Record<StageField, unknown>> = { plots: [], inputs: [], inputDetails: {}, monitorMixes: [], bandBrings: [], venueProvides: [], showInfo: {} };
const section = (f: StageField, v: unknown) => (v === undefined ? EMPTY_SECTION[f] : v);
/** Same section, whatever the key order or a missing empty value. */
export const sameSection = (f: StageField, a: unknown, b: unknown) => same(section(f, a), section(f, b));

type Item = { id: string };
const isList = (v: unknown): v is Item[] => Array.isArray(v) && v.every((x) => !!x && typeof x === 'object' && typeof (x as Item).id === 'string');
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * My change to one section put over theirs, item by item: layouts, channels
 * and mixes by id, the day of show and channel details by key. What I left as
 * it was when my editor opened (`from`) stays theirs; what I removed goes.
 */
function mergeSection(from: unknown, mine: unknown, theirs: unknown, firstSave: boolean): unknown {
  if (isList(from) && isList(mine) && isList(theirs)) {
    // A first save from a suggestion: its items are none of theirs (new ids),
    // so my section goes in whole rather than next to theirs.
    if (firstSave) return mine;
    const before = new Map(from.map((x) => [x.id, x]));
    const kept = new Set(mine.map((x) => x.id));
    const out = theirs.filter((x) => !(before.has(x.id) && !kept.has(x.id)));
    for (const m of mine) {
      const was = before.get(m.id);
      if (was && same(was, m)) continue;
      const at = out.findIndex((x) => x.id === m.id);
      if (at >= 0) out[at] = m;
      else out.push(m);
    }
    return out;
  }
  if (isRecord(from) && isRecord(mine) && isRecord(theirs)) {
    const out: Record<string, unknown> = { ...theirs };
    for (const k of new Set([...Object.keys(from), ...Object.keys(mine)])) {
      if (same(from[k], mine[k])) continue;
      if (k in mine && mine[k] !== undefined) out[k] = mine[k];
      else delete out[k];
    }
    return out;
  }
  return mine;
}

/**
 * The sections I changed: different from the stage my editor opened with
 * (`from`), and from theirs (the same value as theirs changes nothing). An
 * editor filled before their change sends their sections back as they were
 * then: not mine.
 */
export function mineFields(from: StageData | null, mine: StageData, theirs?: StageData): StageField[] | undefined {
  if (!from) return undefined;
  return STAGE_FIELDS.filter((f) => !sameSection(f, from[f], mine[f]) && (!theirs || !sameSection(f, theirs[f], mine[f])));
}

/**
 * A stage as it reads back once stored: coordinates rounded, risers and power
 * drops after the other items.
 */
export const asKept = (s: StageData) => asStageData(toStageRow(s));
/** The same layouts once stored (this screen's own save reads back in that form). */
export const samePlots = (a: StageData | null, b: StageData | null) => sameSection('plots', a && asKept(a).plots, b && asKept(b).plots);

/** Their stage with what I changed since `from` on top (see `mineFields`, `mergeSection`). */
export function mergeMine(from: StageData | null, mine: StageData, theirs: StageData, firstSave = false): StageData {
  const out: StageData = { ...theirs };
  const changed = mineFields(from, mine);
  for (const f of STAGE_FIELDS) {
    // With nothing to compare with, the venue's answer is never mine to undo.
    if (f === 'venueAgreed' && !changed) continue;
    if (changed && !changed.includes(f)) continue;
    (out as unknown as Record<string, unknown>)[f] = from ? mergeSection(section(f, from[f]), mine[f], section(f, theirs[f]), firstSave) : mine[f];
  }
  // The plot extras ride with the plots (toStageRow writes them from the items).
  if (!changed || changed.includes('plots')) out.extrasLoaded = mine.extrasLoaded ?? theirs.extrasLoaded;
  return out;
}
