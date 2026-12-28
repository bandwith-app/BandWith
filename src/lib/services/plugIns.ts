/**
 * How each member of a band plugs in (migration 361): read by the band, said
 * by each for themselves, or by an admin for who hasn't answered. A pick
 * brings the band rider's channels with it (src/lib/plugIn.ts).
 */
import { supabase } from '@/lib/supabase';
import { t, getLocale, loadLocale, translate, type Locale } from '@/lib/i18n';
import type { InputChannel, LineupPlayer, StageData } from '@/lib/stagePlot';
import { playersOf } from '@/lib/stagePlot';
import type { InputDetails } from '@/lib/inputDetails';
import { afterPick, allChosen, type Part, type PickedBy, type Plugs, wordsOf } from '@/lib/plugIn';
import { getBandStage } from './bandStage';

export interface BandPlugs {
  /** By account id. */
  plugs: Map<string, Plugs>;
  /** Who was asked in the last day. */
  asked: Set<string>;
  /** False: a database before 361, nothing is asked or shown. */
  available: boolean;
}
export const NO_PLUGS: BandPlugs = { plugs: new Map(), asked: new Set(), available: false };

const isMissing = (e: { code?: string; message?: string } | null) => !!e && (e.code === 'PGRST205' || e.code === '42P01' || e.code === 'PGRST202' || e.code === '42883' || /could not find the (table|function)/i.test(e.message || ''));
/** As in bw_ask_plug_in: asked again after this. */
const ASKED_FOR = 20 * 3600_000;

export async function getBandPlugs(bandId: string): Promise<{ data: BandPlugs; error: Error | null }> {
  const [ins, asks] = await Promise.all([
    supabase.from('band_plug_ins').select('user_id, instrument, picks, set_by').eq('band_id', bandId),
    supabase.from('band_plug_asks').select('user_id, asked_at').eq('band_id', bandId),
  ]);
  if (ins.error) return { data: NO_PLUGS, error: isMissing(ins.error) ? null : new Error(ins.error.message) };
  const plugs = new Map<string, Plugs>();
  for (const r of (ins.data ?? []) as { user_id: string; instrument: string; picks: unknown; set_by: string }[]) {
    const picks = Array.isArray(r.picks) ? r.picks.map(String) : [];
    plugs.set(r.user_id, { ...plugs.get(r.user_id), [r.instrument]: { picks, by: (r.set_by === 'self' ? 'self' : 'admin') as PickedBy } });
  }
  const asked = new Set(((asks.data ?? []) as { user_id: string; asked_at: string }[]).filter((a) => Date.now() - Date.parse(a.asked_at) < ASKED_FOR).map((a) => a.user_id));
  return { data: { plugs, asked, available: true }, error: null };
}

export const withPlugs = (lineup: LineupPlayer[], plugs: Map<string, Plugs>): LineupPlayer[] => (plugs.size ? lineup.map((p) => (p.id && plugs.has(p.id) ? { ...p, plugs: plugs.get(p.id) } : p)) : lineup);

/** The translator for a list already written: its own language, read when it isn't this phone's. */
export async function listWords(inputs: InputChannel[]): Promise<typeof t> {
  const others = (['en', 'it', 'es', 'fr', 'de', 'pt'] as Locale[]).filter((l) => l !== getLocale());
  if (!inputs.some((c) => /^(m|x)\./.test(c.id))) return t;
  await Promise.all(others.map((l) => loadLocale(l).catch(() => {})));
  return wordsOf(inputs, t, others.map((l): typeof t => (source, vars) => translate(l, source, vars)));
}

/** A pick was saved: the server may have closed its notice, so the inbox is read again (realtime can be asleep). */
export const PLUGS_CHANGED = 'bw:plugs-changed';
const changed = () => typeof window !== 'undefined' && window.dispatchEvent(new Event(PLUGS_CHANGED));

export type PickResult = { result: 'ok'; /** The band rider with its new list, when it changed. */ stage?: StageData } | { result: 'theirs' | 'failed' };

/**
 * One person's pick, and the band rider's list with it: read now and written
 * only over what was read, so a change made meanwhile is never lost.
 * `own`: the member's own phone.
 */
export async function savePick(bandId: string, lineup: LineupPlayer[], part: Part, picks: string[], own: boolean): Promise<PickResult> {
  if (!part.userId) return { result: 'failed' };
  const base = { p_band_id: bandId, p_user_id: part.userId, p_instrument: part.key, p_picks: picks, p_done: allChosen(lineup, part, picks) };
  const send = async (list?: { seen: string; inputs: InputChannel[]; details: InputDetails }) => {
    const { data, error } = await supabase.rpc('bw_set_plug_in', { ...base, p_seen: list?.seen ?? null, p_inputs: list?.inputs ?? null, p_details: list?.details ?? null });
    if (error) console.warn('[plug in] save:', error);
    return { said: error ? 'failed' : String(data), refused: error?.code === '42501' };
  };
  for (let tries = 0; tries < 3; tries++) {
    const now = await getBandStage(bandId);
    if (now.error) return { result: 'failed' };
    const stage = now.data?.stage;
    const next = stage && stage.inputs.length > 0 ? afterPick({ inputs: stage.inputs, inputDetails: stage.inputDetails, players: playersOf(stage.plots[0]) }, lineup, part, picks, await listWords(stage.inputs), own) : null;
    // No band rider yet, or a list written by hand: the answer alone.
    const { said, refused } = await send(next && now.updatedAt ? { seen: now.updatedAt, ...next } : undefined);
    if (said === 'ok') {
      changed();
      return { result: 'ok', ...(next ? { stage: { ...stage!, inputs: next.inputs, inputDetails: next.details } } : {}) };
    }
    if (said === 'theirs') return { result: 'theirs' };
    // Their channels can't go in by themselves: the answer still counts, and an admin sees it.
    if (refused && next && own) {
      if ((await send()).said !== 'ok') return { result: 'failed' };
      changed();
      return { result: 'ok' };
    }
    if (said !== 'stale') return { result: 'failed' };
  }
  return { result: 'failed' };
}

/** "Ask Sam": a notice to them. 'recent': already asked in the last day. */
export async function askPlugIn(bandId: string, userId: string): Promise<'ok' | 'recent' | 'failed'> {
  const { data, error } = await supabase.rpc('bw_ask_plug_in', { p_band_id: bandId, p_user_id: userId });
  if (error) {
    console.warn('[plug in] ask:', error);
    return 'failed';
  }
  return data === 'recent' ? 'recent' : 'ok';
}
