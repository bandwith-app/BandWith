import type { SubForBand } from '@/lib/forBand';
import { keptRead } from '../offline/keptCopy';
import { supabase } from '@/lib/supabase';
import { getLocale, t } from '@/lib/i18n';
import { instrumentText } from '@/lib/instruments';
import { instrumentKeys } from '@/lib/instruments';
import { requireWritten } from '@/lib/saveAction';
import { deleteBandRow } from './deleteRow';
import { nextNight } from '@/lib/nextNight';
import { APP_URL } from '../appUrl';
import type { Cover } from '../covers';
import { coveredKey, type AskedSub } from '@/lib/yourTurn';

/**
 * Deputies: session musicians the band calls when a member can't play
 * (table band_deputies, migration 069; admins only). They don't need a
 * BandWith account: the request goes out by WhatsApp, SMS or email with
 * a reply link (/deputy.html, migration 084).
 */
export interface Deputy {
  id: string;
  band_id: string;
  name: string;
  instrument: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  default_fee: number | null;
  /** Their BandWith account, once they opened the app from a reply link (086). */
  user_id?: string | null;
  created_at?: string;
}

export type DeputyInput = Pick<Deputy, 'name' | 'instrument' | 'phone' | 'email' | 'notes' | 'default_fee'>;

/** True when the table isn't there yet (migration 069 not applied). */
export const deputiesUnavailable = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === '42P01' || e.code === 'PGRST205' || (/band_deputies/.test(e.message || '') && /exist|schema cache/i.test(e.message || '')));

const clean = (v: DeputyInput): DeputyInput => ({
  name: v.name.trim().slice(0, 120),
  instrument: v.instrument?.trim().slice(0, 60) || null,
  phone: v.phone?.trim().slice(0, 40) || null,
  email: v.email?.trim().slice(0, 200) || null,
  notes: v.notes?.trim().slice(0, 1000) || null,
  default_fee: v.default_fee != null && Number.isFinite(v.default_fee) && v.default_fee >= 0 ? v.default_fee : null,
});

export async function listDeputies(bandId: string) {
  const { data, error } = await supabase
    .from('band_deputies')
    .select('id, band_id, name, instrument, phone, email, notes, default_fee, user_id, created_at')
    .eq('band_id', bandId)
    .order('instrument', { ascending: true, nullsFirst: false })
    .order('name', { ascending: true });
  return { data: (data || []) as Deputy[], error };
}

/** One deputy as the server has them now (null once deleted). */
export async function getDeputy(id: string) {
  const { data, error } = await supabase
    .from('band_deputies')
    .select('id, band_id, name, instrument, phone, email, notes, default_fee, user_id, created_at')
    .eq('id', id)
    .maybeSingle();
  return { data: (data ?? null) as Deputy | null, error };
}

// Dec 20 feedback 219: a demoted admin's write touches 0 rows with no error;
// the rows come back, and 0 rows is "Not saved", never "Saved".
const notAdminAnyMore = () => t('Not saved: you’re not an admin anymore.');

export async function saveDeputy(bandId: string, input: DeputyInput, id?: string): Promise<{ error: unknown }> {
  const row = clean(input);
  const q = id
    ? supabase.from('band_deputies').update({ ...row, updated_at: new Date().toISOString() }).eq('id', id)
    : supabase.from('band_deputies').insert({ ...row, band_id: bandId });
  try {
    requireWritten(await q.select('id'), notAdminAnyMore());
    return { error: null };
  } catch (error) {
    return { error };
  }
}

export async function deleteDeputy(id: string, bandId?: string): Promise<{ error: unknown }> {
  try {
    await deleteBandRow({ table: 'band_deputies', id, bandId, refused: notAdminAnyMore(), couldNotCheck: t('Couldn’t check if the sub was deleted.') });
    return { error: null };
  } catch (error) {
    return { error };
  }
}

