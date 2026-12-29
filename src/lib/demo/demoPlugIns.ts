/** How each musician plugs in, in the demo (migration 361): bw_set_plug_in and bw_ask_plug_in with the database's rules. */
import type { Row } from './seed';

export interface DemoPlugCtx {
  table: (name: string) => Row[];
  persist: () => void;
  uuid: () => string;
  uid: string;
  isAdmin: (bandId: unknown) => boolean;
}
type Out = { data?: unknown; error?: { message: string; code: string } | null };

const denied: Out = { error: { message: 'Not allowed', code: '42501' } };

/** Null: not one of these. */
export function demoPlugInsRpc(fn: string, a: Row, { table, persist, uuid, uid, isAdmin }: DemoPlugCtx): Out | null {
  if (fn !== 'bw_set_plug_in' && fn !== 'bw_ask_plug_in') return null;
  const member = (u: unknown) => table('band_members').some((m) => m.band_id === a.p_band_id && m.user_id === u && m.is_active !== false);
  if (!member(uid) || !member(a.p_user_id)) return denied;
  const now = new Date().toISOString();
  const own = uid === a.p_user_id;
  const admin = isAdmin(a.p_band_id);
  const of = (r: Row) => r.band_id === a.p_band_id && r.user_id === a.p_user_id;

  if (fn === 'bw_ask_plug_in') {
    if (own || !admin) return denied;
    const asks = table('band_plug_asks');
    const was = asks.find(of);
    if (was && Date.now() - Date.parse(String(was.asked_at)) < 20 * 3600_000) return { data: 'recent' };
    if (was) was.asked_at = now;
    else asks.push({ band_id: a.p_band_id, user_id: a.p_user_id, asked_at: now });
    const band = table('bands').find((b) => b.id === a.p_band_id);
    const by = table('profiles').find((p) => p.id === uid)?.full_name ?? 'An admin';
    table('notifications').push({
      id: uuid(), user_id: a.p_user_id, band_id: a.p_band_id, type: 'event_update', title: 'How do you plug in?',
      body: `${by} (${band?.name ?? 'BandWith'}) asks. Answer in the updated BandWith app.`,
      data: { kind: 'plug_in', band_id: a.p_band_id, band_name: band?.name, by_name: by }, read: false, created_at: now,
    });
    persist();
    return { data: 'ok' };
  }

  if (!own && !admin) return denied;
  const rows = table('band_plug_ins');
  const row = rows.find((r) => of(r) && r.instrument === a.p_instrument);
  // An answer the member gave stays theirs; the same choice still puts its channels on the list.
  const theirs = !own && row?.set_by === 'self';
  const set = (v: unknown) => JSON.stringify([...new Set((v as string[] | null) ?? [])].sort());
  if (theirs && set(a.p_picks) !== set(row!.picks)) return { data: 'theirs' };
  if (!row && rows.filter(of).length >= 12) return { error: { message: 'Twelve instruments at most', code: '22023' } };
  if (a.p_inputs) {
    const s = table('band_stage').find((b) => b.band_id === a.p_band_id);
    if (!s || Date.parse(String(s.updated_at)) !== Date.parse(String(a.p_seen))) return { data: 'stale' };
    const mine = `m.${String(a.p_user_id).slice(-8).toLowerCase()}.`;
    const others = (l: unknown) => JSON.stringify((Array.isArray(l) ? (l as Row[]) : []).filter((c) => !String(c.id).startsWith(mine)));
    if (!admin && others(a.p_inputs) !== others(s.inputs)) return denied;
    s.inputs = a.p_inputs;
    s.input_details = a.p_details ?? {};
    s.updated_at = now;
  }
  if (theirs) {
    persist();
    return { data: 'ok' };
  }
  if (row) Object.assign(row, { picks: a.p_picks, set_by: own ? 'self' : 'admin', updated_at: now });
  else rows.push({ band_id: a.p_band_id, user_id: a.p_user_id, instrument: a.p_instrument, picks: a.p_picks, set_by: own ? 'self' : 'admin', updated_at: now });
  if (a.p_done !== false)
    for (const n of table('notifications'))
      if (n.user_id === a.p_user_id && n.band_id === a.p_band_id && (n.data as Row | undefined)?.kind === 'plug_in') Object.assign(n, { read: true, read_at: n.read_at ?? now });
  persist();
  return { data: 'ok' };
}
