import { chatsGone } from '@/lib/chatsGone';
import { getEventPrivate } from '@/lib/services/eventPrivate';
import { readAllPages } from './allPages';
import { supabase, getSafeUser } from '../supabase';
import { onDeviceAccountLeaves } from '../deviceAccount';
import type {
  Quote as AppQuote,
  QuoteCustomItem,
  QuoteMusician as AppQuoteMusician,
  QuoteStatus as AppQuoteStatus,
} from '@/app/data/quotes';
import { normalizedQuoteOption, quoteMusicianFee, roundCents, roundPercent, totalsForQuote } from './quoteMath';
import { saveEventLineup, type LineupRow } from './eventMemberMoney';
import type { Event } from './events';
import { notifyEventMembersCreated } from './notifications';
import { acceptedPlaceBehind, giveGigAcceptedPlace } from './acceptedQuote';
import { inviteFees, sendOrKeepInvites } from '@/lib/eventInvites';
import { lineupNotice } from '@/lib/offline/lineupNotice';
import { isNoAnswer, isOfflineError } from '@/lib/offline/networkErrors';
import { personName } from '@/lib/personName';
import { newUuid } from '@/lib/uuid';
import { t } from '@/lib/i18n';
import { acceptedQuoteTotals, pipelineCount, pipelineIn, quotePipeline, type PipelineTotal } from '@/lib/quotePipeline';
import { bandCurrencyIfActive } from '@/lib/currency';
import { tellPriceSaved } from '@/lib/paidAmount';
import { nextAcceptedAs, termsChanged, type AcceptedAs } from '@/lib/acceptedAs';
import type { CustomService } from './pricing';
import { onBandPricingSaved } from './pricingEvents';
import { LINEUP_BY_HAND, clearLineupOwed, clearQuoteHoldFailed, lineupOwed, markQuoteHoldFailed, quotesOwingLineup } from '@/lib/quoteHoldFailed';
import { holdSavedQuote, sweepHoldsBriefly } from '@/lib/quoteSaveSteps';
import { quoteChanged } from '@/lib/quoteChanged';

// Types
export type QuoteStatus = 'draft' | 'sent' | 'viewed' | 'accepted' | 'declined' | 'expired' | 'negotiating' | 'archived';

export interface Quote {
  id: string;
  band_id: string;
  quote_number: string;
  status: QuoteStatus;
  
  // Client Info
  client_name: string;
  /** null clears it (183: an UPDATE drops undefined, so the old client's address stayed). */
  client_email?: string | null;
  client_phone?: string | null;
  client_company?: string;
  
  // Event Info
  event_name?: string;
  event_type?: string | null;
  event_date?: string;
  event_time_start?: string;
  event_time_end?: string;
  guest_count?: number;
  
  // Location
  venue_name?: string | null;
  venue_address?: string;
  venue_city?: string;
  venue_country?: string | null;
  indoor_outdoor?: 'indoor' | 'outdoor';
  
  // Performance
  performance_type?: string;
  set_duration_minutes?: number;
  number_of_sets?: number;
  break_duration_minutes?: number;
  genres?: string[];
  special_requests?: string;
  
  // Billing & VAT
  billing_country?: string;
  billing_address?: string;
  vat_number?: string;
  fiscal_code?: string;
  vat_rate?: number;
  vat_exempt?: boolean;
  reverse_charge?: boolean;
  
  // Pricing
  currency?: string;
  base_fee?: number;
  travel_included?: boolean;
  travel_fee?: number;
  travel_distance_km?: number;
  accommodation_needed?: boolean;
  accommodation_fee?: number;
  meals_included?: boolean;
  meals_fee?: number;
  sound_included?: boolean;
  sound_fee?: number;
  lights_included?: boolean;
  lights_fee?: number;
  backline_included?: boolean;
  backline_fee?: number;
  /**
   * 12-20 #122/#123: `name` is the line's name, `description` the text under it
   * (the name again when the line has none, as an app before this one reads it).
   * Rows saved before have only `description`, which was then the name.
   */
  custom_items?: Array<{ id: string; name?: string; description: string; amount: number; quantity: number }>;
  
  // Discounts
  discount_type?: 'none' | 'percentage' | 'fixed';
  discount_value?: number;
  discount_reason?: string;
  
  // Calculated Totals
  subtotal?: number;
  discount_amount?: number;
  net_amount?: number;
  vat_amount?: number;
  total?: number;
  
  // Terms
  valid_until?: string;
  deposit_required?: boolean;
  deposit_percentage?: number;
  deposit_due_date?: string;
  balance_due_date?: string;
  payment_methods?: string[];
  cancellation_policy?: string;
  cancellation_terms?: string;
  
  // Notes
  internal_notes?: string;
  client_notes?: string;
  special_terms?: string;
  
  // Tracking
  sent_at?: string;
  accepted_at?: string;
  viewed_at?: string;
  responded_at?: string;
  response_type?: 'accepted' | 'declined';
  rejection_reason?: string;
  converted_to_event_id?: string;

  // Wizard extras (migration 051): package options and PDF presentation
  options?: unknown[] | null;
  presentation?: Record<string, unknown> | null;
  deposit_amount?: number;

  // Meta
  created_by?: string;
  created_at: string;
  updated_at: string;
  /** Write-only (183 round 4): when the editing screen read the quote; the server clears it. */
  edit_base_at?: string | null;
}

export interface QuoteMusician {
  id: string;
  quote_id: string;
  user_id?: string;
  name: string;
  instrument?: string;
  fee?: number;
  is_external?: boolean;
  is_available?: boolean;
  created_at: string;
}

export interface QuoteWithMusicians extends Quote {
  musicians: QuoteMusician[];
  band?: {
    id: string;
    name: string;
    logo_url?: string;
  };
}

// ============================================
// OLD LINE NAMES (12-20 review 2, M1)
// ============================================

type StoredCustomItem = NonNullable<Quote['custom_items']>[number];
type ServiceNames = readonly Pick<CustomService, 'id' | 'name' | 'description'>[];

/**
 * The band's price-list services, read once per band for the session (a failed read is not kept,
 * so the next read tries again). Null when the list could not be read: lines stay as they are.
 */
const bandServicesCache = new Map<string, Promise<ServiceNames | null>>();
export const clearQuoteLineNamesCache = (): void => bandServicesCache.clear();
onDeviceAccountLeaves(clearQuoteLineNamesCache);
// Review 12-20 (3) L4: a saved price list is read again (a service renamed meanwhile).
onBandPricingSaved((bandId) => { bandServicesCache.delete(bandId); });
const bandServiceNames = (bandId: string): Promise<ServiceNames | null> => {
  let asked = bandServicesCache.get(bandId);
  if (!asked) {
    // Review (3) M1: only an answer read from the database is kept and used. getBandPricing never
    // rejects: offline it answers this device's copy or the defaults, which must neither name
    // lines nor stay in the cache.
    asked = import('./pricing')
      .then(async (m) => {
        const p = await m.getBandPricing(bandId);
        if (!p || m.isFallbackPricing(p) || m.isCachedPricing(p) || m.isNeverSavedPricing(p)) return null;
        return Array.isArray(p.custom_services) ? p.custom_services : null;
      })
      .catch(() => null);
    bandServicesCache.set(bandId, asked);
    void asked.then((list) => {
      if (!list && bandServicesCache.get(bandId) === asked) bandServicesCache.delete(bandId);
    });
  }
  return asked;
};

/** A line saved before #122/#123: no name of its own, and its text is a price-list service's description. */
const oldLineService = (ci: StoredCustomItem, services: ServiceNames | null | undefined) => {
  if (!services || textOrUndefined(ci.name)?.trim()) return null;
  const stored = textOrUndefined(ci.description)?.trim();
  if (!stored) return null;
  const srv = services.find((s) => s.id === ci.id);
  const srvText = textOrUndefined(srv?.description)?.trim();
  const srvName = textOrUndefined(srv?.name)?.trim();
  return srv && srvName && srvText && srvText === stored ? { name: srvName, description: srvText } : null;
};

/**
 * Review 12-20 (2) M1: old custom lines are named once, here, where quote rows are read for the
 * app, so every screen and every save gets the named line (a save wrote the description as the
 * line's name). Rows with no old line never ask for the price list; a price list that cannot be
 * read leaves the rows as they are (a quote read never fails because of it).
 */
export const nameOldCustomLines = async <T extends { band_id?: string | null; custom_items?: Quote['custom_items'] | null }>(
  rows: T[],
): Promise<T[]> => {
  try {
    const needs = (r: T) => Array.isArray(r?.custom_items) && r.custom_items.some((ci) => ci && !textOrUndefined(ci.name)?.trim() && textOrUndefined(ci.description)?.trim());
    if (!Array.isArray(rows) || !rows.some(needs)) return rows;
    const lists = new Map<string, ServiceNames | null>();
    for (const bandId of new Set(rows.filter(needs).map((r) => String(r.band_id || '')).filter(Boolean))) {
      lists.set(bandId, await bandServiceNames(bandId));
    }
    return rows.map((r) => {
      if (!needs(r)) return r;
      const list = lists.get(String(r.band_id || ''));
      if (!list) return r;
      return { ...r, custom_items: r.custom_items!.map((ci) => {
        const srv = oldLineService(ci, list);
        return srv ? { ...ci, ...srv } : ci;
      }) };
    });
  } catch {
    return rows;
  }
};

// ============================================
// QUOTES CRUD
// ============================================