/** Plays the part to cover, as a main instrument or as a second one. */
export function playsPart(d: Deputy, role: string | null | undefined): boolean {
  const want = instrumentKeys(role);
  return want.length === 0 || instrumentKeys(d.instrument).some((k) => want.includes(k));
}

/** Same instrument first ("Bass" matches "Bass · Backing vocals"). */
export function rankDeputies(deputies: Deputy[], role: string | null | undefined): Deputy[] {
  const want = instrumentKeys(role);
  if (want.length === 0) return deputies;
  // 0 plays it as main instrument · 1 plays it too · 2 plays another instrument
  // the member covers · 3 something else · 4 no instrument set.
  const score = (d: Deputy) => {
    const has = instrumentKeys(d.instrument);
    if (has.length === 0) return 4;
    if (has[0] === want[0]) return 0;
    if (has.includes(want[0])) return 1;
    if (has.some((k) => want.includes(k))) return 2;
    return 3;
  };
  return [...deputies].sort((a, b) => score(a) - score(b));
}

// ------------------------------------------------------------------
// Requests with a reply link (migration 084). The deputy answers on
// /deputy.html without an account; the admins get a push.
// ------------------------------------------------------------------

export const DEPUTY_PAGE_URL = `${APP_URL}/deputy.html`;
export const deputyReplyUrl = (token: string) => `${DEPUTY_PAGE_URL}?t=${token}`;

export type DeputyRequestStatus = 'pending' | 'available' | 'maybe' | 'unavailable' | 'cancelled';

export interface DeputyRequest {
  id: string;
  event_id: string;
  deputy_id: string | null;
  deputy_name: string;
  replaces_user_id: string | null;
  role: string | null;
  fee_offered: number | null;
  /** The gig's currency when the request was made (178); the fee is in it. */
  currency?: string | null;
  token: string;
  status: DeputyRequestStatus;
  reply_note: string | null;
  responded_at: string | null;
  created_at: string;
  /** 253: 'covered' when another sub took the spot first. */
  closed_reason?: 'covered' | null;
  /** What changed in the gig since the deputy answered (from the reply page's view). */
  changes?: string[];
}

/** True when the table isn't there yet (migration 084 not applied). */
export const deputyRequestsUnavailable = (e: { code?: string; message?: string } | null | undefined) =>
  !!e &&
  (e.code === '42P01' || e.code === 'PGRST205' || e.code === 'PGRST202' ||
    (/deputy_request/.test(e.message || '') && /exist|schema cache|function/i.test(e.message || '')));

/** Creates the request (or reuses the open one for this deputy and gig). */
/** A sub was asked, moved or called off on this device: cards that say who was asked read again (third walk Q5). */
export const SUBS_CHANGED = 'bw:subs-changed';
const subsChanged = (error: unknown) => {
  if (!error && typeof window !== 'undefined') window.dispatchEvent(new Event(SUBS_CHANGED));
};

export async function openDeputyRequest(o: {
  eventId: string;
  deputyId: string;
  replacesUserId?: string | null;
  role?: string | null;
  fee?: number | null;
}) {
  const { data, error } = await supabase.rpc('bw_deputy_request_open', {
    p_event_id: o.eventId,
    p_deputy_id: o.deputyId,
    p_replaces_user_id: o.replacesUserId ?? null,
    p_role: o.role ?? null,
    p_fee: o.fee ?? null,
  });
  const row = (Array.isArray(data) ? data[0] : data) as { id: string; token: string; status: DeputyRequestStatus } | null;
  subsChanged(error);
  return { data: row, error };
}

/**
 * The gig's currency, the one a new request stores (178: events.currency),
 * so its fee is written in it (re-audit #2). `error` when it couldn't be
 * read: the sheet asks to try again instead of guessing (round 3).
 */
export async function getEventCurrency(eventId: string): Promise<{ data: string | null; error: unknown }> {
  try {
    const { data, error } = await supabase.from('events').select('currency').eq('id', eventId).maybeSingle();
    if (error) return { data: null, error };
    return { data: (data as { currency?: string | null } | null)?.currency || null, error: null };
  } catch (e) {
    return { data: null, error: e };
  }
}

