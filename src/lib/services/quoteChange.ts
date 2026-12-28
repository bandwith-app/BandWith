/**
 * 352: an accepted quote is changed with the client's yes. Same quote, a new version, same gig: until they answer,
 * the quote, its gig and the money in stay as accepted; the change waits on the link (quote_links.change), and the
 * client's page shows what was and what would be. Before, the one way was a copy: another quote with another gig,
 * and the deposit left behind on the first.
 *
 * Nothing the client reads changes (the band's own notes, how to reach the client): saved as before, no question.
 */
import { supabase } from '@/lib/supabase';
import { getLocale, intlLocale, loadLocale, type Locale } from '@/lib/i18n';
import type { Quote } from '@/app/data/quotes';
import { pageChanges, type ChangedFact, type PageChange } from '@/quote/changes';
import type { ClientQuoteSnapshot } from '@/quote/types';
import { getBandPricing } from '@/lib/services/pricing';
import { buildClientQuoteSnapshot, keyAgainstPublished, publishQuoteLink, type QuoteLinkRow } from '@/lib/services/quoteLinks';
import { appQuoteToDbRecord, changedQuoteLineup, dbQuoteToAppQuote, isQuoteMovedError, quoteUpdateRecord, termsOfSave, updateQuote } from '@/lib/services/quotes';
import { currencySymbol } from '@/lib/currency';
import { formatQuoteMoney, roundCents, totalsForQuote } from '@/lib/services/quoteMath';
import { quoteChanged } from '@/lib/quoteChanged';
import { factName, said, type QuoteFact } from '@/lib/services/quoteVersion';

type T = (s: string, vars?: Record<string, string | number>) => string;

export interface PreparedChange {
  /** The quote as saved, the one the change starts from. */
  base: Partial<Quote>;
  next: Partial<Quote>;
  bandId: string;
  bandName: string;
  lang: Locale;
  changes: PageChange[];
  /** The page with the change, and the one accepted. */
  snapshot: ClientQuoteSnapshot;
  current: Partial<ClientQuoteSnapshot>;
  patch: Record<string, unknown>;
  /** What is put right at once, whatever they answer: how to reach the client, the band's own notes. */
  own: Record<string, unknown>;
  lineup: ReturnType<typeof changedQuoteLineup>;
  /** Their page is turned off: they can't be asked there. */
  linkOff: boolean;
  /** A change is waiting already: this one takes its place. */
  waiting: boolean;
  token: string | null;
}

/** Never part of what they are asked: saved on the quote itself. */
const OWN = ['client_name', 'client_email', 'client_phone', 'internal_notes', 'indoor_outdoor'];
/** The server works these out from the rest. */
const NOT_SENT = new Set(['edit_base_at', 'subtotal', 'discount_amount', 'net_amount', 'vat_amount', 'total', 'deposit_amount', 'status', 'sent_at', 'band_id', 'quote_number']);

/** The parts the price is made of, as the server adds them up (183, bw_quote_money_parts). */
function moneyParts(record: Record<string, unknown>): number {
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const moments = ((record.presentation as { selectedMoments?: { price?: unknown }[] } | null)?.selectedMoments ?? []).reduce((s, m) => s + n(m?.price), 0);
  const lines = ((record.custom_items as { amount?: unknown; quantity?: unknown }[] | null) ?? []).reduce((s, i) => s + roundCents(n(i.amount) * (i.quantity == null ? 1 : n(i.quantity))), 0);
  return ['travel_fee', 'accommodation_fee', 'meals_fee', 'sound_fee', 'lights_fee', 'backline_fee'].reduce((s, k) => s + roundCents(n(record[k])), roundCents(n(record.base_fee) + moments) + lines);
}
/** The quote with `typed` saved, its totals as the server will work them out: the subtotal moves by what its parts moved. */
export function withSavedTotals(base: Partial<Quote>, typed: Partial<Quote>, bandId: string): Partial<Quote> {
  const next = { ...base, ...typed };
  const moved = moneyParts(appQuoteToDbRecord(next, bandId) as Record<string, unknown>) - moneyParts(appQuoteToDbRecord(base, bandId) as Record<string, unknown>);
  const subtotal = Math.max(0, roundCents((Number(base.subtotal) || 0) + moved));
  const totals = totalsForQuote({ ...next, subtotal });
  return { ...next, subtotal, total: totals.total };
}

