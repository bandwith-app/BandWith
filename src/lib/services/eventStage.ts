/**
 * Rider & stage of a gig (migrations 092 and 093).
 *
 * - event_stage: plot, inputs, who brings what. Every band member reads it,
 *   whoever manages the event writes it.
 * - bw_event_rider: the rider linked to the gig with its version and sent /
 *   seen dates, readable by members (contracts themselves are admin-only).
 * - bw_rider_share_link: the venue's read-only web link; opening it marks
 *   the rider as seen.
 */
import { errorFrom } from '@/lib/offline/networkErrors';
import { supabase } from '@/lib/supabase';
import { APP_URL } from '@/lib/appUrl';
import { t } from '@/lib/i18n';
import { changeCopy, renewCopy } from '@/lib/offline/keptCopy';
import { asStageData, toStageRow, type StageData } from '@/lib/stagePlot';
import type { ShowTimes } from '@/lib/showSchedule';

type Result<T> = { data: T; error: Error | null };

/** Database before 092/093: the feature stays hidden instead of failing. */
const isMissing = (err: { code?: string; message?: string } | null): boolean =>
  !!err &&
  (err.code === 'PGRST202' ||
    err.code === 'PGRST205' ||
    err.code === '42883' ||
    err.code === '42P01' ||
    /could not find the (function|table)|does not exist/i.test(err.message || ''));

export interface EventStage {
  data: StageData;
  /** A row exists (false: nothing saved yet). */
  saved: boolean;
  updatedAt: string | null;
  /**
   * The row's revision (migration 300): a save goes through only over the
   * revision the screen loaded. Null with no row, or before 300.
   */
  revision: number | null;
  /** Set by the server when the stage changed after the venue agreed (300). */
  agreedResetAt: string | null;
}

const STAGE_COLS = 'plots, inputs, mixer, band_brings, venue_provides, venue_agreed, updated_at';

/** Columns added after 092, oldest first (205, 206, 209, 300). */
const LATER: readonly (readonly string[])[] = [['input_details'], ['plot_extras', 'show_info'], ['monitor_mixes'], ['revision', 'agreed_reset_at']];

const revisionOf = (row: Record<string, unknown> | null | undefined): number | null =>
  row && row.revision !== undefined && row.revision !== null && Number.isFinite(Number(row.revision)) ? Number(row.revision) : null;

/**
 * The later columns to leave out after `err`: none when it isn't about a
 * missing one; else the column it names, with every newer one (a database
 * without 205 has no 206 either).
 */
const dropAfter = (err: { code?: string; message?: string } | null): string[] | null => {
  if (!err || (err.code !== '42703' && err.code !== 'PGRST204')) return null;
  const at = LATER.findIndex((g) => g.some((c) => (err.message || '').includes(c)));
  return at < 0 ? null : LATER.slice(at).flat();
};

export async function getEventStage(eventId: string): Promise<Result<EventStage | null>> {
  const read = (cols: string) => supabase.from('event_stage').select(cols).eq('event_id', eventId).maybeSingle();
  let extra: string[] = LATER.flat();
  let { data, error } = await read([STAGE_COLS, ...extra].join(', '));
  for (let drop = dropAfter(error); drop && drop.some((c) => extra.includes(c)); drop = dropAfter(error)) {
    extra = extra.filter((c) => !drop!.includes(c));
    ({ data, error } = await read([STAGE_COLS, ...extra].join(', ')));
  }
  if (error) {
    if (isMissing(error)) return { data: null, error: null };
    return { data: null, error: new Error(error.message) };
  }
  if (!data) {
    return {
      data: {
        data: asStageData(extra.includes('plot_extras') ? ({ plot_extras: {}, ...(extra.includes('monitor_mixes') ? { monitor_mixes: [] } : {}) } as any) : null),
        saved: false,
        updatedAt: null,
        revision: null,
        agreedResetAt: null,
      },
      error: null,
    };
  }
  const row = data as unknown as Record<string, unknown>;
  return {
    data: {
      data: asStageData(row as any),
      saved: true,
      updatedAt: (row.updated_at as string) ?? null,
      revision: revisionOf(row),
      agreedResetAt: typeof row.agreed_reset_at === 'string' ? row.agreed_reset_at : null,
    },
    error: null,
  };
}

/**
 * The saved stages of several gigs of a band, by event id (plan R6: "Update
 * gigs coming up" compares each with the band rider). Gigs with nothing
 * saved are not in the map.
 */