/** The currency a request stored when it was made (178), for its message (round 3). */
export async function getDeputyRequestCurrency(requestId: string): Promise<{ data: string | null; error: unknown }> {
  try {
    const { data, error } = await supabase.from('deputy_requests').select('currency').eq('id', requestId).maybeSingle();
    if (error) return { data: null, error };
    return { data: (data as { currency?: string | null } | null)?.currency || null, error: null };
  } catch (e) {
    return { data: null, error: e };
  }
}

/** Who covers whom on a gig (253, audit 12-15 D-17): name and part, no fee, for the lineup and the admins. */
export interface BookedSub {
  request_id: string;
  deputy_name: string;
  role: string | null;
  instrument: string | null;
  replaces_user_id: string | null;
}

export async function listBookedSubs(eventId: string) {
  const { data, error } = await supabase.rpc('bw_event_booked_subs', { p_event_id: eventId });
  return { data: ((data as BookedSub[] | null) ?? []).filter((r) => r && r.deputy_name), error };
}

/** Who is booked to play this date in my place: their name, or null while my spot is free. Throws when it couldn't be read. */
export async function whoPlaysForMe(eventId: string, userId: string): Promise<string | null> {
  const { data, error } = await listBookedSubs(eventId);
  if (error) throw new Error(error.message);
  return data.find((s) => s.replaces_user_id === userId)?.deputy_name ?? null;
}

/** The gig's requests, newest first, with what changed since each answer. */
export async function listDeputyRequests(eventId: string) {
  const { data, error } = await supabase
    .from('deputy_requests')
    .select('id, event_id, deputy_id, deputy_name, replaces_user_id, role, fee_offered, currency, token, status, reply_note, responded_at, created_at, closed_reason')
    .eq('event_id', eventId)
    .order('created_at', { ascending: false });
  const rows = (data || []) as DeputyRequest[];
  await Promise.all(
    rows
      .filter((r) => r.status === 'available' || r.status === 'maybe')
      .map(async (r) => {
        const { data: view } = await supabase.rpc('bw_deputy_request_view', { p_token: r.token });
        const changes = (view as { changes?: unknown } | null)?.changes;
        r.changes = Array.isArray(changes) ? changes.map(String) : [];
      }),
  );
  return { data: rows, error };
}

/** The requests of several gigs in one read (End a residency early). */
export async function listDeputyRequestsOf(eventIds: string[]) {
  if (eventIds.length === 0) return { data: [] as DeputyRequest[], error: null };
  const { data, error } = await supabase
    .from('deputy_requests')
    .select('id, event_id, deputy_id, deputy_name, replaces_user_id, role, fee_offered, currency, token, status, reply_note, responded_at, created_at, closed_reason')
    .in('event_id', eventIds);
  return { data: (data || []) as DeputyRequest[], error };
}

/** Who plays for whom, from the gig's requests (admins): only a yes covers a place. */
export const coveredByDeputies = (requests: Pick<DeputyRequest, 'status' | 'replaces_user_id' | 'deputy_name' | 'role'>[]): Cover[] =>
  requests.filter((r) => r.status === 'available' && !!r.replaces_user_id).map((r) => ({ userId: r.replaces_user_id as string, name: r.deputy_name, role: r.role }));

/** The same for the whole lineup, who may read the names and not the fees (253). Throws when it couldn't be read. */
export async function listCovers(eventId: string): Promise<Cover[]> {
  const { data, error } = await listBookedSubs(eventId);
  if (error) throw error;
  return data.filter((s) => !!s.replaces_user_id).map((s) => ({ userId: s.replaces_user_id as string, name: s.deputy_name, role: s.role }));
}

