import { changeCopy } from '@/lib/offline/keptCopy';
import { readable } from '@/lib/fileName';
import { splitPlace } from '@/lib/contractPlace';
import { supabase } from '../supabase';
import { byNextNight, nextNight, NIGHT_COLUMNS, toCome, type NightRow } from '../nextNight';
import { contractStateOf, type GigContractState, type GigDate } from '../contractForm';
import { isGigOver } from '../gigTiming';
import { attachEventPrivate } from './eventPrivate';
import { parseLocalDate, toLocalDateString, todayLocal } from '../dates';
import { t, translate, dateName, intlLocale, loadLocale, LANGUAGES, type Locale } from '@/lib/i18n';
import { dayIn } from '@/lib/dayName';
import { planRefusal, UserError } from '@/lib/userError';
import { RefusedError } from '@/lib/saveAction';
import { serverErrorText } from '@/lib/deletionRefusal';
import { channelLabel, channelNumbers, mixBadge, mixBadgeSide, mixText, type PlotItem, type StageData, type StagePlot } from '../stagePlot';
import { placePlotText, type PlotMarkBox } from '../plotText';
import { contactLine, monitorsLine, powerLine, powerText, riserText, scheduleCells, versionLabel, type ShowTimes } from '../showSchedule';
import { stageSizeIn, type StageUnits } from '../stageUnits';
import { roomOf } from '../stageLayout';
import { glyphOps } from '../pdfGlyph';
import { INSTRUMENT_GLYPHS, instrumentIconKey } from '@/app/components/icons/instrumentGlyphs';
import { detailOf, type MicStand } from '../inputDetails';
import { ACC_EM, ACC_H, ACCIDENTALS, accStroke, type AccidentalChar } from '@/lib/accidentalShapes';
import { APP_URL } from '@/lib/appUrl';

/* ─────────────────────────────────────────────────────────────────────────
 * Contracts & riders (table `contracts`, migration 006).
 * Every write returns the error instead of throwing, and writes that RLS
 * silently filters (0 rows touched) are reported as errors too, so the UI
 * never diverges from the database.
 * ───────────────────────────────────────────────────────────────────────── */

export type ContractStatus = 'draft' | 'sent' | 'viewed' | 'signed' | 'expired';
export type ContractType = 'contract' | 'rider';

export interface Contract {
  id: string;
  band_id: string;
  event_id?: string | null;
  title: string;
  /** 'contract' | 'rider' (older rows may carry other values: treated as contracts). */
  type: string;
  status: ContractStatus;
  event_name?: string | null;
  event_date?: string | null;
  client_name?: string | null;
  client_email?: string | null;
  /** Notes & terms entered on creation. */
  content?: string | null;
  file_url?: string | null;
  sent_at?: string | null;
  /** When BandWith last emailed the client's link (297, written by the server only). */
  emailed_at?: string | null;
  viewed_at?: string | null;
  signed_at?: string | null;
  expires_at?: string | null;
  /** Riders: version shown to the venue (093); a new version clears sent / seen. */
  version?: number | null;
  /** Riders: the venue's read-only web link token (093). */
  view_token?: string | null;
  /** 12-20 review M3 (297): the gig's date the admin chose not to follow ("Keep this date"). */
  gig_date_kept?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at?: string | null;
  /** The hours of the linked gig, on this document's night: read with the list (withGigHours), never columns of it. */
  gig_start?: string | null;
  gig_end?: string | null;
}

export interface NewContractInput {
  bandId: string;
  type: ContractType;
  title: string;
  clientName: string;
  clientEmail?: string;
  eventName?: string;
  eventDate?: string;
  /** "Valid until" (YYYY-MM-DD). */
  expiresOn?: string;
  content?: string;
  /** Band event the document belongs to (optional). */
  eventId?: string | null;
}

export type ContractEdits = Omit<NewContractInput, 'bandId'>;

type Result<T> = { data: T | null; error: Error | null };
/**
 * A conditional write. `over`: the row it was written over, for its Undo (it can be newer than the
 * one on the screen). `already`: nothing was written, the row held it (an own try whose answer was
 * lost, or someone else's): there is nothing of this write to undo.
 */
type WriteResult = Result<Contract> & { over?: Contract; already?: boolean };

const noRowsMessage = () => t("This change wasn't saved: only band admins can manage contracts and riders.");

export const errorMessage = (err: unknown, fallback = t('Something went wrong. Please try again.')): string => {
  if (!err) return fallback;
  if (typeof err === 'string') return err;
  const e = err as { message?: string; details?: string };
  return serverErrorText(err, e.details || fallback);
};

// The translated fallback only: the server's own text (English, sometimes
// technical) goes to the console, never to the screen.
const asError = (err: unknown, fallback?: string) => {
  console.warn('[contracts]', err);
  return planRefusal(err) ?? new UserError(serverErrorText(err, fallback ?? t('Something went wrong. Please try again.')), { cause: err });
};

const blankToNull = (v?: string | null) => {
  const trimmed = (v ?? '').trim();
  return trimmed ? trimmed : null;
};

export const isRider = (c: Pick<Contract, 'type'>) => c.type === 'rider';

export const isValidEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());

const dateOnly = (value?: string | null): string | null => {
  if (!value) return null;
  return value.includes('T') ? value.slice(0, 10) : value;
};

type DocNight = Partial<Pick<Contract, 'type' | 'event_date' | 'band_id' | 'gig_start' | 'gig_end'>>;
/** A day alone ("2027-01-09") is that day at noon. */
const asNow = (at: Date | string): Date => (typeof at === 'string' ? new Date(`${at.slice(0, 10)}T12:00:00`) : at);

/**
 * The gig a document is for is over, by the rule of every gig (isGigOver: its hours, and its band's clock): never
 * while it is still on. Nothing left to send the client, until the document has a date to come.
 */
export const gigPlayed = (c: DocNight, now: Date | string = new Date()): boolean => {
  const date = dateOnly(c.event_date);
  return !!date && isGigOver({ date, start: c.gig_start, end: c.gig_end, band: c.band_id }, asNow(now));
};

/** A rider whose gig has been played: done, sent or not. */
export const riderDone = (c: DocNight, now: Date | string = new Date()): boolean => c.type === 'rider' && gigPlayed(c, now);

/**
 * Status to display. Signed stays signed. A document is shown as expired when
 * its status says so, when its "valid until" date has passed, or when the gig
 * is over (gigPlayed) while it was still unsigned. A rider's gig that was played is
 * no expiry: it did its job (riderDone). Display only: nothing is written.
 */
export const effectiveStatus = (c: Pick<Contract, 'status' | 'expires_at' | 'event_date'> & DocNight, now: Date | string = new Date()): ContractStatus => {
  if (c.status === 'signed' || c.status === 'expired') return c.status;
  if (riderDone(c, now)) return c.status;
  const expires = dateOnly(c.expires_at);
  if (expires && expires < toLocalDateString(asNow(now))) return 'expired';
  return gigPlayed(c, now) ? 'expired' : c.status;
};

/** The one rule for what waits for a signature (the Band page, Home, Contracts & docs): it went out and is still open. A rider asks for none. */
export const waitsForSignature = (c: Pick<Contract, 'type' | 'status' | 'expires_at' | 'event_date'> & DocNight, now: Date | string = new Date()): boolean =>
  !isRider(c) && ['sent', 'viewed'].includes(effectiveStatus(c, now));

// ------------------------------------------------------------------ CRUD --

export async function listContracts(bandId: string): Promise<Result<Contract[]>> {
  const { data, error } = await supabase
    .from('contracts')
    .select('*')
    .eq('band_id', bandId)
    .order('created_at', { ascending: false });
  if (error) return { data: null, error: asError(error, t('Could not load documents.')) };
  return { data: (data || []) as Contract[], error: null };
}

/** Written from anywhere, the gig's page too: the documents kept on this device have it as it is stored now. */
const keepWritten = (row: Contract): void =>
  void changeCopy<Contract[]>('contracts', row.band_id, (list) => (list.some((c) => c.id === row.id) ? list.map((c) => (c.id === row.id ? row : c)) : [row, ...list]));

/**
 * `id`: made on the device for this new document. A second try after a lost answer finds the first one instead of
 * making another: the same words, and it is that document; other words, and they are saved on it while nobody has
 * touched it since. Edited, sent or signed meanwhile, it is left alone and these words get a document of their own.
 */
export async function createContract(input: NewContractInput & { id?: string }): Promise<Result<Contract>> {
  const title = input.title.trim();
  const clientName = input.clientName.trim();
  if (!title || !clientName) return { data: null, error: new Error(t('Add a title and a client.')) };
  const email = blankToNull(input.clientEmail);
  if (email && !isValidEmail(email)) return { data: null, error: new Error(t('Enter a valid client email.')) };

  const { data, error } = await supabase
    .from('contracts')
    .insert({
      ...(input.id ? { id: input.id } : {}),
      band_id: input.bandId,
      type: input.type,
      status: 'draft',
      title,
      client_name: clientName,
      client_email: email,
      event_name: blankToNull(input.eventName),
      event_date: blankToNull(input.eventDate),
      expires_at: blankToNull(input.expiresOn),
      content: blankToNull(input.content),
      event_id: input.eventId || null,
    })
    .select()
    .single();
  if (error && input.id && (error as { code?: string }).code === '23505') {
    const first = await fetchContract(input.id);
    if (!first.data) return first;
    const { id: _id, bandId: _band, ...fields } = input;
    const same = sameDocument(first.data, { ...first.data, type: input.type, title, client_name: clientName, client_email: email, event_name: input.eventName, event_date: input.eventDate, expires_at: input.expiresOn, content: input.content, event_id: input.eventId || null } as Contract);
    if (same) return first;
    const untouched = first.data.status === 'draft' && !first.data.sent_at && !!first.data.created_at && first.data.updated_at === first.data.created_at;
    return untouched ? saveContractEdits(input.id, fields, first.data) : createContract({ ...input, id: undefined });
  }
  if (error) return { data: null, error: asError(error, t('Could not create the document.')) };
  if (!data) return { data: null, error: new RefusedError(noRowsMessage()) };
  keepWritten(data as Contract);
  return { data: data as Contract, error: null };
}

/** Updates one row and returns it; 0 rows (RLS) is an error. */
/**
 * Admins (contracts are admin-only): the gig's contract for Show readiness.
 * Null when there is none; signed when any contract linked to it is, else where the newest stands.
 */
export async function eventContractState(eventId: string): Promise<Result<{ signed: boolean; state: GigContractState } | null>> {
  const { data, error } = await supabase.from('contracts').select('id, band_id, event_id, type, status, created_at, expires_at, event_date').eq('event_id', eventId);
  if (error) return { data: null, error: asError(error, t('Could not load documents.')) };
  const state = contractStateOf((data || []) as Contract[]);
  return { data: state && { signed: state === 'signed', state }, error: null };
}

