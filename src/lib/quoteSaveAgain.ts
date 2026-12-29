/**
 * A quote whose save reached the server while its answer was lost (weak signal, a venue's Wi-Fi):
 * the app said "Quote not saved", and the next Save made a second quote, with a second number and a
 * second date on the calendar. A new quote now has its id before it is sent (QuoteCreationWizard),
 * and a Save after one that failed looks for it first: found, it is brought up to what is typed now.
 */
import { supabase } from '@/lib/supabase';
import {
  appMusiciansToDb,
  changedQuoteLineup,
  dbQuoteToAppQuote,
  holdQuoteDate,
  quoteUpdateRecord,
  saveQuoteWithLineup,
  syncQuoteHoldEvent,
  type Quote,
  type QuoteMusician,
} from '@/lib/services/quotes';
import type { QuoteHoldMiss } from '@/lib/quoteSaveSteps';
import type { Quote as AppQuote } from '@/app/data/quotes';

export type SavedBefore =
  /** The earlier save never got there: save it as new. */
  | { quote: null; error: null }
  /** Not known (no answer), or it is there and what changed since could not be saved. Nothing was made twice. */
  | { quote: null; error: unknown }
  | { quote: Quote; error: null; eventId: string | null; miss: QuoteHoldMiss };

/** The server already has a quote with this id: the earlier save landed while this one was on its way. */
export const isSavedAlready = (error: unknown): boolean => {
  const e = error as { code?: string; message?: string; details?: string } | null;
  return e?.code === '23505' && /quotes_pkey|\(id\)=/.test(`${e.message ?? ''} ${e.details ?? ''}`);
};

/** It is saved, and somebody has sent or changed it since: what is typed here must not replace that, nor be told as saved. */
export class QuoteChangedSince extends Error {
  constructor(readonly number: string) {
    super('Quote changed since it was saved');
  }
}
/** Making a quote is more than one write (its musicians, its date): changes this soon after are its own. */
const BEING_MADE_MS = 2 * 60_000;
/** What this device wrote last on a quote, as the server dated it: its own changes are not somebody else's. */
const ownChange = new Map<string, string | null | undefined>();

/** One value in one shape, however it is stored: "20:00:00" and "20:00", 250 and "250.00", null and "" are the same. */
const plain = (v: unknown): string => {
  if (v === null || v === undefined || v === '') return '';
  // The database keeps an object's keys in its own order.
  if (typeof v === 'object') return JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}T00:00:00/.test(s)) return s.slice(0, 10);
  if (/^\d{2}:\d{2}:\d{2}$/.test(s)) return s.slice(0, 5);
  return /^-?\d+(\.\d+)?$/.test(s) ? String(Math.round(Number(s) * 100) / 100) : s;
};
/** What the database puts for a quote sent with no country. */
const COUNTRY_BY_DEFAULT = 'IT';
/**
 * The quote there is what one of this draft's own tries sent, its answer lost each time. The musicians go in
 * after the quote: there, they are the ones of any try, or none yet.
 */
function isOwnSave(sent: readonly Partial<AppQuote>[], row: Quote, before: AppQuote, bandId: string): boolean {
  const stored = row as unknown as Record<string, unknown>;
  const lineup = !before.musicians?.length || sent.some((s) => !changedQuoteLineup(s.musicians ?? [], before.musicians));
  return lineup && sent.some((s) =>
    Object.entries(quoteUpdateRecord(s, bandId, before)).every(([k, v]) => k === 'edit_base_at' || k === 'converted_to_event_id' || (k === 'venue_country' && !plain(v) && stored[k] === COUNTRY_BY_DEFAULT) || plain(v) === plain(stored[k])));
}

const typedIn = ({ createdAt: _c, updatedAt: _u, sentBefore: _s, saveId: _i, saveAgain: _a, notKept: _n, ...q }: Record<string, unknown>) => JSON.stringify(q);
/** The different tries of a new quote, the last ten: the same again (pressed twice with no signal) counts once, so the one that landed is still among them. */
export const withThisTry = <T extends object>(sent: readonly T[], q: T): T[] =>
  sent.some((s) => typedIn(s as never) === typedIn(q as never)) ? [...sent] : [...sent.slice(-9), { ...q }];

export async function finishEarlierQuoteSave(quoteId: string, q: Partial<AppQuote>, bandId: string): Promise<SavedBefore> {
  const { data, error } = await supabase.from('quotes').select('*, musicians:quote_musicians(*)').eq('id', quoteId).maybeSingle();
  if (error) return { quote: null, error };
  if (!data) return { quote: null, error: null };
  const row = data as Quote & { musicians?: QuoteMusician[] };
  const linked = row.converted_to_event_id ?? null;
  // Sent, answered or edited since (from the Quotes list, another phone, another admin).
  // Only the server's times are compared: the device's clock may be minutes off.
  const edited = Date.parse(row.updated_at ?? '') - Date.parse(row.created_at ?? '') > BEING_MADE_MS && ownChange.get(quoteId) !== row.updated_at;
  const before = dbQuoteToAppQuote(row);
  // Another band's: the page changed band with the quote open. Never written over.
  if (row.status !== 'draft' || row.band_id !== bandId || (edited && !isOwnSave(q.sentBefore ?? [], row, before, bandId))) {
    return { quote: null, error: new QuoteChangedSince(row.quote_number) };
  }

  // Its musicians go in after the quote itself: with the answer lost they may be missing.
  const saved = await saveQuoteWithLineup(quoteId, quoteUpdateRecord(q, bandId, before), changedQuoteLineup(q.musicians, before.musicians));
  if (saved.error || !saved.data) return { quote: null, error: saved.error ?? new Error('Quote not saved') };
  ownChange.set(quoteId, saved.data.updated_at);
  if (saved.lineupError) return { quote: null, error: saved.lineupError };

  // Written for a gig that was there already: that gig is not the quote's to change.
  if (q.eventId) return { quote: saved.data, error: null, eventId: linked ?? q.eventId, miss: null };
  const lineup = appMusiciansToDb(q.musicians);
  const held = await syncQuoteHoldEvent(quoteId, q, lineup, before.musicians?.map((m) => m.userId), before);
  if (held.data || held.confirmed) return { quote: saved.data, error: null, eventId: held.data ?? linked, miss: null };
  if (held.error) return { quote: saved.data, error: null, eventId: linked, miss: held.gigFound || linked ? 'lineup' : 'date' };
  if (!q.eventDate) return { quote: saved.data, error: null, eventId: null, miss: null };
  const now = await holdQuoteDate(quoteId, bandId, q, lineup);
  return { quote: saved.data, error: null, eventId: now.data ?? linked, miss: now.error ? 'date' : now.lineupError ? 'lineup' : null };
}