export const getQuotes = async (
  bandId: string,
  options?: {
    status?: QuoteStatus | QuoteStatus[];
    fromDate?: string;
    toDate?: string;
    limit?: number;
  }
): Promise<{ data: Quote[] | null; error: Error | null }> => {
  try {
    const build = () => {
      let query = supabase
        .from('quotes')
        .select('*, musicians:quote_musicians(*)')
        .eq('band_id', bandId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false });

      if (options?.status) {
        if (Array.isArray(options.status)) {
          query = query.in('status', options.status);
        } else {
          query = query.eq('status', options.status);
        }
      }

      if (options?.fromDate) {
        query = query.gte('event_date', options.fromDate);
      }

      if (options?.toDate) {
        query = query.lte('event_date', options.toDate);
      }

      if (options?.limit) {
        query = query.limit(options.limit);
      }
      return query;
    };

    // Every page (walk N3): the list and its totals never stop at 1,000.
    const { data, error } = options?.limit ? await build() : await readAllPages<any>((from, to) => build().range(from, to));

    if (error) throw error;

    return { data: data ? await nameOldCustomLines(data as Quote[]) : data, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

export const getQuote = async (quoteId: string): Promise<{ data: QuoteWithMusicians | null; error: Error | null }> => {
  try {
    const { data: quote, error: quoteError } = await supabase
      .from('quotes')
      .select(`
        *,
        band:bands (
          id,
          name,
          logo_url
        )
      `)
      .eq('id', quoteId)
      .single();

    if (quoteError) throw quoteError;

    // Get quote musicians
    const { data: musicians, error: musiciansError } = await supabase
      .from('quote_musicians')
      .select('*')
      .eq('quote_id', quoteId);

    if (musiciansError) throw musiciansError;

    const [named] = await nameOldCustomLines([quote]);
    return {
      data: {
        ...named,
        musicians: musicians || [],
      },
      error: null,
    };
  } catch (error: any) {
    return { data: null, error };
  }
};

/**
 * Asks the database for the next per-band quote number (migration 043:
 * `generate_quote_number(p_band_id uuid)`, SECURITY DEFINER, admin-only, atomic counter).
 * If the database has not been migrated yet (function signature not found, PostgREST
 * PGRST202) it falls back to the legacy `generate_quote_number(band_prefix)`.
 * Never invents a number on the client: the DB number is the single source of truth.
 */
export const generateQuoteNumberForBand = async (
  bandId: string
): Promise<{ data: string | null; error: Error | null }> => {
  const { data, error } = await supabase.rpc('generate_quote_number', { p_band_id: bandId });
  if (!error && typeof data === 'string' && data) return { data, error: null };

  if (error && (error as any).code === 'PGRST202') {
    const legacy = await supabase.rpc('generate_quote_number', { band_prefix: 'BW' });
    if (!legacy.error && typeof legacy.data === 'string' && legacy.data) {
      return { data: legacy.data, error: null };
    }
    return { data: null, error: (legacy.error as any) || new Error('Could not generate a quote number') };
  }

  return { data: null, error: (error as any) || new Error('Could not generate a quote number') };
};

export const createQuote = async (
  quoteData: Partial<Quote>,
  musicians?: Omit<QuoteMusician, 'id' | 'quote_id' | 'created_at'>[]
): Promise<{ data: Quote | null; error: Error | null }> => {
  try {
    const { data: { user } } = await getSafeUser();
    if (!user) throw new Error('Not authenticated');
    if (!quoteData.band_id) throw new Error('A band is required to create a quote');

    // The quote number always comes from the database (any client-side number is replaced)
    const { data: quoteNumber, error: numberError } = await generateQuoteNumberForBand(quoteData.band_id);
    if (numberError || !quoteNumber) throw numberError || new Error('Could not generate a quote number');

    const { data: quote, error: insertError } = await supabase
      .from('quotes')
      .insert({
        ...quoteData,
        quote_number: quoteNumber,
        created_by: user.id,
      })
      .select()
      .single();

    if (insertError) throw insertError;

    // Add musicians if provided (12-20 #294: nobody twice)
    if (musicians && musicians.length > 0) {
      const { error: musiciansError } = await supabase
        .from('quote_musicians')
        .insert(
          uniqueMusicianRows(musicians).map(m => ({
            ...m,
            quote_id: quote.id,
          }))
        );

      if (musiciansError) {
        // Do not leave a half-written quote behind: remove it and report the failure
        const { error: cleanupError } = await supabase.from('quotes').delete().eq('id', quote.id);
        if (cleanupError) {
          console.error('Error removing quote after musicians insert failed:', cleanupError);
        }
        throw new Error(`Could not save the quote musicians: ${musiciansError.message || 'unknown error'}`);
      }
    }

    return { data: quote, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/** The quote is no longer the one the edit started from: nothing was written. */
const quoteMoved = () => Object.assign(new Error('Quote changed since it was opened'), { hint: 'BW_QUOTE_MOVED' });
export const isQuoteMovedError = (e: unknown): boolean => (e as { hint?: string } | null)?.hint === 'BW_QUOTE_MOVED';

export const updateQuote = async (
  quoteId: string,
  updates: Partial<Quote>,
  /** Only while the quote is still this version (`updated_at`): another one is refused (isQuoteMovedError). */
  onlyIf?: string | null,
): Promise<{ data: Quote | null; error: Error | null }> => {
  try {
    const run = async (u: Partial<Quote>) => {
      if (!onlyIf) return supabase.from('quotes').update(u).eq('id', quoteId).select().single();
      const r = await supabase.from('quotes').update(u).eq('id', quoteId).eq('updated_at', onlyIf).select();
      if (r.error) return { data: null, error: r.error };
      if (!r.data?.length) throw quoteMoved();
      return { data: r.data[0], error: null };
    };
    let { data, error } = await run(updates);
    // A database before 183 has no edit_base_at: the same edit without it.
    // Round 6: and with the totals the app worked out (that database has no
    // bw_quote_totals trigger, so it would keep the old ones).
    if (error && updates.edit_base_at && /edit_base_at/.test(error.message || '')) {
      const { edit_base_at: _base, ...rest } = updates;
      ({ data, error } = await run({ ...rest, ...(compatTotals.get(updates) || {}) }));
    }

    if (error) throw error;

    return { data: data ? (await nameOldCustomLines([data as Quote]))[0] : data, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/**
 * Undo of "Mark as sent" (Dec 20 feedback 158, review M3, round 2 L-4): back to draft only
 * while the quote is still the one that was sent: still `sent`, and with the same `sent_at`
 * when given (a re-send since is a different send). Changed since (viewed, answered, edited,
 * sent again): `changed`, and nothing is written. A quote that is gone, or that RLS no longer
 * lets this account change, is an error, not "changed".
 */
export const undoQuoteSent = async (
  quoteId: string,
  sentAt?: string | null,
): Promise<{ data: Quote | null; changed: boolean; gone?: boolean; error: Error | null }> => {
  try {
    let q = supabase.from('quotes').update({ status: 'draft', sent_at: null }).eq('id', quoteId).eq('status', 'sent');
    if (sentAt) q = q.eq('sent_at', sentAt);
    const { data, error } = await q.select();
    if (error) throw error;
    const row = (Array.isArray(data) ? data[0] : data) as Quote | undefined;
    if (row) return { data: row, changed: false, error: null };
    // Nothing written: the quote changed, or it is gone / not ours to change.
    const { data: now, error: readError } = await supabase.from('quotes').select('id').eq('id', quoteId).maybeSingle();
    if (readError) throw readError;
    if (!now) return { data: null, changed: false, gone: true, error: new Error('The quote was deleted, or you can no longer change it') };
    return { data: null, changed: true, error: null };
  } catch (error: any) {
    return { data: null, changed: false, error };
  }
};

const isMissingRpc = (err: { code?: string; message?: string } | null): boolean =>
  !!err && (err.code === 'PGRST202' || err.code === '42883' || /could not find the function/i.test(err.message || ''));

/**
 * Saves an edited quote's lineup (its `quote_musicians` rows) in one
 * transaction (bw_quote_save_musicians, migration 185) and returns the rows
 * saved, so the edit screens show what is stored. Editing a quote used to
 * write only the `quotes` row: the old names and fees came back on reload
 * and went into the gig made from the quote.
 */
export const saveQuoteMusicians = async (
  quoteId: string,
  musicians: Omit<QuoteMusician, 'id' | 'quote_id' | 'created_at'>[],
): Promise<{ data: QuoteMusician[] | null; error: Error | null }> => {
  const payload = musicians.map((m) => ({
    user_id: m.user_id ?? null,
    name: m.name,
    instrument: m.instrument ?? null,
    fee: roundCents(Number(m.fee) || 0),
    is_external: !!m.is_external,
    is_available: m.is_available !== false,
  }));
  const { data, error } = await supabase.rpc('bw_quote_save_musicians', { p_quote_id: quoteId, p_musicians: payload });
  if (error && isMissingRpc(error)) {
    // Database before 185: the same rows, written directly (admins only by
    // RLS). The new rows go in first and the old ones go after, by id: a
    // connection lost in between leaves the old lineup (or both), never none.
    const old = await supabase.from('quote_musicians').select('id').eq('quote_id', quoteId);
    if (old.error) return { data: null, error: new Error(old.error.message) };
    const oldIds = ((old.data || []) as { id: string }[]).map((r) => r.id);
    let saved: QuoteMusician[] = [];
    if (payload.length > 0) {
      const ins = await supabase.from('quote_musicians').insert(payload.map((m) => ({ ...m, quote_id: quoteId }))).select();
      if (ins.error) return { data: null, error: new Error(ins.error.message) };
      saved = (ins.data || []) as QuoteMusician[];
    }
    if (oldIds.length > 0) {
      const del = await supabase.from('quote_musicians').delete().eq('quote_id', quoteId).in('id', oldIds);
      if (del.error) {
        // Take the new rows back (best effort): the quote keeps its old lineup.
        if (saved.length > 0) await supabase.from('quote_musicians').delete().in('id', saved.map((r) => r.id));
        return { data: null, error: new Error(del.error.message) };
      }
    }
    return { data: saved, error: null };
  }
  if (error) return { data: null, error: new Error(error.message) };
  return { data: (Array.isArray(data) ? data : []) as QuoteMusician[], error: null };
};

export interface QuoteLineupSaved {
  musicians: QuoteMusician[];
  /** The gig holding the quote's date, when there is one. */
  eventId: string | null;
  /** Its lineup was saved in the same transaction (it is tentative). */
  synced: boolean;
  /** It was confirmed meanwhile: its lineup was left as it is. */
  confirmed: boolean;
}

/**
 * #293 round 4: an edited quote's lineup and the lineup of the tentative
 * gig that holds its date, in one transaction (bw_quote_save_lineup, 185):
 * a musician replaced on the quote leaves the gig, so confirming the quote
 * never confirms the old lineup. Before round 4's 185 the quote's lineup
 * alone (synced false): the caller keeps the gig in step as before.
 */
export const saveQuoteLineup = async (
  quoteId: string,
  musicians: Omit<QuoteMusician, 'id' | 'quote_id' | 'created_at'>[],
  /**
   * Round 5: the lineup the editor opened with. The server refuses the save
   * when someone else changed the lineup meanwhile (40001), so a removed
   * musician or an old fee never comes back. Null: not known (no check).
   */
  base?: Omit<QuoteMusician, 'id' | 'quote_id' | 'created_at'>[] | null,
): Promise<{ data: QuoteLineupSaved | null; error: Error | null }> => {
  const rows = (list: Omit<QuoteMusician, 'id' | 'quote_id' | 'created_at'>[]) => list.map((m) => ({
    user_id: m.user_id ?? null,
    name: m.name,
    instrument: m.instrument ?? null,
    fee: roundCents(Number(m.fee) || 0),
    is_external: !!m.is_external,
    is_available: m.is_available !== false,
  }));
  const payload = rows(musicians);
  const { data, error } = await supabase.rpc('bw_quote_save_lineup', {
    p_quote_id: quoteId,
    p_musicians: payload,
    ...(Array.isArray(base) ? { p_base: rows(base) } : {}),
  });
  if (error && isMissingRpc(error)) {
    const alone = await saveQuoteMusicians(quoteId, musicians);
    return alone.data
      ? { data: { musicians: alone.data, eventId: null, synced: false, confirmed: false }, error: null }
      : { data: null, error: alone.error };
  }
  if (error) return { data: null, error: new Error(error.message) };
  const r = (data || {}) as { musicians?: QuoteMusician[]; event_id?: string | null; synced?: boolean; confirmed?: boolean };
  return {
    data: { musicians: Array.isArray(r.musicians) ? r.musicians : [], eventId: r.event_id ?? null, synced: !!r.synced, confirmed: !!r.confirmed },
    error: null,
  };
};

/**
 * #293 round 6: the lineup was changed by someone else while the editor was
 * open (bw_quote_lineup_current, 185: 40001, hint BW_LINEUP_CHANGED).
 * Nothing was saved: the quote and its lineup are reloaded.
 */
export const isLineupChangedError = (e: unknown): boolean => {
  const x = e as { code?: string; hint?: string; message?: string } | null;
  return !!x && (x.hint === 'BW_LINEUP_CHANGED' || /BW_LINEUP_CHANGED/.test(String(x.message || '')));
};

/** An error that keeps the server's code and hint (the screens read them). */
const rpcError = (error: { message?: string; code?: string; hint?: string; details?: string }) =>
  Object.assign(new Error(error.message || 'Request failed'), { code: error.code, hint: error.hint, details: error.details });

/**
 * #293 round 6: an edited quote and its changed lineup in one call
 * (bw_quote_save_with_lineup, 185), so neither is saved without the other.
 * Written one after the other, a quote saved over a lineup someone else
 * changed kept their removed musician's fee in its total while the lineup
 * was refused, and every retry was refused again. `lineup` null: only the
 * quote (updateQuote, as before). A database without the function: the two
 * calls of round 5. `onlyIf`: updateQuote's; with a lineup it is checked under the quote's lock, in the
 * same transaction (bw_quote_save_current, 342), or on a database before 342 read just before the call.
 */
export const saveQuoteWithLineup = async (
  quoteId: string,
  updates: Partial<Quote>,
  lineup: ReturnType<typeof changedQuoteLineup>,
  onlyIf?: string | null,
): Promise<{ data: Quote | null; lineup: QuoteLineupSaved | null; error: Error | null; lineupError?: Error | null }> => {
  if (!lineup) {
    const r = await updateQuote(quoteId, updates, onlyIf);
    return { data: r.data, lineup: null, error: r.error };
  }
  const rows = (list: Omit<QuoteMusician, 'id' | 'quote_id' | 'created_at'>[]) => list.map((m) => ({
    user_id: m.user_id ?? null,
    name: m.name,
    instrument: m.instrument ?? null,
    fee: roundCents(Number(m.fee) || 0),
    is_external: !!m.is_external,
    is_available: m.is_available !== false,
  }));
  const args = {
    p_quote_id: quoteId,
    p_updates: updates,
    p_musicians: rows(lineup.musicians),
    ...(Array.isArray(lineup.base) ? { p_base: rows(lineup.base) } : {}),
  };
  const checked = onlyIf ? await supabase.rpc('bw_quote_save_current', { ...args, p_read_at: onlyIf }) : null;
  const before342 = !checked || isMissingRpc(checked.error);
  if (onlyIf && before342) {
    const { data: now, error: unread } = await supabase.from('quotes').select('updated_at').eq('id', quoteId).maybeSingle();
    if (unread) return { data: null, lineup: null, error: rpcError(unread) };
    if (now?.updated_at !== onlyIf) return { data: null, lineup: null, error: quoteMoved() };
  }
  const { data, error } = before342 ? await supabase.rpc('bw_quote_save_with_lineup', args) : checked;
  if (error && isMissingRpc(error)) {
    const q = await updateQuote(quoteId, updates);
    if (q.error || !q.data) return { data: null, lineup: null, error: q.error };
    const l = await saveQuoteLineup(quoteId, lineup.musicians, lineup.base);
    return { data: q.data, lineup: l.data, error: null, lineupError: l.error };
  }
  // No quote to save on: gone, or no longer this person's to change. The editor reads it again and says which.
  if (error && onlyIf && error.code === 'P0002') return { data: null, lineup: null, error: quoteMoved() };
  if (error) return { data: null, lineup: null, error: rpcError(error) };
  const r = (data || {}) as { quote?: Quote; lineup?: { musicians?: QuoteMusician[]; event_id?: string | null; synced?: boolean; confirmed?: boolean } };
  const l = r.lineup || {};
  return {
    data: r.quote ? (await nameOldCustomLines([r.quote]))[0] : null,
    lineup: { musicians: Array.isArray(l.musicians) ? l.musicians : [], eventId: l.event_id ?? null, synced: !!l.synced, confirmed: !!l.confirmed },
    error: r.quote ? null : new Error('Quote not saved'),
  };
};

/**
 * Deletes a quote and the tentative calendar event that holds its date (made
 * with the quote: converted_to_event_id, or events.quote_id). Only while that
 * event is still tentative: a gig confirmed from the quote stays.
 * `eventError`: the quote is gone but its event could not be deleted.
 */
export const deleteQuote = async (quoteId: string): Promise<{ error: Error | null; eventError?: Error | null }> => {
  try {
    // The tentative event, found before the quote goes (the FK clears the link).
    const { data: link } = await supabase
      .from('quotes')
      .select('converted_to_event_id')
      .eq('id', quoteId)
      .maybeSingle();
    const heldId = (link as { converted_to_event_id?: string | null } | null)?.converted_to_event_id || null;

    // Return the deleted id: RLS silently filters rows, so 0 rows means "not allowed / not found"
    const { data, error } = await supabase
      .from('quotes')
      .delete()
      .eq('id', quoteId)
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error('Quote not found or you do not have permission to delete it');
    }
    clearQuoteHoldFailed(quoteId);
    clearLineupOwed(quoteId);

    let eventError: Error | null = null;
    // A gig on hold made for it whose reply was lost: nothing points at it, only its id kept here.
    await sweepHoldsBriefly();
    const byId = heldId
      ? await supabase.from('events').delete().eq('id', heldId).eq('status', 'tentative').select('id')
      : { data: null, error: null };
    if (byId.error) eventError = new Error(byId.error.message);
    const byQuote = await supabase.from('events').delete().eq('quote_id', quoteId).eq('status', 'tentative').select('id');
    if (byQuote.error && !eventError) eventError = new Error(byQuote.error.message);
    // The chat of a gig on hold went with it; a confirmed gig stays, and its chat too.
    const wentToo = [byId.data, byQuote.data].flatMap((rows) => (Array.isArray(rows) ? rows : [])).map((e) => (e as { id: string }).id);
    if (wentToo.length) chatsGone({ eventIds: wentToo });
    if (eventError) console.warn('[quotes] quote deleted, but its tentative event was not:', eventError);

    return { error: null, eventError };
  } catch (error: any) {
    return { error };
  }
};

// ============================================
// QUOTE ACTIONS
// ============================================

/** Review (3) M2: a row a status action returns is named like every other quote row read. */
const namedRow = async (row: Quote | null): Promise<Quote | null> => (row ? (await nameOldCustomLines([row]))[0] : row);

/**
 * A draft that went out is Sent; only a draft. The screen's copy may be behind (two devices, a sheet that was not
 * told, a request that arrives late), so a quote already sent, opened or answered is left alone: it comes back as it
 * really is, with `sent` false, and the caller shows that.
 * Only the status: the email to the client goes from the share sheet (QuoteShareModal → send-email edge function).
 */
export const sendQuote = async (quoteId: string): Promise<{ data: Quote | null; error: Error | null; sent?: boolean }> => {
  try {
    const { data, error } = await supabase
      .from('quotes')
      .update({
        status: 'sent',
        sent_at: new Date().toISOString(),
      })
      .eq('id', quoteId)
      // No status yet is a draft (dbQuoteToAppQuote).
      .or('status.is.null,status.eq.draft')
      .select()
      .maybeSingle();

    if (error) throw error;
    if (data) return { data: await namedRow(data), error: null, sent: true };

    const now = await getQuote(quoteId);
    if (now.error) throw now.error;
    // Still a draft and not written: not this account's to change.
    if (!now.data || (now.data.status || 'draft') === 'draft') throw new Error('Quote not found or you do not have permission to change it');
    return { data: now.data, error: null, sent: false };
  } catch (error: any) {
    return { data: null, error };
  }
};

export const markQuoteViewed = async (quoteId: string): Promise<{ error: Error | null }> => {
  try {
    const { error } = await supabase
      .from('quotes')
      .update({
        status: 'viewed',
        viewed_at: new Date().toISOString(),
      })
      .eq('id', quoteId)
      .eq('status', 'sent'); // Only update if currently 'sent'

    if (error) throw error;

    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

/**
 * The client answered by phone or in person: their quote page (migration
 * 099) shows the answer too and stops offering Accept / Decline (migration
 * 105). The quote itself is already updated; a quote without a client link
 * has nothing to do. 12-20 #143: a page that could not be updated is
 * returned as an error, so the admin is told (and can try again).
 */
export const recordOutcomeOnClientLink = async (quoteId: string, outcome: 'accepted' | 'declined', reason?: string): Promise<Error | null> => {
  try {
    const { error } = quoteChanged(await supabase.rpc('bw_quote_link_set_outcome', {
      p_quote_id: quoteId,
      p_outcome: outcome,
      p_reason: reason ?? null,
    }));
    if (!error) return null;
    console.warn('[quotes] the client page was not updated:', error);
    return asError(error);
  } catch (err) {
    console.warn('[quotes] the client page was not updated:', err);
    return asError(err);
  }
};
/**
 * 12-20 #143 (review L14): "Try again" on a client page that was not updated:
 * the quote's answer is read again first. When it changed meanwhile (another
 * admin, or the client), nothing is written: 'changed'. Otherwise as
 * recordOutcomeOnClientLink, with the decline's reason: null when the page
 * shows it, or the error.
 */
export const retryOutcomeOnClientLink = async (quoteId: string, outcome: 'accepted' | 'declined'): Promise<Error | null | 'changed'> => {
  // Review 2, L-e: bw_quote_link_set_outcome is from merged migrations (105,
  // 187), so the answer is checked here, not in the function. The decline's
  // reason is read with it, so the retry keeps it on the client's page.
  let reason: string | undefined;
  try {
    const { data, error } = await supabase.from('quotes').select('status, rejection_reason').eq('id', quoteId).maybeSingle();
    if (error) return asError(error);
    const row = data as { status?: string; rejection_reason?: string | null } | null;
    if (String(row?.status || '').toLowerCase() !== outcome) return 'changed';
    if (outcome === 'declined' && row?.rejection_reason) reason = row.rejection_reason;
  } catch (err) {
    return asError(err);
  }
  return recordOutcomeOnClientLink(quoteId, outcome, reason);
};
/** An Error (from any realm) as it is, anything else wrapped with its message. */
const asError = (e: unknown): Error =>
  e && typeof (e as Error).message === 'string' && typeof (e as Error).name === 'string'
    ? (e as Error)
    : new Error(String((e as { message?: string } | null)?.message || e || 'not updated'));

/** As 294 on a database before it: only an open quote takes the band's record; one answered since is left as it is (BWQ21). */
const OPEN_FOR_ANSWER: QuoteStatus[] = ['sent', 'viewed', 'negotiating'];
const answeredMeanwhile = () => Object.assign(new Error('This quote was answered meanwhile'), { code: 'BWQ21' });

/**
 * The quote marked accepted, as before 294 (a database without bw_quote_mark_outcome).
 * 12-20 #142: its date on hold is confirmed through the shared step (168/261)
 * and the result is read: `gig.confirmed` false says the gig is still on hold.
 */
export const acceptQuote = async (
  quoteId: string,
): Promise<{ data: Quote | null; error: Error | null; gig?: { eventId: string; confirmed: boolean } | null; pageError?: Error | null }> => {
  try {
    const { data, error } = await supabase
      .from('quotes')
      .update({
        status: 'accepted',
        accepted_at: new Date().toISOString(),
        responded_at: new Date().toISOString(),
        response_type: 'accepted',
      })
      .eq('id', quoteId)
      .in('status', OPEN_FOR_ANSWER)
      .select()
      .maybeSingle();

    if (error) throw error;
    if (!data) throw answeredMeanwhile();

    const pageError = await recordOutcomeOnClientLink(quoteId, 'accepted');
    // The tentative event created with the quote becomes a confirmed gig
    // (the database trigger notifies the lineup). 12-20 #142: its own step,
    // with its own result, never taken for granted.
    let gig: { eventId: string; confirmed: boolean } | null = null;
    if (data?.converted_to_event_id) {
      const { data: res, error: evErr } = quoteChanged(await supabase.rpc('bw_quote_confirm_gig', { p_quote_id: quoteId }));
      if (evErr) console.warn('[quotes] accepted, but the event was not confirmed:', evErr);
      const r = (res || {}) as { event_id?: string | null; confirmed?: boolean };
      gig = { eventId: r.event_id || data.converted_to_event_id, confirmed: !evErr && r.confirmed === true };
    }

    return { data: await namedRow(data), error: null, gig, pageError };
  } catch (error: any) {
    return { data: null, error };
  }
};

export const declineQuote = async (
  quoteId: string,
  reason?: string
): Promise<{ data: Quote | null; error: Error | null; pageError?: Error | null }> => {
  try {
    const { data, error } = await supabase
      .from('quotes')
      .update({
        status: 'declined',
        responded_at: new Date().toISOString(),
        response_type: 'declined',
        rejection_reason: reason,
      })
      .eq('id', quoteId)
      .in('status', OPEN_FOR_ANSWER)
      .select()
      .maybeSingle();

    if (error) throw error;
    if (!data) throw answeredMeanwhile();
    const pageError = await recordOutcomeOnClientLink(quoteId, 'declined', reason);

    return { data: await namedRow(data), error: null, pageError };
  } catch (error: any) {
    return { data: null, error };
  }
};

/** 294 (12-20 #144): the handle on a step's Undo (its history row's id, and what the app shows); the before-state is the server's. */
export type QuoteOutcomeUndo = Record<string, unknown>;

/** Why a gig can never be confirmed from its quote: cancelled, no longer on hold, or already played. */
export type GigNotConfirmedReason = 'cancelled' | 'not_on_hold' | 'played';
const knownGigReason = (r: unknown): GigNotConfirmedReason | undefined =>
  r === 'cancelled' || r === 'not_on_hold' || r === 'played' ? r : undefined;

export interface QuoteOutcomeResult {
  quote: Quote;
  /** The quote's gig after the answer (null: no gig yet). A yes confirms it, or says it could not (and why, when it never can). */
  gig: { eventId: string; confirmed: boolean; reason?: GigNotConfirmedReason } | null;
  /** The gig is confirmed, but the lineup it was still owed could not be added. */
  lineupError?: boolean;
  /** For its Undo (null: a database before 294, no Undo). */
  undo: QuoteOutcomeUndo | null;
  /** The client's page did not take the answer (#143; only a database before 294: there it is one step). */
  pageError?: Error | null;
}

const rpcMissing = (e: unknown): boolean => {
  const code = (e as { code?: string } | null)?.code;
  return code === 'PGRST202' || code === '42883';
};

/** BWQ21 (294): the client, or another admin, answered meanwhile: nothing was written. */
export const isAnsweredMeanwhileError = (e: unknown): boolean => (e as { code?: string } | null)?.code === 'BWQ21';

/**
 * 12-20 #142 #144: "Accepted" / "Declined" (the client answered by phone or in
 * person), one server step (294): the quote, the client's page, then for a yes
 * the quote's gig, each with its result, and the record its Undo needs.
 */
export const markQuoteOutcome = async (
  quoteId: string,
  outcome: 'accepted' | 'declined',
  reason?: string,
): Promise<{ data: QuoteOutcomeResult | null; error: Error | null }> => {
  try {
    // Confirming adds nobody (261), and an accepted quote can't be saved again.
    const owed = outcome === 'accepted' && (await payOwedLineup(quoteId));
    const { data, error } = quoteChanged(await supabase.rpc('bw_quote_mark_outcome', { p_quote_id: quoteId, p_outcome: outcome, p_reason: reason ?? null }));
    if (error && rpcMissing(error)) {
      // A database before 294: the old writes, the gig's result read, no Undo.
      const old: { data: Quote | null; error: Error | null; gig?: { eventId: string; confirmed: boolean } | null; pageError?: Error | null } =
        outcome === 'accepted' ? await acceptQuote(quoteId) : await declineQuote(quoteId, reason);
      if (old.error || !old.data) throw old.error || new Error('The answer was not recorded');
      return { data: { quote: old.data, gig: old.gig ?? null, undo: null, ...(owed && old.gig?.confirmed ? { lineupError: true } : {}), ...(old.pageError ? { pageError: old.pageError } : {}) }, error: null };
    }
    if (error) throw error;
    const r = (data || {}) as { quote?: Quote; gig?: { event_id?: string | null; confirmed?: boolean; reason?: string | null } | null; undo?: QuoteOutcomeUndo | null };
    if (!r.quote) throw new Error('The answer was not recorded');
    // Answered: a gig that an earlier try left on hold with no reply goes, whether the quote has its gig or not.
    await sweepHoldsBriefly();
    return {
      data: {
        quote: (await namedRow(r.quote)) as Quote,
        gig: r.gig?.event_id
          ? { eventId: r.gig.event_id, confirmed: r.gig.confirmed === true, ...(knownGigReason(r.gig.reason) ? { reason: knownGigReason(r.gig.reason) } : {}) }
          : null,
        undo: r.undo && typeof r.undo === 'object' ? r.undo : null,
        ...(owed && r.gig?.confirmed === true ? { lineupError: true } : {}),
      },
      error: null,
    };
  } catch (error: any) {
    return { data: null, error };
  }
};

/**
 * Its Undo. undone false: the quote, its page or its gig changed since
 * (reason 'changed'), or the tap is more than 10 minutes old (reason 'too_late');
 * nothing was undone. The record only names the step: its before-state is the server's.
 */
export const undoQuoteOutcome = async (
  quoteId: string,
  undo: QuoteOutcomeUndo,
): Promise<{ data: { undone: boolean; quote: Quote | null; reason?: 'changed' | 'too_late' } | null; error: Error | null }> => {
  try {
    const { data, error } = quoteChanged(await supabase.rpc('bw_quote_outcome_undo', { p_quote_id: quoteId, p_undo: undo }));
    if (error) throw error;
    const r = (data || {}) as { undone?: boolean; quote?: Quote | null; reason?: string };
    return { data: { undone: r.undone === true, quote: await namedRow(r.quote ?? null), ...(r.undone !== true && r.reason === 'too_late' ? { reason: 'too_late' as const } : {}) }, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/** Why "Revert to quote" was refused (294). */
export type RevertRefusal = 'deposit_paid' | 'paid' | 'played' | 'not_confirmed' | 'unknown';

/**
 * 12-20 #144 #161: Event Detail's "Revert to quote" (294). A yes the band
 * recorded itself goes back with the gig; the client's own yes stays
 * (quoteKept). Refused with its reason: a deposit paid, a gig played, not a
 * confirmed gig any more. A database before 294: 264's step, no reason.
 */
export const revertEventToQuote = async (ev: { eventId: string }): Promise<{ undone: boolean; reason?: RevertRefusal; quoteKept?: boolean }> => {
  const { data, error } = quoteChanged(await supabase.rpc('bw_event_revert_to_quote', { p_event_id: ev.eventId }));
  if (error && rpcMissing(error)) {
    const undone = await unconfirmQuoteEvent(ev);
    return undone ? { undone } : { undone, reason: 'unknown' };
  }
  if (error) throw error;
  const r = (data || {}) as { undone?: boolean; reason?: string; quote_kept?: boolean };
  if (r.undone === true) return { undone: true, quoteKept: r.quote_kept === true };
  const known: RevertRefusal[] = ['deposit_paid', 'paid', 'played', 'not_confirmed'];
  return { undone: false, reason: known.includes(r.reason as RevertRefusal) ? (r.reason as RevertRefusal) : 'unknown' };
};

export const duplicateQuote = async (quoteId: string): Promise<{ data: Quote | null; error: Error | null }> => {
  try {
    // Get original quote
    const { data: original, error: fetchError } = await getQuote(quoteId);
    if (fetchError || !original) throw fetchError || new Error('Quote not found');

    // Create new quote without id and with reset status
    const { id, quote_number, status, sent_at, viewed_at, responded_at, response_type, rejection_reason, converted_to_event_id, created_by, created_at, updated_at, musicians, band, ...rest } = original;
    // Re-audit #7 (final audit 12-18): 268's gig_retired_at belongs to the original's deleted gig;
    // copied, it would hide the new booking's "create the gig" and "Date confirmed" cards.
    // Audit of #754, L6: nor the original's answer and its deposit's due date (the client's page would show it, past already).
    const { gig_retired_at: _retired, accepted_at: _accepted, deposit_due_date: _depositDue, ...quoteData } = rest as typeof rest & {
      gig_retired_at?: string | null;
      accepted_at?: string | null;
      deposit_due_date?: string | null;
    };

    // Review 12-20 #1: a copy is a new offer, valid from today for the original's validity
    // (an expired original's date, copied, sent the copy out already expired).
    // The validity lives in presentation.validityDays (PRESENTATION_KEYS), not in a column.
    const savedDays = Number((quoteData.presentation as { validityDays?: unknown } | null | undefined)?.validityDays);
    const days = Number.isFinite(savedDays) && savedDays > 0 ? Math.round(savedDays) : 30;
    const until = new Date();
    until.setDate(until.getDate() + days);
    const validUntil = `${until.getFullYear()}-${String(until.getMonth() + 1).padStart(2, '0')}-${String(until.getDate()).padStart(2, '0')}`;

    // 12-20 #126: the copy is a new booking. It waits for its own date (no date
    // held for it yet: the band is asked once one is picked, holdQuoteDate) and
    // never carries the option the original's client chose (245), nor what they had accepted.
    const { acceptedOptionId: _chosen, acceptedAs: _was, ...presentation } = (quoteData.presentation || {}) as Record<string, unknown>;
    const name = String(quoteData.event_name || '').trim();
    const { data, error } = await createQuote(
      {
        ...quoteData,
        event_name: name ? t('{name} (copy)', { name }) : quoteData.event_name,
        event_date: undefined,
        presentation: Object.keys(presentation).length > 0 ? presentation : null,
        status: 'draft',
        valid_until: validUntil,
      },
      musicians?.map(({ id, quote_id, created_at, ...m }) => m)
    );

    if (error) throw error;

    return { data, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/**
 * The lineup of a gig made from a quote: the quote's musicians with an
 * account, each with their role and fee (the creator is confirmed, the others
 * are asked). Musicians without an account (external, typed by name) can't
 * be added to a gig, and a person listed twice counts once.
 */
export const lineupFromQuoteMusicians = (
  musicians: Pick<QuoteMusician, 'user_id' | 'instrument' | 'fee'>[] | null | undefined,
  creatorId?: string | null,
): LineupRow[] => {
  const seen = new Set<string>();
  const rows: LineupRow[] = [];
  for (const m of Array.isArray(musicians) ? musicians : []) {
    if (!m || !isUuid(m.user_id) || seen.has(m.user_id)) continue;
    seen.add(m.user_id);
    rows.push({
      user_id: m.user_id,
      role: (m.instrument || '').trim() || 'Musician',
      fee: roundCents(quoteMusicianFee(m)),
      status: m.user_id === creatorId ? 'confirmed' : 'pending',
    });
  }
  return rows;
};

type Reach = Partial<Pick<AppQuote, 'clientEmail' | 'clientPhone' | 'clientCompany'>>;
/** Ninth walk F3: how to reach the client, kept on the gig a quote holds. Only what the quote says. */
export const contactOfQuote = (q: Reach): { client_email?: string; client_phone?: string; client_company?: string } =>
  Object.fromEntries(
    Object.entries({ client_email: q.clientEmail?.trim(), client_phone: q.clientPhone?.trim(), client_company: q.clientCompany?.trim() }).filter(([, v]) => v),
  );

/** The same, over a gig there already: what was typed on the gig stays; what it had from the quote follows the quote. */
const contactOverGig = async (eventId: string, q: Reach, before?: Reach | null) => {
  const next: Record<string, string> = contactOfQuote(q);
  if (!Object.keys(next).length) return next;
  const was: Record<string, string> = contactOfQuote(before ?? {});
  const read = await getEventPrivate([eventId]).catch(() => null);
  // Not read: nothing of the gig's is written over.
  if (!read || read.error) return {};
  const own = read.data[0]?.private ?? {};
  return Object.fromEntries(Object.entries(next).filter(([col]) => !String(own[col] ?? '').trim() || own[col] === was[col]));
};

/**
 * #293 round 3: a quote edited from Quotes keeps the tentative event that
 * holds its date in step (the event screen's own edit already did): date,
 * times, place, client, fee and currency, and, when `musicians` is given
 * (the saved quote_musicians rows), the lineup with each musician's fee.
 * Without this, accepting the quote confirmed the event as first saved.
 * Only while the event is tentative: a confirmed gig is the band's own and
 * is never touched. People taken off the quote leave the event; the others
 * keep their answer. `data`: the event synced, null when there is none.
 */
export const syncQuoteHoldEvent = async (
  quoteId: string,
  q: Partial<AppQuote>,
  musicians?: Pick<QuoteMusician, 'user_id' | 'instrument' | 'fee'>[] | null,
  /**
   * Round 5: who was on the quote's lineup before this save. Only they can
   * leave the gig: someone added to it directly, the admin, a deputy stay.
   * Not given: nobody leaves.
   */
  previousUserIds?: (string | null | undefined)[] | null,
  /** The quote as it was, so a corrected email reaches the gig. */
  before?: Reach | null,
): Promise<{ data: string | null; error: Error | null; confirmed?: boolean; gigFound?: boolean }> => {
  // Review 6 M1: with an error, whether the gig on hold was found first (an old one can be linked
  // only by events.quote_id): then its date is held, and no hold is owed.
  let eventId: string | null = null;
  try {
    const { data: link, error: linkErr } = await supabase
      .from('quotes')
      .select('converted_to_event_id')
      .eq('id', quoteId)
      .maybeSingle();
    if (linkErr) throw linkErr;
    const tentative = async (col: 'id' | 'quote_id', value: string) => {
      const { data, error } = await supabase.from('events').select('id').eq(col, value).eq('status', 'tentative').limit(1);
      if (error) throw error;
      return Array.isArray(data) && data[0]?.id ? (data[0].id as string) : null;
    };
    const linked = (link as { converted_to_event_id?: string | null } | null)?.converted_to_event_id;
    eventId = (isUuid(linked) ? await tentative('id', linked as string) : null) || (await tentative('quote_id', quoteId));
    // (No gig to keep in step: the caller decides whether the date is held, and clears the flag.)
    if (!eventId) return { data: null, error: null };

    const currency = String(q.currency || '');
    const contact = await contactOverGig(eventId, q, before);
    const { data: updated, error: upErr } = await supabase
      .from('events')
      .update({
        title: q.eventName || q.clientName || t('Quote Event'),
        ...(q.eventDate ? { event_date: q.eventDate } : {}),
        start_time: q.eventTimeStart || null,
        end_time: q.eventTimeEnd || null,
        // No venue yet: empty (shown as the translated "TBD"), never the word.
        venue_name: q.venueName || null,
        venue: q.venueName || null,
        venue_city: q.venueCity || null,
        venue_address: q.venueAddress || null,
        indoor_outdoor: q.indoorOutdoor || null,
        fee: q.total || 0,
        ...(/^[A-Za-z]{3}$/.test(currency) ? { currency: currency.toUpperCase() } : {}),
        client_name: q.clientName || null,
        ...contact,
      })
      .eq('id', eventId)
      .eq('status', 'tentative')
      .select('id');
    if (upErr) throw upErr;
    // Round 4: confirmed by someone else since it was found: the gig is
    // theirs now; nothing more is changed or deleted.
    if (!Array.isArray(updated) || updated.length === 0) return { data: null, error: null, confirmed: true };
    tellPriceSaved(eventId);

    if (Array.isArray(musicians)) {
      const { data: { user } } = await getSafeUser();
      const wanted = lineupFromQuoteMusicians(musicians, user?.id);
      const { data: current, error: readErr } = await supabase.from('event_members').select('user_id, status').eq('event_id', eventId);
      if (readErr) throw readErr;
      const answered = new Map(((current || []) as { user_id: string; status: string }[]).map((r) => [r.user_id, r.status]));
      const keep = new Set(wanted.map((r) => r.user_id));
      const before = new Set((previousUserIds || []).filter((id): id is string => !!id));
      const gone = [...answered.keys()].filter((id) => !keep.has(id) && before.has(id));
      if (gone.length > 0) {
        const { error: delErr } = await supabase.from('event_members').delete().eq('event_id', eventId).in('user_id', gone);
        if (delErr) throw delErr;
      }
      // Everyone's fee as on the quote; who already answered keeps the answer.
      const rows = wanted.map((r) => ({ ...r, status: answered.get(r.user_id) || r.status }));
      const { error: lineupErr } = await saveEventLineup(eventId, rows);
      if (lineupErr) throw lineupErr;
    }
    clearQuoteHoldFailed(quoteId);
    return { data: eventId, error: null };
  } catch (error: any) {
    // Review (4) M2: a failed sync of an event that exists does NOT set the hold flag: the date is
    // held already, and a stale flag could make a gig the user removed come back.
    return { data: null, error: error instanceof Error ? error : new Error(error?.message || String(error)), gigFound: !!eventId };
  }
};

/**
 * 12-20 #126: a quote saved without a date (a copy, which waits for its own
 * date) gets one in the editor: its date is held now, as a new quote's is
 * (AuthenticatedApp saveNewQuote): a tentative event linked to the quote,
 * with the quote's lineup (the server tells them, 178).
 *
 * Review 12-20 H1: whether to hold is decided from the quote as stored, not
 * from what the editor opened with: a draft with a date and no event linked
 * (a first try that failed leaves exactly that) is held on the next save.
 * The quote editor and the quote wizard both call this after their save,
 * when syncQuoteHoldEvent found no event to keep in step.
 *
 * An event made and not linked is taken back. `data`: the event holding the
 * date, null when nothing was held. `lineupError`: the date IS held (`data`),
 * but the lineup could not be put on the gig: reported on its own, the lineup
 * is tried again once here, and again on the next save (syncQuoteHoldEvent).
 */
export const holdQuoteDate = async (
  quoteId: string,
  bandId: string,
  q: Partial<AppQuote>,
  musicians?: Pick<QuoteMusician, 'user_id' | 'instrument' | 'fee'>[] | null,
  /** A quote the client has already, saved without a date and dated now: held too, until they answer. */
  opts: { dateAdded?: boolean } = {},
): Promise<{ data: string | null; error: Error | null; lineupError?: Error | null }> => {
  try {
    if (!q.eventDate || !isUuid(quoteId)) {
      clearQuoteHoldFailed(quoteId);
      return { data: null, error: null };
    }
    // The stored quote decides: a draft (or one still open, dated only now), no event linked yet.
    const holdable = opts.dateAdded ? ['draft', 'sent', 'viewed', 'negotiating'] : ['draft'];
    const { data: stored, error: storedErr } = await supabase
      .from('quotes')
      .select('converted_to_event_id, status')
      .eq('id', quoteId)
      .maybeSingle();
    if (storedErr) throw storedErr;
    const row = stored as { converted_to_event_id?: string | null; status?: string | null } | null;
    if (!row || row.converted_to_event_id || !holdable.includes(String(row.status || '').toLowerCase())) {
      // Nothing to hold (held, sent, or gone): nothing is owed.
      clearQuoteHoldFailed(quoteId);
      return { data: null, error: null };
    }
    // Review 6 M1: an old gig linked only by events.quote_id (confirmed too) already has the date.
    const { data: byQuote, error: byQuoteErr } = await supabase.from('events').select('id').eq('quote_id', quoteId).neq('status', 'cancelled').limit(1);
    if (byQuoteErr) throw byQuoteErr;
    if (Array.isArray(byQuote) && byQuote.length > 0) {
      clearQuoteHoldFailed(quoteId);
      return { data: null, error: null };
    }
    const currency = String(q.currency || '');
    const { eventId, mine, error: holdErr } = await holdSavedQuote(quoteId, {
      band_id: bandId,
      title: q.eventName || q.clientName || t('Quote Event'),
      event_type: (q.eventType || 'other') as Event['event_type'],
      status: 'tentative',
      event_date: q.eventDate,
      start_time: q.eventTimeStart || null,
      end_time: q.eventTimeEnd || null,
      // No venue yet: empty (shown as the translated "TBD"), never the word.
      venue_name: q.venueName || null,
      venue_city: q.venueCity || null,
      venue_address: q.venueAddress || null,
      indoor_outdoor: (q.indoorOutdoor || null) as Event['indoor_outdoor'],
      fee: q.total || 0,
      ...(/^[A-Za-z]{3}$/.test(currency) ? { currency: currency.toUpperCase() } : {}),
      client_name: q.clientName || null,
      ...contactOfQuote(q),
    } as Partial<Event>, Array.isArray(musicians) ? lineupFromQuoteMusicians(musicians) : undefined);
    if (!eventId || !mine) {
      // Not made or not linked (someone held it meanwhile, or refused): no date held without its quote.
      if (holdErr) throw holdErr;
      clearQuoteHoldFailed(quoteId);
      return { data: null, error: null };
    }
    // From here the date is held. A lineup that fails is its own report (the quote's date is fine).
    if (Array.isArray(musicians) && musicians.length > 0) {
      try {
        const { data: { user } } = await getSafeUser();
        const rows = lineupFromQuoteMusicians(musicians, user?.id);
        if (rows.length > 0) {
          let { error: lineupErr } = await saveEventLineup(eventId, rows);
          if (lineupErr) ({ error: lineupErr } = await saveEventLineup(eventId, rows));
          if (lineupErr) throw lineupErr;
        }
      } catch (lineupFailure: any) {
        const lineupError = lineupFailure instanceof Error ? lineupFailure : new Error(lineupFailure?.message || String(lineupFailure));
        clearQuoteHoldFailed(quoteId);
        return { data: eventId, error: null, lineupError };
      }
    }
    clearQuoteHoldFailed(quoteId);
    return { data: eventId, error: null };
  } catch (error: any) {
    markQuoteHoldFailed(quoteId);
    return { data: null, error: error instanceof Error ? error : new Error(error?.message || String(error)) };
  }
};

/**
 * The quote's musicians on its gig, when the step that puts them there failed (it puts all of them, or none). Who was put
 * on it by hand meanwhile stays as they are, fee included; a lineup done by hand (somebody the quote doesn't have, or
 * anybody once the gig is confirmed: "Add the musicians in the gig" was said) is the gig's lineup: nobody is added to it.
 * Before it is confirmed that is LINEUP_BY_HAND when some of the quote's are missing: the step that confirms it says so.
 */
export const putQuoteLineupOnGig = async (
  eventId: string,
  musicians: Pick<QuoteMusician, 'user_id' | 'instrument' | 'fee'>[] | null | undefined,
): Promise<Error | null> => {
  try {
    const { data: { user } } = await getSafeUser();
    const { data: gig, error: gigErr } = await supabase.from('events').select('status, created_by').eq('id', eventId).maybeSingle();
    if (gigErr) throw gigErr;
    const { data: current, error } = await supabase.from('event_members').select('user_id').eq('event_id', eventId);
    if (error) throw error;
    const there = new Set(((current || []) as { user_id: string }[]).map((r) => r.user_id));
    const lineup = lineupFromQuoteMusicians(musicians, user?.id);
    const { status, created_by: author } = (gig || {}) as { status?: string | null; created_by?: string | null };
    const byHand = [...there].filter((id) => id !== author);
    const rows = lineup.filter((r) => !there.has(r.user_id));
    if (rows.length === 0) return null;
    if (status !== 'tentative' && byHand.length > 0) return null;
    if (byHand.some((id) => !lineup.some((r) => r.user_id === id))) return LINEUP_BY_HAND;
    return (await saveEventLineup(eventId, rows)).error ?? null;
  } catch (error: any) {
    return error instanceof Error ? error : new Error(error?.message || String(error));
  }
};

/** Before a step that confirms the quote's gig: a lineup still owed to it goes on. True: it is still missing. */
export const payOwedLineup = async (quoteId: string): Promise<boolean> => {
  if (!lineupOwed(quoteId)) return false;
  const { data: quote, error } = await getQuote(quoteId);
  if (error || !quote) return true;
  // No gig yet: the one made from the quote comes with its lineup.
  if (!quote.converted_to_event_id) return false;
  const failed = await putQuoteLineupOnGig(quote.converted_to_event_id, quote.musicians);
  if (failed) console.warn('[quotes] lineup not added to the gig:', failed);
  else clearLineupOwed(quoteId);
  return !!failed;
};

export interface QuoteGigResult {
  eventId: string;
  /** A new gig was made (not the quote's tentative one, nor one made before). */
  created: boolean;
  /**
   * The gig is confirmed (or played), as the server says (H-1): a gig that is
   * not tentative (cancelled, say) comes back false and a retry cannot fix it.
   */
  confirmed: boolean;
  /** Why it can never be confirmed, or 'played' (then it counts as confirmed). None: trying again may work. */
  reason?: GigNotConfirmedReason;
  /** The gig was made (or confirmed, `created` false), but its lineup could not be saved. */
  lineupError?: boolean;
  /** Made, with its lineup, but they were not told: the gig's page offers Try again. */
  inviteError?: boolean;
}

export const convertQuoteToEvent = async (quoteId: string): Promise<{ data: QuoteGigResult | null; error: Error | null }> => {
  try {
    const { data: quote, error: fetchError } = await getQuote(quoteId);
    if (fetchError || !quote) throw fetchError || new Error('Quote not found');

    // A gig already made from this quote (a second tap, or a first try whose
    // link back to the quote failed): use it, never a second one.
    const { data: existing, error: existingError } = await supabase
      .from('events')
      .select('id, status')
      .eq('quote_id', quoteId)
      .order('created_at', { ascending: true })
      .limit(1);
    if (existingError) throw existingError;
    const found = Array.isArray(existing) && existing[0]?.id ? (existing[0].id as string) : null;

    let eventId = found;
    let confirmedGig = true; // a gig made here is inserted as confirmed
    if (found) {
      const st = String((existing as { status?: string | null }[])[0]?.status || '').toLowerCase();
      confirmedGig = st === 'confirmed' || st === 'completed';
    }
    let lineupError = false;
    let inviteError = false;
    if (!eventId) {
      // The gig is the current user's (round 8, Claude): the quote's author
      // may have left, or be deleting their account.
      const { data: { user } } = await getSafeUser();
      // 2.0: where the client accepted it, when the quote says another place now.
      const at = await acceptedPlaceBehind(quoteId, quote);
      // The quote's musicians and their fees become the gig's lineup.
      const lineup = lineupFromQuoteMusicians(quote.musicians, user?.id);
      const invited = user?.id ? lineup.filter((r) => r.user_id !== user.id) : [];
      const { data: me } = invited.length > 0 ? await supabase.from('profiles').select('full_name').eq('id', user!.id).maybeSingle() : { data: null };
      const actorName = personName({ full_name: (me as { full_name?: string } | null)?.full_name || user?.user_metadata?.full_name, email: user?.email }, 'Someone');
      // Each musician's notification carries only their own fee.
      const memberFees = Object.fromEntries(invited.map((r) => [r.user_id, r.fee ?? 0]));
      const eventType = quote.event_type || 'gig';
      // Kept on the device before the gig is made: closed in between, the lineup is saved and told at the next opening.
      const newEventId = newUuid();
      const notice = lineupNotice(newEventId, quote.event_name || quote.client_name || undefined);
      if (user?.id && lineup.length > 0) {
        await notice.keep({ lineup, ...(invited.length > 0 ? { invite: { bandId: quote.band_id, eventType, actorId: user.id, actorName, ids: invited.map((r) => r.user_id), memberFees } } : {}) });
      }
      const { data: event, error: createError } = await supabase
        .from('events')
        .insert({
          id: newEventId,
          band_id: quote.band_id,
          title: quote.event_name || (quote.client_name ? t('Gig for {client}', { client: quote.client_name }) : t('Quote Event')),
          event_type: quote.event_type || 'gig',
          status: 'confirmed',
          event_date: quote.event_date,
          start_time: quote.event_time_start,
          end_time: quote.event_time_end,
          venue_name: at ? at.venue : quote.venue_name,
          venue_address: at && at.street !== undefined ? at.street : quote.venue_address,
          venue_city: at ? at.city : quote.venue_city,
          venue_country: quote.venue_country ?? null,
          indoor_outdoor: quote.indoor_outdoor,
          fee: quote.total,
          currency: quote.currency,
          client_name: quote.client_name,
          client_email: quote.client_email,
          client_phone: quote.client_phone,
          client_company: quote.client_company,
          // Privacy review 12-13 (P4): the quote's client notes (conditions,
          // prices) are quote data: into the admins' internal notes, never
          // the gig notes every member reads.
          notes: null,
          internal_notes: [quote.internal_notes, quote.client_notes].map((n) => (n ?? '').trim()).filter(Boolean).join('\n\n') || null,
          quote_id: quoteId,
          ...(user?.id ? { created_by: user.id } : {}),
        })
        // Only the id: after 078 step 2 the price and client columns of
        // events cannot be read back directly.
        .select('id')
        .single();

      if (createError) {
        // Refused, it was not made. With no answer it may have been: still kept.
        if (!isOfflineError(createError) && !isNoAnswer(createError)) await notice.drop();
        throw createError;
      }
      eventId = event.id as string;
      const gigId = eventId;

      if (lineup.length > 0) {
        const { error: saveError } = await saveEventLineup(eventId, lineup);
        if (saveError) {
          console.warn('[quotes] gig created, but its lineup was not saved:', saveError);
          lineupError = true;
        } else {
          await notice.done('lineup');
          if (user?.id && invited.length > 0) {
            // Refused: kept on the gig's page, with Try again.
            const told = await sendOrKeepInvites(
              gigId,
              invited.map((r) => r.user_id),
              (ids, now) =>
                notice.tell('invite', () =>
                  notifyEventMembersCreated(
                    quote.band_id,
                    gigId,
                    now?.title ?? (quote.event_name || quote.client_name || 'Gig'),
                    now?.date ?? (quote.event_date || ''),
                    now ? now.time : (quote.event_time_start || '').slice(0, 5),
                    eventType,
                    user.id,
                    actorName,
                    ids,
                    { venue: now ? now.venue : ((at ? at.venue : quote.venue_name) ?? undefined), ...inviteFees(memberFees, false, now), once: true },
                  )),
              user.id,
            );
            if (told) await notice.done('invite');
            else inviteError = true;
          }
        }
      }
    }

    // Link the quote to its gig. If this fails the gig still carries the
    // quote's id, so the next try finds it instead of making another one.
    const { error: linkError } = quoteChanged(await supabase
      .from('quotes')
      .update({ converted_to_event_id: eventId })
      .eq('id', quoteId));
    if (linkError) console.warn('[quotes] gig made, but not linked to the quote yet:', linkError);

    return { data: { eventId: eventId as string, created: !found, confirmed: confirmedGig, ...(lineupError ? { lineupError } : {}), ...(inviteError ? { inviteError } : {}) }, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/** Why the quote's gig did not confirm, from its status: cancelled, played, or no longer on hold. */
const gigStatusReason = async (eventId: string): Promise<GigNotConfirmedReason | undefined> => {
  try {
    const { data } = await supabase.from('events').select('status').eq('id', eventId).maybeSingle();
    const st = String((data as { status?: string } | null)?.status ?? '').toLowerCase();
    if (st === 'cancelled' || st === 'canceled') return 'cancelled';
    if (st === 'completed') return 'played';
    if (st && !['tentative', 'quoted', 'quote', 'confirmed'].includes(st)) return 'not_on_hold';
  } catch {
    // The reason is a courtesy: without it the app offers "Try again".
  }
  return undefined;
};

// One conversion at a time per quote: a double tap gets the same promise.
const gigRuns = new Map<string, Promise<{ data: QuoteGigResult | null; error: Error | null }>>();

/**
 * The gig of an accepted quote (the client accepted on the quote page,
 * migration 099): the tentative event made with the quote becomes confirmed,
 * otherwise a new confirmed event is created from the quote, with the
 * quote's musicians and fees as its lineup.
 */
export const gigFromAcceptedQuote = (quoteId: string): Promise<{ data: QuoteGigResult | null; error: Error | null }> => {
  const running = gigRuns.get(quoteId);
  if (running) return running;
  const run = (async (): Promise<{ data: QuoteGigResult | null; error: Error | null }> => {
    try {
      // 168: the shared step (also behind "Deposit received"): the quote's
      // gig, tentative → confirmed. No gig yet: made here with its lineup.
      const owed = await payOwedLineup(quoteId);
      await giveGigAcceptedPlace(quoteId);
      const { data: confirmed, error } = quoteChanged(await supabase.rpc('bw_quote_confirm_gig', { p_quote_id: quoteId }));
      if (error) throw error;
      const res = (confirmed || {}) as { event_id?: string | null; confirmed?: boolean };
      const eventId = res.event_id;
      if (eventId) {
        if (res.confirmed === true) return { data: { eventId, created: false, confirmed: true, ...(owed ? { lineupError: true } : {}) }, error: null };
        // 12-20 #142: a gig that stays on hold is no "Gig confirmed", and one that never can be
        // (cancelled, no longer a hold) comes with its reason. 261 answers confirmed = (status =
        // 'confirmed'): a gig already played is as good as confirmed, so it simply opens.
        const reason = await gigStatusReason(eventId);
        return { data: { eventId, created: false, confirmed: reason === 'played', ...(reason ? { reason } : {}) }, error: null };
      }
      const made = await convertQuoteToEvent(quoteId);
      if (made.error || !made.data) throw made.error || new Error('The gig was not created');
      // Made just now, with the quote's lineup.
      if (made.data.created && !made.data.lineupError) clearLineupOwed(quoteId);
      return { data: made.data, error: null };
    } catch (error: any) {
      return { data: null, error };
    }
  })();
  gigRuns.set(quoteId, run);
  void run.finally(() => gigRuns.delete(quoteId));
  return run;
};

/**
 * "Confirm as Gig" on a quote's date in the calendar (Event Detail). Codex
 * delta 12-17 (H8, rev 2 #3 #8): one server step, bw_event_confirm_as_gig
 * (264). It locks the date's quotes before the date, so an acceptance that
 * lands meanwhile is read, not missed; an accepted quote confirms through
 * bw_quote_confirm_gig (the accepted total and currency) and must confirm this
 * very date; a date whose quote is not accepted is confirmed as before; only a
 * date on hold is confirmed (a cancelled one stays cancelled). Throws when the
 * date was not confirmed. Returns the gig's event type.
 */
/** r3 #3 (264, BWQ10): the client can still choose one of several prices on their page. */
export const isOpenOfferError = (e: unknown): boolean => (e as { code?: string } | null)?.code === 'BWQ10';

/** Codex r7 #6 #7: what a confirm changed, for its own Undo (opaque to the app). */
export type GigConfirmUndo = Record<string, unknown>;

export const confirmQuoteEventAsGig = async (
  ev: { eventId: string },
): Promise<{ eventType: string; changed: boolean; undo: GigConfirmUndo | null; lineupError?: boolean }> => {
  let owed = false;
  const owing = quotesOwingLineup();
  if (owing.length > 0) {
    const { data: ours } = await supabase.from('quotes').select('id').eq('converted_to_event_id', ev.eventId).in('id', owing).limit(1);
    const quoteId = Array.isArray(ours) ? (ours[0] as { id?: string } | undefined)?.id : undefined;
    if (quoteId) owed = await payOwedLineup(quoteId);
  }
  // The quote the client accepted for this date: the gig is where they accepted it.
  const { data: yes } = await supabase.from('quotes').select('id').eq('converted_to_event_id', ev.eventId).eq('status', 'accepted').limit(1);
  const yesId = Array.isArray(yes) ? (yes[0] as { id?: string } | undefined)?.id : undefined;
  if (yesId) await giveGigAcceptedPlace(yesId);
  const { data, error } = quoteChanged(await supabase.rpc('bw_event_confirm_as_gig', { p_event_id: ev.eventId }));
  if (error) throw error;
  const res = (data || {}) as { event_id?: string; confirmed?: boolean; event_type?: string; changed?: boolean; undo?: GigConfirmUndo };
  if (res.event_id !== ev.eventId || res.confirmed !== true) throw new Error('The date was not confirmed');
  // Codex loop r3 #6: false = already a gig (another device): this call did nothing, so nothing to undo.
  return { eventType: res.event_type || 'gig', changed: res.changed !== false, undo: res.undo && typeof res.undo === 'object' ? res.undo : null, ...(owed ? { lineupError: true } : {}) };
};

/**
 * Run-4 #4 (264): Undo after "Confirm as Gig", one server step. The date goes
 * back on hold only while it is still the confirmed gig; a quote the client
 * accepted on their page stays accepted. False: nothing was undone.
 */
export const unconfirmQuoteEvent = async (ev: { eventId: string }, undo?: GigConfirmUndo | null): Promise<boolean> => {
  // Codex r7 #6 #7: the toast's Undo passes its confirm's record (only that
  // confirm, only what it changed); Event Detail's "Revert to quote" passes none.
  const { data, error } = quoteChanged(await supabase.rpc('bw_event_unconfirm_gig', { p_event_id: ev.eventId, ...(undo ? { p_undo: undo } : {}) }));
  if (error) throw error;
  return (data as { undone?: boolean } | null)?.undone === true;
};

export type DepositMethod = 'transfer' | 'cash' | 'other';

export interface QuoteDepositResult {
  eventId: string | null;
  received: boolean;
  /** The gig is confirmed now (it was tentative, or just made). */
  confirmed: boolean;
  /** The gig was made from the quote on the way. */
  created: boolean;
  lineupError?: boolean;
  inviteError?: boolean;
}

/**
 * The deposit of an accepted quote was received (or not, after all): the
 * gig records it (deposit_paid, amount, payment_status 'partial') and is
 * confirmed through the shared step (migration 168). A quote with no gig
 * yet gets one first, with its lineup, as "Create gig from quote".
 */
export const recordQuoteDeposit = async (
  quoteId: string,
  opts: { method: DepositMethod; amount?: number | null; received?: boolean },
): Promise<{ data: QuoteDepositResult | null; error: Error | null }> => {
  const call = () =>
    supabase.rpc('bw_quote_deposit_received', {
      p_quote_id: quoteId,
      p_method: opts.method,
      p_amount: opts.amount != null && opts.amount > 0 ? opts.amount : null,
      p_received: opts.received !== false,
    });
  type Row = { event_id?: string | null; received?: boolean; confirmed?: boolean; needs_gig?: boolean };
  try {
    let lineupError = opts.received !== false && (await payOwedLineup(quoteId));
    if (opts.received !== false) await giveGigAcceptedPlace(quoteId);
    let { data, error } = quoteChanged(await call());
    if (error) throw error;
    let created = false;
    let inviteError = false;
    if ((data as Row | null)?.needs_gig) {
      const made = await gigFromAcceptedQuote(quoteId);
      if (made.error || !made.data) throw made.error || new Error('The gig was not created');
      created = made.data.created;
      lineupError = !!made.data.lineupError;
      inviteError = !!made.data.inviteError;
      ({ data, error } = quoteChanged(await call()));
      if (error) throw error;
    }
    const row = (data || {}) as Row;
    return {
      data: {
        eventId: row.event_id ?? null,
        received: !!row.received,
        confirmed: !!row.confirmed,
        created,
        ...(lineupError && (created || row.confirmed) ? { lineupError } : {}),
        ...(inviteError ? { inviteError } : {}),
      },
      error: null,
    };
  } catch (error: any) {
    return { data: null, error };
  }
};

// ============================================
// STATISTICS
// ============================================

export const getQuoteStats = async (
  bandId: string
): Promise<{
  data: {
    totalQuotes: number;
    pendingQuotes: number;
    acceptedQuotes: number;
    totalPipeline: number;
    acceptedRevenue: number;
    /** 12-20 #155: the open quotes (lib/quotePipeline), one total per currency. */
    pipeline: PipelineTotal[];
    /** 12-20 #155: the accepted quotes, one total per currency (band's first). */
    accepted: PipelineTotal[];
    /** The currency of totalPipeline and acceptedRevenue: the band's (null when unknown). */
    currency: string | null;
  } | null;
  error: Error | null;
}> => {
  try {
    const { data: quotes, error } = await readAllPages<any>((from, to) =>
      supabase
        .from('quotes')
        .select('id, status, total, valid_until, currency, event_date')
        .eq('band_id', bandId)
        .neq('status', 'archived')
        .order('id')
        .range(from, to));

    if (error) throw error;

    // 12-20 #155: the same rule as the Quotes list (open, not expired), per currency, the
    // band's currency first; a quote in another currency is listed apart, never added in.
    const bandCurrency = (bandCurrencyIfActive(bandId)
      ?? ((await supabase.from('bands').select('pricing_currency').eq('id', bandId).maybeSingle()).data as { pricing_currency?: string | null } | null)?.pricing_currency
      ?? null)?.toUpperCase() || null;
    const opts = { firstCurrency: bandCurrency, fallbackCurrency: bandCurrency || undefined };
    const pipeline = quotePipeline(quotes || [], opts);
    const accepted = acceptedQuoteTotals(quotes || [], opts);
    // One currency's value: the band's, or (unknown) the one with the most quotes.
    const inBand = (rows: PipelineTotal[]) => (bandCurrency ? pipelineIn(rows, bandCurrency) : rows[0]?.total || 0);
    const stats = {
      totalQuotes: quotes?.length || 0,
      pendingQuotes: pipelineCount(pipeline),
      acceptedQuotes: quotes?.filter(q => q.status === 'accepted').length || 0,
      totalPipeline: inBand(pipeline),
      pipeline,
      acceptedRevenue: inBand(accepted),
      accepted,
      currency: bandCurrency ?? pipeline[0]?.currency ?? accepted[0]?.currency ?? null,
    };

    return { data: stats, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

// ============================================
// APP <-> DB MAPPING
// ============================================

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID_RE.test(value);

const DB_STATUSES: QuoteStatus[] = ['draft', 'sent', 'viewed', 'accepted', 'declined', 'expired', 'negotiating', 'archived'];

const textOrUndefined = (v?: string | null): string | undefined => (v && String(v).trim() ? String(v) : undefined);
/** A field the wizard can clear: null, so an UPDATE clears it too (supabase-js drops undefined). */
const textOrNull = (v?: string | null): string | null => textOrUndefined(v) ?? null;
const intOrUndefined = (v?: number | null): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : undefined;
const num = (v?: number | null): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
/** A percentage to the hundredth, as numeric(5,2) keeps it (Codex r3 #2: a 12.5% deposit stays 12.5%). */
const pctOrUndefined = (v?: number | null): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? roundPercent(v, 2) : undefined;

/** Wizard fields with no column of their own, kept in `quotes.presentation` so the PDF can be rebuilt. */
const PRESENTATION_KEYS = [
  'musicianCount', 'quoteDescription', 'validityDays', 'customDisclaimer', 'productionTier',
  'productionBullets', 'travelMode', 'accommodationMode', 'accommodationRooms', 'accommodationNights',
  'mealsMode', 'showBankDetailsOnPdf', 'paymentTermsText', 'selectedMoments', 'includeProposalSummary',
  // 245: set by the server when the client chose an option; a later save keeps it.
  'acceptedOptionId',
  // Block 7: a musician fee typed in the quote (reopened as it was, not guessed).
  'musicianFeesTyped',
  // 2.0: what the terms changed since the client's yes said then (lib/acceptedAs).
  'acceptedAs',
] as const;

const pickPresentation = (q: Partial<AppQuote>): Record<string, unknown> | null => {
  const out: Record<string, unknown> = {};
  for (const key of PRESENTATION_KEYS) {
    const v = (q as Record<string, unknown>)[key];
    if (v !== undefined && v !== null && v !== '') out[key] = v;
  }
  return Object.keys(out).length ? out : null;
};

/**
 * 12-20 #122/#123: one line of "Sets & extras" as stored. The name and the
 * description are kept apart: before, only `description || name` was stored,
 * so a price-list service came back named after its description, and a
 * renamed extra kept its old name (the old one was still in `description`).
 * `description` stays the name when there is no description of its own: an
 * app before this one shows `description` as the line's name.
 */
export const customItemToDb = (ci: QuoteCustomItem): NonNullable<Quote['custom_items']>[number] => {
  const name = textOrUndefined(ci.name)?.trim() ?? textOrUndefined(ci.description)?.trim() ?? '';
  const details = textOrUndefined(ci.description)?.trim();
  return {
    id: ci.id,
    name,
    description: details ?? name,
    amount: roundCents(num(ci.price ?? ci.amount)),
    quantity: ci.quantity || 1,
  };
};

/**
 * A stored line back to the app: its name, and its description only when it has one of its own.
 * `services` (the band's price list): a row saved before #122/#123 has only `description`, which for
 * a price-list service was the service's description, not its name. A row with no name of its own,
 * whose id is a service of the list and whose text is that service's description, is that service:
 * it shows the service's name with the description under it (12-20 review M2).
 */
export const customItemFromDb = (
  ci: NonNullable<Quote['custom_items']>[number],
  services?: readonly Pick<CustomService, 'id' | 'name' | 'description'>[] | null,
): QuoteCustomItem => {
  const ownName = textOrUndefined(ci.name)?.trim();
  const stored = textOrUndefined(ci.description)?.trim();
  const srv = oldLineService(ci, services);
  if (srv) return { ...ci, ...srv, price: ci.amount };
  return {
    ...ci,
    // A row saved before #122/#123 has only `description`: that was its name.
    name: ownName ?? stored ?? '',
    description: ownName && stored && stored !== ownName ? stored : undefined,
    price: ci.amount,
  };
};

/** Maps the wizard's camelCase quote to `quotes` table columns (only columns that exist). */
export const appQuoteToDbRecord = (q: Partial<AppQuote>, bandId: string): Partial<Quote> => {
  const totals = totalsForQuote(q);
  const status = String(q.status || 'draft').toLowerCase() as QuoteStatus;
  const dbStatus: QuoteStatus = DB_STATUSES.includes(status) ? status : 'draft';

  return {
    band_id: bandId,
    status: dbStatus,
    client_name: textOrUndefined(q.clientName) || 'Client',
    // Who the quote goes to: a cleared contact must reach the database (183).
    client_email: textOrNull(q.clientEmail),
    client_phone: textOrNull(q.clientPhone),
    client_company: textOrUndefined(q.clientCompany),
    event_name: textOrUndefined(q.eventName || q.eventTitle),
    // No kind said, or taken back: null, so an edit clears it too.
    event_type: q.eventType === undefined ? undefined : textOrNull(q.eventType),
    event_date: textOrUndefined(q.eventDate),
    event_time_start: textOrUndefined(q.eventTimeStart),
    event_time_end: textOrUndefined(q.eventTimeEnd),
    guest_count: intOrUndefined(q.guestCount),
    // Cleared (or still to be decided): null, so an edit clears it too. Not given: untouched.
    venue_name: q.venueName === undefined ? undefined : textOrNull(q.venueName),
    venue_address: textOrUndefined(q.venueAddress),
    venue_city: textOrUndefined(q.venueCity),
    // Not picked yet: null. Left out, the table writes its own 'IT', and the draft came back as Italy.
    venue_country: q.venueCountry === undefined ? undefined : textOrNull(q.venueCountry),
    indoor_outdoor: textOrUndefined(q.indoorOutdoor) as Quote['indoor_outdoor'],
    performance_type: textOrUndefined(q.performanceType),
    set_duration_minutes: intOrUndefined(q.setDuration),
    number_of_sets: intOrUndefined(q.numberOfSets),
    break_duration_minutes: intOrUndefined(q.breakDuration),
    genres: q.genres && q.genres.length > 0 ? q.genres : undefined,
    special_requests: textOrUndefined(q.specialRequests),
    billing_country: textOrUndefined(q.billingCountry),
    billing_address: textOrUndefined(q.billingAddress),
    vat_number: textOrUndefined(q.vatNumber),
    fiscal_code: textOrUndefined(q.fiscalCode),
    vat_rate: Math.max(0, roundPercent(num(q.vatRate), 3)),
    vat_exempt: Boolean(q.vatExempt),
    reverse_charge: Boolean(q.reverseCharge),
    currency: textOrUndefined(q.currency) || 'EUR',
    base_fee: roundCents(num(q.baseFee)),
    travel_included: q.travelIncluded,
    travel_fee: roundCents(num(q.travelFee)),
    travel_distance_km: intOrUndefined(q.travelDistanceKm),
    accommodation_needed: q.accommodationNeeded,
    accommodation_fee: roundCents(num(q.accommodationFee)),
    meals_included: q.mealsIncluded,
    meals_fee: roundCents(num(q.mealsFee)),
    sound_included: q.soundIncluded,
    sound_fee: roundCents(num(q.soundFee)),
    lights_included: q.lightsIncluded,
    lights_fee: roundCents(num(q.lightsFee)),
    backline_included: q.backlineIncluded,
    backline_fee: roundCents(num(q.backlineFee)),
    custom_items: (q.customItems || []).map(customItemToDb),
    discount_type: q.discountType || 'none',
    discount_value: Math.max(0, roundPercent(num(q.discountValue), 2)),
    discount_reason: textOrUndefined(q.discountReason),
    subtotal: totals.subtotal,
    discount_amount: totals.discount,
    net_amount: totals.net,
    vat_amount: totals.vat,
    total: totals.total,
    valid_until: textOrUndefined(q.validUntil),
    deposit_required: q.depositRequired,
    deposit_percentage: pctOrUndefined(q.depositPercentage),
    deposit_due_date: textOrUndefined(q.depositDueDate),
    balance_due_date: textOrUndefined(q.balanceDueDate),
    payment_methods: q.paymentMethods && q.paymentMethods.length > 0 ? q.paymentMethods : undefined,
    cancellation_policy: textOrUndefined(q.cancellationPolicy),
    cancellation_terms: textOrUndefined(q.cancellationTerms),
    internal_notes: textOrUndefined(q.internalNotes),
    // Round 5: a cleared note is cleared (never the old `notes` copy back).
    client_notes: textOrUndefined('clientNotes' in q ? q.clientNotes : q.notes),
    special_terms: textOrUndefined(q.specialTerms),
    deposit_amount: q.depositRequired === false
      ? 0
      : roundCents(num(q.depositAmount ?? (totals.total * num(q.depositPercentage)) / 100)),
    // Codex loop r3 #2: the rates as kept, the amounts from them.
    options: q.quoteOptions && q.quoteOptions.length > 0 ? (q.quoteOptions.map(normalizedQuoteOption) as unknown[]) : null,
    presentation: pickPresentation(q),
    sent_at: dbStatus === 'sent' ? q.sentAt || new Date().toISOString() : undefined,
  };
};

/**
 * The columns an edit of an existing quote writes (round 4): only those
 * whose value changed from `original`, the quote as the screen read it.
 * A field the user cleared goes out as null (undefined would be left out of
 * the UPDATE by supabase-js, and the old value, maybe the previous client's
 * company or notes, would stay); a field the edit does not carry (not in
 * `q`) keeps what the quote has. Never the band, the status or the send
 * time: the wizard only echoes the status it was opened with, and writing
 * it back could restore the old client's status after the server moved the
 * quote on (183: new recipient). `edit_base_at`: when the screen read the
 * quote, so the server refuses any edit made on a copy older than a change
 * of client (183; Codex 11-22: notes or fees alone too, not only a contact).
 */
export const quoteUpdateRecord = (
  q: Partial<AppQuote>,
  bandId: string,
  original: Partial<AppQuote>,
  /** The quote goes back to what the client accepted: the trace left after it, never what it says now. */
  back?: { trace: AcceptedAs | undefined },
): Partial<Quote> => {
  const strip = (r: Partial<Quote>) => {
    const { band_id: _band, status: _status, sent_at: _sentAt, ...rest } = r;
    return rest as Record<string, unknown>;
  };
  const before = strip(appQuoteToDbRecord(original, bandId));
  // Round 5: a key the edit has is one it carries, also when its value is
  // undefined (the wizard sends a cleared phone, company or note that way):
  // cleared, it goes out as null. Only a key it doesn't have keeps the
  // quote's value.
  const after = strip(appQuoteToDbRecord({ ...original, ...q }, bandId));
  // Without the time the screen read the quote (never for a quote loaded
  // from the database) the whole form goes out, as before round 4: the
  // server then treats it as a full save.
  const full = !original.updatedAt;
  const out: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    // Round 5: the totals are the server's (183, from the stored parts in
    // the same UPDATE), so two admins' fee edits both count.
    if (!full && SERVER_TOTALS.has(key)) continue;
    if (!full && JSON.stringify(after[key] ?? null) === JSON.stringify(before[key] ?? null)) continue;
    if (after[key] === undefined && KEEP_WHEN_UNSET.has(key)) continue;
    out[key] = after[key] === undefined ? null : after[key];
  }
  if (!full) {
    out.edit_base_at = original.updatedAt;
    // Round 6: kept aside for a database before 183 (updateQuote's retry).
    const totals: Record<string, unknown> = {};
    for (const key of SERVER_TOTALS) {
      if (key in after && JSON.stringify(after[key] ?? null) !== JSON.stringify(before[key] ?? null)) totals[key] = after[key] ?? null;
    }
    if (Object.keys(totals).length > 0) compatTotals.set(out, totals);
    // 2.0: over the client's yes, what it takes away is kept beside it (lib/acceptedAs).
    if (String(original.status || '').toUpperCase() === 'ACCEPTED') {
      const { changed, trace } = back ? { changed: termsOfSave(q, original).changed, trace: back.trace } : termsOfSave(q, original);
      if (changed.length > 0) {
        const { acceptedAs: _was, ...rest } = (after.presentation ?? {}) as Record<string, unknown>;
        const presentation = { ...rest, ...(trace ? { acceptedAs: trace } : {}) };
        if (_was || trace) out.presentation = Object.keys(presentation).length ? presentation : null;
      }
    }
  }
  return out as Partial<Quote>;
};

/** Who plays what, never what they get: the client is told the first, not the second. */
const whoPlays = (musicians?: AppQuoteMusician[]) =>
  appMusiciansToDb(musicians).map((m) => [m.user_id ?? '', String(m.name || '').trim().toLowerCase(), String(m.instrument || '').trim().toLowerCase()].join('|')).sort();

/** The columns of a quote that can be a term of the agreement, for lib/acceptedAs. The totals follow from the others. */
export const termColumns = (q: Partial<AppQuote>): Record<string, unknown> => {
  const { band_id: _band, status: _status, sent_at: _sentAt, ...rest } = appQuoteToDbRecord(q, '') as Record<string, unknown>;
  return Object.fromEntries(Object.entries(rest).filter(([k, v]) => !SERVER_TOTALS.has(k) && !(v === undefined && KEEP_WHEN_UNSET.has(k))));
};

/** What saving `q` over `original` changes that the client may have seen, and the trace of the accepted terms after it. */
export const termsOfSave = (q: Partial<AppQuote>, original: Partial<AppQuote>): { changed: string[]; trace: AcceptedAs | undefined } => {
  const before = termColumns(original);
  // A flag left unset keeps what the quote has (KEEP_WHEN_UNSET).
  const after = { ...Object.fromEntries(Object.entries(before).filter(([k]) => KEEP_WHEN_UNSET.has(k))), ...termColumns({ ...original, ...q }) };
  const lineup = q.musicians && Array.isArray(original.musicians) ? { before: whoPlays(original.musicians), after: whoPlays(q.musicians) } : null;
  return { changed: termsChanged(before, after, lineup), trace: nextAcceptedAs(original.acceptedAs, original.respondedAt, before, after, lineup) };
};

/**
 * Round 6: the totals an edit would have sent before 183 (worked out by the
 * app), by the edit they belong to. Sent only when the database has no
 * edit_base_at (no server totals): never to a database that computes them.
 */
const compatTotals = new WeakMap<object, Record<string, unknown>>();

/** Computed by the database on an edit (183 round 5): never sent with one. */
const SERVER_TOTALS = new Set(['subtotal', 'discount_amount', 'net_amount', 'vat_amount', 'total', 'deposit_amount']);

/** Flags with a meaning of their own when unset (the column default), never cleared to null by an edit. */
const KEEP_WHEN_UNSET = new Set([
  'travel_included', 'accommodation_needed', 'meals_included', 'sound_included', 'lights_included',
  'backline_included', 'deposit_required',
]);

/** Maps the wizard's musicians to `quote_musicians` rows (user_id only when it is a real profile id). */
export const appMusiciansToDb = (
  musicians?: AppQuoteMusician[]
): Omit<QuoteMusician, 'id' | 'quote_id' | 'created_at'>[] =>
  (musicians || [])
    .filter(m => m && textOrUndefined(m.name))
    .map(m => ({
      user_id: isUuid(m.userId) ? m.userId : undefined,
      name: m.name,
      instrument: textOrUndefined(m.instrument),
      fee: roundCents(num(m.fee)),
      is_external: Boolean(m.isExternal),
      is_available: m.isAvailable !== false,
    }));

/**
 * Round 5: a lineup as one comparable value: who (round 6: with their
 * profile), what they play, their fee, in any order (as bw_quote_lineup_key,
 * 185). The editors save the lineup
 * only when it differs from the one they opened with.
 */
export const quoteLineupKey = (musicians?: AppQuoteMusician[]): string =>
  JSON.stringify(
    appMusiciansToDb(musicians)
      .map((m) => JSON.stringify([
        // Round 6: who includes the profile (two of the same name are two people).
        m.user_id ? String(m.user_id).toLowerCase() : '',
        String(m.name || '').trim().toLowerCase(),
        String(m.instrument || '').trim().toLowerCase(),
        roundCents(Number(m.fee) || 0).toFixed(2),
      ]))
      .sort(),
  );

export { sameQuoteMusician, uniqueQuoteMusicians } from '@/lib/quoteMusicians';

/** 12-20 #294: `quote_musicians` rows to write, a profile once (the first row stays). */
export const uniqueMusicianRows = <T extends { user_id?: string | null }>(rows: T[]): T[] => {
  const seen = new Set<string>();
  return rows.filter((r) => {
    const who = r.user_id ? String(r.user_id).toLowerCase() : '';
    if (!who) return true;
    if (seen.has(who)) return false;
    seen.add(who);
    return true;
  });
};

/**
 * Round 5: the lineup to save (null: unchanged from the one opened, save nothing).
 * 12-20 #294: the lineup saved has nobody twice; the one it opened with is
 * sent as stored (the server compares it with the rows it holds).
 */
export const changedQuoteLineup = (
  edited: AppQuoteMusician[] | undefined,
  opened: AppQuoteMusician[] | undefined,
): { musicians: ReturnType<typeof appMusiciansToDb>; base: ReturnType<typeof appMusiciansToDb> | null } | null => {
  if (!edited) return null;
  const all = appMusiciansToDb(edited);
  const musicians = uniqueMusicianRows(all);
  // A lineup that had someone twice is saved without the copy.
  if (Array.isArray(opened) && musicians.length === all.length && quoteLineupKey(edited) === quoteLineupKey(opened)) return null;
  return { musicians, base: Array.isArray(opened) ? appMusiciansToDb(opened) : null };
};

/** Maps a `quotes` row to the app's camelCase quote used by the list, detail modal and PDF. */
export const dbQuoteToAppQuote = (
  q: Quote & { musicians?: QuoteMusician[] },
  /** The band's price list, to name the lines saved before #122/#123 (customItemFromDb). */
  services?: readonly Pick<CustomService, 'id' | 'name' | 'description'>[] | null,
): AppQuote => ({
  ...((q.presentation as Partial<AppQuote>) || {}),
  // Said also when there is none: laid over an older copy of the quote, the old trace goes.
  acceptedAs: (q.presentation as Partial<AppQuote> | null | undefined)?.acceptedAs,
  quoteOptions: Array.isArray(q.options) && q.options.length > 0 ? (q.options as AppQuote['quoteOptions']) : undefined,
  depositAmount: q.deposit_amount != null ? Number(q.deposit_amount) : undefined,
  id: q.id,
  bandId: q.band_id,
  quoteNumber: q.quote_number || '',
  status: (q.status?.toUpperCase() || 'DRAFT') as AppQuoteStatus,
  clientName: q.client_name,
  clientEmail: q.client_email || '',
  clientPhone: q.client_phone ?? undefined,
  clientCompany: q.client_company,
  eventName: q.event_name || '',
  eventType: (q.event_type || '') as AppQuote['eventType'],
  eventDate: q.event_date || '',
  eventTimeStart: q.event_time_start ? q.event_time_start.slice(0, 5) : '',
  eventTimeEnd: q.event_time_end ? q.event_time_end.slice(0, 5) : undefined,
  guestCount: q.guest_count,
  venueName: q.venue_name ?? undefined,
  venueAddress: q.venue_address,
  venueCity: q.venue_city || '',
  venueCountry: q.venue_country || '',
  indoorOutdoor: q.indoor_outdoor,
  performanceType: (q.performance_type || 'full_band') as AppQuote['performanceType'],
  setDuration: q.set_duration_minutes || 0,
  numberOfSets: q.number_of_sets || 0,
  breakDuration: q.break_duration_minutes,
  musicians: (q.musicians || []).map(m => ({
    id: m.user_id || m.id,
    userId: m.user_id,
    name: m.name,
    instrument: m.instrument || '',
    fee: Number(m.fee || 0),
    isExternal: Boolean(m.is_external),
    isAvailable: m.is_available !== false,
  })) as AppQuote['musicians'],
  genres: q.genres || [],
  specialRequests: q.special_requests,
  billingCountry: q.billing_country || '',
  billingAddress: q.billing_address,
  vatNumber: q.vat_number,
  fiscalCode: q.fiscal_code,
  vatRate: Number(q.vat_rate ?? 0),
  vatExempt: Boolean(q.vat_exempt),
  reverseCharge: Boolean(q.reverse_charge),
  currency: q.currency || 'EUR',
  baseFee: Number(q.base_fee || 0),
  travelIncluded: q.travel_included ?? true,
  travelFee: Number(q.travel_fee || 0),
  travelDistanceKm: q.travel_distance_km,
  accommodationNeeded: Boolean(q.accommodation_needed),
  accommodationFee: Number(q.accommodation_fee || 0),
  mealsIncluded: q.meals_included ?? true,
  mealsFee: Number(q.meals_fee || 0),
  soundIncluded: q.sound_included ?? true,
  soundFee: Number(q.sound_fee || 0),
  lightsIncluded: q.lights_included ?? true,
  lightsFee: Number(q.lights_fee || 0),
  backlineIncluded: q.backline_included ?? true,
  backlineFee: Number(q.backline_fee || 0),
  customItems: (q.custom_items || []).map((ci) => customItemFromDb(ci, services)),
  discountType: (q.discount_type || 'none') as AppQuote['discountType'],
  discountValue: Number(q.discount_value || 0),
  discountReason: q.discount_reason,
  subtotal: Number(q.subtotal || 0),
  discountAmount: Number(q.discount_amount || 0),
  netAmount: Number(q.net_amount || 0),
  vatAmount: Number(q.vat_amount || 0),
  total: Number(q.total || 0),
  validUntil: q.valid_until || '',
  depositRequired: q.deposit_required ?? true,
  depositPercentage: q.deposit_percentage ?? 30,
  depositDueDate: q.deposit_due_date,
  balanceDueDate: q.balance_due_date || '',
  paymentMethods: (q.payment_methods || []) as AppQuote['paymentMethods'],
  cancellationPolicy: (q.cancellation_policy || 'moderate') as AppQuote['cancellationPolicy'],
  cancellationTerms: q.cancellation_terms,
  internalNotes: q.internal_notes,
  clientNotes: q.client_notes,
  specialTerms: q.special_terms,
  sentAt: q.sent_at,
  viewedAt: q.viewed_at,
  respondedAt: q.responded_at,
  convertedToEventId: q.converted_to_event_id,
  createdAt: q.created_at,
  updatedAt: q.updated_at,
  createdBy: q.created_by || '',
  // legacy fields used by the list
  eventId: q.converted_to_event_id,
  eventTitle: q.event_name || t('Untitled Quote'),
  lineItems: [],
  discount: Number(q.discount_amount || 0),
  tax: Number(q.vat_amount || 0),
  notes: q.client_notes || '',
});