/**
 * The document changed on the server since it was loaded (another admin, another device), so
 * nothing was written (audit of #754, M4). `fresh`: the row as it is now.
 */
export class ContractChangedError extends UserError {
  constructor(readonly fresh: Contract, message?: string) {
    super(
      message ??
        (fresh.status === 'signed'
          ? t('This contract was signed meanwhile, so nothing was changed.')
          : t('This document changed meanwhile, so nothing was changed. It now shows as it is: check it and try again.')),
    );
  }
}

const sameValue = (k: string, a: unknown, b: unknown) => {
  const key = (v: unknown) => (v ?? '').toString().trim().slice(0, k === 'event_date' || k === 'expires_at' ? 10 : undefined);
  return key(a) === key(b);
};
/** What a document says and what it is linked to: what a write from an older copy would undo. */
const DOCUMENT_KEYS = ['type', 'title', 'client_name', 'client_email', 'event_name', 'event_date', 'expires_at', 'content', 'event_id', 'version', 'gig_date_kept', 'file_url'] as const;
/** What sending it changes: it doesn't stop a write, but it stops an Undo. */
const SENDING_KEYS = ['status', 'sent_at', 'emailed_at'] as const;
export const sameDocument = (a: Contract, b: Contract, strict = false) =>
  DOCUMENT_KEYS.every((k) => sameValue(k, a[k], b[k])) &&
  (a.status === 'signed') === (b.status === 'signed') &&
  (!strict || SENDING_KEYS.every((k) => sameValue(k, a[k], b[k])));
/** The row already holds what the patch writes (a first try whose answer was lost); its timestamps may differ. */
const alreadyWritten = (row: Contract, patch: Partial<Contract>) =>
  (Object.keys(patch) as Array<keyof Contract>).every((k) => k === 'sent_at' || k === 'signed_at' || k === 'viewed_at' || sameValue(k, row[k], patch[k]));

/**
 * Writes `patch` on the document. With `loaded` (the row the change was made from) it is written
 * only over that version: a document that says something else by now, or was signed or unsigned, is
 * left as it is and comes back in a ContractChangedError. The client opening it, or an email sent
 * meanwhile, doesn't stop the write, unless `strict` (an Undo).
 */
export async function updateContract(
  id: string,
  patch: Partial<Contract>,
  loaded?: Contract | null,
  { strict = false }: { strict?: boolean } = {},
): Promise<WriteResult> {
  let from = loaded;
  for (let tries = 0; from?.updated_at && tries < 3; tries++) {
    const { data, error } = await supabase.from('contracts').update(patch).eq('id', id).eq('updated_at', from.updated_at).select();
    if (error) return { data: null, error: asError(error, t('Could not update the document.')) };
    const written = Array.isArray(data) ? data[0] : data;
    if (written) {
      keepWritten(written as Contract);
      return { data: written as Contract, error: null, over: from };
    }
    const { data: now, error: nowError } = await supabase.from('contracts').select('*').eq('id', id).maybeSingle();
    if (nowError) return { data: null, error: asError(nowError, t('Could not update the document.')) };
    const fresh = now as Contract | null;
    // Gone, or readable but not writable: the refusal below says it.
    if (!fresh || fresh.updated_at === from.updated_at) return { data: null, error: new RefusedError(noRowsMessage()) };
    if (alreadyWritten(fresh, patch)) return { data: fresh, error: null, already: true };
    if (!sameDocument(from, fresh, strict) || tries === 2) return { data: null, error: new ContractChangedError(fresh) };
    from = fresh;
  }
  const { data, error } = await supabase.from('contracts').update(patch).eq('id', id).select();
  if (error) return { data: null, error: asError(error, t('Could not update the document.')) };
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return { data: null, error: new RefusedError(noRowsMessage()) };
  keepWritten(row as Contract);
  return { data: row as Contract, error: null };
}

/** One contract as the server has it now (after send-email changed it), or null. */
export async function fetchContract(id: string): Promise<Result<Contract>> {
  const { data, error } = await supabase.from('contracts').select('*').eq('id', id).maybeSingle();
  if (error) return { data: null, error: asError(error, t('Could not load documents.')) };
  if (!data) return { data: null, error: new RefusedError(noRowsMessage()) };
  return { data: data as Contract, error: null };
}

/**
 * Saves the edit form; same checks as on creation. 12-20 #168: a contract
 * the client already has (sent or seen) and whose printed text changes goes
 * back to Draft, keeping its first send date: the app then says "Changed
 * after sending" and offers to send it again (`prev`: the row as loaded,
 * the only version the edit is written over).
 */
export async function saveContractEdits(id: string, input: ContractEdits, prev?: Contract | null, tries = 0): Promise<Result<Contract>> {
  const title = input.title.trim();
  const clientName = input.clientName.trim();
  if (!title || !clientName) return { data: null, error: new Error(t('Add a title and a client.')) };
  const email = blankToNull(input.clientEmail);
  if (email && !isValidEmail(email)) return { data: null, error: new Error(t('Enter a valid client email.')) };
  const patch = {
    type: input.type,
    title,
    client_name: clientName,
    client_email: email,
    event_name: blankToNull(input.eventName),
    event_date: blankToNull(input.eventDate),
    expires_at: blankToNull(input.expiresOn),
    content: blankToNull(input.content),
    event_id: input.eventId || null,
  };
  const outdated =
    !!prev && prev.type !== 'rider' && input.type !== 'rider' && (prev.status === 'sent' || prev.status === 'viewed') &&
    (['type', 'title', 'client_name', 'client_email', 'event_name', 'event_date', 'expires_at', 'content'] as const).some(
      (k) => (prev[k] ?? '').toString().trim().slice(0, k === 'event_date' || k === 'expires_at' ? 10 : undefined) !== (patch[k] ?? '').toString().trim().slice(0, k === 'event_date' || k === 'expires_at' ? 10 : undefined),
    );
  // Review 2 M2: "Keep this date" was for one gig date of one gig; the document's own date or gig changing ends it.
  const dateKey = (v: string | null | undefined) => (v ?? '').toString().trim().slice(0, 10);
  const gigChanged = !!prev && (dateKey(prev.event_date) !== dateKey(patch.event_date) || (prev.event_id ?? null) !== (patch.event_id ?? null));
  const next = gigChanged && prev?.gig_date_kept ? { ...patch, gig_date_kept: null } : patch;
  const res = await updateContract(id, outdated ? { ...next, status: 'draft' } : next, prev, { strict: true });
  // Only sent, emailed or opened by the client meanwhile: the same edit, judged on the document as it is now.
  if (prev && res.error instanceof ContractChangedError && tries < 2 && sameDocument(prev, res.error.fresh)) {
    return saveContractEdits(id, input, res.error.fresh, tries + 1);
  }
  return res;
}

/**
 * 12-20 #170: the dates of the gigs these documents are linked to (id →
 * date), to tell when a gig moved. Empty on any failure: no warning then.
 */
export async function linkedGigDates(eventIds: string[]): Promise<Record<string, GigDate>> {
  const ids = [...new Set(eventIds.filter(Boolean))];
  if (!ids.length) return {};
  try {
    const { data, error } = await supabase.from('events').select(`id, ${NIGHT_COLUMNS}`).in('id', ids);
    if (error || !data) return {};
    return Object.fromEntries((data as (NightRow & { id: string })[]).map((e) => [e.id, e]));
  } catch {
    return {};
  }
}

/** Upcoming band events a document can be linked to (gigs, no rehearsals, none cancelled). */
/** Dec 22: the gig a contract is for, as it is now (admins only: its client is private). Null: not read, or gone. */
export async function linkedGig(eventId: string): Promise<Omit<LinkableEvent, 'id'> | null> {
  try {
    const { data, error } = await supabase.from('events').select(`id, title, venue_name, ${NIGHT_COLUMNS}`).eq('id', eventId).maybeSingle();
    if (error || !data) return null;
    const [row] = (await attachEventPrivate([data as any])) as any[];
    return { title: row.title || t('Untitled event'), event_date: nextNight(row) || (row.event_date ?? null), ...(row.is_recurring ? { series: nightsOf(row) } : {}), client_name: row.client_name ?? null, client_company: row.client_company ?? null, client_email: row.client_email ?? null, venue_name: row.venue_name ?? null };
  } catch {
    return null;
  }
}

export interface LinkableEvent {
  id: string;
  title: string;
  event_date: string | null;
  client_name: string | null;
  client_company?: string | null;
  client_email: string | null;
  venue_name: string | null;
  /** It repeats: which nights it is on. */
  series?: NightRow;
}
const nightsOf = (e: NightRow): NightRow => ({ event_date: e.event_date, is_recurring: true, recurrence_rule: e.recurrence_rule });

/**
 * Throws when the gigs could not be read (Dec 20 feedback 172): an empty
 * list means there are none, not that they failed to load.
 */
export async function listLinkableEvents(bandId: string): Promise<LinkableEvent[]> {
  const { data, error } = await supabase
    .from('events')
    .select(`id, title, venue_name, event_type, status, ${NIGHT_COLUMNS}`)
    .eq('band_id', bandId)
    .or(toCome())
    .order('event_date', { ascending: true })
    .limit(500);
  if (error) throw error;
  if (!data) return [];
  // Client details from bw_event_private (078); contracts are admin-only.
  const withClient = (await attachEventPrivate(byNextNight((data as any[]).filter((e) => e.event_type !== 'rehearsal' && e.status !== 'cancelled')).slice(0, 300) as any[])) as any[];
  return withClient
    .map((e) => ({
      id: e.id,
      title: e.title || t('Untitled event'),
      event_date: e.night || null,
      ...(e.is_recurring ? { series: nightsOf(e) } : {}),
      client_name: e.client_name ?? null,
      client_company: e.client_company ?? null,
      client_email: e.client_email ?? null,
      venue_name: e.venue_name ?? null,
    }));
}

/** Starting text for "Notes & terms"; the band edits it to fit the gig. */
const STANDARD_TERM_LINES: Record<ContractType, string[]> = {
  contract: [
    'Performance: the band performs live at the event on the date and times agreed.',
    'Fee & payment: a deposit confirms the booking; the balance is due on the event date. The deposit is non-refundable if the client cancels.',
    'Cancellation: if the client cancels less than 30 days before the event, the full fee is due.',
    'Venue: the client provides safe access for load-in, a stage area, power near the stage and a secure place for equipment.',
    'Hospitality: meals and soft drinks for the band and crew, plus parking for the band vehicles.',
    'Breaks & overtime: sets include short breaks; extra time on the day is charged at the agreed rate.',
    'Recordings: no professional audio or video recording without the band’s written consent.',
    'Force majeure: neither party is liable for cancellations caused by events beyond their control.',
  ],
  rider: [
    'Stage: minimum 6 × 4 m, level and covered if outdoors.',
    'Power: two separate 16 A outlets on the stage, on a circuit not shared with catering or lighting.',
    'Sound: PA suited to the room with monitor mixes for each musician, or time to set up the band’s own system.',
    'Times: access for load-in and setup 2 hours before the start; soundcheck before guests arrive.',
    'Backstage: a private, lockable room with mirror, seating and water.',
    'Hospitality: meals and soft drinks for the band and crew.',
    'Parking: spaces for the band vehicles close to the loading point.',
  ],
};

