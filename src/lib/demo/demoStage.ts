/**
 * The gig's stage in the demo (migration 300): bw_save_event_stage with the
 * database's rules. A save goes through only over the revision the screen
 * loaded; otherwise it writes nothing and answers with the stored stage and
 * who saved it. A change to the plot, inputs or lists after the venue agreed
 * turns "venue agreed" off and marks the stage (agreed_reset_at).
 *
 * Dev builds only: window.__bwDemoWrites = { event_stage: 'fail' } makes the
 * save fail as a server error would (e2e, case 257): said, with Try again. No answer at all is another
 * thing: the save then waits on the device (offline-waiting.spec.ts).
 */
import type { Row } from './seed';

export interface DemoStageCtx {
  table: (name: string) => Row[];
  persist: () => void;
  uid: string;
  managesEvent: (eventId: unknown) => boolean;
}

type Out = { handled: boolean; data?: unknown; error?: { message: string; code: string } | null };

const KEYS = ['plots', 'inputs', 'input_details', 'plot_extras', 'show_info', 'monitor_mixes', 'mixer', 'band_brings', 'venue_provides', 'venue_agreed'];
const CONTENT = ['plots', 'plot_extras', 'inputs', 'input_details', 'monitor_mixes', 'mixer', 'band_brings', 'venue_provides'];
/** Key order does not matter, as in jsonb. */
const stable = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(stable)
    : v && typeof v === 'object'
      ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, stable((v as Record<string, unknown>)[k])]))
      : v;
const same = (a: unknown, b: unknown) => JSON.stringify(stable(a ?? null)) === JSON.stringify(stable(b ?? null));

const fault = (): string | undefined => {
  if (!import.meta.env.DEV) return undefined;
  const w = (globalThis as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites;
  return w?.event_stage || undefined;
};

/**
 * event_stage_version (300) on a row about to be written over `old`. `viaSave`:
 * the save of 300 (bw_save_event_stage), the only app write that may turn the
 * agreement back on while the stage is marked.
 */
export function demoStageVersion(old: Row, next: Row, viaSave = false): Row {
  const content = CONTENT.some((k) => k in next && !same(next[k], old[k]));
  const out: Row = { ...old, ...next };
  // An app from before 300 re-sending its stale "agreed" after the reset.
  if (!viaSave && old.agreed_reset_at && !old.venue_agreed && out.venue_agreed) out.venue_agreed = false;
  const agreedChanged = !!out.venue_agreed !== !!old.venue_agreed;
  if (content && old.venue_agreed && out.venue_agreed) {
    out.venue_agreed = false;
    out.agreed_reset_at = new Date().toISOString();
  } else if (agreedChanged) {
    out.agreed_reset_at = null;
  }
  const info = 'show_info' in next && !same(next.show_info, old.show_info);
  if (content || agreedChanged || info) {
    out.revision = Number(old.revision ?? 0) + 1;
    out.updated_at = new Date().toISOString();
  } else {
    out.updated_at = old.updated_at;
    out.updated_by = old.updated_by;
  }
  return out;
}

export function demoStageRpc(fn: string, args: Row, ctx: DemoStageCtx): Out {
  if (fn !== 'bw_save_event_stage') return { handled: false };
  const eventId = args.p_event_id;
  const stage = (args.p_stage ?? {}) as Row;
  const bad = Object.keys(stage).find((k) => !KEYS.includes(k));
  if (bad) return { handled: true, data: null, error: { message: `bw_save_event_stage: ${bad} can't be saved here`, code: '22023' } };
  const f = fault();
  if (f === 'fail') return { handled: true, data: null, error: { message: 'Simulated server error', code: '500' } };
  if (!ctx.managesEvent(eventId)) return { handled: true, data: null, error: { message: 'Only band admins can edit the stage', code: '42501' } };
  const rows = ctx.table('event_stage');
  const row = rows.find((r) => r.event_id === eventId);
  const by = (r: Row) => {
    const p = ctx.table('profiles').find((x) => x.id === r.updated_by);
    return { by: r.updated_by ?? null, by_name: p?.full_name ?? null };
  };
  const expected = args.p_expected === null || args.p_expected === undefined ? null : Number(args.p_expected);
  if (row) {
    // A seeded row from before 300 has no revision yet: it counts as 0, and a
    // screen that read it read none (null).
    const seen = row.revision === undefined || row.revision === null ? [null, 0] : [Number(row.revision)];
    if (!seen.includes(expected)) return { handled: true, data: { saved: false, stage: { ...row, revision: Number(row.revision ?? 0) }, ...by(row) } };
    const next = demoStageVersion({ revision: 0, ...row }, { ...stage, updated_by: ctx.uid }, true);
    Object.assign(row, next);
    ctx.persist();
    return { handled: true, data: { saved: true, revision: row.revision, stage: { ...row } } };
  }
  const ev = ctx.table('events').find((e) => e.id === eventId);
  const now = new Date().toISOString();
  const created: Row = { event_id: eventId, band_id: ev?.band_id ?? null, revision: 0, agreed_reset_at: null, created_at: now, updated_at: now, updated_by: ctx.uid, ...stage };
  rows.push(created);
  ctx.persist();
  return { handled: true, data: { saved: true, revision: 0, stage: { ...created } } };
}