export async function listEventStages(bandId: string, eventIds: string[]): Promise<Result<Map<string, StageData>>> {
  const out = new Map<string, StageData>();
  if (eventIds.length === 0) return { data: out, error: null };
  const read = (cols: string) => supabase.from('event_stage').select(cols).eq('band_id', bandId).in('event_id', eventIds);
  let extra: string[] = LATER.flat();
  let { data, error } = await read(['event_id', STAGE_COLS, ...extra].join(', '));
  for (let drop = dropAfter(error); drop && drop.some((c) => extra.includes(c)); drop = dropAfter(error)) {
    extra = extra.filter((c) => !drop!.includes(c));
    ({ data, error } = await read(['event_id', STAGE_COLS, ...extra].join(', ')));
  }
  if (error) return { data: out, error: isMissing(error) ? null : new Error(error.message) };
  for (const row of (data ?? []) as any[]) out.set(String(row.event_id), asStageData(row));
  return { data: out, error: null };
}

/**
 * Saves the whole stage of a gig (admins). The input details (205), plot
 * extras and day-of-show details (206) are written only when the stage
 * carries them, so a save from a screen that never loaded them does not wipe
 * them; on a database without those columns the save goes through without.
 */
export async function saveEventStage(
  eventId: string,
  bandId: string,
  stage: StageData,
  /** Try again: written while the gig has none, or only the band rider's copy (208); one saved since stays. */
  options: { onlyIfNone?: boolean } = {},
): Promise<{ error: Error | null }> {
  const { input_details: details, plot_extras, show_info, ...stageRow } = toStageRow(stage);
  const row: Record<string, unknown> = { event_id: eventId, band_id: bandId, ...stageRow };
  if (stage.inputDetails !== undefined) row.input_details = details ?? {};
  if (plot_extras !== undefined) row.plot_extras = plot_extras;
  if (show_info !== undefined) row.show_info = show_info;
  const upsert = (r: Record<string, unknown>) =>
    supabase.from('event_stage').upsert(r, { onConflict: 'event_id', ignoreDuplicates: !!options.onlyIfNone }).select('event_id');
  let { data, error } = await upsert(row);
  for (let drop = dropAfter(error); drop && drop.some((c) => c in row); drop = dropAfter(error)) {
    for (const c of drop) delete row[c];
    ({ data, error } = await upsert(row));
  }
  if (error) return { error: errorFrom(error) };
  if (!data || (Array.isArray(data) && data.length === 0)) {
    if (options.onlyIfNone) {
      const now = await getEventStage(eventId);
      if (now.error) return { error: now.error };
      if (now.data?.saved) return overCopy(eventId, now.data.updatedAt, row);
    }
    return { error: new Error(t("This change wasn't saved: only band admins can edit the rider & stage.")) };
  }
  void renewCopy(copyOf(eventId), bandId, () => getEventStage(eventId));
  return { error: null };
}

/** A gig's stage as this device keeps it (useEventStage). */
const copyOf = (eventId: string) => `stage:${eventId}`;
/** The stage as it is stored now, in the copy too: an edit made with no signal starts from it and from its revision, never from the one before my own save. */
const keepStored = (eventId: string, bandId: string, data: StageData, now: Pick<EventStage, 'revision' | 'agreedResetAt'>, updatedAt?: string): void =>
  void changeCopy<EventStage | null>(copyOf(eventId), bandId, (was) => ({ data, saved: true, ...now, updatedAt: updatedAt ?? was?.updatedAt ?? null }), Date.now());

/** How a checked save went (migration 300, case 260). */
export type StageSaveResult =
  | { status: 'saved'; revision: number | null; agreedResetAt?: string | null; venueAgreed?: boolean }
  /** Someone changed the stage since it was loaded: nothing was written. `by` null: the venue's answer. */
  | { status: 'conflict'; theirs: StageData; revision: number | null; by: string | null; byName: string | null; at?: string | null; agreedResetAt: string | null }
  | { status: 'failed'; error: Error };

/**
 * Saves the gig's stage only over the revision the screen loaded (`expected`,
 * null when it found no row): bw_save_event_stage (300) compares and writes
 * under a row lock, and answers with the stored stage when another admin (or
 * the venue's answer) changed it meanwhile. On a database without 300 it is
 * the plain save of before.
 */