/**
 * A US band's rider (stage units, src/lib/stageUnits.ts): feet and 20 A ·
 * 120 V circuits instead of meters and 16 A outlets. Same lines otherwise.
 */
const IMPERIAL_RIDER_LINES: Record<string, string> = {
  'Stage: minimum 6 × 4 m, level and covered if outdoors.': 'Stage: minimum 20 × 12 ft, level and covered if outdoors.',
  'Power: two separate 16 A outlets on the stage, on a circuit not shared with catering or lighting.':
    'Power: two separate 20 A circuits (120 V) on the stage, not shared with catering or lighting.',
};

const termLines = (type: ContractType, units: StageUnits): string[] =>
  type === 'rider' && units === 'imperial'
    ? STANDARD_TERM_LINES.rider.map((line) => IMPERIAL_RIDER_LINES[line] ?? line)
    : STANDARD_TERM_LINES[type];

/** Standard terms / rider in a given language (the form inserts them in the app language) and stage units. */
export const standardTerms = (type: ContractType, lang: Locale = 'en', units: StageUnits = 'metric'): string =>
  termLines(type, units).map((line) => translate(lang, line)).join('\n\n');

/**
 * The contract's "Notes & terms" in the document's language (08 #12). The
 * form inserts the standard terms in the app's language; sent in another
 * language, the PDF printed them verbatim under translated headings. Text
 * that is exactly the standard terms (in any language) is written in `lang`;
 * anything the band edited stays as typed.
 */
export const contentInLanguage = (content: string | null | undefined, type: ContractType, lang: Locale, eventDate?: string | null): string => {
  const text = (content ?? '').trim();
  if (!text) return text;
  const norm = (v: string) => v.replace(/\r\n/g, '\n').trim();
  for (const units of ['metric', 'imperial'] as const) {
    if (LANGUAGES.some((l) => norm(standardTerms(type, l.id, units)) === norm(text))) return standardTerms(type, lang, units);
  }
  // The standard terms under the app's own "When and where" line: both in the client's language.
  const placed = splitPlace(text);
  if (placed?.rest) {
    const rest = contentInLanguage(placed.rest, type, lang);
    if (rest !== placed.rest || norm(rest) === norm(standardTerms(type, lang)) || norm(rest) === norm(standardTerms(type, lang, 'imperial'))) {
      const [first, ...others] = placed.details.split(' · ');
      const plain = (v: string) => v.replace(/[\u00a0\u202f]/g, ' ');
      const isDate = !!eventDate && LANGUAGES.some((l) => plain(formatContractDate(eventDate, intlLocale(l.id))) === first);
      const details = [isDate ? formatContractDate(eventDate, intlLocale(lang)) : first, ...others].join(' · ');
      return `${translate(lang, 'When and where: {details}.', { details })}\n\n${rest}`;
    }
  }
  return text;
};

export const STANDARD_TERMS: Record<ContractType, string> = {
  contract: standardTerms('contract'),
  rider: standardTerms('rider'),
};

/**
 * Payments review 12-13 (F11): may this contract go to the client now? The
 * server refuses (BW_PLAN_LIMIT, the plan sheet opens by itself) when its
 * first send would be over the month's client-event allowance; nothing is
 * recorded here. A server without the check yet (before migration 242)
 * answers "go": the guard at markContractSent still holds.
 */
export async function checkContractSend(id: string): Promise<{ error: unknown | null }> {
  const { error } = await supabase.rpc('bw_contract_send_check', { p_contract_id: id });
  if (!error) return { error: null };
  const code = (error as { code?: string }).code;
  if (code === 'PGRST202' || code === '42883') return { error: null };
  return { error };
}

/**
 * The send is recorded, never on a contract signed meanwhile: Signed doesn't go back to Sent (audit of #754, M4).
 * `shown`: the version that goes out (a PDF of it, or its text on the screen). Changed since, the newer one isn't
 * marked as sent: it comes back in a ContractChangedError (audit of #764, C1).
 */
export async function markContractSent(id: string, clientEmail?: string | null, now = new Date(), shown?: Contract | null): Promise<Result<Contract>> {
  if (shown?.updated_at) {
    // Signed on the screen too: Signed never goes back to Sent, whichever tap this is.
    if (shown.status === 'signed') return { data: null, error: new ContractChangedError(shown, t('This contract is signed, so it isn’t marked as sent.')) };
    const patch: Partial<Contract> = { status: 'sent', sent_at: now.toISOString(), ...(clientEmail ? { client_email: clientEmail.trim() } : {}) };
    const res = await updateContract(id, patch, shown);
    // Sent already, but by someone else and in another version.
    if (res.already && res.data && !sameDocument({ ...shown, ...patch }, res.data)) return { data: null, error: new ContractChangedError(res.data) };
    return { data: res.data, error: res.error };
  }
  const { data, error } = await supabase
    .from('contracts')
    .update({
      status: 'sent',
      sent_at: now.toISOString(),
      ...(clientEmail ? { client_email: clientEmail.trim() } : {}),
    })
    .eq('id', id)
    .neq('status', 'signed')
    .select();
  if (error) return { data: null, error: asError(error, t('Could not update the document.')) };
  const row = Array.isArray(data) ? data[0] : data;
  if (row) return { data: row as Contract, error: null };
  const now_ = await fetchContract(id);
  if (now_.data?.status === 'signed') {
    return { data: null, error: new ContractChangedError(now_.data, t('This contract is signed, so it isn’t marked as sent.')) };
  }
  return { data: null, error: now_.error ?? new RefusedError(noRowsMessage()) };
}

/**
 * The rider's link or PDF went out. Only a draft becomes Sent: a venue that opened it, or answered from the link,
 * before this is written (or since this screen read it) has made it Viewed, and it stays so; what is missing then is
 * only the day it was sent. It comes back as it is now.
 */
export async function markRiderSent(id: string, now = new Date()): Promise<Result<Contract>> {
  const sent_at = now.toISOString();
  const draft = await supabase.from('contracts').update({ status: 'sent', sent_at }).eq('id', id).eq('status', 'draft').select();
  if (draft.error) return { data: null, error: asError(draft.error, t('Could not update the document.')) };
  let row = (Array.isArray(draft.data) ? draft.data[0] : draft.data) as Contract | undefined;
  if (!row) {
    const opened = await supabase.from('contracts').update({ sent_at }).eq('id', id).neq('status', 'draft').is('sent_at', null).select();
    if (opened.error) return { data: null, error: asError(opened.error, t('Could not update the document.')) };
    row = (Array.isArray(opened.data) ? opened.data[0] : opened.data) as Contract | undefined;
  }
  if (row) {
    keepWritten(row);
    return { data: row, error: null };
  }
  const fresh = await fetchContract(id);
  // Still a draft and not written: not this account's to change.
  if (fresh.data?.status === 'draft') return { data: null, error: new RefusedError(noRowsMessage()) };
  if (fresh.data) keepWritten(fresh.data);
  return fresh;
}

export const markContractSigned = (id: string, now = new Date(), loaded?: Contract | null) =>
  updateContract(id, { status: 'signed', signed_at: now.toISOString() }, loaded);

/* ── The client's link (12-20 review M1, case #167; migration 297) ─────── */

/** The client's web page of a contract (/contract.html): its token, and the language unless English. */
export const contractPageUrl = (token: string, lang?: string | null) =>
  `${APP_URL}/contract.html?t=${token}${lang && lang !== 'en' ? `&l=${lang}` : ''}`;

/**
 * The contract's client link (admins only, server side): made the first
 * time, then the same, so a link already sent keeps working; another one once
 * the last was emailed to an address the contract no longer has. Riders keep
 * their own (riderShareLink).
 */
export async function contractShareLink(id: string, lang?: Locale | null): Promise<{ data: string | null; error: Error | null }> {
  const { data, error } = await supabase.rpc('bw_contract_share_link', { p_contract_id: id });
  if (error) return { data: null, error: asError(error, t('Could not create the link.')) };
  const token = typeof data === 'string' && /^[0-9a-f]{64}$/.test(data) ? data : null;
  if (!token) return { data: null, error: new Error(t('Could not create the link.')) };
  return { data: contractPageUrl(token, lang), error: null };
}

/**
 * BandWith emails the client a link to the contract's page (send-email,
 * type `contract`): to the contract's client email, in `lang`. No
 * attachment: the page offers the PDF. The server decides (migration 297):
 * `code`: 'too_soon' (one a minute, `retryAfter` seconds), 'daily_limit'
 * (30 a band a day), 'contract_signed', 'plan_limit', 'no_client_email',
 * 'rider', 'email_not_configured', 'email_refused'. `marked`: the server
 * marked a Draft contract Sent after the email (false: it went out but the
 * contract is still Draft: the app offers "Mark as sent"; with `code: 'plan_limit'` the plan's
 * client allowance ran out meanwhile and the app shows the plan prompt).
 * `httpStatus`: the server's answer when it wasn't a success; absent when no answer came, so the email may have gone out.
 */
export async function sendContractEmail(
  id: string,
  lang: Locale,
): Promise<{ ok: boolean; marked?: boolean; code?: string; retryAfter?: number; httpStatus?: number; error?: Error }> {
  const { data, error } = await supabase.functions.invoke('send-email', { body: { type: 'contract', data: { contractId: id, lang } } });
  if (error) {
    let code: string | undefined;
    let retryAfter: number | undefined;
    let httpStatus: number | undefined;
    try {
      const ctx = (error as { context?: Response }).context;
      if (typeof ctx?.status === 'number') httpStatus = ctx.status;
      const body = ctx && typeof ctx.json === 'function' ? await ctx.clone().json() : null;
      code = typeof body?.code === 'string' ? body.code : undefined;
      const wait = Number(body?.retry_after);
      if (Number.isFinite(wait) && wait > 0) retryAfter = Math.ceil(wait);
    } catch {
      /* no body */
    }
    return { ok: false, code, error: error instanceof Error ? error : new Error(String(error)), ...(retryAfter ? { retryAfter } : {}), ...(httpStatus ? { httpStatus } : {}) };
  }
  const body = data as { success?: boolean; marked?: boolean; code?: string } | null;
  if (body?.success === false) return { ok: false, code: typeof body.code === 'string' ? body.code : undefined };
  // marked false with code 'plan_limit': it went out, but the plan's client allowance ran out meanwhile (parallel first sends).
  return { ok: true, marked: body?.marked !== false, ...(body?.marked === false && body.code === 'plan_limit' ? { code: 'plan_limit' } : {}) };
}