/** Several gigs' (the Calendar's rows, Home): a gig that couldn't be read is left out. */
export async function listCoversOf(eventIds: string[]): Promise<Map<string, Cover[]>> {
  const read = await Promise.all(eventIds.map((id) => listCovers(id).then((c) => [id, c] as const, () => null)));
  return new Map(read.filter((r) => r !== null));
}

/** A sub booked for the gig, as Fee & payouts lists them (admins only). */
export interface SubFee {
  id: string;
  name: string;
  role: string | null;
  fee: number;
}

/**
 * Audit 12-15 D-15: the subs booked for a gig (the first yes, 253) and the
 * fee offered to them. The band pays them out of the band fee, outside the
 * app, so the band fund and the profit take it off.
 */
export const bookedSubs = (requests: Pick<DeputyRequest, 'id' | 'status' | 'deputy_name' | 'role' | 'fee_offered'>[]): SubFee[] =>
  requests
    .filter((r) => r.status === 'available')
    .map((r) => ({ id: r.id, name: r.deputy_name, role: r.role, fee: Math.max(0, Number(r.fee_offered) || 0) }));

/** The places of these gigs, by "event:member": the ones a sub said yes to, and who was asked for the others and hasn't said. */
export interface SubPlaces {
  covered: ReadonlySet<string>;
  asked: ReadonlyMap<string, readonly AskedSub[]>;
}

/** Null when it couldn't be read. */
export async function listSubPlaces(eventIds: string[]): Promise<SubPlaces | null> {
  const covered = new Set<string>();
  const asked = new Map<string, AskedSub[]>();
  if (eventIds.length === 0) return { covered, asked };
  const { data, error } = await supabase.from('deputy_requests').select('event_id, replaces_user_id, deputy_name, status').in('event_id', eventIds).in('status', ['available', 'pending', 'maybe']);
  if (error) return null;
  for (const r of (data || []) as { event_id: string; replaces_user_id: string | null; deputy_name: string; status: string }[]) {
    if (!r.replaces_user_id) continue;
    const place = coveredKey(r.event_id, r.replaces_user_id);
    if (r.status === 'available') covered.add(place);
    else asked.set(place, [...(asked.get(place) ?? []), { name: r.deputy_name, maybe: r.status === 'maybe' }]);
  }
  return { covered, asked };
}

/**
 * 292 (case 196): a sub's request moved to another musician's spot of the same
 * gig in one step. The server withdraws the old one and opens the new one in
 * one transaction: when it fails, the first request is still there as it was.
 */
export async function moveDeputyRequest(o: { requestId: string; replacesUserId: string; role?: string | null; fee?: number | null }) {
  const { data, error } = await supabase.rpc('bw_deputy_request_move', {
    p_request_id: o.requestId,
    p_replaces_user_id: o.replacesUserId,
    p_role: o.role ?? null,
    p_fee: o.fee ?? null,
  });
  const row = (Array.isArray(data) ? data[0] : data) as { id: string; token: string; status: DeputyRequestStatus } | null;
  subsChanged(error);
  return { data: row, error };
}

/** A sub's request still live for a gig to come (case 193): what deleting them withdraws. */
export interface DeputyLiveGig {
  requestId: string;
  eventId: string;
  title: string;
  date: string | null;
  status: DeputyRequestStatus;
}

/** The gigs still to come a sub is asked or booked for, soonest first. */
export async function listDeputyLiveGigs(deputyId: string): Promise<{ data: DeputyLiveGig[]; error: unknown }> {
  try {
    const { data, error } = await supabase
      .from('deputy_requests')
      .select('id, event_id, status, events(title, event_date, start_time, end_time, is_recurring, recurrence_rule)')
      .eq('deputy_id', deputyId)
      .in('status', ['pending', 'maybe', 'available']);
    if (error) return { data: [], error };
    const rows = ((data || []) as any[])
      .map((r) => ({
        requestId: String(r.id),
        eventId: String(r.event_id),
        title: String(r.events?.title || t('Gig')),
        // A gig that repeats counts by its next date, as 292 does.
        date: nextNight(r.events ?? {}),
        status: r.status as DeputyRequestStatus,
      }))
      .filter((g) => g.date !== null)
      .map((g) => ({ ...g, date: g.date || null }))
      .sort((a, b) => String(a.date ?? '9999').localeCompare(String(b.date ?? '9999')));
    return { data: rows, error: null };
  } catch (e) {
    return { data: [], error: e };
  }
}

