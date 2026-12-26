/**
 * 2.0: what the Quotes list needs beyond the quotes themselves, in one read for
 * the whole band: the client's page (opened, turned off, the balance), the last
 * words of each conversation, and the gig with its deposit. The same rows and
 * the same rights as an open quote (quoteLinks): admins only, read only.
 */
import { supabase } from '@/lib/supabase';
import type { Quote } from '@/app/data/quotes';
import { readInChunks } from '@/lib/services/allPages';
import { getEventPrivate } from '@/lib/services/eventPrivate';
import { LIVE_LINKS, untoldDifferences, type ClientVersion } from '@/lib/services/quoteVersion';
import { dbQuoteToAppQuote } from '@/lib/services/quotes';
import { gigSchedulePatch } from '@/lib/services/quoteLinks';
import { signalsOf, type QuoteLineLike, type QuoteLinkLike, type QuoteSignals } from '@/lib/quoteTurn';

type ActivityRow = QuoteLineLike & { quote_id: string };

interface GigRow {
  id: string;
  quote_id: string | null;
  status: string | null;
  event_date: string | null;
  date?: string | null;
  start_time?: string | null;
  time?: string | null;
  end_time?: string | null;
  created_at: string | null;
}
type QuoteRef = { id: string; status: string; convertedToEventId?: string | null } & Partial<Omit<Quote, 'id' | 'status' | 'convertedToEventId'>>;
type SavedQuote = Parameters<typeof dbQuoteToAppQuote>[0];
type VersionRow = ClientVersion & { quote_id: string; status: string | null; revoked_at: string | null };
const VERSION_COLUMNS = 'quote_id, status, lang, revoked_at, snapshot';

const KINDS = ['sent', 'resent', 'reminded', 'updated', 'client_message', 'band_reply', 'link_rotated'];

const byQuoteId = (rows: readonly ActivityRow[]) => {
  const lines = new Map<string, ActivityRow[]>();
  for (const a of rows) lines.set(a.quote_id, [...(lines.get(a.quote_id) ?? []), a]);
  return lines;
};

/** The quotes whose client has another version than the one saved. */
async function notTold(quotes: readonly QuoteRef[], versions: readonly VersionRow[]): Promise<Set<string>> {
  const out = new Set<string>();
  for (const v of versions) {
    const quote = quotes.find((q) => q.id === v.quote_id);
    // One summary that can't be read is that quote's own: the others keep their state.
    if (quote && (await untoldDifferences(quote as Partial<Quote>, v).catch(() => [])).length) out.add(quote.id);
  }
  return out;
}