/** What saving `typed` over the accepted `base` would ask the client. Null: nothing they read changes. Throws when it can't be read. */
export async function prepareQuoteChange(base: Partial<Quote>, typed: Partial<Quote>, bandId: string, bandName = ''): Promise<PreparedChange | null> {
  if (!termsOfSave(typed, base).changed.some((k) => !OWN.includes(k))) return null;
  const { data, error } = await supabase.from('quote_links').select('token, lang, status, revoked_at, accepted_snapshot, change').eq('quote_id', String(base.id)).maybeSingle();
  if (error) throw error;
  const link = data as Pick<QuoteLinkRow, 'token' | 'lang' | 'status' | 'revoked_at' | 'accepted_snapshot' | 'change'> | null;
  const lang = (link?.lang ?? getLocale()) as Locale;
  await loadLocale(lang);
  const pricing = await getBandPricing(bandId);
  const next = withSavedTotals(base, typed, bandId);
  const theirs = link?.status === 'accepted' ? link.accepted_snapshot : null;
  const current = theirs ?? buildClientQuoteSnapshot(base, lang, pricing);
  const snapshot = await keyAgainstPublished(String(base.id), buildClientQuoteSnapshot(next, lang, pricing));
  if (current.contentKey && current.contentKey === snapshot.contentKey) return null;
  // Options with none picked yet: there is no one page to say yes to.
  if ((snapshot.options?.length ?? 0) > 1 && snapshot.options!.every((o) => o.choice)) return null;
  const changes = pageChanges(current, snapshot);
  if (!changes.length) return null;
  const record = quoteUpdateRecord(typed, bandId, base) as Record<string, unknown>;
  const own: Record<string, unknown> = {};
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    if (OWN.includes(k)) own[k] = v;
    else if (!NOT_SENT.has(k)) patch[k] = v;
  }
  return {
    base, next, bandId, bandName, lang, changes, snapshot, current, patch, own,
    lineup: changedQuoteLineup(typed.musicians, base.musicians ?? []),
    linkOff: !!link?.revoked_at,
    waiting: link?.change?.status === 'asked',
    token: link?.token ?? null,
  };
}

/** Why a change could not go in. `moved`: the quote isn't the one that was read. */
export type ChangeRefusal = 'moved' | 'gig_cancelled' | 'link_off' | 'paid_in_full' | 'below_received' | 'behind' | 'failed';
const REFUSALS: Record<string, ChangeRefusal> = { BWQ31: 'moved', BWQ32: 'gig_cancelled', BWQ33: 'link_off', BWQ35: 'paid_in_full', BWQ36: 'moved', BWQ37: 'below_received', BWQ09: 'behind' };
export const refusalOf = (e: unknown): ChangeRefusal => REFUSALS[String((e as { code?: string } | null)?.code ?? '')] ?? (isQuoteMovedError(e) ? 'moved' : 'failed');

export const refusalText = (why: ChangeRefusal, t: T): string => {
  switch (why) {
    case 'moved': return t('This quote was changed meanwhile, so nothing was saved. Check it, then try again.');
    case 'gig_cancelled': return t('The gig is canceled, so its quote can’t change.');
    case 'link_off': return t('The client’s link is turned off, so you can’t ask them there. If the change matters to them, tell them yourself.');
    case 'paid_in_full': return t('This gig is paid in full, so its price can’t change. Undo the payment first, then change it.');
    case 'below_received': return t('The client has already paid more than this price. Give back the difference and correct the payment first, then change it.');
    case 'behind': return t('The gig doesn’t say the same as this quote. Check the day and the time, then try again.');
    default: return t('The change was not saved. Try again.');
  }
};

export interface ChangeResult {
  ok: boolean;
  why?: ChangeRefusal;
  error?: unknown;
  /** Their page, to send it on. */
  token?: string | null;
  version?: number | null;
}

