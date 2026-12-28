/**
 * The sets a new quote starts with (F6, the walk of Dec 27): "2 sets of 120 min" was written on every quote,
 * nobody chose it, and a client read four hours of music for a night of three and a half. Now the band's own:
 * what its latest quotes said, when it fits the hours; else sets that do, with a break between them.
 */
import { supabase } from '@/lib/supabase';
import { windowMinutes } from '@/lib/gigDuration';
import { DEFAULT_SET_MINUTES, DEFAULT_SETS } from '@/lib/services/quoteMath';

export interface Sets { count: number; minutes: number }

/** The lengths a set can have, everywhere sets are chosen. */
export const SET_MINUTES = [15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 180, 240];
export const BREAK_MINUTES = 15;
const LONGEST_BY_ITSELF = 120;

const music = (s: Sets) => s.count * s.minutes;
const withBreaks = (s: Sets) => music(s) + (s.count - 1) * BREAK_MINUTES;
/** No more music than the night is long (a band may play straight through, so breaks aren't asked for). */
export const setsFit = (s: Sets, night: number | null) => night === null || music(s) <= night;

/** Three sets of 45 when the night has room for them and their breaks (what the PDF and the client's page say
 * with nothing set); else two sets with a break, as long as the night allows; one alone when it is short. */
export function setsThatFit(night: number | null): Sets {
  const hours = night ?? 210;
  const standard = { count: DEFAULT_SETS, minutes: DEFAULT_SET_MINUTES };
  if (withBreaks(standard) <= hours) return standard;
  const longest = (count: number) => SET_MINUTES.filter((m) => m <= LONGEST_BY_ITSELF && withBreaks({ count, minutes: m }) <= hours).pop();
  const two = longest(2);
  if (two && two >= 45) return { count: 2, minutes: two };
  return { count: 1, minutes: longest(1) ?? SET_MINUTES[0] };
}

/** As many sets as asked and as long as fits, breaks included; fewer sets only when even short ones don't fit. */
export function shorterSets(s: Sets, night: number | null): Sets {
  if (setsFit(s, night)) return s;
  for (let count = s.count; count > 0; count--) {
    const minutes = SET_MINUTES.filter((m) => m <= s.minutes && withBreaks({ count, minutes: m }) <= night!).pop();
    if (minutes) return { count, minutes };
  }
  return { count: 1, minutes: SET_MINUTES[0] };
}

/** What a new quote says before anyone touches it. */
export const startingSets = (usual: Sets | null, night: number | null): Sets => (usual && setsFit(usual, night) ? usual : setsThatFit(night));

export interface SetsRow { number_of_sets?: number | null; set_duration_minutes?: number | null; event_time_start?: string | null; event_time_end?: string | null }
/** The latest that make sense: longer than their own night, they are the app's old "2 × 120", nobody's habit. */
export function pickUsualSets(rows: SetsRow[]): Sets | null {
  for (const r of rows) {
    const s = { count: r.number_of_sets ?? 0, minutes: r.set_duration_minutes ?? 0 };
    if (s.count > 0 && s.minutes > 0 && setsFit(s, windowMinutes(r.event_time_start, r.event_time_end))) return s;
  }
  return null;
}

/** The sets of the band's latest quotes; null when it has none, or they can't be read now. */
export async function getUsualSets(bandId: string): Promise<Sets | null> {
  if (!bandId || bandId === 'default') return null;
  const { data } = await supabase
    .from('quotes')
    .select('number_of_sets, set_duration_minutes, event_time_start, event_time_end')
    .eq('band_id', bandId)
    .order('created_at', { ascending: false })
    .limit(20);
  return pickUsualSets((data ?? []) as SetsRow[]);
}
