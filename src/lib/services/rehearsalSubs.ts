import { isOfflineEventId } from '@/lib/offline/syncQueue';
import { isGigType } from '@/lib/gigKind';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../supabase';
import { byNextNight, nextNight, NIGHT_COLUMNS, toCome, type NightRow } from '../nextNight';
import { movedFromDay } from '../series';
import { withMovedFrom } from './eventPrivate';
import { accountEpoch } from '../deviceAccount';
import { fetchSetlistRows } from '../livePackStore';
import { keptRead } from '../offline/keptCopy';
import { useBackOnline } from '@/app/hooks/useBackOnline';

/* ─────────────────────────────────────────────────────────────────────────
 * Rehearsals with subs (migration 291, block 4-5 H1):
 * - a rehearsal can be "for" a gig (events.for_event_id);
 * - New rehearsal ticks the subs booked for that gig and asks them
 *   (bw_rehearsal_invite_subs: a push on BandWith, an email otherwise);
 * - the gig lists its rehearsals ("Rehearsals for this gig");
 * - the sub reads the gig a rehearsal is for and its songs
 *   (bw_deputy_request_rehearsal), and answers the rehearsal poll for the gig.
 * Reads never turn an error into an empty list: callers show "Try again".
 * The one exception is a database still without 291 (the days before a
 * release, while the stores review the build): there nothing exists yet, so
 * there is nothing to show and nobody to ask.
 * ───────────────────────────────────────────────────────────────────────── */

export interface UpcomingGig {
  id: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
}

export interface GigSub {
  deputy_id: string;
  name: string;
  role: string | null;
  /** On BandWith (told by push); otherwise by email, or by link. */
  account: boolean;
  reach?: 'push' | 'email' | 'link';
}

export interface InvitedSub {
  request_id: string;
  deputy_id: string;
  name: string;
  token: string;
  status: string;
  channel: 'push' | 'email' | 'link' | 'none';
}

export interface GigRehearsal {
  id: string;
  title: string;
  date: string;
  time: string | null;
  /** One night of a series moved here: the date it left (357). */
  movedFrom?: string;
  end?: string | null;
  venue?: string | null;
  city?: string | null;
  /** Names of the subs asked to it (admins only). */
  subs: string[];
}

export interface RehearsalExtras {
  for_title: string | null;
  for_date?: string | null;
  songs: { title: string; artist: string | null; key: string | null; bpm: number | null; set?: number }[];
}

export interface SubPoll {
  poll_id: string;
  title: string;
  options: { id: string; date: string; start: string | null; end: string | null }[];
  my_option_ids: string[];
  answered: boolean;
}

export interface PollSubAnswer {
  name: string;
  role: string | null;
  option_ids: string[];
  answered: boolean;
}

/** The function or column is not there: a database without 291. By name, so an error inside it stays an error. */
const before291 = (error: unknown, what: string): boolean => {
  const e = (error ?? {}) as { code?: string; message?: string };
  return ['PGRST202', 'PGRST204', '42703'].includes(e.code ?? '') && new RegExp(`\\b${what}\\b`).test(e.message ?? '');
};

const dayOf = (row: { event_date?: string | null; date?: string | null }) => String(row.event_date || row.date || '').slice(0, 10);

/** The band's gigs from today on, soonest first (New rehearsal: "For a gig"). */
export async function listUpcomingGigs(bandId: string): Promise<{ data: UpcomingGig[]; error: unknown }> {
  const { data, error } = await supabase
    .from('events')
    .select(`id, title, event_type, status, date, ${NIGHT_COLUMNS}`)
    .eq('band_id', bandId)
    .neq('event_type', 'rehearsal')
    .or(toCome())
    .order('event_date', { ascending: true })
    .limit(500);
  if (error) return { data: [], error };
  const rows = ((data ?? []) as (NightRow & { id: string; title: string | null; status: string | null; event_type: string | null })[]).filter((r) => isGigType(r.event_type));
  return {
    data: byNextNight(rows.filter((r) => !['cancelled', 'draft'].includes(String(r.status || '').toLowerCase())))
      .slice(0, 60)
      .map((r) => ({ id: r.id, title: r.title || '', date: r.night })),
    error: null,
  };
}

