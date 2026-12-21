import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { todayLocal } from '../dates';
import { fetchSetlistRows } from '../livePackStore';

/* ─────────────────────────────────────────────────────────────────────────
 * Rehearsals with subs (migration 291, block 4-5 H1):
 * - a rehearsal can be "for" a gig (events.for_event_id);
 * - New rehearsal ticks the subs booked for that gig and asks them
 *   (bw_rehearsal_invite_subs: a push on BandWith, an email otherwise);
 * - the gig lists its rehearsals ("Rehearsals for this gig");
 * - the sub reads the gig a rehearsal is for and its songs
 *   (bw_deputy_request_rehearsal), and answers the rehearsal poll for the gig.
 * Reads never turn an error into an empty list: callers show "Try again".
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
  /** Names of the subs asked to it. */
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

const dayOf = (row: { event_date?: string | null; date?: string | null }) => String(row.event_date || row.date || '').slice(0, 10);

/** The band's gigs from today on, soonest first (New rehearsal: "For a gig"). */
export async function listUpcomingGigs(bandId: string): Promise<{ data: UpcomingGig[]; error: unknown }> {
  const { data, error } = await supabase
    .from('events')
    .select('id, title, event_type, status, event_date, date')
    .eq('band_id', bandId)
    .eq('event_type', 'gig')
    .gte('event_date', todayLocal())
    .order('event_date', { ascending: true })
    .limit(60);
  if (error) return { data: [], error };
  const rows = (data ?? []) as { id: string; title: string | null; status: string | null; event_date?: string | null; date?: string | null }[];
  return {
    data: rows
      .filter((r) => !['cancelled', 'draft'].includes(String(r.status || '').toLowerCase()))
      .map((r) => ({ id: r.id, title: r.title || '', date: dayOf(r) })),
    error: null,
  };
}

/** The subs booked for the gig (admins only; no fee, no contact). */
export async function listGigSubsForRehearsal(gigId: string): Promise<{ data: GigSub[]; error: unknown }> {
  const { data, error } = await supabase.rpc('bw_gig_subs_for_rehearsal', { p_gig_id: gigId });
  if (error) return { data: [], error };
  return { data: Array.isArray(data) ? (data as GigSub[]) : [], error: null };
}

/** Asks the subs to the rehearsal; each is told once. */
export async function inviteRehearsalSubs(eventId: string, deputyIds: string[]): Promise<{ data: InvitedSub[]; error: unknown }> {
  if (deputyIds.length === 0) return { data: [], error: null };
  const { data, error } = await supabase.rpc('bw_rehearsal_invite_subs', { p_event_id: eventId, p_deputy_ids: deputyIds });
  if (error) return { data: [], error };
  return { data: Array.isArray(data) ? (data as InvitedSub[]) : [], error: null };
}

/** The rehearsals for a gig, with the subs asked to each. */
export async function listGigRehearsals(gigId: string): Promise<{ data: GigRehearsal[]; error: unknown }> {
  const { data, error } = await supabase
    .from('events')
    .select('id, title, status, event_date, date, start_time, time')
    .eq('for_event_id', gigId)
    .eq('event_type', 'rehearsal')
    .order('event_date', { ascending: true });
  if (error) return { data: [], error };
  const rows = ((data ?? []) as {
    id: string;
    title: string | null;
    status: string | null;
    event_date?: string | null;
    date?: string | null;
    start_time?: string | null;
    time?: string | null;
  }[]).filter((r) => !['cancelled', 'draft'].includes(String(r.status || '').toLowerCase()));
  if (rows.length === 0) return { data: [], error: null };
  const subs = await supabase
    .from('deputy_requests')
    .select('event_id, deputy_name, status')
    .in('event_id', rows.map((r) => r.id));
  // Who was asked is extra: the rehearsals are still listed without it.
  const asked = new Map<string, string[]>();
  for (const s of ((subs.data ?? []) as { event_id: string; deputy_name: string; status: string }[])) {
    if (!['pending', 'available', 'maybe'].includes(s.status)) continue;
    asked.set(s.event_id, [...(asked.get(s.event_id) ?? []), s.deputy_name]);
  }
  return {
    data: rows.map((r) => ({
      id: r.id,
      title: r.title || '',
      date: dayOf(r),
      time: String(r.start_time || r.time || '').slice(0, 5) || null,
      subs: asked.get(r.id) ?? [],
    })),
    error: null,
  };
}

export function useGigRehearsals(gigId: string | null | undefined, enabled = true) {
  const [rehearsals, setRehearsals] = useState<GigRehearsal[]>([]);
  const [loading, setLoading] = useState(!!gigId && enabled);
  const [error, setError] = useState(false);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  useEffect(() => {
    if (!gigId || !enabled) {
      setLoading(false);
      return;
    }
    let live = true;
    setLoading(true);
    listGigRehearsals(gigId)
      .then(({ data, error: e }) => {
        if (!live) return;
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
  }, [gigId, enabled, tick]);
  return { rehearsals, loading, error, reload };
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
  if (error) return { data: [], error };
  return { data: Array.isArray(data) ? (data as PollSubAnswer[]) : [], error: null };
}

export interface RehearsalGigSeed {
  id: string;
  title: string;
  date: string;
  memberIds: string[];
  songIds?: string[];
}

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
      if (ids.length > 0) seed.songIds = ids;
    }
  } catch {
    // A rehearsal can still be started by hand: the form opens without the extras.
  }
  return seed;
}