/** The PDF of the version they are asked about, after it is on their page: without it the page itself can be saved as one. */
async function changePdf(c: PreparedChange, at: ChangeResult): Promise<void> {
  if (!at.token || !at.version) return;
  try {
    const [{ generateQuotePdf, uploadQuotePdfForSharing }, { fetchBandPlan }, { madeWithMark }] = await Promise.all([
      import('@/lib/services/quotePdf'), import('@/lib/usePlan'), import('@/lib/planText'),
    ]);
    const plan = await fetchBandPlan(c.bandId).catch(() => null);
    const pdf = await generateQuotePdf(c.next as Quote, c.bandName, await getBandPricing(c.bandId), c.lang, { madeWith: madeWithMark(plan), asking: true });
    const url = await uploadQuotePdfForSharing(c.bandId, c.base.quoteNumber || 'DRAFT', pdf.pdfBlob, pdf.fileName);
    if (url) await publishQuoteLink(String(c.base.id), c.snapshot, c.lang, url, at.token, at.version);
  } catch (e) {
    console.warn('[quoteChange] PDF of the change not created:', e);
  }
}

/** Asks the client; `said`: they said yes already, by phone or in person, and it is recorded as that. */
export async function askQuoteChange(c: PreparedChange, saidYes = false): Promise<ChangeResult> {
  const id = String(c.base.id);
  let readAt = c.base.updatedAt ?? null;
  if (Object.keys(c.own).length) {
    const { data, error } = await updateQuote(id, { ...(c.own as object), ...(readAt ? { edit_base_at: readAt } : {}) } as Parameters<typeof updateQuote>[1], readAt);
    if (error) return { ok: false, why: refusalOf(error), error };
    readAt = data ? dbQuoteToAppQuote(data as never).updatedAt ?? null : null;
  }
  const { data, error } = await supabase.rpc('bw_quote_change_ask', {
    p_quote_id: id, p_patch: c.patch, p_lineup: c.lineup?.musicians ?? null, p_snapshot: c.snapshot, p_lang: c.lang, p_current: c.current, p_said: saidYes, p_read_at: readAt,
  });
  if (error) return { ok: false, why: refusalOf(error), error };
  quoteChanged(null);
  const done = data as { token?: string; version?: number } | null;
  const out: ChangeResult = { ok: true, token: done?.token ?? null, version: done?.version ?? null };
  if (!saidYes) void changePdf(c, out);
  return out;
}

/** The answer given by phone, or the question taken back. `stale`: the quote or its gig moved since, nothing was changed. */
export async function settleQuoteChange(quoteId: string, how: 'accept' | 'decline' | 'withdraw', version: number): Promise<{ done: boolean; reason: 'changed' | 'stale' | null; error?: unknown }> {
  const { data, error } = await supabase.rpc('bw_quote_change_settle', { p_quote_id: quoteId, p_action: how, p_version: version });
  if (error) return { done: false, reason: null, error };
  quoteChanged(null);
  const out = data as { done?: boolean; reason?: 'changed' | 'stale' | null } | null;
  return { done: !!out?.done, reason: out?.reason ?? null };
}

/** The new quote takes the first one's place: one gig, with the money that came in. */
export async function replaceFirstQuote(quoteId: string, firstId: string): Promise<{ done: boolean; eventId?: string | null; reason?: string | null; error?: unknown }> {
  const { data, error } = await supabase.rpc('bw_quote_replace', { p_quote_id: quoteId, p_first_id: firstId });
  if (error) return { done: false, error };
  quoteChanged(null);
  const out = data as { done?: boolean; event_id?: string | null; reason?: string | null } | null;
  return { done: !!out?.done, eventId: out?.event_id ?? null, reason: out?.reason ?? null };
}

