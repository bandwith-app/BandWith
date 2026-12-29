/**
 * The band rider (plan R6, migration 208, table band_stage): one rider per
 * band, copied into every new gig by the database.
 *
 * - Every band member reads it, band admins write it.
 * - Its hospitality & notes (band_stage_terms) are admin-only, like the text
 *   of a contract: read and saved apart, and never asked for by members.
 * - "Update gigs coming up": the upcoming gigs whose own copy differs, and
 *   rewriting one of them. A rider already sent to the venue gets a new
 *   version first, so the version the venue has is never edited in place.
 */
import { supabase } from '@/lib/supabase';
import { t } from '@/lib/i18n';
import { asBandRider, cleanTerms, gigFromBandRider, riderChanges, riderNewVersion, toBandStageRow, type BandRider, type RiderSection } from '@/lib/bandRider';
import type { StageData } from '@/lib/stagePlot';
import { byNextNight, NIGHT_COLUMNS, toCome } from '@/lib/nextNight';
import { isCancelledStatus } from '@/lib/eventStatus';
import { listEventStages, saveEventStage } from './eventStage';

/** Database before 208: the band rider stays hidden instead of failing. */
const isMissing = (err: { code?: string; message?: string } | null): boolean =>
  !!err &&
  (err.code === 'PGRST205' || err.code === '42P01' || /could not find the table|relation .* does not exist/i.test(err.message || ''));

const COLS = 'plots, inputs, input_details, plot_extras, mixer, band_brings, venue_provides, updated_at';
/** Added by 209; a database with 208 only is read and written without it. */
const MIXES = 'monitor_mixes';
const noMixesColumn = (err: { code?: string; message?: string } | null): boolean =>
  !!err && (err.code === '42703' || err.code === 'PGRST204') && (err.message || '').includes(MIXES);

/** `data` null: the band has no rider yet (its `terms` are always '': see getBandTerms). `available` false: database without 208. `mixes` false: without 209 (no monitor mixes). */
export async function getBandStage(bandId: string): Promise<{ data: BandRider | null; error: Error | null; available: boolean; mixes: boolean; /** The version read. */ updatedAt?: string }> {
  const read = (cols: string) => supabase.from('band_stage').select(cols).eq('band_id', bandId).maybeSingle();
  let { data, error } = await read(`${COLS}, ${MIXES}`);
  const mixes = !noMixesColumn(error);
  if (!mixes) ({ data, error } = await read(COLS));
  if (error) {
    if (isMissing(error)) return { data: null, error: null, available: false, mixes: false };
    return { data: null, error: new Error(error.message), available: true, mixes };
  }
  return { data: data ? asBandRider(data as any) : null, error: null, available: true, mixes, updatedAt: (data as { updated_at?: string } | null)?.updated_at };
}

/** Saves the band rider's stage (admins). Its hospitality & notes are saved apart: saveBandTerms. */
export async function saveBandStage(bandId: string, rider: BandRider): Promise<{ error: Error | null }> {
  const row: Record<string, unknown> = { band_id: bandId, ...toBandStageRow(rider) };
  const upsert = (r: Record<string, unknown>) => supabase.from('band_stage').upsert(r, { onConflict: 'band_id' }).select('band_id');
  let { data, error } = await upsert(row);
  if (noMixesColumn(error) && MIXES in row) {
    delete row[MIXES];
    ({ data, error } = await upsert(row));
  }
  if (error) return { error: new Error(error.message) };
  if (!data || (Array.isArray(data) && data.length === 0)) {
    return { error: new Error(t("This change wasn't saved: only band admins can edit the band rider.")) };
  }
  return { error: null };
}

/** Admins: the band's hospitality & notes. '' when there are none, for members (RLS) and on a database without 208. */
export async function getBandTerms(bandId: string): Promise<{ data: string; error: Error | null }> {
  const { data, error } = await supabase.from('band_stage_terms').select('terms').eq('band_id', bandId).maybeSingle();
  if (error) return { data: '', error: isMissing(error) ? null : new Error(error.message) };
  return { data: cleanTerms((data as { terms?: unknown } | null)?.terms), error: null };
}

/** Admins: saves the band's hospitality & notes. */
export async function saveBandTerms(bandId: string, terms: string): Promise<{ error: Error | null }> {
  const { data, error } = await supabase
    .from('band_stage_terms')
    .upsert({ band_id: bandId, terms: cleanTerms(terms) || null }, { onConflict: 'band_id' })
    .select('band_id');
  if (error) return { error: new Error(error.message) };
  if (!data || (Array.isArray(data) && data.length === 0)) {
    return { error: new Error(t("This change wasn't saved: only band admins can edit the band rider.")) };
  }
  return { error: null };
}

