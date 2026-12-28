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
type VersionRow = ClientVersion & { quote_id: string; status: string | null; revoked_at: string | null };
const VERSION_COLUMNS = 'quote_id, status, lang, revoked_at, snapshot';

const GIG_COLUMNS = 'id, quote_id, status, event_date, date, start_time, time, end_time, created_at';

const KINDS = ['sent', 'resent', 'reminded', 'updated', 'client_message', 'band_reply', 'link_rotated'];

const LINK_COLUMNS = 'id, quote_id, status, first_viewed_at, revoked_at, balance_sent_at, balance_paid_at, deposit_received_amount';
/** The clients' pages; a database before 352 has no change to say. */
async function readLinks(bandId: string) {
  const read = (columns: string) => supabase.from('quote_links').select(columns).eq('band_id', bandId);
  const all = await read(`${LINK_COLUMNS}, change_status:change->>status, balance_left:balance_sent->>amount`);
  return all.error && /change|balance_sent\b/.test(all.error.message || '') ? read(LINK_COLUMNS) : all;
}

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
  // A quote made in the app is tied to its gig from its own side only (converted_to_event_id): the event's quote_id is the
  // older way, and empty on those. Read by the second alone, every such gig was "unknown" and its quote never the band's turn.
  const linked = [...new Set(live.map((q) => q.convertedToEventId).filter((id): id is string => !!id))];
  try {
    const [links, activity, gigs, own, versions] = await Promise.all([
      readLinks(bandId),
      readInChunks<ActivityRow>(ids, (chunk) =>
        supabase.from('quote_activity').select('quote_id, kind, body, created_at').in('quote_id', chunk).in('kind', KINDS).order('created_at', { ascending: true }) as unknown as PromiseLike<{ data: ActivityRow[] | null; error: unknown }>, 60),
      supabase.from('events').select(GIG_COLUMNS).eq('band_id', bandId).not('quote_id', 'is', null),
      readInChunks<GigRow>(linked, (chunk) =>
        supabase.from('events').select(GIG_COLUMNS).eq('band_id', bandId).in('id', chunk) as unknown as PromiseLike<{ data: GigRow[] | null; error: unknown }>, 60),
      // What each client has: the quote saved and never published reads "Changed" too.
      supabase.from('quote_links').select(VERSION_COLUMNS).eq('band_id', bandId).in('status', LIVE_LINKS),
    ]);
    if (links.error || activity.error || gigs.error || own.error || !Array.isArray(links.data) || !Array.isArray(activity.data) || !Array.isArray(gigs.data)) return null;
    const byQuote = new Map((links.data as unknown as (QuoteLinkLike & { quote_id: string; deposit_received_amount?: number | string | null })[]).map((l) => [l.quote_id, l]));
    const lines = byQuoteId(activity.data);
    const behind = await notTold(live, versions.error || !Array.isArray(versions.data) ? [] : (versions.data as unknown as VersionRow[]));
    const events = [...own.data, ...(gigs.data as unknown as GigRow[])];
    // The quote's gig as the database picks it: the one it became, else the oldest made from it.
    const gigOf = (q: QuoteRef) =>
      events.find((e) => e.id === q.convertedToEventId) ??
      events.filter((e) => e.quote_id === q.id).sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')))[0] ??
      null;
    const accepted = live.filter((q) => String(q.status).toUpperCase() === 'ACCEPTED');
    const money = await getEventPrivate(accepted.map((q) => gigOf(q)?.id).filter((id): id is string => !!id));
    // Without it a gig paid in full would read "balance not asked".
    if (money.error) return null;
    const priv = new Map(money.data.map((m) => [m.event_id, m.private as Record<string, unknown>]));
    const moneyOf = (quoteId: string, gigId?: string) => {
      const row = gigId ? priv.get(gigId) : undefined;
      return row ? { ...row, deposit_received: byQuote.get(quoteId)?.deposit_received_amount } : null;
    };
    return Object.fromEntries(
      live.map((q) => {
        const gig = gigOf(q);
        const read = signalsOf(byQuote.get(q.id) ?? null, lines.get(q.id) ?? [], gig, moneyOf(q.id, gig?.id));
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