/** The subs booked for the gig (admins only; no fee, no contact). */
export async function listGigSubsForRehearsal(gigId: string): Promise<{ data: GigSub[]; error: unknown }> {
  const { data, error } = await supabase.rpc('bw_gig_subs_for_rehearsal', { p_gig_id: gigId });
  if (before291(error, 'bw_gig_subs_for_rehearsal')) return { data: [], error: null };
  if (error) return { data: [], error };
  return { data: Array.isArray(data) ? (data as GigSub[]) : [], error: null };
}

/** Asks the subs to the rehearsal; each is told once. Their links go only to the account that asked. */
export async function inviteRehearsalSubs(eventId: string, deputyIds: string[]): Promise<{ data: InvitedSub[]; error: unknown }> {
  if (deputyIds.length === 0) return { data: [], error: null };
  const epoch = accountEpoch();
  const { data, error } = await supabase.rpc('bw_rehearsal_invite_subs', { p_event_id: eventId, p_deputy_ids: deputyIds });
  if (error) return { data: [], error };
  if (accountEpoch() !== epoch) return { data: [], error: null };
  return { data: Array.isArray(data) ? (data as InvitedSub[]) : [], error: null };
}

/** Who said no and can be asked again: the date or start changed since (deputy ids). */
export async function listNewDateSubs(eventId: string): Promise<{ data: string[]; error: unknown }> {
  const { data, error } = await supabase.rpc('bw_rehearsal_new_date_subs', { p_event_id: eventId });
  if (error) return { data: [], error };
  return { data: Array.isArray(data) ? (data as string[]) : [], error: null };
}

/**
 * The rehearsals for a gig. Who of the subs was asked is read for admins only (084: their rows are the
 * admins'); a member's session doesn't ask. A rehearsal that repeats is listed on its next night still
 * on (a night canceled or moved away is passed over; the moved one is its own row, and says so).
 */
export async function listGigRehearsals(gigId: string, withSubs = true): Promise<{ data: GigRehearsal[]; error: unknown }> {
  const { data, error } = await withMovedFrom((moved) =>
    supabase
      .from('events')
      .select(`id, title, status, date, time, parent_event_id, venue_name, venue_city, ${NIGHT_COLUMNS}${moved ? ', moved_from' : ''}`)
      .eq('for_event_id', gigId)
      .eq('event_type', 'rehearsal')
      .order('event_date', { ascending: true }),
  );
  if (before291(error, 'for_event_id')) return { data: [], error: null };
  if (error) return { data: [], error };
  type Row = NightRow & {
    id: string;
    title: string | null;
    status: string | null;
    time?: string | null;
    parent_event_id?: string | null;
    moved_from?: string | null;
    end_time?: string | null;
    venue_name?: string | null;
    venue_city?: string | null;
  };
  const rows = ((data ?? []) as unknown as Row[])
    .filter((r) => !['cancelled', 'draft'].includes(String(r.status || '').toLowerCase()))
    .map((r) => ({ ...r, night: r.is_recurring ? nextNight(r) : dayOf(r) }))
    .filter((r): r is Row & { night: string } => r.night !== null)
    .sort((a, b) => a.night.localeCompare(b.night));
  if (rows.length === 0) return { data: [], error: null };
  // Who was asked is extra: the rehearsals are still listed without it.
  const asked = new Map<string, string[]>();
  if (withSubs) {
    const subs = await supabase
      .from('deputy_requests')
      .select('event_id, deputy_name, status')
      .in('event_id', rows.map((r) => r.id));
    for (const s of ((subs.data ?? []) as { event_id: string; deputy_name: string; status: string }[])) {
      if (!['pending', 'available', 'maybe'].includes(s.status)) continue;
      asked.set(s.event_id, [...(asked.get(s.event_id) ?? []), s.deputy_name]);
    }
  }
  return {
    data: rows.map((r) => {
      const movedFrom = movedFromDay({ date: r.night, parentEventId: r.parent_event_id ?? undefined, movedFrom: r.moved_from });
      return {
        id: r.id,
        title: r.title || '',
        date: r.night,
        time: String(r.start_time || r.time || '').slice(0, 5) || null,
        end: String(r.end_time || '').slice(0, 5) || null,
        venue: r.venue_name || null,
        city: r.venue_city || null,
        ...(movedFrom ? { movedFrom } : {}),
        subs: asked.get(r.id) ?? [],
      };
    }),
    error: null,
  };
}