export interface GigToUpdate {
  eventId: string;
  title: string;
  /** "2026-12-12" */
  date: string | null;
  venue: string | null;
  stage: StageData;
  /** What differs from the band rider. */
  changes: RiderSection[];
  /** The gig's rider document, when it has one: `sent` means updating makes a new version. */
  rider: { id: string; version: number; status: string; sent: boolean } | null;
}

/** Admins: the gigs from today on whose saved rider differs from the band rider, soonest first. */
export async function listGigsToUpdate(bandId: string, band: BandRider): Promise<{ data: GigToUpdate[]; /** The others: they are, or will start from, the band rider. */ same: number; error: Error | null }> {
  const { data: events, error } = await supabase
    .from('events')
    .select(`id, title, venue_name, event_type, status, ${NIGHT_COLUMNS}`)
    .eq('band_id', bandId)
    .or(toCome())
    .order('event_date', { ascending: true })
    .limit(500);
  if (error) return { data: [], same: 0, error: new Error(error.message) };
  const gigs = byNextNight(((events ?? []) as any[]).filter((e) => e.event_type !== 'rehearsal' && !isCancelledStatus(e.status)));
  const ids = gigs.map((e) => String(e.id));
  const stages = await listEventStages(bandId, ids);
  if (stages.error) return { data: [], same: 0, error: stages.error };
  const differing = gigs
    .map((e) => ({ e, stage: stages.data.get(String(e.id)) }))
    .filter((x): x is { e: any; stage: StageData } => !!x.stage)
    .map((x) => ({ ...x, changes: riderChanges(band.stage, x.stage) }))
    .filter((x) => x.changes.length > 0);
  const same = gigs.length - differing.length;
  if (differing.length === 0) return { data: [], same, error: null };
  // Contracts are admin-only: for anyone else this reads nothing and no gig shows a rider.
  const { data: docs } = await supabase
    .from('contracts')
    .select('id, event_id, version, status, sent_at, viewed_at')
    .eq('band_id', bandId)
    .eq('type', 'rider')
    .in('event_id', differing.map((x) => String(x.e.id)));
  const riders = new Map<string, any>();
  for (const d of ((docs ?? []) as any[]).sort((a, b) => (a.version ?? 1) - (b.version ?? 1))) riders.set(String(d.event_id), d);
  return {
    same,
    data: differing.map(({ e, stage, changes }) => {
      const r = riders.get(String(e.id));
      return {
        eventId: String(e.id),
        title: e.title || t('Untitled event'),
        date: e.night || null,
        venue: e.venue_name ?? null,
        stage,
        changes,
        rider: r
          ? { id: String(r.id), version: Number(r.version) || 1, status: String(r.status ?? 'draft'), sent: !!riderNewVersion({ version: r.version, status: r.status, sentAt: r.sent_at }) }
          : null,
      };
    }),
    error: null,
  };
}

/**
 * Admins: one gig takes the band rider again. Its day of show stays. A rider
 * already sent becomes the next version (draft, to share again) before the
 * stage changes; `newVersion` is that number, or null when none was needed.
 */
export async function applyBandRiderToGig(
  bandId: string,
  gig: Pick<GigToUpdate, 'eventId' | 'stage' | 'rider'>,
  band: BandRider,
): Promise<{ error: Error | null; newVersion: number | null }> {
  let newVersion: number | null = null;
  // The rider as it is now, and written only over that version: the list may be older than the venue's answer.
  for (let tries = 0; gig.rider && newVersion === null; tries++) {
    const { data: now, error: unread } = await supabase.from('contracts').select('id, version, status, sent_at').eq('id', gig.rider.id).maybeSingle();
    if (unread) return { error: new Error(unread.message), newVersion: null };
    const doc = now as { version?: number | null; status?: string | null; sent_at?: string | null } | null;
    const patch = riderNewVersion(doc && { version: doc.version, status: doc.status, sentAt: doc.sent_at });
    if (!patch) break;
    const { data, error } = await supabase.from('contracts').update(patch).eq('id', gig.rider.id).eq('version', doc?.version ?? 1).select('id');
    if (error) return { error: new Error(error.message), newVersion: null };
    if (data && (!Array.isArray(data) || data.length > 0)) newVersion = patch.version;
    else if (tries === 2) return { error: new Error(t("This change wasn't saved: only band admins can edit the band rider.")), newVersion: null };
  }
  const { error } = await saveEventStage(gig.eventId, bandId, gigFromBandRider(band.stage, gig.stage));
  return { error, newVersion };
}