/** The message that goes with the link (WhatsApp, Copy link), in the client's language. */
export const buildLinkMessage = (c: Contract, bandName: string | null | undefined, lang: Locale, url: string) => {
  const tr = (source: string, vars?: Record<string, string | number>) => translate(lang, source, vars);
  const date = c.event_date ? formatContractDate(c.event_date, intlLocale(lang)) : '';
  const vars = { title: c.title, event: c.event_name || '', date };
  // Whole sentences per case: word order and articles differ between languages.
  const here = date
    ? c.event_name
      ? tr('Here is the contract "{title}" for {event} on {date}.', vars)
      : tr('Here is the contract "{title}" for the event on {date}.', vars)
    : c.event_name
      ? tr('Here is the contract "{title}" for {event}.', vars)
      : tr('Here is the contract "{title}".', vars);
  const lines = [
    c.client_name ? tr('Hi {name},', { name: c.client_name }) : tr('Hi,'),
    '',
    here,
    tr('Read it and download the PDF here: {url}', { url }),
    tr('Please review it and send it back signed.'),
    '',
    tr('Best regards,'),
    bandName || '',
  ];
  return { subject: `${c.title}${bandName ? ` — ${bandName}` : ''}`, body: lines.join('\n').trimEnd() };
};

/**
 * Deletes the document. Review B1: its signed copy (`signedCopy`, the row's
 * file_url) goes with it; a removal that fails leaves a file only the band's
 * admins can read, listed nowhere.
 */
export async function deleteContract(id: string, signedCopy?: { band_id: string; file_url?: string | null; status?: string } | null): Promise<{ error: Error | null }> {
  let query = supabase.from('contracts').delete().eq('id', id);
  // Signed meanwhile (the screen still says Draft or Sent): not deleted unseen, with its signed copy.
  const unsigned = !!signedCopy?.status && signedCopy.status !== 'signed';
  if (unsigned) query = query.neq('status', 'signed');
  const { data, error } = await query.select('id');
  if (error) return { error: asError(error, t('Could not delete the document.')) };
  if (!data || (Array.isArray(data) && data.length === 0)) {
    const fresh = unsigned ? (await fetchContract(id)).data : null;
    return { error: fresh?.status === 'signed' ? new ContractChangedError(fresh) : new RefusedError(noRowsMessage()) };
  }
  if (signedCopy) {
    await removeSignedCopy({ id, band_id: signedCopy.band_id }, signedCopy.file_url);
    await removeEarlierSignedCopies({ id, band_id: signedCopy.band_id });
  }
  return { error: null };
}

// ───────────────────────── 12-20 #166 the signed copy ─────────────────────────
//
// Review B1: the copy the client signed is the contract's, not the band's.
// It goes in the band's private bucket under signed-contracts/ with NO
// band_files row: Band files never lists it, and storage (264,
// bw_band_files_member_select) lets a member read an object of the bucket
// only while its band_files row exists, so only the band's admins can open
// it, as they alone see contracts (075).

const SIGNED_BUCKET = 'band-files';
const SIGNED_REF = `sb://${SIGNED_BUCKET}/`;
const SIGNED_TYPES: Record<string, string> = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', heic: 'image/heic', webp: 'image/webp',
};
export const SIGNED_COPY_MAX_BYTES = 25 * 1024 * 1024;

/** The type the bucket takes for a signed copy (a PDF or a picture), or null. */
export const signedCopyType = (file: Pick<File, 'name' | 'type'>): string | null => {
  const ext = file.name.toLowerCase().split('.').pop() ?? '';
  return SIGNED_TYPES[ext] ?? (Object.values(SIGNED_TYPES).includes(file.type) ? file.type : null);
};

const fileSafeName = (name: string) =>
  readable(name).replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').slice(-80) || 'file';

/** Where a contract's signed copy is kept: `<band>/signed-contracts/<contract>-…`. */
export const signedCopyFolder = (c: Pick<Contract, 'id' | 'band_id'>) => `${c.band_id}/signed-contracts/${c.id}-`;

/** The stored path of this contract's signed copy, or null for any other ref (never someone else's file). */
const signedCopyPath = (c: Pick<Contract, 'id' | 'band_id'>, ref?: string | null): string | null => {
  if (!ref || !ref.startsWith(SIGNED_REF)) return null;
  const path = ref.slice(SIGNED_REF.length);
  return path.startsWith(signedCopyFolder(c)) && !path.includes('..') ? path : null;
};

/** The stored signed copy removed (true), or nothing to remove. */
export async function removeSignedCopy(c: Pick<Contract, 'id' | 'band_id'>, ref?: string | null): Promise<boolean> {
  const path = signedCopyPath(c, ref);
  if (!path) return true;
  try {
    const { error } = await supabase.storage.from(SIGNED_BUCKET).remove([path]);
    if (error) console.warn('[contracts] signed copy not removed:', error.message);
    return !error;
  } catch (err) {
    console.warn('[contracts] signed copy not removed:', err);
    return false;
  }
}

/** Every signed copy still stored for a deleted contract (the ones a Replace left under their own paths). Best effort. */
async function removeEarlierSignedCopies(c: Pick<Contract, 'id' | 'band_id'>): Promise<void> {
  try {
    const folder = `${c.band_id}/signed-contracts`;
    const bucket = supabase.storage.from(SIGNED_BUCKET);
    if (typeof bucket.list !== 'function') return;
    const { data, error } = await bucket.list(folder, { search: c.id, limit: 100 });
    if (error || !data) return;
    const paths = data.filter((f) => f.name.startsWith(`${c.id}-`)).map((f) => `${folder}/${f.name}`);
    if (paths.length) await bucket.remove(paths);
  } catch (err) {
    console.warn('[contracts] earlier signed copies not removed:', err);
  }
}

/**
 * Keeps `file` as the contract's signed copy (named `name`); a copy it
 * replaces stays in storage under its own path (review 2 L4). Never a
 * band_files row (review B1).
 */
export async function saveSignedCopy(c: Contract, file: File, name: string): Promise<Result<Contract>> {
  const mime = signedCopyType({ name, type: file.type });
  if (!mime) return { data: null, error: new Error('type') };
  const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 8) : `${Date.now()}`;
  const path = `${signedCopyFolder(c)}${id}-${fileSafeName(name)}`;
  const up = await supabase.storage.from(SIGNED_BUCKET).upload(path, file, { contentType: mime, upsert: false });
  if (up.error) return { data: null, error: asError(up.error, t('Could not update the document.')) };
  const saved = await updateContract(c.id, { file_url: `${SIGNED_REF}${path}` });
  if (saved.error || !saved.data) {
    await removeSignedCopy(c, `${SIGNED_REF}${path}`);
    return saved;
  }
  // Review 2 L4: the copy it replaces stays, under its own path: Undo (of Mark as signed, or of a date update) puts
  // the earlier file_url back, and that file must still be there. Deleting the contract removes them all.
  return saved;
}

