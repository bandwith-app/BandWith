/**
 * 2.0: what the Quotes list needs beyond the quotes themselves, in one read for
 * the whole band: the client's page (opened, turned off, the balance), the last
 * words of each conversation, and the gig with its deposit. The same rows and
 * the same rights as an open quote (quoteLinks): admins only, read only.
 */
import { supabase } from '@/lib/supabase';
import { readInChunks } from '@/lib/services/allPages';
import { getEventPrivate } from '@/lib/services/eventPrivate';
import { signalsOf, type QuoteLineLike, type QuoteLinkLike, type QuoteSignals } from '@/lib/quoteTurn';

type ActivityRow = QuoteLineLike & { quote_id: string };

interface GigRow {
  id: string;
  quote_id: string | null;
  status: string | null;
  event_date: string | null;
  created_at: string | null;
}
type QuoteRef = { id: string; status: string; convertedToEventId?: string | null };

const KINDS = ['sent', 'resent', 'reminded', 'updated', 'client_message', 'band_reply', 'link_rotated'];

/** By quote id. Null: it could not be read (the list then says only what the quotes themselves say). */
export async function getQuoteSignals(bandId: string, quotes: readonly QuoteRef[]): Promise<Record<string, QuoteSignals> | null> {
  // Drafts too: one given to another client has a page, back to draft.
  const live = quotes.filter((q) => !['DECLINED', 'ARCHIVED'].includes(String(q.status).toUpperCase()));
  if (!live.length) return {};
  const ids = live.map((q) => q.id);
  try {
    const [links, activity, gigs] = await Promise.all([
      supabase.from('quote_links').select('id, quote_id, status, first_viewed_at, revoked_at, balance_sent_at, balance_paid_at').eq('band_id', bandId),
      readInChunks<ActivityRow>(ids, (chunk) =>
        supabase.from('quote_activity').select('quote_id, kind, body, created_at').in('quote_id', chunk).in('kind', KINDS).order('created_at', { ascending: true }) as unknown as PromiseLike<{ data: ActivityRow[] | null; error: unknown }>, 60),
      supabase.from('events').select('id, quote_id, status, event_date, created_at').eq('band_id', bandId).not('quote_id', 'is', null),
    ]);
    if (links.error || activity.error || gigs.error || !Array.isArray(links.data) || !Array.isArray(activity.data) || !Array.isArray(gigs.data)) return null;
    const byQuote = new Map((links.data as unknown as (QuoteLinkLike & { quote_id: string })[]).map((l) => [l.quote_id, l]));
    const lines = new Map<string, ActivityRow[]>();
    for (const a of activity.data) lines.set(a.quote_id, [...(lines.get(a.quote_id) ?? []), a]);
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
        const s = signalsOf(byQuote.get(q.id) ?? null, lines.get(q.id) ?? [], gig, gig ? priv.get(gig.id) ?? null : null);
        // Linked to a gig that is not in the band's rows: not "no gig yet".
        return [q.id, !gig && q.convertedToEventId ? { ...s, gig: 'unknown' as const } : s];
      }),
    );
  } catch {
    return null;
  }
}

/**
 * Which of these quotes have a client waiting for an answer: only the words, for Home (the list
 * reads the rest). Null: it could not be read.
 */
export async function getClientQuestions(ids: readonly string[]): Promise<Set<string> | null> {
  if (!ids.length) return new Set();
  try {
    const activity = await readInChunks<ActivityRow>([...ids], (chunk) =>
      supabase.from('quote_activity').select('quote_id, kind, body, created_at').in('quote_id', chunk).in('kind', KINDS).order('created_at', { ascending: true }) as unknown as PromiseLike<{ data: ActivityRow[] | null; error: unknown }>, 60);
    if (activity.error || !Array.isArray(activity.data)) return null;
    const lines = new Map<string, ActivityRow[]>();
    for (const a of activity.data) lines.set(a.quote_id, [...(lines.get(a.quote_id) ?? []), a]);
    return new Set([...lines].filter(([, of]) => signalsOf(null, of, null, null).question !== null).map(([id]) => id));
  } catch {
    return null;
  }
}