export async function saveEventStageChecked(
  eventId: string,
  bandId: string,
  stage: StageData,
  expected: number | null,
  /** False when this save leaves "The venue agreed" as it was: the server keeps its own (259). */
  agreedTouched = true,
): Promise<StageSaveResult> {
  const { input_details: details, plot_extras, show_info, ...stageRow } = toStageRow(stage);
  const row: Record<string, unknown> = { ...stageRow };
  if (!agreedTouched && expected !== null) delete row.venue_agreed;
  if (stage.inputDetails !== undefined) row.input_details = details ?? {};
  if (plot_extras !== undefined) row.plot_extras = plot_extras;
  if (show_info !== undefined) row.show_info = show_info;
  const { data, error } = await supabase.rpc('bw_save_event_stage', { p_event_id: eventId, p_stage: row, p_expected: expected });
  if (error) {
    // Only a database without 300 falls back to the plain save; any other error is a failed save.
    if (error.code === 'PGRST202' || error.code === '42883' || /could not find the function/i.test(error.message || '')) {
      const old = await saveEventStage(eventId, bandId, stage);
      return old.error ? { status: 'failed', error: old.error } : { status: 'saved', revision: null };
    }
    // Its code too: with no answer from the server the change waits on the device.
    return { status: 'failed', error: Object.assign(new Error(error.message), { code: error.code }) };
  }
  const res = (data ?? null) as { saved?: boolean; revision?: unknown; stage?: Record<string, unknown>; by?: string | null; by_name?: string | null } | null;
  if (!res || typeof res !== 'object') return { status: 'failed', error: new Error(t("This change wasn't saved: only band admins can edit the rider & stage.")) };
  const at = (r?: Record<string, unknown>) => (typeof r?.agreed_reset_at === 'string' ? r.agreed_reset_at : null);
  if (res.saved) {
    const agreed = res.stage?.venue_agreed;
    const stored = typeof agreed === 'boolean' ? { ...stage, venueAgreed: agreed } : stage;
    keepStored(eventId, bandId, stored, { revision: revisionOf(res.stage ?? { revision: res.revision }), agreedResetAt: at(res.stage) }, new Date().toISOString());
    return {
      status: 'saved',
      revision: revisionOf(res.stage ?? { revision: res.revision }),
      agreedResetAt: at(res.stage),
      ...(typeof agreed === 'boolean' ? { venueAgreed: agreed } : {}),
    };
  }
  const theirs = asStageData((res.stage ?? null) as any);
  if (res.stage) keepStored(eventId, bandId, theirs, { revision: revisionOf(res.stage), agreedResetAt: at(res.stage) });
  return {
    status: 'conflict',
    theirs,
    revision: revisionOf(res.stage),
    by: res.by ?? null,
    byName: res.by_name ?? null,
    at: typeof res.stage?.updated_at === 'string' ? res.stage.updated_at : null,
    agreedResetAt: at(res.stage),
  };
}

/**
 * Admins: the rider's next version (Send the new version, case 259): back to
 * draft, not sent, so the venue reads and answers the stage as it is now.
 * The server then clears "changed after the venue agreed" (300).
 */
export async function newRiderVersion(rider: EventRider): Promise<Result<EventRider | null>> {
  // A rider stops at v999 (the database's check): no new version past it.
  if ((rider.version ?? 1) >= 999) return { data: null, error: new Error('rider version 999 is the last') };
  const version = (rider.version ?? 1) + 1;
  // Only over the version this screen read: one already moved on elsewhere
  // writes nothing (and the screen reloads), never the same number again.
  const { data, error } = await supabase
    .from('contracts')
    .update({ version, status: 'draft', sent_at: null, viewed_at: null })
    .eq('id', rider.id)
    .eq('version', rider.version)
    .select('id');
  if (error) return { data: null, error: new Error(error.message) };
  if (!data || (Array.isArray(data) && data.length === 0)) {
    return { data: null, error: new Error(t("This change wasn't saved: only band admins can manage contracts and riders.")) };
  }
  return { data: { ...rider, version, status: 'draft', sentAt: null, viewedAt: null, answer: null }, error: null };
}

/**
 * The gig has a stage already. A new gig starts with a copy of the band's
 * rider, made by its own insert (208), so the copy has the gig's creation
 * time until someone saves it: that one is replaced (checked by the write
 * itself), any other was saved since and stays.
 */
async function overCopy(eventId: string, stageAt: string | null, row: Record<string, unknown>): Promise<{ error: Error | null }> {
  const { data: gig, error } = await supabase.from('events').select('created_at').eq('id', eventId).maybeSingle();
  if (error || !gig) return { error: new Error(error?.message ?? t('Not saved. Check your connection and try again.')) };
  const madeAt = (gig as { created_at?: string | null }).created_at;
  if (!stageAt || !madeAt || stageAt !== madeAt) return { error: null };
  const { event_id: _event, band_id: _band, ...values } = row;
  const { data, error: failed } = await supabase.from('event_stage').update(values).eq('event_id', eventId).eq('updated_at', stageAt).select('event_id');
  if (failed) return { error: new Error(failed.message) };
  if (Array.isArray(data) && data.length > 0) return { error: null };
  // Nothing written: saved by someone just now, or not allowed.
  const again = await getEventStage(eventId);
  if (!again.error && again.data?.saved && again.data.updatedAt !== stageAt) return { error: null };
  return { error: again.error ?? new Error(t("This change wasn't saved: only band admins can edit the rider & stage.")) };
}