/** Band name for the PDF header (optional: returns null on any failure). */
export async function fetchBandName(bandId: string): Promise<string | null> {
  try {
    const { data } = await supabase.from('bands').select('name').eq('id', bandId).maybeSingle();
    return (data as { name?: string } | null)?.name ?? null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------ formatting --

export const STATUS_LABEL: Record<ContractStatus, string> = {
  draft: 'Draft',
  sent: 'Sent',
  viewed: 'Viewed',
  signed: 'Signed',
  expired: 'Expired',
};

/** `tag` defaults to (American) English for the generated documents/emails; screens pass `intlLocale()`. */
export const formatContractDate = (value?: string | null, tag: string = 'en-US'): string => {
  if (!value) return '';
  const d = parseLocalDate(dateOnly(value) || value);
  if (isNaN(d.getTime())) return value;
  return dayIn(tag, d, { day: 'numeric', month: 'short', year: 'numeric' });
};

export const contractFileName = (c: Pick<Contract, 'title' | 'type'>) => {
  const base = readable(c.title).trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '_').slice(0, 80);
  return `${base || (isRider(c) ? 'Rider' : 'Contract')}.pdf`;
};

/** Subject + body for the client email / share sheet, in the client's language (`lang`). */
export const buildSendMessage = (c: Contract, bandName?: string | null, lang: Locale = 'en') => {
  const tr = (source: string, vars?: Record<string, string | number>) => translate(lang, source, vars);
  const rider = isRider(c);
  const subject = `${c.title}${bandName ? ` — ${bandName}` : ''}`;
  const date = c.event_date ? formatContractDate(c.event_date, intlLocale(lang)) : '';
  const vars = { title: c.title, event: c.event_name || '', date };
  // Whole sentences per case: word order and articles differ between languages.
  const attached = date
    ? c.event_name
      ? tr(rider ? 'Please find attached the technical rider "{title}" for {event} on {date}.' : 'Please find attached the contract "{title}" for {event} on {date}.', vars)
      : tr(rider ? 'Please find attached the technical rider "{title}" for the event on {date}.' : 'Please find attached the contract "{title}" for the event on {date}.', vars)
    : c.event_name
      ? tr(rider ? 'Please find attached the technical rider "{title}" for {event}.' : 'Please find attached the contract "{title}" for {event}.', vars)
      : tr(rider ? 'Please find attached the technical rider "{title}".' : 'Please find attached the contract "{title}".', vars);
  const lines = [
    c.client_name ? tr('Hi {name},', { name: c.client_name }) : tr('Hi,'),
    '',
    attached,
    rider ? tr('Let us know if anything needs adjusting.') : tr('Please review it and send it back signed.'),
    '',
    tr('Best regards,'),
    bandName || '',
  ];
  return { subject, body: lines.join('\n').trimEnd() };
};

export const mailtoUrl = (to: string, subject: string, body: string) =>
  `mailto:${encodeURIComponent(to.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

// ------------------------------------------------------------------- PDF --
// Text-based PDF 1.4 with the standard Helvetica fonts: no dependencies, no
// canvas, selectable text and a few KB in size.

// Paper (D1, like the stage units): US Letter for US bands, A4 elsewhere.
// Letter is 50 pt shorter than A4: its margins are half an inch, so the tech
// pack still fits on one page.
const PAPER = { a4: { w: 595.28, h: 841.89, margin: 56 }, letter: { w: 612, h: 792, margin: 36 } } as const;

// Helvetica / Helvetica-Bold advance widths for WinAnsi codes 32..255 (AFM, 1/1000 em).
// Above ASCII each character has its own width (· 278, — 1000…); codes WinAnsi
// leaves unused draw as a bullet (350). Simulator gate 12-18 #2: the € is 750
// (800 bold), not the AFM's 556. The classic Helvetica has no €, and Apple's PDF viewers
// (Preview, iOS) draw a wider one from another font: at 556 it ran into the
// next digit. Other viewers show a hairline more space after it.
const HELV = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, 350,
  750, 350, 222, 556, 333, 1000, 556, 556, 333, 1000, 667, 333, 1000, 350, 611, 350,
  350, 222, 222, 333, 333, 350, 556, 1000, 333, 1000, 500, 333, 944, 350, 500, 667,
  278, 333, 556, 556, 556, 556, 260, 556, 333, 737, 370, 556, 584, 333, 737, 333,
  400, 584, 333, 333, 333, 556, 537, 278, 333, 333, 365, 556, 834, 834, 834, 611,
  667, 667, 667, 667, 667, 667, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278,
  722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611,
  556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278, 278, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500,
];
const HELV_BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
  975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
  333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
  611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584, 350,
  800, 350, 278, 556, 500, 1000, 556, 556, 333, 1000, 667, 333, 1000, 350, 611, 350,
  350, 278, 278, 500, 500, 350, 556, 1000, 333, 1000, 556, 333, 944, 350, 500, 667,
  278, 333, 556, 556, 556, 556, 280, 556, 333, 737, 370, 556, 584, 333, 737, 333,
  400, 584, 333, 333, 333, 611, 556, 278, 333, 333, 365, 556, 834, 834, 834, 611,
  722, 722, 722, 722, 722, 722, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278,
  722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611,
  556, 556, 556, 556, 556, 556, 889, 556, 556, 556, 556, 556, 278, 278, 278, 278,
  611, 611, 611, 611, 611, 611, 611, 584, 611, 611, 611, 611, 611, 556, 611, 556,
];

/**
 * The font object of a WinAnsi PDF, with every width declared: a viewer whose
 * built-in Helvetica has no € (or another character above ASCII) would
 * otherwise draw it over the next one (simulator gate 12-18 #2).
 */
export const helveticaFontObject = (bold = false): string =>
  `<< /Type /Font /Subtype /Type1 /BaseFont /${bold ? 'Helvetica-Bold' : 'Helvetica'} /Encoding /WinAnsiEncoding ` +
  `/FirstChar 32 /LastChar 255 /Widths [${(bold ? HELV_BOLD : HELV).join(' ')}] >>`;

/** WinAnsiEncoding code points outside Latin-1. */
const WIN_ANSI: Record<string, number> = {
  '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c,
  'Ž': 0x8e, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99, 'š': 0x9a,
  // Codes WinAnsi leaves empty: ♭ and ♯, drawn by textOp.
  '♭': 0x81, '♯': 0x8d,
  '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f,
};

/** Maps a JS string to WinAnsi byte values (one char per byte). */
export const toWinAnsi = (text: string): string => {
  let out = '';
  for (const ch of text.normalize('NFC')) {
    const code = ch.codePointAt(0)!;
    if (ch === '\n') out += '\n';
    else if (ch === '\t') out += '    ';
    else if (code >= 32 && code < 127) out += ch;
    else if (code >= 0xa0 && code <= 0xff) out += String.fromCharCode(code);
    else if (WIN_ANSI[ch] != null) out += String.fromCharCode(WIN_ANSI[ch]);
    else if (code >= 32) out += '?';
  }
  return out;
};

const accidentalOf = (code: number): AccidentalChar | null => (code === 0x81 ? '♭' : code === 0x8d ? '♯' : null);

const charWidth = (code: number, bold: boolean) => {
  const acc = accidentalOf(code);
  if (acc) return ((ACCIDENTALS[acc].w / ACC_H) * ACC_EM.height + ACC_EM.margin * 2) * 1000;
  if (code >= 32 && code <= 255) return (bold ? HELV_BOLD : HELV)[code - 32];
  return 556;
};

/** Width in points of WinAnsi text. */
export const textWidth = (winAnsi: string, size: number, bold = false) => {
  let w = 0;
  for (let i = 0; i < winAnsi.length; i++) w += charWidth(winAnsi.charCodeAt(i), bold);
  return (w * size) / 1000;
};

/** A contract's signatures: the least room to sign over the line, and what stands under it. */
const SIGN_ROOM = 34;
const SIGN_UNDER = 17;

/** Word-wraps WinAnsi text to `maxWidth`; blank lines are kept, long words are split. */
export const wrapText = (winAnsi: string, size: number, maxWidth: number, bold = false): string[] => {
  const lines: string[] = [];
  for (const para of winAnsi.replace(/\r\n?/g, '\n').split('\n')) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const rawWord of para.split(/ +/)) {
      let word = rawWord;
      while (textWidth(word, size, bold) > maxWidth) {
        // Hard-split a word longer than the line.
        let cut = word.length - 1;
        while (cut > 1 && textWidth(word.slice(0, cut), size, bold) > maxWidth) cut--;
        if (current) {
          lines.push(current);
          current = '';
        }
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      const test = current ? `${current} ${word}` : word;
      if (textWidth(test, size, bold) <= maxWidth) current = test;
      else {
        if (current) lines.push(current);
        current = word;
      }
    }
    lines.push(current);
  }
  return lines;
};

/** A PDF string. A ♭ or ♯ not drawn (a title in the file's own data) is read as it is typed: b, #. */
export const pdfString = (winAnsi: string) =>
  `(${winAnsi.replace(/\x81/g, 'b').replace(/\x8d/g, '#').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')})`;

const n = (v: number) => (Math.round(v * 100) / 100).toString();

/**
 * WinAnsi text on a page. Helvetica has no ♭ and ♯: they are drawn as the app draws them, with the letter that is
 * typed for them in their place, not seen, for who copies or searches.
 */
export const textOp = (s: string, x: number, y: number, size: number, bold = false, gray = 0): string => {
  const font = `/${bold ? 'F2' : 'F1'} ${size} Tf ${gray} g`;
  let at = x;
  return s
    .split(/([\x81\x8d])/)
    .filter(Boolean)
    .map((part) => {
      const left = at;
      at += textWidth(part, size, bold);
      const acc = part.length === 1 ? accidentalOf(part.charCodeAt(0)) : null;
      if (!acc) return `BT ${font} ${n(left)} ${n(y)} Td ${pdfString(part)} Tj ET`;
      const k = (ACC_EM.height * size) / ACC_H;
      const top = y + (ACC_EM.height - ACC_EM.below) * size;
      return (
        `q ${k.toFixed(4)} 0 0 ${(-k).toFixed(4)} ${n(left + ACC_EM.margin * size)} ${n(top)} cm ${gray} G ${accStroke(bold)} w 1 J 1 j ${ACCIDENTALS[acc].pdf} S Q\n` +
        `BT ${font} 3 Tr ${n(left)} ${n(y)} Td ${pdfString(part)} Tj 0 Tr ET`
      );
    })
    .join('\n');
};

interface PdfOptions {
  bandName?: string | null;
  /** Language the client reads (default English). */
  lang?: Locale;
  /** Generation date (tests pass a fixed one). */
  now?: Date;
  /** Riders: the gig's stage (092), drawn after the details. */
  stage?: StageData | null;
  /** Units of the stage size (the band's, src/lib/stageUnits.ts); meters when missing. */
  stageUnits?: StageUnits;
  /** Paper; by default it follows the band like its units: US Letter when imperial, else A4. */
  paper?: keyof typeof PAPER;
  /** Riders: the gig's load-in, soundcheck and show times, for the day-of-show block (plan R3). */
  times?: ShowTimes;
  /** "Generated with BandWith" in the footer (default); off once the plan includes branding (bandWithFooter). */
  bandWith?: boolean;
}

/** Builds the PDF bytes (each char of the returned string is one byte). */
export const buildContractPdfBytes = (c: Contract, opts: PdfOptions = {}): Uint8Array => {
  const { w: PAGE_W, h: PAGE_H, margin: MARGIN } = PAPER[opts.paper ?? (opts.stageUnits === 'imperial' ? 'letter' : 'a4')];
  const CONTENT_W = PAGE_W - MARGIN * 2;
  // The footer line stays clear of the edge printers can't reach.
  const FOOT_Y = Math.max(MARGIN - 20, 24);
  const now = opts.now ?? new Date();
  const lang = opts.lang ?? 'en';
  const tr = (source: string, vars?: Record<string, string | number>) => translate(lang, source, vars);
  const date = (value?: string | null) => formatContractDate(value, intlLocale(lang));
  const rider = isRider(c);
  const pages: string[][] = [];
  let ops: string[] = [];
  let y = PAGE_H - MARGIN;
  const kind = toWinAnsi(rider ? tr('TECHNICAL RIDER') : tr('CONTRACT'));

  const textAt = (s: string, x: number, at: number, size: number, bold = false, gray = 0) => {
    if (s) ops.push(textOp(s, x, at, size, bold, gray));
  };
  const text = (s: string, x: number, size: number, bold = false, gray = 0) => textAt(s, x, y, size, bold, gray);
  const rule = (gray = 0.82) => {
    ops.push(`${gray} G 0.75 w ${n(MARGIN)} ${n(y)} m ${n(PAGE_W - MARGIN)} ${n(y)} l S`);
  };
  /** Cuts WinAnsi text to `maxW` with an ellipsis. */
  const fit = (s: string, size: number, maxW: number, bold = false) => {
    if (textWidth(s, size, bold) <= maxW) return s;
    let cut = s.length;
    while (cut > 1 && textWidth(`${s.slice(0, cut)}\x85`, size, bold) > maxW) cut--;
    return `${s.slice(0, cut).trimEnd()}\x85`;
  };
  // Riders: later pages repeat the band, the event and its date, so a loose page still says what it belongs to.
  const running = toWinAnsi([opts.bandName, c.event_name, date(c.event_date)].filter(Boolean).join(' · ').toUpperCase());

  const newPage = () => {
    ops = [];
    pages.push(ops);
    y = PAGE_H - MARGIN;
    if (rider && pages.length > 1) {
      const kw = textWidth(kind, 8, true);
      text(fit(running, 8, CONTENT_W - kw - 16, true), MARGIN, 8, true, 0.45);
      text(kind, PAGE_W - MARGIN - kw, 8, true, 0.45);
      y -= 9;
      rule(0.85);
      y -= 26;
    }
  };
  /** The writable area ends above the footer. */
  const fits = (height: number) => y - height >= MARGIN + 18;
  const ensure = (height: number) => {
    if (!fits(height)) newPage();
  };

  newPage();

  // Header: band name + document kind.
  const kindW = textWidth(kind, 10, true);
  text(rider ? fit(toWinAnsi((opts.bandName || '').toUpperCase()), 10, CONTENT_W - kindW - 16, true) : toWinAnsi((opts.bandName || '').toUpperCase()), MARGIN, 10, true, 0.35);
  text(kind, PAGE_W - MARGIN - kindW, 10, true, 0.35);
  y -= 34;

  // Title (wrapped).
  for (const line of wrapText(toWinAnsi(c.title), 24, CONTENT_W, true)) {
    ensure(30);
    text(line, MARGIN, 24, true);
    y -= 30;
  }

  if (rider) {
    // Riders go to the venue: the gig at a glance instead of the document's
    // status (a rider sent as a PDF can't tell whether the venue read it).
    y -= 6;
    const grid = (cells: [string, string | null | undefined, number][]) => {
      const shown = cells.filter((x): x is [string, string, number] => !!x[1]);
      if (!shown.length) return;
      const gap = 16;
      const total = shown.reduce((s, x) => s + x[2], 0);
      const free = CONTENT_W - gap * (shown.length - 1);
      let x = MARGIN;
      const cols = shown.map(([label, value, weight]) => {
        const width = (free * weight) / total;
        const col = { x, width, label: toWinAnsi(label.toUpperCase()), lines: wrapText(toWinAnsi(value), 11, width) };
        x += width + gap;
        return col;
      });
      const h = 16 + Math.max(...cols.map((col) => col.lines.length)) * 14;
      ensure(h);
      for (const col of cols) {
        textAt(fit(col.label, 7.5, col.width, true), col.x, y, 7.5, true, 0.45);
        col.lines.forEach((line, i) => textAt(line, col.x, y - 15 - i * 14, 11));
      }
      y -= h + 4;
    };
    grid([
      [tr('Event'), c.event_name, 3],
      [tr('Date'), date(c.event_date), 2],
      [tr('Venue'), c.client_name, 3],
      // "v4 · replaces v3": the venue throws the old one away (plan R3).
      [tr('Version'), versionLabel(c.version, tr) || null, (c.version ?? 0) > 1 ? 2.4 : 1.2],
    ]);
    grid([
      [tr('Email'), c.client_email, 3],
      [tr('Valid until'), date(c.expires_at), 2],
    ]);
    // Who to call on the day and when things happen (plan R3).
    const info = opts.stage?.showInfo;
    // A phone number never breaks across lines (no-break spaces).
    const contact = contactLine(info && { ...info, contactPhone: info.contactPhone?.replace(/ /g, '\u00a0') });
    const schedule = scheduleCells(opts.times ?? {}, info, lang, tr);
    // Weights in points: each time as wide as its title ("SOUNDCHECK") or
    // its time ("7 PM–11 PM") needs, the contact gets the rest.
    const timeW = (label: string, value: string) =>
      Math.max(textWidth(toWinAnsi(label.toUpperCase()), 7.5, true), textWidth(toWinAnsi(value), 11)) + 2;
    const times = schedule.map(([label, value]): [string, string, number] => [label, value, timeW(label, value)]);
    const free = CONTENT_W - 16 * times.length - times.reduce((sum, x) => sum + x[2], 0);
    grid([[tr('Day of show'), contact, Math.max(110, free)], ...times]);
    rule();
  } else {
    y -= 4;
    // 12-20 #163: the client gets a final document, never the band's own
    // status ("Status: Draft" on the first send): the document's date instead.
    text(toWinAnsi(date(toLocalDateString(now))), MARGIN, 11, false, 0.35);
    y -= 18;
    rule();
    y -= 26;

    // Details.
    const rows: [string, string | null | undefined][] = [
      [tr('Document type'), tr('Contract')],
      [tr('Client'), c.client_name],
      [tr('Client email'), c.client_email],
      [tr('Event'), c.event_name],
      [tr('Event date'), date(c.event_date)],
      [tr('Valid until'), date(c.expires_at)],
      [tr('Sent'), date(c.sent_at)],
      [tr('Signed'), date(c.signed_at)],
    ];
    const labelW = 120;
    for (const [label, value] of rows) {
      if (!value) continue;
      const lines = wrapText(toWinAnsi(value), 12, CONTENT_W - labelW);
      ensure(lines.length * 17 + 4);
      text(toWinAnsi(label.toUpperCase()), MARGIN, 9, true, 0.45);
      for (const line of lines) {
        text(line, MARGIN + labelW, 12);
        y -= 17;
      }
      y -= 4;
    }
  }

  /**
   * Rider section: title and meta over a rule, kept on one page with the
   * first `keep` points of what follows.
   */
  const heading = (label: string, meta = '', keep = 60) => {
    y -= 22;
    ensure(keep + 26);
    const m = toWinAnsi(meta);
    const mw = m ? textWidth(m, 9) + 16 : 0;
    text(fit(toWinAnsi(label), 11, CONTENT_W - mw, true), MARGIN, 11, true);
    if (m) text(m, PAGE_W - MARGIN - textWidth(m, 9), 9, false, 0.45);
    y -= 8;
    rule(0.55);
    y -= 12;
  };

  // Rider: stage plot, input list, who brings what (092).
  const stage = rider ? opts.stage : null;
  if (stage) {
    const centred = (s: string, cx: number, at: number, size: number, bold = false, gray = 0) => {
      const w = toWinAnsi(s);
      textAt(w, cx - textWidth(w, size, bold) / 2, at, size, bold, gray);
    };
    const circle = (cx: number, cy: number, r: number) => {
      const k = 0.5523 * r;
      return `${n(cx + r)} ${n(cy)} m ${n(cx + r)} ${n(cy + k)} ${n(cx + k)} ${n(cy + r)} ${n(cx)} ${n(cy + r)} c ` +
        `${n(cx - k)} ${n(cy + r)} ${n(cx - r)} ${n(cy + k)} ${n(cx - r)} ${n(cy)} c ` +
        `${n(cx - r)} ${n(cy - k)} ${n(cx - k)} ${n(cy - r)} ${n(cx)} ${n(cy - r)} c ` +
        `${n(cx + k)} ${n(cy - r)} ${n(cx + r)} ${n(cy - k)} ${n(cx + r)} ${n(cy)} c`;
    };
    const LIME = '0.835 0.984 0.275 rg';
    // A DI box says so: an outlined box with "DI" in it (as in the app and on the venue's page).
    const diBox = (cx: number, cy: number, w: number, h: number, size: number) => {
      ops.push(`0 G 1 w 1 g ${n(cx - w / 2)} ${n(cy - h / 2)} ${n(w)} ${n(h)} re B`);
      centred('DI', cx, cy - size * 0.36, size, true);
    };
    const units = opts.stageUnits ?? 'metric';
    // One page a venue can work from (plan R3): the main layout's plot is
    // kept short enough for the input list to fit under it.
    const PLOT_MAX_H = 170;
    const bolt = (cx: number, cy: number, size: number) => {
      const k = size / 12;
      const pts: [number, number][] = [[7, 0.5], [2, 7], [5.4, 7], [4.6, 11.5], [10, 4.8], [6.5, 4.8]];
      const at = ([x, yy]: [number, number]) => `${n(cx - size / 2 + x * k)} ${n(cy + size / 2 - yy * k)}`;
      ops.push(`1 g ${at(pts[0])} m ${pts.slice(1).map((p) => `${at(p)} l`).join(' ')} h f`);
    };
    const drawPlot = (plot: StagePlot, main = false) => {
      let overflowMixes: string[] = [];
      const ratio = plot.widthM && plot.depthM ? Math.min(2.1, Math.max(1.3, plot.widthM / plot.depthM)) : 1.6;
      const boxH = Math.min(PLOT_MAX_H, Math.round(CONTENT_W / ratio));
      const boxW = Math.min(CONTENT_W, Math.round(boxH * ratio));
      // Who hears what (plan R7) sits beside the main layout's plot, in the room
      // a stage's shape leaves on the page: the tech pack stays one page.
      const mixes = main ? stage.monitorMixes ?? [] : [];
      const x0 = mixes.length ? MARGIN : MARGIN + (CONTENT_W - boxW) / 2;
      heading(`${tr('STAGE PLOT')} · ${plot.name.toUpperCase()}`, stageSizeIn(plot, units), boxH + 44);
      const top = y;
      const bottom = y - boxH;
      ops.push(`[4 3] 0 d 0.6 G 1 w ${n(x0)} ${n(bottom)} ${n(boxW)} ${n(boxH)} re S [] 0 d`);
      // Monitors and the PA at their real size on this stage, never too small to see.
      const real = (it: PlotItem): [number, number] | null => {
        if (!plot.widthM || !plot.depthM) return null;
        const [w, d] = roomOf(it);
        return [Math.max(14, (w / plot.widthM) * boxW), Math.max(8, (d / plot.depthM) * boxH)];
      };
      // The words go where the app puts them (placePlotText): never one over another or over somebody's mark. It works
      // in screen px: K makes its 16 px number box this page's 9 pt one.
      const K = 16 / 9;
      const riserBox = (it: PlotItem) => {
        // To scale when both sizes are known, never past the stage's edges (as in the app).
        const w = plot.widthM && it.widthM ? Math.min(1, it.widthM / plot.widthM) : 0.3;
        const h = plot.depthM && it.depthM ? Math.min(1, it.depthM / plot.depthM) : 0.3;
        return { left: Math.min(1 - w, Math.max(0, it.x - w / 2)), upper: Math.min(1 - h, Math.max(0, it.y - h / 2)), w, h };
      };
      const markSize = (it: PlotItem): [number, number] =>
        it.kind === 'player' ? [25, 25] : it.kind === 'speaker' ? real(it) ?? [16, 16] : it.kind === 'di' ? [22, 12] : it.kind === 'power' ? [12, 12]
          : it.kind === 'stand' ? [8, 14] : it.kind === 'iem' ? [18, 10] : real(it) ?? [22, 10];
      const captionText = (it: PlotItem): string => {
        if (it.kind === 'power') return powerText(it);
        if (it.kind === 'player') return it.label || (it.instrument ? '' : it.code ?? '');
        return (it.kind === 'di' || it.kind === 'stand' || it.kind === 'iem' ? it.label : '') || '';
      };
      const sizeOfCaption = (it: PlotItem) => (it.kind === 'power' ? 6.5 : it.kind === 'stand' || it.kind === 'iem' ? 7 : 7.5);
      const words = plot.items.map((it) => {
        const mixed = it.kind === 'wedge' || it.kind === 'iem';
        return {
          it,
          badge: toWinAnsi(mixed ? mixBadge(it.id, stage.monitorMixes) : it.kind === 'player' || it.kind === 'di' ? channelNumbers(it.id, stage.inputs) : ''),
          caption: toWinAnsi(captionText(it)),
          bold: mixed,
        };
      });
      const marks = words.flatMap<PlotMarkBox>(({ it, badge, caption, bold }) => {
        if (it.kind === 'riser') {
          // Its size is a tab on its top edge: names stay off it.
          const r = riserBox(it);
          const tw = textWidth(toWinAnsi(riserText(it, units, tr)), 6.5, true) + 4;
          return [{ id: `tab:${it.id}`, kind: 'stand' as const, box: { left: ((r.left + r.w / 2) * boxW - tw / 2) * K, top: (r.upper * boxH - 4) * K, width: tw * K, height: 8 * K }, area: { left: r.left * boxW * K, top: r.upper * boxH * K, width: r.w * boxW * K, height: r.h * boxH * K } }];
        }
        const [fw, fd] = it.kind === 'player' && plot.widthM && plot.depthM ? [(roomOf(it)[0] / plot.widthM) * boxW * K, (roomOf(it)[1] / plot.depthM) * boxH * K] : [0, 0];
        const [w, h] = markSize(it);
        return [{
          id: it.id,
          kind: it.kind,
          box: { left: (it.x * boxW - w / 2) * K, top: (it.y * boxH - h / 2) * K, width: w * K, height: h * K },
          area: fw ? { left: it.x * boxW * K - fw / 2, top: it.y * boxH * K - fd / 2, width: fw, height: fd } : undefined,
          badge: badge || undefined,
          badgeWidth: (textWidth(badge, 6.5, bold) + 6) * K,
          side: it.kind === 'wedge' || it.kind === 'iem' ? mixBadgeSide(it) : undefined,
          caption: caption || undefined,
          captionWidth: textWidth(caption, sizeOfCaption(it)) * K + 2,
        }];
      });
      const places = placePlotText(marks, { width: boxW * K, height: boxH * K }, { width: 7, height: 14 });
      // The room each musician takes, gear included, under everything.
      if (plot.widthM && plot.depthM) {
        for (const it of plot.items.filter((i) => i.kind === 'player')) {
          const [w, d] = roomOf(it);
          const l = Math.max(0, it.x - w / plot.widthM / 2);
          const r = Math.min(1, it.x + w / plot.widthM / 2);
          const u = Math.max(0, it.y - d / plot.depthM / 2);
          const b = Math.min(1, it.y + d / plot.depthM / 2);
          ops.push(`0.93 g ${n(x0 + l * boxW)} ${n(top - b * boxH)} ${n((r - l) * boxW)} ${n((b - u) * boxH)} re f`);
        }
      }
      // Risers first: they sit under the musicians on them.
      const items = [...plot.items].sort((a, b) => Number(b.kind === 'riser') - Number(a.kind === 'riser'));
      for (const it of items) {
        const cx = x0 + it.x * boxW;
        const cy = top - it.y * boxH;
        if (it.kind === 'riser') {
          const { left, upper, w, h } = riserBox(it);
          const rx = x0 + left * boxW;
          const ry = top - (upper + h) * boxH;
          ops.push(`0.93 g 0.45 G 1 w ${n(rx)} ${n(ry)} ${n(w * boxW)} ${n(h * boxH)} re B`);
          // Its size on its top edge, like a tab.
          const cap = toWinAnsi(riserText(it, units, tr));
          const tw = textWidth(cap, 6.5, true);
          const tx = rx + (w * boxW) / 2 - tw / 2;
          const ty = top - upper * boxH;
          ops.push(`1 g ${n(tx - 2)} ${n(ty - 4)} ${n(tw + 4)} 8 re f`);
          textAt(cap, tx, ty - 2.3, 6.5, true, 0.35);
        } else if (it.kind === 'player') {
          ops.push(`${it.lead ? LIME : '0 g'} ${circle(cx, cy, 12.5)} f`);
          // The edge says who leads on a black and white print too.
          if (it.lead) ops.push(`0 G 1.5 w ${circle(cx, cy, 12)} S`);
          ops.push(glyphOps(INSTRUMENT_GLYPHS[instrumentIconKey(it.instrument)], cx, cy, 16, it.lead ? 0 : 1));
        } else if (it.kind === 'speaker') {
          // The band's own PA, at its real size (as in the app).
          const [w, h] = real(it) ?? [16, 16];
          ops.push(`0 g ${n(cx - w / 2)} ${n(cy - h / 2)} ${n(w)} ${n(h)} re f`);
          centred('PA', cx, cy - 2.2, 6.5, true, 1);
        } else if (it.kind === 'di') {
          diBox(cx, cy, 22, 12, 7);
        } else if (it.kind === 'power') {
          ops.push(`0 g ${n(cx - 6)} ${n(cy - 6)} 12 12 re f`);
          bolt(cx, cy, 10);
        } else if (it.kind === 'stand') {
          ops.push(`0 G 1 w ${circle(cx, cy + 2, 3)} S ${n(cx)} ${n(cy - 1)} m ${n(cx - 4)} ${n(cy - 7)} l S ${n(cx)} ${n(cy - 1)} m ${n(cx + 4)} ${n(cy - 7)} l S`);
        } else if (it.kind === 'iem') {
          ops.push(`0 G 0.8 w 1 g ${n(cx - 9)} ${n(cy - 5)} 18 10 re B`);
          centred('IEM', cx, cy - 2.2, 5.5, true);
        } else {
          const [w, h] = real(it) ?? [22, 10];
          ops.push(`0 G 1 w 1 g ${n(cx - w / 2)} ${n(cy - h / 2)} ${n(w)} ${n(h)} re B`);
        }
      }
      // The words, over every mark; what found no place is read under the drawing, its channels beside it.
      const unplaced: string[] = [];
      for (const { it, badge, caption, bold } of words) {
        const at = places.badges[it.id];
        if (at) {
          const [bx, by, w] = [x0 + at.left / K, top - (at.top + at.height) / K, at.width / K];
          ops.push(`1 g 0 G 0.6 w ${n(bx)} ${n(by)} ${n(w)} ${n(at.height / K)} re B`);
          textAt(badge, bx + 3, by + 2.3, 6.5, bold);
        }
        const name = places.captions[it.id];
        if (name) centred(captionText(it), x0 + (name.left + name.width / 2) / K, top - (name.top + name.height) / K + 2, sizeOfCaption(it), false, 0.4);
        const [noName, noBadge] = [name === null, at === null];
        if (!noName && !noBadge) continue;
        const what = it.kind === 'player' ? toWinAnsi(it.label || (it.instrument ? tr(it.instrument.charAt(0).toUpperCase() + it.instrument.slice(1)) : it.code ?? '')) : it.kind === 'di' ? toWinAnsi(['DI', it.label].filter(Boolean).join(' ')) : noName ? caption : toWinAnsi(it.label ?? '');
        unplaced.push([what, noBadge ? badge : ''].filter(Boolean).join(' '));
      }
      if (mixes.length) {
        const left = x0 + boxW + 18;
        const colW = PAGE_W - MARGIN - left;
        textAt(toWinAnsi(tr('MONITOR MIXES')), left, top - 7, 7.5, true, 0.45);
        // One line a mix; in a narrow column, what they want goes on a second line while there is room.
        const twoLines = mixes.length * 21 + 14 <= boxH && mixes.some((m, i) => m.wants && textWidth(toWinAnsi(mixText(m, i, tr)), 8.5) > colW);
        const step = twoLines ? 21 : 11;
        const room = Math.max(1, Math.floor((boxH - 14) / step));
        mixes.slice(0, room).forEach((m, i) => {
          const at = top - 21 - i * step;
          if (twoLines) {
            textAt(fit(toWinAnsi(mixText({ ...m, wants: '' }, i, tr)), 8.5, colW, true), left, at, 8.5, true);
            if (m.wants) textAt(fit(toWinAnsi(m.wants), 8, colW), left, at - 10, 8, false, 0.3);
          } else textAt(fit(toWinAnsi(mixText(m, i, tr)), 8.5, colW), left, at, 8.5);
        });
        // More mixes than the plot is tall: the rest go under it (see below).
        overflowMixes = mixes.slice(room).map((m, i) => mixText(m, room + i, tr));
      }
      y = bottom - 14;
      // Stage right / left as the band sees it, facing the audience.
      textAt(toWinAnsi(tr('SR')), x0, y, 8, true, 0.45);
      centred(tr('AUDIENCE'), x0 + boxW / 2, y, 8, false, 0.45);
      const sl = toWinAnsi(tr('SL'));
      textAt(sl, x0 + boxW - textWidth(sl, 8, true), y, 8, true, 0.45);
      if (unplaced.length) {
        for (const line of wrapText(unplaced.join('   \xB7   '), 8, CONTENT_W)) {
          y -= 11;
          ensure(11);
          textAt(line, MARGIN, y, 8, false, 0.35);
        }
      }
      // What the marks mean, for whoever reads the plot first (wraps to a second line).
      y -= 22;
      const kinds = new Set(plot.items.map((i) => i.kind));
      const legend: [string, (x: number, cy: number) => void][] = [];
      if (plot.items.some((i) => i.kind === 'player' && !i.lead)) legend.push([tr('Musician'), (x, cy) => ops.push(`0 g ${circle(x + 6, cy, 5.5)} f`)]);
      if (plot.items.some((i) => i.kind === 'player' && i.lead)) legend.push([tr('Lead vox'), (x, cy) => ops.push(`${LIME} ${circle(x + 6, cy, 5.5)} f`)]);
      if (kinds.has('wedge')) legend.push([tr('Wedge'), (x, cy) => ops.push(`0 G 1 w ${n(x)} ${n(cy - 3)} 14 6 re S`)]);
      if (kinds.has('speaker')) legend.push([tr('PA speaker'), (x, cy) => ops.push(`0 g ${n(x + 1)} ${n(cy - 5)} 11 11 re f`)]);
      if (kinds.has('di')) legend.push([tr('DI box'), (x, cy) => diBox(x + 8, cy, 16, 9, 5.5)]);
      if (kinds.has('riser')) legend.push([tr('Riser'), (x, cy) => ops.push(`0.93 g 0.45 G 1 w ${n(x)} ${n(cy - 4)} 14 8 re B`)]);
      if (kinds.has('power')) legend.push([tr('Power drop'), (x, cy) => { ops.push(`0 g ${n(x + 2)} ${n(cy - 5)} 10 10 re f`); bolt(x + 7, cy, 8); }]);
      if (kinds.has('stand')) legend.push([tr('Mic stand'), (x, cy) => ops.push(`0 G 1 w ${circle(x + 6, cy, 3.5)} S`)]);
      if (kinds.has('iem')) legend.push([tr('IEM pack'), (x, cy) => ops.push(`0 G 0.8 w ${n(x)} ${n(cy - 4)} 16 8 re S`)]);
      let lx = MARGIN;
      for (const [label, glyph] of legend) {
        const s = toWinAnsi(label);
        if (lx > MARGIN && lx + 20 + textWidth(s, 8) > PAGE_W - MARGIN) {
          y -= 14;
          lx = MARGIN;
        }
        glyph(lx, y + 3);
        textAt(s, lx + 20, y, 8, false, 0.35);
        lx += 20 + textWidth(s, 8) + 18;
      }
      y -= 4;
      // Monitors and power at a glance (plan R3).
      const summary = (label: string, value: string) => {
        if (!value) return;
        const lines = wrapText(toWinAnsi(value), 9, CONTENT_W - 76);
        y -= 14;
        ensure(lines.length * 12);
        textAt(toWinAnsi(label), MARGIN, y, 7.5, true, 0.45);
        lines.forEach((line, k) => textAt(line, MARGIN + 76, y - k * 12, 9));
        y -= (lines.length - 1) * 12;
      };
      summary(tr('MONITORS'), monitorsLine(plot.items, tr));
      summary(tr('POWER'), powerLine(plot.items, tr));
      if (overflowMixes.length) summary(tr('MONITOR MIXES'), overflowMixes.join('  ·  '));
    };
    // The main layout leads; other layouts follow the lists.
    const [mainPlot, ...otherPlots] = stage.plots.filter((p) => p.items.length > 0);
    if (mainPlot) drawPlot(mainPlot, true);

    if (stage.inputs.length > 0) {
      // CH · SOURCE · MIC / DI · STAND · 48V · WHO, the engineer's notes under
      // the source (plan R2); rows as tall as their wrapped text; a row never
      // splits across pages and the column titles repeat.
      const col = { ch: MARGIN + 8, src: MARGIN + 42, mic: MARGIN + 206, stand: MARGIN + 310, ph: MARGIN + 366, who: MARGIN + 398 };
      const width = {
        src: col.mic - col.src - 12,
        mic: col.stand - col.mic - 10,
        stand: col.ph - col.stand - 6,
        who: PAGE_W - MARGIN - col.who - 8,
      };
      const standLabel: Record<MicStand, string> = { tall: tr('Tall'), short: tr('Short'), clip: tr('Clip'), none: '' };
      const head = () => {
        ops.push(`0.93 g ${n(MARGIN)} ${n(y - 18)} ${n(CONTENT_W)} 18 re f`);
        (
          [
            [tr('CH'), col.ch],
            [tr('SOURCE'), col.src],
            [tr('MIC / DI'), col.mic],
            [tr('STAND'), col.stand],
            ['48V', col.ph],
            [tr('WHO'), col.who],
          ] as const
        ).forEach(([h, x]) => textAt(toWinAnsi(h), x, y - 12, 7.5, true, 0.4));
        y -= 18;
      };
      heading(
        tr('INPUT LIST'),
        [tr('{count} ch', { count: stage.inputs.length }), stage.mixer].filter(Boolean).join(' · '),
        // Start the table where at least a few rows fit, not one or two at a page's foot.
        18 + Math.min(stage.inputs.length, 5) * 16,
      );
      head();
      stage.inputs.forEach((ch, i) => {
        const di = ch.kind === 'di';
        // "DI" itself becomes the tag; a model after it ("DI · Radial J48") stays as text.
        const model = toWinAnsi((di ? ch.mic.replace(/^\s*di\b[\s·:\-–]*/i, '') : ch.mic).toUpperCase());
        // Compact rows (11 pt a line): a club band's list fits under the plot on page 1 (plan R3).
        const src = wrapText(toWinAnsi(ch.source), 9.5, width.src, true);
        const mic = model ? wrapText(model, 8.5, width.mic - (di ? 22 : 0)) : [];
        const who = wrapText(toWinAnsi(ch.who), 9, width.who);
        const extra = detailOf(ch, stage.inputDetails);
        const notes = extra.notes ? wrapText(toWinAnsi(extra.notes), 8, width.src) : [];
        const stand = wrapText(toWinAnsi(standLabel[extra.stand]), 8.5, width.stand);
        const srcH = src.length * 11 + notes.length * 10;
        const h = 5 + Math.max(11, srcH, mic.length * 11, who.length * 11, stand.length * 11);
        if (!fits(h)) {
          newPage();
          head();
        }
        if (i % 2 === 1) ops.push(`0.965 g ${n(MARGIN)} ${n(y - h)} ${n(CONTENT_W)} ${n(h)} re f`);
        const base = y - 10.5;
        textAt(channelLabel(i), col.ch, base, 8.5, false, 0.45);
        src.forEach((line, k) => textAt(line, col.src, base - k * 11, 9.5, true));
        notes.forEach((line, k) => textAt(line, col.src, base - src.length * 11 - k * 10 + 1, 8, false, 0.4));
        stand.forEach((line, k) => textAt(line, col.stand, base - k * 11, 8.5, false, 0.3));
        if (extra.phantom) textAt('48V', col.ph, base, 8, true);
        let mx = col.mic;
        if (di) {
          ops.push(`0 g ${n(mx)} ${n(base - 2)} 16 9.5 re f`);
          centred('DI', mx + 8, base + 0.5, 6.5, true, 1);
          mx += 22;
        }
        mic.forEach((line, k) => textAt(line, mx, base - k * 11, 8.5));
        who.forEach((line, k) => textAt(line, col.who, base - k * 11, 9, false, 0.3));
        y -= h;
      });
      rule(0.82);
    }

    // Page 1 is the tech pack (plot, inputs, monitors, power); what follows starts page 2 (plan R3).
    const techPack = !!mainPlot || stage.inputs.length > 0;
    const pageTwo = () => {
      if (techPack && pages.length === 1) newPage();
    };
    if (stage.bandBrings.length > 0 || stage.venueProvides.length > 0) {
      pageTwo();
      const gap = 24;
      const colW = (CONTENT_W - gap) / 2;
      const right = MARGIN + colW + gap;
      const titles = () => {
        textAt(toWinAnsi(tr('BAND BRINGS')), MARGIN, y - 8, 7.5, true, 0.45);
        textAt(toWinAnsi(tr('VENUE PROVIDES')), right, y - 8, 7.5, true, 0.45);
        y -= 16;
      };
      heading(tr('WHO BRINGS WHAT'), stage.venueAgreed ? tr('VENUE AGREED') : '', 16 + 2 * 15);
      titles();
      const rows = Math.max(stage.bandBrings.length, stage.venueProvides.length);
      for (let i = 0; i < rows; i++) {
        const a = stage.bandBrings[i] ? wrapText(toWinAnsi(stage.bandBrings[i]), 10.5, colW - 12) : [];
        const b = stage.venueProvides[i] ? wrapText(toWinAnsi(stage.venueProvides[i]), 10.5, colW - 12) : [];
        const h = 4 + Math.max(a.length, b.length) * 14;
        if (!fits(h)) {
          newPage();
          titles();
        }
        const base = y - 11;
        if (a.length) textAt('\x95', MARGIN, base, 10.5, false, 0.45);
        a.forEach((line, k) => textAt(line, MARGIN + 12, base - k * 14, 10.5));
        if (b.length) textAt('\x95', right, base, 10.5, false, 0.45);
        b.forEach((line, k) => textAt(line, right + 12, base - k * 14, 10.5));
        y -= h;
      }
    }

    if (otherPlots.length) pageTwo();
    otherPlots.forEach((p) => drawPlot(p));
  }

  // Notes & terms (standard terms in the document's language, 08 #12).
  const content = contentInLanguage(c.content, rider ? 'rider' : 'contract', lang, c.event_date);
  if (content) {
    if (rider) {
      // Terms and hospitality after the tech pack, from page 2 on (plan R3).
      if (stage && pages.length === 1 && (stage.plots.some((p) => p.items.length > 0) || stage.inputs.length > 0)) newPage();
      heading(tr('REQUIREMENTS & NOTES'), '', 3 * 15);
      y -= 11;
      for (const line of wrapText(toWinAnsi(content), 10.5, CONTENT_W)) {
        ensure(15);
        if (line) text(line, MARGIN, 10.5);
        y -= 15;
      }
    } else {
      y -= 10;
      ensure(60);
      rule();
      y -= 26;
      text(toWinAnsi(tr('NOTES & TERMS')), MARGIN, 10, true, 0.35);
      y -= 22;
      const lines = wrapText(toWinAnsi(content.trimEnd()), 11.5, CONTENT_W);
      // The last words go over with the signatures: two lines to sign alone on a page belong to nothing.
      const withSignatures = Math.max(lines.lastIndexOf('') + 1, lines.length - 6);
      lines.forEach((line, i) => {
        ensure(i === withSignatures ? (lines.length - i) * 16 + SIGN_UNDER + SIGN_ROOM : 16);
        if (line) text(line, MARGIN, 11.5);
        y -= 16;
      });
    }
  }

  // Signature block for contracts.
  if (!rider) {
    // Room to sign, and less of it on a full page.
    const room = Math.min(64, y - (MARGIN + 18) - SIGN_UNDER);
    if (room < SIGN_ROOM) newPage();
    y -= room < SIGN_ROOM ? 40 : room;
    const half = (CONTENT_W - 32) / 2;
    ops.push(`0.6 G 0.75 w ${n(MARGIN)} ${n(y)} m ${n(MARGIN + half)} ${n(y)} l S`);
    ops.push(`0.6 G 0.75 w ${n(MARGIN + half + 32)} ${n(y)} m ${n(PAGE_W - MARGIN)} ${n(y)} l S`);
    y -= 14;
    text(toWinAnsi(opts.bandName ? tr('For {name}', { name: opts.bandName }) : tr('Band')), MARGIN, 9, false, 0.45);
    text(toWinAnsi(c.client_name ? tr('For {name}', { name: c.client_name }) : tr('Client')), MARGIN + half + 32, 9, false, 0.45);
  }

  // Footer on every page.
  const generated = dateName(now, { day: 'numeric', month: 'short', year: 'numeric' }, lang);
  pages.forEach((p, i) => {
    const left = toWinAnsi(opts.bandWith === false ? tr('Generated on {date}', { date: generated }) : tr('Generated with BandWith · {date}', { date: generated }));
    const right = toWinAnsi(tr('Page {page} of {total}', { page: i + 1, total: pages.length }));
    p.push(`BT /F1 8 Tf 0.5 g ${n(MARGIN)} ${n(FOOT_Y)} Td ${pdfString(left)} Tj ET`);
    p.push(`BT /F1 8 Tf 0.5 g ${n(PAGE_W - MARGIN - textWidth(right, 8))} ${n(FOOT_Y)} Td ${pdfString(right)} Tj ET`);
  });

  // Assemble: 1 Catalog, 2 Pages, 3 F1, 4 F2, 5 Info, then Page + Contents per page.
  const objects: string[] = [];
  const pageIds = pages.map((_, i) => 6 + i * 2);
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objects[3] = helveticaFontObject();
  objects[4] = helveticaFontObject(true);
  objects[5] = `<< /Title ${pdfString(toWinAnsi(c.title))} /Producer (BandWith) >>`;
  pages.forEach((p, i) => {
    const pageId = pageIds[i];
    const stream = p.join('\n');
    objects[pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageId + 1} 0 R >>`;
    objects[pageId + 1] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });

  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = out.length;
    out += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) out += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
};

export const buildContractPdf = (c: Contract, opts: PdfOptions = {}): Blob =>
  new Blob([buildContractPdfBytes(c, opts) as BlobPart], { type: 'application/pdf' });

/**
 * #293 round 3: every language's dictionary, before a PDF is made. The
 * standard terms are recognised in whichever language they were inserted
 * (contentInLanguage), so that language must be loaded too, not only the
 * export's: an Italian contract opened in a fresh English session and
 * exported in French kept its Italian terms under French headings.
 */
export const loadContractLanguages = (): Promise<void> =>
  Promise.all(LANGUAGES.map((l) => loadLocale(l.id))).then(() => undefined);

/** buildContractPdf once the dictionaries are in (what the screens call). */
export const buildContractPdfReady = async (c: Contract, opts: PdfOptions = {}): Promise<Blob> => {
  await loadContractLanguages();
  return buildContractPdf(c, opts);
};