/** By quote id. Null: it could not be read (the list then says only what the quotes themselves say). */
export async function getQuoteSignals(bandId: string, quotes: readonly QuoteRef[]): Promise<Record<string, QuoteSignals> | null> {
  // Drafts too: one given to another client has a page, back to draft.
  const live = quotes.filter((q) => !['DECLINED', 'ARCHIVED'].includes(String(q.status).toUpperCase()));
  if (!live.length) return {};
  const ids = live.map((q) => q.id);
  try {
    const [links, activity, gigs, versions] = await Promise.all([
      supabase.from('quote_links').select('id, quote_id, status, first_viewed_at, revoked_at, balance_sent_at, balance_paid_at').eq('band_id', bandId),
      readInChunks<ActivityRow>(ids, (chunk) =>
        supabase.from('quote_activity').select('quote_id, kind, body, created_at').in('quote_id', chunk).in('kind', KINDS).order('created_at', { ascending: true }) as unknown as PromiseLike<{ data: ActivityRow[] | null; error: unknown }>, 60),
      supabase.from('events').select('id, quote_id, status, event_date, date, start_time, time, end_time, created_at').eq('band_id', bandId).not('quote_id', 'is', null),
      // What each client has: the quote saved and never published reads "Changed" too.
      supabase.from('quote_links').select(VERSION_COLUMNS).eq('band_id', bandId).in('status', LIVE_LINKS),
    ]);
    if (links.error || activity.error || gigs.error || !Array.isArray(links.data) || !Array.isArray(activity.data) || !Array.isArray(gigs.data)) return null;
    const byQuote = new Map((links.data as unknown as (QuoteLinkLike & { quote_id: string })[]).map((l) => [l.quote_id, l]));
    const lines = byQuoteId(activity.data);
    const behind = await notTold(live, versions.error || !Array.isArray(versions.data) ? [] : (versions.data as unknown as VersionRow[]));
    const events = gigs.data as unknown as GigRow[];
    // The quote's gig as the database picks it: the one it became, else the oldest made from it.
    const gigOf = (q: QuoteRef) =>
      events.find((e) => e.id === q.convertedToEventId) ??
      events.filter((e) => e.quote_id === q.id).sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')))[0] ??
      null;
    const accepted = live.filter((q) => String(q.status).toUpperCase() === 'ACCEPTED');
    const money = await getEventPrivate(accepted.map((q) => gigOf(q)?.id).filter((id): id is string => !!id));
    const priv = new Map(money.data.map((m) => [m.event_id, m.private as Record<string, unknown>]));
    return Object.fromEntries(
      live.map((q) => {
        const gig = gigOf(q);
        const read = signalsOf(byQuote.get(q.id) ?? null, lines.get(q.id) ?? [], gig, gig ? priv.get(gig.id) ?? null : null);
        const moved = !!gig && gigSchedulePatch(q as Partial<Quote>, { date: gig.event_date || gig.date || null, start: gig.start_time || gig.time || null, end: gig.end_time || null, status: gig.status }) !== null;
        const s = { ...read, ...(behind.has(q.id) ? { changed: true } : {}), ...(moved ? { gigApart: true } : {}) };
        // Linked to a gig that is not in the band's rows: not "no gig yet".
        return [q.id, !gig && q.convertedToEventId ? { ...s, gig: 'unknown' as const } : s];
      }),
    );
  } catch {
    return null;
  }
}

/** What Home asks an admin about their quotes: a client waiting for an answer, a change the client doesn't have. */
export interface ClientAsks {
  questions: Set<string>;
  toTell: Set<string>;
  /** Those quotes, as saved: Home's own list has only the last few. */
  quotes: SavedQuote[];
}

/** Only the words and the versions, for Home (the list reads the rest). Null: it could not be read. */
export async function getClientAsks(bandId: string): Promise<ClientAsks | null> {
  try {
    const { data, error } = await supabase.from('quote_links').select(VERSION_COLUMNS).eq('band_id', bandId).in('status', LIVE_LINKS);
    if (error || !Array.isArray(data)) return null;
    const live = data as unknown as VersionRow[];
    if (!live.length) return { questions: new Set(), toTell: new Set(), quotes: [] };
    const ids = live.map((v) => v.quote_id);
    const [activity, saved] = await Promise.all([
      readInChunks<ActivityRow>(ids, (chunk) =>
        supabase.from('quote_activity').select('quote_id, kind, body, created_at').in('quote_id', chunk).in('kind', KINDS).order('created_at', { ascending: true }) as unknown as PromiseLike<{ data: ActivityRow[] | null; error: unknown }>, 60),
      readInChunks<SavedQuote>(ids, (chunk) =>
        supabase.from('quotes').select('*, musicians:quote_musicians(*)').in('id', chunk) as unknown as PromiseLike<{ data: SavedQuote[] | null; error: unknown }>, 60),
    ]);
    if (activity.error || saved.error || !Array.isArray(activity.data) || !Array.isArray(saved.data)) return null;
    const lines = byQuoteId(activity.data);
    const said = live.map((v) => ({ v, s: signalsOf({ status: v.status, first_viewed_at: null, revoked_at: v.revoked_at }, lines.get(v.quote_id) ?? [], null, null) }));
    const questions = new Set(said.filter(({ s }) => s.question !== null).map(({ v }) => v.quote_id));
    // Published and the client not told of it, or not even published.
    const toTell = new Set(said.filter(({ s }) => s.changed && !s.linkOff).map(({ v }) => v.quote_id));
    for (const id of await notTold(saved.data.map((q) => dbQuoteToAppQuote(q)), live)) toTell.add(id);
    return { questions, toTell, quotes: saved.data.filter((q) => questions.has(q.id) || toTell.has(q.id)) };
  } catch {
    return null;
  }
}