/**
 * The venue's answer on the rider page (migration 210, plan R8), on the
 * rider's current version. Who answered and the note come for admins only.
 */
export interface RiderAnswer {
  answer: 'ok' | 'changes';
  version: number;
  at: string;
  name?: string;
  role?: string;
  note?: string | null;
}

const asRiderAnswer = (raw: unknown, version: number): RiderAnswer | null => {
  const a = raw as Record<string, unknown> | null;
  if (!a || typeof a !== 'object' || (a.answer !== 'ok' && a.answer !== 'changes') || Number(a.version) !== version) return null;
  return {
    answer: a.answer,
    version,
    at: String(a.at ?? ''),
    ...(typeof a.name === 'string' ? { name: a.name } : {}),
    ...(typeof a.role === 'string' ? { role: a.role } : {}),
    ...('note' in a ? { note: typeof a.note === 'string' ? a.note : null } : {}),
  };
};

export interface EventRider {
  id: string;
  title: string;
  version: number;
  status: 'draft' | 'sent' | 'viewed' | 'signed' | 'expired';
  sentAt: string | null;
  viewedAt: string | null;
  /** Null: no answer on this version (waiting for the venue). Left out where it isn't known. */
  answer?: RiderAnswer | null;
}

/** The gig's load-in, soundcheck and show times, for the tech pack PDF (plan R3). Empty when unreadable. */
export async function getEventTimes(eventId: string): Promise<ShowTimes> {
  const { data, error } = await supabase
    .from('events')
    .select('time, start_time, end_time, load_in_time, soundcheck_time')
    .eq('id', eventId)
    .maybeSingle();
  if (error || !data) return {};
  const row = data as Record<string, string | null>;
  return { loadIn: row.load_in_time, soundcheck: row.soundcheck_time, show: row.start_time || row.time, end: row.end_time };
}

/** The rider linked to the gig (latest version), or null. */
export async function getEventRider(eventId: string): Promise<Result<EventRider | null>> {
  // The venue's answer rides along; a database before 210 or a failed read just has none.
  const [{ data, error }, answer] = await Promise.all([
    supabase.rpc('bw_event_rider', { p_event_id: eventId }),
    Promise.resolve(supabase.rpc('bw_event_rider_answer', { p_event_id: eventId })).then(
      (r) => (r?.error ? null : r?.data ?? null),
      () => null,
    ),
  ]);
  if (error) {
    if (isMissing(error)) return { data: null, error: null };
    return { data: null, error: new Error(error.message) };
  }
  const row = (Array.isArray(data) ? data[0] : data) as any;
  if (!row) return { data: null, error: null };
  return {
    data: {
      id: row.id,
      title: row.title,
      version: Number(row.version) || 1,
      status: row.status,
      sentAt: row.sent_at ?? null,
      viewedAt: row.viewed_at ?? null,
      answer: asRiderAnswer(answer, Number(row.version) || 1),
    },
    error: null,
  };
}

/** The venue's web link for a rider (admins). */
export async function riderShareLink(contractId: string): Promise<Result<string | null>> {
  const { data, error } = await supabase.rpc('bw_rider_share_link', { p_contract_id: contractId });
  if (error) return { data: null, error: new Error(error.message) };
  const token = typeof data === 'string' ? data : null;
  return { data: token ? riderPageUrl(token) : null, error: null };
}

export const riderPageUrl = (token: string, lang?: string) =>
  `${APP_URL}/rider.html?t=${token}${lang && lang !== 'en' ? `&l=${lang}` : ''}`;

/** Admins: mark one musician paid or not paid (093). */
export async function setMemberPaid(
  eventId: string,
  userId: string,
  paid: boolean,
): Promise<{ data: { user_id: string; paid_at: string | null } | null; error: Error | null }> {
  const { data, error } = await supabase.rpc('bw_set_member_paid', { p_event_id: eventId, p_user_id: userId, p_paid: paid });
  if (error) return { data: null, error: new Error(error.message) };
  const row = (Array.isArray(data) ? data[0] : data) as any;
  return { data: row ? { user_id: row.user_id, paid_at: row.paid_at ?? null } : null, error: null };
}