/** A sub with no account told by message that they're no longer needed (cases 193, 195). */
export function deputyWithdrawnText(o: { deputyName: string; bandName: string; gigs: { title: string; dateLabel: string; rehearsals?: boolean }[] }): string {
  const list = o.gigs.map((g) => `"${g.title}" (${g.dateLabel})`).join(', ');
  return [
    t("Hi {name}, it's {band}.", { name: firstName(o.deputyName), band: o.bandName }),
    t("Sorry: we no longer need a sub for {gigs}. Your request is withdrawn, so there's nothing to do. Thanks for being there!", { gigs: list }),
    // Only when the sub had rehearsals for them: they go with the gig (291).
    ...(o.gigs.some((g) => g.rehearsals) ? [o.gigs.length === 1 ? t('Its rehearsals are off for you too.') : t('Their rehearsals are off for you too.')] : []),
  ].join('\n');
}

/** A rehearsal called off (deleted): the message for a sub with no account. */
export function deputyRehearsalOffText(o: { deputyName: string; bandName: string; eventTitle: string; dateLabel: string; series?: boolean }): string {
  return [
    t("Hi {name}, it's {band}.", { name: firstName(o.deputyName), band: o.bandName }),
    o.series
      ? t('The "{event}" rehearsals are off, every date from now on, so there is nothing to do. Thanks for being there!', { event: o.eventTitle })
      : t('"{event}" ({date}) is off, so there is nothing to do. Thanks for being there!', { event: o.eventTitle, date: o.dateLabel }),
  ].join('\n');
}

