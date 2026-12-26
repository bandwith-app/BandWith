/**
 * The demo's 339 triggers: the nights a member had played stay when their answer, the series or their
 * place in the band changes. The demo writes its tables from many places, so it compares what each
 * save changed with the save before.
 */
import { keptIn, nightsAfter, type KeptNights, type NightsState } from '@/lib/seriesNights';
import { toLocalDateString } from '@/lib/dates';
import type { DemoDB, Row } from './seed';

const isRehearsal = (e: Row) => !!e.band_id && String(e.event_type ?? '').toLowerCase() === 'rehearsal';
const key = (event: unknown, user: unknown) => `${event}|${user}`;

/** Every member of every repeating rehearsal's lineup, as the demo has them now. */
function statesOf(db: DemoDB): Map<string, NightsState> {
  const kept = new Set((db.event_member_nights ?? []).map((k) => k.event_id));
  const events = new Map((db.events ?? []).filter((e) => isRehearsal(e) && (e.is_recurring || kept.has(e.id))).map((e) => [e.id, e]));
  const band = new Map((db.band_members ?? []).map((m) => [key(m.band_id, m.user_id), m]));
  const out = new Map<string, NightsState>();
  for (const em of db.event_members ?? []) {
    const e = events.get(em.event_id);
    if (!e || !em.user_id) continue;
    const m = band.get(key(e.band_id, em.user_id));
    out.set(key(e.id, em.user_id), {
      user_id: String(em.user_id),
      event: { id: e.id, event_date: e.event_date, start_time: e.start_time, is_recurring: e.is_recurring, recurrence_rule: e.recurrence_rule && JSON.parse(JSON.stringify(e.recurrence_rule)), event_type: e.event_type, status: e.status, created_at: e.created_at },
      answer: em.status ?? null,
      band: !m ? 'out' : m.is_active === false || m.left_at ? 'aside' : 'in',
      joined: m?.joined_at ? toLocalDateString(new Date(m.joined_at)) : null,
    });
  }
  return out;
}

let before: { db: DemoDB; states: Map<string, NightsState> } | null = null;

/** Call on every save, and once when the demo's tables are loaded. */
export function demoKeepNights(db: DemoDB) {
  const states = statesOf(db);
  if (before?.db === db) {
    const d = new Date();
    const clock = { at: d.getTime(), day: toLocalDateString(d), time: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` };
    const kept = new Map<string, KeptNights>((db.event_member_nights ?? []).map((k) => [key(k.event_id, k.user_id), k as KeptNights]));
    const events = new Map((db.events ?? []).map((e) => [e.id, e]));
    let changed = false;
    for (const id of new Set([...before.states.keys(), ...states.keys()])) {
      const was = before.states.get(id);
      const now = states.get(id);
      const event = events.get((now ?? was)!.event.id);
      if (!event) continue;
      const a = was ?? { ...now!, answer: null };
      const b = now ?? { ...was!, answer: null, event: { ...event } };
      const next = nightsAfter(a, b, kept.get(id) ?? null, clock);
      if (next && next !== kept.get(id)) { kept.set(id, next); changed = true; }
    }
    for (const [id, k] of kept) if (!events.has(k.event_id)) { kept.delete(id); changed = true; }
    if (changed) db.event_member_nights = [...kept.values()].map((k) => ({ ...k }));
  }
  before = { db, states };
}

/** 339's `kept` and `since`, for bw_member_stats. */
export function demoKeptNights(db: DemoDB, bandId: string, from: string, to: string) {
  const events = new Map((db.events ?? []).filter((e) => e.band_id === bandId).map((e) => [e.id, e]));
  const rows = (db.event_member_nights ?? []) as unknown as KeptNights[];
  return {
    kept: rows.filter((k) => events.has(k.event_id)).map((k) => ({ user_id: k.user_id, nights: keptIn(k, events.get(k.event_id)!.recurrence_rule, from, to) })),
    sinceOf: (event: unknown, user: unknown) => rows.find((k) => k.event_id === event && k.user_id === user)?.since ?? null,
  };
}