export function useGigRehearsals(gigId: string | null | undefined, enabled = true, withSubs = true) {
  const [rehearsals, setRehearsals] = useState<GigRehearsal[]>([]);
  const [loading, setLoading] = useState(!!gigId && enabled);
  const [error, setError] = useState(false);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const freshFor = useRef<string | null>(null);
  useBackOnline(reload, savedAt !== null || error);
  useEffect(() => {
    // A gig only on this phone (made with no signal) has none yet: nothing to ask, nothing failed (walk 3-T).
    if (!gigId || !enabled || isOfflineEventId(gigId)) {
      setError(false);
      setRehearsals([]);
      setLoading(false);
      return;
    }
    let live = true;
    setLoading(true);
    keptRead(`rehearsals:${gigId}`, null, () => listGigRehearsals(gigId, withSubs), () => freshFor.current === gigId)
      .then(({ data, error: e, savedAt: at }) => {
        if (!live) return;
        if (!e && !at) freshFor.current = gigId;
        setSavedAt(at ?? null);
        setError(!!e);
        if (!e) setRehearsals(data);
        setLoading(false);
      })
      .catch(() => {
        if (!live) return;
        setError(true);
        setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [gigId, enabled, withSubs, tick]);
  return { rehearsals, loading, error, reload, savedAt };
}

/** What the sub sees on top of the request: the gig it is for, its songs. */
export async function getRehearsalExtras(token: string): Promise<{ data: RehearsalExtras | null; error: unknown }> {
  const { data, error } = (await supabase.rpc('bw_deputy_request_rehearsal', { p_token: token })) ?? { data: null, error: null };
  if (error) return { data: null, error };
  const d = data as RehearsalExtras | null;
  return { data: d ? { ...d, songs: Array.isArray(d.songs) ? d.songs : [] } : null, error: null };
}

/** The open rehearsal polls for the gig the sub covers (no account needed). */
export async function listSubPolls(token: string): Promise<{ data: SubPoll[]; error: unknown }> {
  const { data, error } = (await supabase.rpc('bw_deputy_polls', { p_token: token })) ?? { data: null, error: null };
  if (error) return { data: [], error };
  return { data: Array.isArray(data) ? (data as SubPoll[]) : [], error: null };
}

export async function answerSubPoll(token: string, pollId: string, optionIds: string[]) {
  const { data, error } = await supabase.rpc('bw_deputy_poll_answer', { p_token: token, p_poll_id: pollId, p_option_ids: optionIds });
  return { data: (data as { poll_id: string; option_ids: string[]; answered: boolean } | null) ?? null, error };
}

/** The subs' answers to a poll for a gig (band members). */
export async function listPollSubAnswers(pollId: string): Promise<{ data: PollSubAnswer[]; error: unknown }> {
  const { data, error } = await supabase.rpc('bw_poll_sub_answers', { p_poll_id: pollId });
  if (before291(error, 'bw_poll_sub_answers')) return { data: [], error: null };
  if (error) return { data: [], error };
  return { data: Array.isArray(data) ? (data as PollSubAnswer[]) : [], error: null };
}

export interface RehearsalGigSeed {
  id: string;
  title: string;
  date: string;
  memberIds: string[];
  songIds?: string[];
  /** By song: the key the gig plays it in, when it isn't the song's (330). */
  songKeys?: Record<string, string>;
}

/** The key each song has in a setlist (330), by song: the first one's, when it is there twice. */
export const firstKeys = (rows: { song_id?: string | null; key?: string | null }[]): Record<string, string> =>
  Object.fromEntries(rows.flatMap((r, i) => (r.song_id && r.key && rows.findIndex((x) => x.song_id === r.song_id) === i ? [[r.song_id, r.key]] : [])));

/** What "Add a rehearsal" on a gig starts from: its lineup and its songs (190). */
export async function loadRehearsalGigSeed(gigId: string, title: string, date: string): Promise<RehearsalGigSeed> {
  const seed: RehearsalGigSeed = { id: gigId, title, date, memberIds: [] };
  try {
    const { data: members } = await supabase.from('event_members').select('user_id').eq('event_id', gigId);
    seed.memberIds = ((members ?? []) as { user_id: string }[]).map((m) => m.user_id).filter(Boolean);
    const { data: ev } = await supabase.from('events').select('setlist_id').eq('id', gigId).maybeSingle();
    const slId = (ev as { setlist_id?: string | null } | null)?.setlist_id;
    if (slId) {
      const { rows } = await fetchSetlistRows(slId);
      const ids = (rows ?? []).map((r: { song_id: string | null }) => r.song_id).filter((x: string | null): x is string => !!x);
      if (ids.length > 0) {
        seed.songIds = ids;
        seed.songKeys = firstKeys(rows ?? []);
      }
    }
  } catch {
    // A rehearsal can still be started by hand: the form opens without the extras.
  }
  return seed;
}

/** The gig a rehearsal is for; null data: none (or a database before 291). */
export async function readRehearsalGig(eventId: string): Promise<{ data: string | null; error: unknown }> {
  const { data, error } = await supabase.from('events').select('for_event_id').eq('id', eventId).maybeSingle();
  if (error) {
    const code = (error as { code?: string }).code;
    if (code === '42703' || code === 'PGRST204') return { data: null, error: null };
    return { data: null, error };
  }
  return { data: (data as { for_event_id?: string | null } | null)?.for_event_id ?? null, error: null };
}

/** The gig a poll is for, or null (none, or a database before 291). A failed read throws: never "no gig". */
export async function readPollGig(pollId: string): Promise<string | null> {
  const { data, error } = await supabase.from('rehearsal_polls').select('for_event_id').eq('id', pollId).maybeSingle();
  if (error) {
    const code = (error as { code?: string }).code;
    if (code === '42703' || code === 'PGRST204') return null;
    throw error;
  }
  return (data as { for_event_id?: string | null } | null)?.for_event_id ?? null;
}

/**
 * The poll is for this gig: 291's trigger then asks its booked subs, once.
 * Written after the poll's dates, so whoever is asked finds them.
 */
export async function linkPollToGig(pollId: string, gigId: string): Promise<{ error: unknown }> {
  const { data, error } = await supabase.from('rehearsal_polls').update({ for_event_id: gigId }).eq('id', pollId).select('id');
  if (before291(error, 'for_event_id')) return { error: null };
  if (error) return { error };
  return { error: Array.isArray(data) && data.length > 0 ? null : new Error('refused') };
}

/** A sub with no account who was not emailed: the admin writes, the message is ready. */
export interface SubToWrite {
  request_id: string;
  deputy_id: string;
  name: string;
  token: string;
}

/**
 * Who of the subs asked on this event (a rehearsal, or the gig a poll is for)
 * was not emailed about its latest rehearsal news. 292's gate can refuse (a
 * limit, no address, stopped); why is never said. The email of a rehearsal is
 * counted on the sub's request for the gig it is for, when there is one.
 * No answer about an email counts as "not emailed": the admin then writes.
 * Throws when the subs themselves cannot be read.
 */
export async function rehearsalSubsNotEmailed(
  eventId: string,
  forEventId?: string | null,
  /** A poll asks only who said yes to the gig. */
  statuses: string[] = ['pending', 'available', 'maybe'],
): Promise<SubToWrite[]> {
  const ids = [...new Set([eventId, forEventId].filter((x): x is string => !!x))];
  const { data, error } = await supabase
    .from('deputy_requests')
    .select('id, event_id, deputy_id, deputy_name, token, status')
    .in('event_id', ids);
  if (error) throw error;
  const rows = ((data ?? []) as { id: string; event_id: string; deputy_id: string | null; deputy_name: string; token: string; status: string }[]).filter(
    (r) => !!r.deputy_id && ['pending', 'available', 'maybe'].includes(r.status),
  );
  const asked = rows.filter((r) => r.event_id === eventId && statuses.includes(r.status));
  if (asked.length === 0) return [];
  const { data: deps, error: depsErr } = await supabase.from('band_deputies').select('id, user_id').in('id', asked.map((r) => r.deputy_id as string));
  if (depsErr) throw depsErr;
  const onApp = new Set(((deps ?? []) as { id: string; user_id: string | null }[]).filter((d) => d.user_id).map((d) => d.id));
  const noAccount = asked.filter((r) => !onApp.has(r.deputy_id as string));
  if (noAccount.length === 0) return [];
  const people = new Set(noAccount.map((r) => r.deputy_id));
  const theirs = rows.filter((r) => people.has(r.deputy_id));
  const { data: results, error: resErr } = await supabase.rpc('bw_sub_email_results', { p_request_ids: theirs.map((r) => r.id) });
  const latest = new Map<string, { at: string; emailed: boolean }>();
  for (const r of (resErr ? [] : (results ?? [])) as { request_id: string; kind: string; emailed: boolean; created_at: string }[]) {
    if (r.kind !== 'rehearsal') continue;
    const who = theirs.find((x) => x.id === r.request_id)?.deputy_id;
    if (!who) continue;
    const seen = latest.get(who);
    if (!seen || r.created_at > seen.at) latest.set(who, { at: r.created_at, emailed: r.emailed });
  }
  return noAccount
    .filter((r) => !latest.get(r.deputy_id as string)?.emailed)
    .map((r) => ({ request_id: r.id, deputy_id: r.deputy_id as string, name: r.deputy_name, token: r.token }));
}

/**
 * The coming rehearsals this sub is asked to for these gigs (rehearsal event ->
 * gig): they go with the gig's request, so its one message says so (291).
 * Read before the request is withdrawn. Unreadable: nothing is said about them.
 */
export async function subRehearsalsOfGigs(deputyId: string, gigIds: string[]): Promise<Map<string, string>> {
  const none = new Map<string, string>();
  if (gigIds.length === 0) return none;
  try {
    const { data: events, error } = await supabase
      .from('events')
      .select(`id, for_event_id, date, ${NIGHT_COLUMNS}`)
      .in('for_event_id', gigIds)
      .eq('event_type', 'rehearsal');
    if (error) return none;
    type Row = NightRow & { id: string; for_event_id: string };
    const coming = new Map(
      ((events ?? []) as Row[])
        .filter((e) => nextNight(e) !== null)
        .map((e) => [e.id, e.for_event_id]),
    );
    if (coming.size === 0) return none;
    const { data: asked, error: askedErr } = await supabase
      .from('deputy_requests')
      .select('event_id')
      .eq('deputy_id', deputyId)
      .in('event_id', [...coming.keys()])
      .in('status', ['pending', 'maybe', 'available']);
    if (askedErr) return none;
    return new Map(((asked ?? []) as { event_id: string }[]).map((r) => [r.event_id, coming.get(r.event_id) as string]));
  } catch {
    return none;
  }
}