/** Why the first quote stays: each with the way out. */
export const replaceRefusalText = (reason: string | null | undefined, t: T): string => {
  switch (reason) {
    case 'money_on_both': return t('Money is recorded on both gigs, so they can’t be put together. Undo one of the two payments first.');
    case 'money_on_copy': return t('The payment is recorded on this quote’s gig, and the first gig is the one that stays. Undo it here, record it on the first gig, then replace it.');
    case 'fee_paid_on_copy': return t('A musician’s fee is marked as paid on this quote’s gig. Mark it as not paid here, replace the first, then mark it as paid on the gig that stays.');
    case 'chat_on_copy': return t('The chat of this quote’s gig has messages, and they would be lost. Write what matters in the first gig’s chat, delete them here, then replace it.');
    case 'other_currency': return t('The first quote was paid in another currency, so they can’t be put together. Undo that payment first, then replace it.');
    case 'paid_in_full': return t('The first gig is paid in full at another price. Undo that payment first, then replace it.');
    case 'not_same': return t('The two quotes aren’t for the same client and day any more, so both stay.');
    case 'changed': return t('One of the two quotes changed meanwhile. Open them again and check.');
    default: return t('Not replaced. Try again.');
  }
};

const FACTS: Partial<Record<ChangedFact, QuoteFact>> = { conditions: 'cancellation' };
/** One change as a row: its name, what they accepted, what it would be. No values: it is only said that it changed. */
export function changeRow(c: PageChange, t: T, currency: string): { key: string; name: string; was: string | null; now: string | null } {
  const name = c.fact === 'conditions' ? t('Booking conditions') : factName((FACTS[c.fact] ?? c.fact) as QuoteFact, t);
  if (c.was === null && c.now === null) return { key: c.fact, name, was: null, now: null };
  const say = (v: string | number | null): string => {
    if ((c.fact === 'price' || c.fact === 'deposit') && v !== null) return formatQuoteMoney(Number(v), currencySymbol(currency), intlLocale());
    return said(c.fact as QuoteFact, v === null ? null : String(v), t);
  };
  return { key: c.fact, name, was: say(c.was), now: say(c.now) };
}

export interface FirstQuote {
  id: string;
  number: string;
  total: number;
  currency: string;
}
const key = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
/** The same client: the same email, else (with none on one of the two) the same name. */
const sameClient = (a: { name?: unknown; email?: unknown }, b: { name?: unknown; email?: unknown }) =>
  key(a.email) && key(b.email) ? key(a.email) === key(b.email) : !!key(a.name) && key(a.name) !== 'client' && key(a.name) === key(b.name);

/**
 * Another quote this client accepted for the same day, older than this one and with its gig still on: a copy accepted
 * next to its first makes two gigs of one night. Null when there is none. Throws when it can't be read.
 */
export async function findFirstQuote(quote: Partial<Quote>, bandId: string): Promise<FirstQuote | null> {
  if (!quote.eventDate || !bandId) return null;
  const { data, error } = await supabase
    .from('quotes')
    .select('id, quote_number, client_name, client_email, total, currency, created_at, converted_to_event_id, event_id')
    .eq('band_id', bandId).eq('status', 'accepted').eq('event_date', quote.eventDate);
  if (error) throw error;
  const rows = (data ?? []) as { id: string; quote_number: string | null; client_name: string | null; client_email: string | null; total: number | string | null; currency: string | null; created_at: string | null; converted_to_event_id: string | null; event_id: string | null }[];
  const mine = rows.find((r) => r.id === quote.id);
  const gigOf = (r: (typeof rows)[number]) => r.converted_to_event_id || r.event_id;
  const older = rows
    .filter((r) => mine && r.id !== mine.id && gigOf(r) && gigOf(r) !== gigOf(mine) && String(r.created_at) < String(mine.created_at) && sameClient({ name: r.client_name, email: r.client_email }, { name: mine.client_name, email: mine.client_email }))
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  if (!older.length) return null;
  const { data: gigs, error: gigError } = await supabase.from('events').select('id, status').in('id', older.map((r) => gigOf(r)!));
  if (gigError) throw gigError;
  const on = new Set(((gigs ?? []) as { id: string; status: string | null }[]).filter((g) => !/^cancell?ed$/i.test(String(g.status))).map((g) => g.id));
  const first = older.find((r) => on.has(gigOf(r)!));
  return first ? { id: first.id, number: first.quote_number || '', total: Number(first.total) || 0, currency: first.currency || quote.currency || 'USD' } : null;
}