export async function cancelDeputyRequest(id: string) {
  const { data, error } = await supabase
    .from('deputy_requests')
    .update({ status: 'cancelled', updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('id');
  // A refusal the database answers with no row is not "cancelled" (rule: updates are read back).
  if (!error && Array.isArray(data) && data.length === 0) return { error: { message: 'Request not canceled', code: 'not_written' } };
  subsChanged(error);
  return { error };
}

/** The latest request per deputy (cancelled ones only when nothing newer). */
export function latestRequestByDeputy(requests: DeputyRequest[]): Record<string, DeputyRequest> {
  const out: Record<string, DeputyRequest> = {};
  for (const r of requests) {
    if (!r.deputy_id) continue;
    const prev = out[r.deputy_id];
    if (!prev || (prev.status === 'cancelled' && r.status !== 'cancelled')) out[r.deputy_id] = r;
  }
  return out;
}

export interface DeputyGigText {
  deputyName: string;
  bandName: string;
  eventTitle: string;
  dateLabel: string;
  timeLabel?: string | null;
  loadInLabel?: string | null;
  venue?: string | null;
  role?: string | null;
  fee?: string | null;
  /** The reply page. */
  link?: string | null;
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/** The part inside a sentence: small letters, but German names keep theirs. */
const spokenPart = (role: string) => {
  const said = instrumentText(role);
  return getLocale() === 'de' ? said : said.toLowerCase();
};

/** The request text sent to a deputy. */
export function deputyRequestText(o: DeputyGigText): string {
  return [
    t("Hi {name}, it's {band}.", { name: firstName(o.deputyName), band: o.bandName }),
    o.role
      ? t('Are you available to play {role} with us at "{event}"?', { role: spokenPart(o.role), event: o.eventTitle })
      : t('Are you available to play with us at "{event}"?', { event: o.eventTitle }),
    t('Date: {date}', { date: `${o.dateLabel}${o.timeLabel ? ` · ${o.timeLabel}` : ''}` }),
    o.venue ? t('Where: {venue}', { venue: o.venue }) : null,
    o.fee ? t('Fee: {fee}', { fee: o.fee }) : null,
    o.link ? t('Answer here in one tap: {link}', { link: o.link }) : t('Let us know as soon as you can. Thanks!'),
  ]
    .filter(Boolean)
    .join('\n');
}

const gigLines = (o: DeputyGigText) => [
  t('Date: {date}', { date: `${o.dateLabel}${o.timeLabel ? ` · ${o.timeLabel}` : ''}` }),
  o.loadInLabel ? t('Load-in: {time}', { time: o.loadInLabel }) : null,
  o.venue ? t('Where: {venue}', { venue: o.venue }) : null,
  o.role ? t('Part: {role}', { role: instrumentText(o.role) }) : null,
  o.fee ? t('Fee: {fee}', { fee: o.fee }) : null,
];

/** After the deputy said yes: the gig in short, with the page (address, calendar). */
export function deputyRecapText(o: DeputyGigText): string {
  return [
    t('Hi {name}, it\'s {band}: you\'re confirmed for "{event}". Thanks!', { name: firstName(o.deputyName), band: o.bandName, event: o.eventTitle }),
    ...gigLines(o),
    o.link ? t('Details, address and calendar: {link}', { link: o.link }) : null,
  ]
    .filter(Boolean)
    .join('\n');
}

/** The gig changed after the deputy answered. */
export function deputyUpdateText(o: DeputyGigText): string {
  return [
    t('Hi {name}, it\'s {band}: "{event}" has changed. The new details:', { name: firstName(o.deputyName), band: o.bandName, event: o.eventTitle }),
    ...gigLines(o),
    o.link ? t('Can you still make it? Answer here: {link}', { link: o.link }) : t('Can you still make it?'),
  ]
    .filter(Boolean)
    .join('\n');
}

/** A cancelled gig is on again (Undo, "Put the gig back"). */
export function deputyBackOnText(o: DeputyGigText): string {
  return [
    t('Hi {name}, it\'s {band}: "{event}" is back on. The details:', { name: firstName(o.deputyName), band: o.bandName, event: o.eventTitle }),
    ...gigLines(o),
    o.link ? t('Can you still make it? Answer here: {link}', { link: o.link }) : t('Can you still make it?'),
  ]
    .filter(Boolean)
    .join('\n');
}

// ------------------------------------------------------------------
// Deputies in the app (migration 086). A deputy who opens the app from
// the reply link gets their account linked to the band's entry; the band
// then asks them in the app, and they answer from "Sub gigs".
// ------------------------------------------------------------------

/** "Ask in the app" again on an existing request: sent | not_linked | closed | throttled. */
export async function pingDeputyRequest(requestId: string) {
  const { data, error } = await supabase.rpc('bw_deputy_request_ping', { p_request_id: requestId });
  return { data: (data as string | null) ?? null, error };
}

/**
 * Admin: clears the deputy's BandWith account (087). Their open links stop
 * working; the next request sent by message carries a new one.
 */
export async function unlinkDeputy(deputyId: string) {
  const { data, error } = await supabase.rpc('bw_deputy_unlink', { p_deputy_id: deputyId });
  // 'revoked' (182): no account, the links were rotated; 'not_linked': a
  // server before 182, nothing changed.
  return { data: (data as 'unlinked' | 'revoked' | 'not_linked' | null) ?? null, error };
}

/**
 * Admin: "Revoke sent links" for a deputy with no account (182). New reply
 * and calendar links for every request; never unlinks anyone. 'linked':
 * they joined from the app meanwhile, nothing changed (Codex review #285
 * round 5).
 */
export async function revokeDeputyLinks(deputyId: string) {
  const { data, error } = await supabase.rpc('bw_deputy_revoke_links', { p_deputy_id: deputyId });
  return { data: (data as 'revoked' | 'linked' | null) ?? null, error };
}

export type DeputyClaimStatus = 'linked' | 'already' | 'taken' | 'member' | 'not_found';
export interface DeputyClaimResult {
  status: DeputyClaimStatus;
  band_name?: string | null;
  deputy_name?: string | null;
}

/** Links the signed-in account to the deputy of that reply link. */
export async function claimDeputy(token: string) {
  const { data, error } = await supabase.rpc('bw_deputy_claim', { p_token: token });
  return { data: (data as DeputyClaimResult | null) ?? null, error };
}

export type DeputyAnswer = 'available' | 'maybe' | 'unavailable';
export type DeputyChangeKey = 'date' | 'load_in' | 'soundcheck' | 'start' | 'end' | 'venue' | 'city' | 'address';

/** One request as the deputy sees it (bw_deputy_request_view + id and token). */
export interface DeputyGig {
  id: string;
  /** The reply token: answers and shows the fee. Never in a calendar. */
  token: string;
  /** Read-only key of the calendar subscription (182); absent before 182. */
  calendar_token?: string | null;
  /** Read-only key of this gig's calendar file (182); absent before 182. */
  gig_calendar_token?: string | null;
  status: DeputyRequestStatus;
  deputy_name: string;
  role: string | null;
  fee: number | null;
  currency: string | null;
  reply_note: string | null;
  responded_at: string | null;
  band_name: string;
  event_title: string | null;
  event_type: string | null;
  event_date: string | null;
  start_time: string | null;
  end_time: string | null;
  load_in_time: string | null;
  soundcheck_time: string | null;
  venue_name: string | null;
  venue_city: string | null;
  /** Only after a yes. */
  venue_address: string | null;
  event_cancelled: boolean;
  /** 291: a repeating rehearsal (event_date is its next date). */
  repeats?: { freq: 'weekly' | 'monthly'; every: number; until: string | null };
  /** 291: asked again because the date or start changed since their answer (350: a yes too). */
  new_date?: boolean;
  /** 350: the same day, another start. */
  new_time?: boolean;
  changes: DeputyChangeKey[];
  before: Partial<Record<DeputyChangeKey, string | null>>;
  closed: boolean;
  /** 253: another sub took the spot first ("Already covered"). */
  covered?: boolean;
  /** On this device only: an answer given with no signal, not sent yet (walk 2-L1). */
  waiting?: DeputyAnswer;
  /** 253: the gig's setlist, for the booked sub only. */
  setlist?: DeputySetlistSong[];
  /** 191: for a rehearsal, the gig it prepares (bw_deputy_request_rehearsal). */
  for_title?: string | null;
  /** 298, 359: the band's notes and what who plays needs to know, after a yes or "not sure yet". */
  notes?: string | null;
  for_band?: SubForBand | null;
}

export interface DeputySetlistSong {
  title: string;
  artist: string | null;
  key: string | null;
  /** 337: the song's own key, sent only where the setlist keeps another. */
  own_key?: string | null;
  bpm: number | null;
  set: number | null;
  set_name?: string | null;
  spare?: boolean | null;
}

export interface MyDeputyGigs {
  /** The bands that have this account as a deputy. */
  bands: { band_name: string; deputy_name: string }[];
  gigs: DeputyGig[];
}

const EMPTY_DEPUTY_GIGS: MyDeputyGigs = { bands: [], gigs: [] };

/** The caller's deputy gigs across bands (from 30 days ago on). With no signal the ones read last on this device, with `savedAt`. */
export const listMyDeputyGigs = (shown?: () => boolean) => keptRead('sub-gigs', null, readMyDeputyGigs, shown);

async function readMyDeputyGigs() {
  const { data, error } = await supabase.rpc('bw_my_deputy_gigs');
  const d = (data || null) as Partial<MyDeputyGigs> | null;
  return {
    data: d ? { bands: Array.isArray(d.bands) ? d.bands : [], gigs: Array.isArray(d.gigs) ? d.gigs : [] } : EMPTY_DEPUTY_GIGS,
    error,
  };
}

/** The deputy answers in the app (same RPC as the reply page). */
export async function answerDeputyGig(token: string, answer: DeputyAnswer, note?: string | null) {
  const { data, error } = await supabase.rpc('bw_deputy_request_reply', {
    p_token: token,
    p_answer: answer,
    p_note: note?.trim() ? note.trim().slice(0, 500) : null,
  });
  return { data: (data as Omit<DeputyGig, 'id' | 'token'> | null) ?? null, error };
}

export const smsUrl = (phone: string, text: string) =>
  `sms:${phone.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(text)}`;
export const emailUrl = (email: string, subject: string, text: string) =>
  `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;

/**
 * 292 (review of #736, M3): of these withdrawn requests, those whose sub our
 * email goes to. The server never says why it does not (a limit, a changed
 * address, stopped). A failed read counts as "not emailed": the admin then
 * writes to them. `old` (oldOffEmails, read before the withdrawal): "off"
 * emails that are not this one; null, unread: nobody counts as emailed.
 */
export async function emailedRequests(requestIds: string[], old: OldOffEmails = new Map()): Promise<Set<string>> {
  if (!old) return new Set();
  const rows = await latestSubEmails(requestIds, OFF_EMAILS);
  return new Set([...(rows ?? [])].filter(([id, v]) => v.emailed && v.at !== old.get(id)).map(([id]) => id));
}
/** The emails that say a gig is off. */
const OFF_EMAILS = ['withdrawn', 'cancelled'];

/** By request: when we emailed "off" to a sub who has heard "on" from the admin since. Null: unread. */
export type OldOffEmails = ReadonlyMap<string, string> | null;

/**
 * Read before a gig is called off (again) or a request withdrawn: off, back on
 * and off again within 10 minutes sends no second "off". It matters only to a
 * sub whose last change we refused to email (the admin wrote "it's on"); one
 * whose "back on" never left still knows it is off.
 */
export async function oldOffEmails(requestIds: string[]): Promise<OldOffEmails> {
  if (requestIds.length === 0) return new Map();
  const [off, changed] = await Promise.all([latestSubEmails(requestIds, OFF_EMAILS), latestSubEmails(requestIds, ['changed'])]);
  if (!off || !changed) return null;
  return new Map([...off].filter(([id, v]) => v.emailed && changed.get(id)?.emailed === false).map(([id, v]) => [id, v.at]));
}

/** When the server last saved this gig (its clock, not this device's). Null: unread. */
export async function gigSavedAt(eventId: string): Promise<number | null> {
  try {
    const { data, error } = await supabase.from('events').select('updated_at').eq('id', eventId).maybeSingle();
    const at = error ? NaN : Date.parse(String((data as { updated_at?: string } | null)?.updated_at ?? ''));
    return Number.isNaN(at) ? null : at;
  } catch {
    return null;
  }
}

export type SubEmailResults = Map<string, { at: string; emailed: boolean }>;

/** The latest email of these kinds asked for each request, sent or refused. Null: they could not be read. */
export async function latestSubEmails(requestIds: string[], kinds: string[]): Promise<SubEmailResults | null> {
  const latest: SubEmailResults = new Map();
  try {
    // The server answers for 200 requests at a time.
    for (let i = 0; i < requestIds.length; i += 200) {
      const { data, error } = await supabase.rpc('bw_sub_email_results', { p_request_ids: requestIds.slice(i, i + 200) });
      if (error) return null;
      for (const r of (data ?? []) as { request_id: string; kind: string; emailed: boolean; created_at: string }[]) {
        if (!kinds.includes(r.kind)) continue;
        const seen = latest.get(r.request_id);
        if (!seen || r.created_at > seen.at) latest.set(r.request_id, { at: r.created_at, emailed: r.emailed });
      }
    }
    return latest;
  } catch {
    return null;
  }
}
