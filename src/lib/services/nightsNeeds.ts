/**
 * What the nights of a residency go without (events.not_needed, 307), written
 * on many nights at once with plain updates (the admins' own policy). They are
 * not one transaction, so the answer says which nights were saved: a night that
 * wasn't is never counted as skipped.
 */
import { supabase } from '@/lib/supabase';
import { isCancelledStatus } from '@/lib/eventStatus';
import { bandToday } from '@/lib/residency';
import { notNeededOf, type ReadinessKey } from '@/lib/readiness';

export interface NightsSaved {
  /** Changed by this save. */
  changed: string[];
  /** Not saved: they still have what they had. */
  failed: string[];
}

const CHUNK = 50;
const chunks = (ids: string[]) => Array.from({ length: Math.ceil(ids.length / CHUNK) }, (_, i) => ids.slice(i * CHUNK, (i + 1) * CHUNK));
type Row = { id: string; not_needed: string[] | null };

async function read(ids: string[]): Promise<Row[]> {
  const rows: Row[] = [];
  for (const part of chunks(ids)) {
    const { data, error } = await supabase.from('events').select('id, not_needed').in('id', part);
    if (error) throw error;
    rows.push(...((data || []) as Row[]));
  }
  return rows;
}

/**
 * Each night from what it has to `next(what it has)`. A night another admin
 * changed in between is read again, never written over; an answer that got lost
 * is checked the same way. A night deleted meanwhile needs nothing.
 * `firstChoice`: "everything is needed" is written too, on a night nobody chose for.
 */
async function change(ids: string[], next: (now: string[]) => string[], firstChoice = false): Promise<NightsSaved> {
  const all = [...new Set(ids.filter(Boolean))];
  const tried = new Set<string>();
  const done = new Set<string>();
  let left = all;
  for (let pass = 0; pass < 3 && left.length > 0; pass++) {
    try {
      const rows = await read(left);
      left = left.filter((id) => rows.some((r) => r.id === id));
      const groups = new Map<string, Row[]>();
      for (const r of rows) {
        const now = notNeededOf(r.not_needed);
        if ((r.not_needed || !firstChoice) && String(next(now)) === String(now)) done.add(r.id);
        else groups.set(JSON.stringify(r.not_needed), [...(groups.get(JSON.stringify(r.not_needed)) ?? []), r]);
      }
      for (const group of groups.values()) {
        const was = group[0].not_needed;
        // A check a later version knows stays as it is.
        const to = [...next(notNeededOf(was)), ...(was ?? []).filter((k) => notNeededOf([k]).length === 0)];
        for (const part of chunks(group.map((r) => r.id))) {
          part.forEach((id) => tried.add(id));
          const q = supabase.from('events').update({ not_needed: to }).in('id', part);
          const { data, error } = await (was ? q.filter('not_needed', 'eq', `{${was.join(',')}}`) : q.is('not_needed', null)).select('id');
          if (error) throw error;
          for (const r of (data || []) as { id: string }[]) done.add(r.id);
        }
      }
    } catch {
      /* the next pass reads what went in */
    }
    left = left.filter((id) => !done.has(id));
  }
  return { changed: all.filter((id) => done.has(id) && tried.has(id)), failed: left };
}

/** One check on these nights: left out (needed: false), or asked for again. */
export const setNightsNeed = (ids: string[], key: ReadinessKey, needed: boolean): Promise<NightsSaved> =>
  // A night that has it already stays as it is, whatever the order: it isn't one this changed (Undo).
  change(ids, (now) => (needed ? now.filter((k) => k !== key) : now.includes(key) ? now : [...now, key]));

/** New nights, with the choice made before they were created. */
export const setNightsNeeds = (ids: string[], keys: readonly ReadinessKey[]): Promise<NightsSaved> => change(ids, () => [...keys], true);

/** The residency's nights from the band's today on; `eventId` is one of them. */
export async function upcomingNights(seriesId: string, bandId: string, eventId: string): Promise<string[]> {
  const band = await supabase.from('bands').select('time_zone').eq('id', bandId).maybeSingle();
  if (band.error) throw band.error;
  const today = bandToday((band.data as { time_zone?: string | null } | null)?.time_zone);
  const { data, error } = await supabase.from('events').select('id').eq('series_id', seriesId).eq('band_id', bandId).gte('event_date', today);
  if (error) throw error;
  return [...new Set([eventId, ...((data || []) as { id: string }[]).map((r) => r.id)])];
}

/**
 * Nights added to a residency go without what its coming nights all go without:
 * a choice made for one night only stays on that night, and a cancelled night
 * doesn't count. With one night left, its choice could be only its own: the last
 * two nights have to agree, played or not. `today` is the band's.
 * False: they couldn't be saved, so they ask for everything.
 */
export async function carryNightsNeeds(seriesId: string, added: string[], today: string): Promise<boolean> {
  if (added.length === 0) return true;
  const { data, error } = await supabase.from('events').select('id, event_date, status, not_needed').eq('series_id', seriesId).order('event_date', { ascending: false });
  if (error) return false;
  const nights = ((data || []) as (Row & { event_date: string; status: string | null })[]).filter((r) => !added.includes(r.id) && !isCancelledStatus(r.status));
  const coming = nights.filter((r) => r.event_date >= today);
  const from = coming.length > 1 ? coming : nights.slice(0, 2);
  const keys = notNeededOf(from[0]?.not_needed).filter((k) => from.every((r) => notNeededOf(r.not_needed).includes(k)));
  if (keys.length === 0) return true;
  return (await setNightsNeeds(added, keys)).failed.length === 0;
}
