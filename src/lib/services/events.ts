import { tellPriceSaved } from '@/lib/paidAmount';
import { noteNotifyMoment } from '@/lib/notifyAsk';
import { chatsGone } from '@/lib/chatsGone';
import { supabase, getSafeUser } from '../supabase';
import type { SeriesSeen } from '@/lib/inviteWhen';
import { bandCurrencyIfActive } from '@/lib/currency';
import { feesByCurrency } from '@/lib/homeMoney';
import { EVENT_MEMBER_COLUMNS, getEventMemberMoney, withMoney, readWithMoney } from './eventMemberMoney';
import { EVENT_MOVED_COLUMNS, EVENT_PUBLIC_COLUMNS, attachEventPrivate, getEventPrivate, privateFieldsOf, withMovedFrom } from './eventPrivate';
import { readAllPages } from './allPages';
import { todayLocal, toLocalDateString } from '../dates';
import { byNextNight, nextNight, NIGHT_COLUMNS, toCome } from '../nextNight';
import { t } from '@/lib/i18n';
import { FOR_BAND_COLUMNS } from '@/lib/forBand';
import { errorFrom, isOfflineError, isServerUnreachable } from '@/lib/offline/networkErrors';
import { mergeRecurrenceRule, sameCadence, sameEnd } from '../recurrenceSkips';

// Types
export type EventType = 'gig' | 'rehearsal' | 'wedding' | 'corporate' | 'private' | 'festival' | 'other';
export type EventStatus = 'draft' | 'tentative' | 'confirmed' | 'cancelled' | 'completed';

export interface Event {
  id: string;
  band_id?: string | null;
  title: string;
  event_type: EventType;
  status: EventStatus;
  description?: string;
  
  // Date & Time
  event_date: string;
  start_time?: string;
  end_time?: string;
  load_in_time?: string;
  soundcheck_time?: string;
  
  // Location
  venue_name?: string;
  venue_address?: string;
  venue_city?: string;
  venue_country?: string;
  venue_coordinates?: { lat: number; lng: number };
  indoor_outdoor?: 'indoor' | 'outdoor' | 'hybrid';
  /** 247: expected audience; how long the band plays (minutes). */
  estimated_guests?: number | null;
  performance_minutes?: number | null;
  /** Checks this gig goes without (307); null: nobody chose. */
  not_needed?: string[] | null;
  /** 359, "For the band": how many sets (performance_minutes is all of them), the meal, parking and entrance, what is already there. */
  set_count?: number | null;
  meal_included?: boolean | null;
  meal_time?: string | null;
  meal_place?: string | null;
  arrival_notes?: string | null;
  on_site?: string[] | null;
  
  // Financials
  fee?: number;
  currency?: string;
  deposit_amount?: number;
  deposit_paid?: boolean;
  payment_status?: 'pending' | 'partial' | 'paid' | 'tbd';
  /** What the client had paid, the part that came later, what was kept (338, lib/paidAmount). */
  paid_amount?: number | null;
  paid_later_amount?: number | null;
  kept_amount?: number | null;
  
  // Details
  dress_code?: string;
  setlist_id?: string;
  /** The member named this event's stage manager (219); null: the band's admins only. */
  stage_manager_user_id?: string | null;
  /** 250: the residency (gig_series) this night belongs to. */
  series_id?: string | null;
  notes?: string;
  internal_notes?: string;
  
  // Contact
  client_name?: string;
  client_email?: string;
  client_phone?: string;
  client_company?: string;
  
  // Contract
  contract_url?: string;
  contract_signed?: boolean;
  attachments?: any[];
  
  // Recurrence
  is_recurring?: boolean;
  recurrence_rule?: any;
  parent_event_id?: string;
  /** The date of its series a moved night took the place of (357): the server's own, never sent. */
  moved_from?: string | null;
  
  // Quote
  quote_id?: string;
  
  // Display aliases (from joined/transformed data)
  date?: string;
  time?: string;
  venue?: string;
  address?: string;
  
  // Meta
  created_by?: string;
  created_at: string;
  updated_at: string;
  
  // Offline support
  _isPendingSync?: boolean;
  _tempId?: string;
}

export interface EventMember {
  id: string;
  event_id: string;
  user_id: string;
  status: 'confirmed' | 'declined' | 'maybe' | 'pending';
  fee?: number;
  role?: string;
  notes?: string;
  responded_at?: string;
  created_at: string;
  // Joined data
  profile?: {
    id: string;
    email: string;
    full_name?: string;
    avatar_url?: string;
  } | null;
}

export interface EventWithMembers extends Event {
  members: EventMember[];
  band?: {
    id: string;
    name: string;
    logo_url?: string;
  };
}

// ============================================
// EVENTS CRUD
// ============================================

export const getEvents = async (
  bandIds: string | string[],
  options?: {
    status?: EventStatus | EventStatus[];
    eventType?: EventType | EventType[];
    fromDate?: string;
    toDate?: string;
    limit?: number;
    userId?: string;
    includePersonal?: boolean;
  }
): Promise<{ data: Event[] | null; error: Error | null }> => {
  try {
    // Filter by band(s) and/or personal events (band_id IS NULL AND created_by = userId)
    const rawIds = Array.isArray(bandIds) ? bandIds : (bandIds ? [bandIds] : []);
    const bIds = rawIds.filter(Boolean);
    const resolvedUserId = options?.userId || (await getSafeUser()).data?.user?.id;
    const includePersonal = options?.includePersonal !== false;
    if (bIds.length === 0 && !(resolvedUserId && includePersonal)) return { data: [], error: null };

    /** The query with every filter (a new one for each page). */
    const filtered = (base: any) => {
      let q = base;
      if (options?.status) q = Array.isArray(options.status) ? q.in('status', options.status) : q.eq('status', options.status);
      if (options?.eventType) q = Array.isArray(options.eventType) ? q.in('event_type', options.eventType) : q.eq('event_type', options.eventType);
      if (options?.fromDate) q = q.gte('event_date', options.fromDate);
      if (options?.toDate) q = q.lte('event_date', options.toDate);
      return q;
    };
    const select = (moved: boolean) => supabase.from('events').select(moved ? EVENT_MOVED_COLUMNS : EVENT_PUBLIC_COLUMNS);
    // Every page (case 88: the server stops at 1,000 rows), ordered by date and id so pages don't overlap.
    const read = (make: (moved: boolean) => any) =>
      withMovedFrom<any>((moved) =>
        options?.limit
          ? make(moved).order('event_date', { ascending: true }).order('id', { ascending: true }).limit(options.limit)
          : readAllPages<any>((from, to) => make(moved).order('event_date', { ascending: true }).order('id', { ascending: true }).range(from, to)));

    const { data, error } = await read((moved) => {
      if (bIds.length > 0 && resolvedUserId && includePersonal) {
        // Query band events alongside personal events
        return filtered(select(moved).or(`band_id.in.(${bIds.join(',')}),and(band_id.is.null,created_by.eq.${resolvedUserId})`));
      }
      if (bIds.length > 0) return filtered(select(moved).in('band_id', bIds));
      // Solo / no bands: fetch personal events
      return filtered(select(moved).is('band_id', null).eq('created_by', resolvedUserId));
    });

    if (error) {
      // Resilient fallback in case of PostgREST nested .or syntax issues
      if (bIds.length > 0 && resolvedUserId && includePersonal) {
        const [bandRes, personalRes] = await Promise.all([
          read((moved) => filtered(select(moved).in('band_id', bIds))),
          read((moved) => filtered(select(moved).is('band_id', null).eq('created_by', resolvedUserId))),
        ]);
        if (bandRes.error) throw bandRes.error;

        let combined = [...(bandRes.data || []), ...(personalRes.data || [])];
        combined.sort((a, b) => (a.event_date || '').localeCompare(b.event_date || ''));
        if (options?.limit) combined = combined.slice(0, options.limit);
        // Price, payments and client from bw_event_private (078), managers only.
        return { data: await attachEventPrivate(combined as any[]), error: null };
      }
      throw error;
    }

    return { data: await attachEventPrivate((data || []) as any[]), error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/**
 * The lineup rows of these events, every page of them (case 88: past the
 * server's 1,000 rows a member's later gigs had no row of theirs, so the
 * calendar hid them). Ordered by id so pages don't overlap.
 */
export const getLineupRows = async (
  eventIds: string[],
  columns: string,
): Promise<{ data: any[]; error: Error | null }> => {
  if (eventIds.length === 0) return { data: [], error: null };
  const { data, error } = await readAllPages<any>((from, to) =>
    supabase.from('event_members').select(columns).in('event_id', eventIds).order('id', { ascending: true }).range(from, to),
  );
  return { data, error: error ? (error instanceof Error ? error : new Error(String((error as { message?: string }).message ?? error))) : null };
};

export const getEvent = async (eventId: string): Promise<{ data: EventWithMembers | null; error: Error | null }> => {
  try {
    const { data: publicEvent, error: eventError } = await withMovedFrom((moved) => supabase
      .from('events')
      .select(`
        ${moved ? EVENT_MOVED_COLUMNS : EVENT_PUBLIC_COLUMNS},
        band:bands (
          id,
          name,
          logo_url
        )
      `)
      .eq('id', eventId)
      .single());

    if (eventError) throw eventError;
    const [event] = await attachEventPrivate([publicEvent as any]);

    const { data: lineup, error: membersError } = await supabase
      .from('event_members')
      .select(EVENT_MEMBER_COLUMNS)
      .eq('event_id', eventId);

    if (membersError) throw membersError;
    const members = await withMoney((lineup || []) as any[], eventId);

    return {
      data: {
        ...event,
        members: (members || []).map((m: any) => ({
          ...m,
          profile: m.profile || null,
        })),
      },
      error: null,
    };
  } catch (error: any) {
    return { data: null, error };
  }
};

export const getUpcomingEvents = async (
  bandId?: string,
  limit: number = 10
): Promise<{ data: Event[] | null; error: Error | null }> => {
  try {
    const { data, error } = await withMovedFrom((moved) => {
      const query = supabase
        .from('events')
        .select(`
          ${moved ? EVENT_MOVED_COLUMNS : EVENT_PUBLIC_COLUMNS},
          band:bands (
            id,
            name,
            logo_url
          )
        `)
        .or(toCome())
        .neq('status', 'cancelled')
        .order('event_date', { ascending: true })
        .limit(500);
      return bandId ? query.eq('band_id', bandId) : query;
    });

    if (error) throw error;

    // One that repeats is on its next night, and marked so: it is not repeated from there again.
    const coming = byNextNight((data || []) as any[]).slice(0, limit)
      .map(({ night, ...e }) => (night && night !== String(e.event_date).slice(0, 10) ? { ...e, event_date: night, occurrence_of: e.id } : e));
    return { data: await attachEventPrivate(coming as any[]), error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/**
 * May a gig whose lineup was not saved be deleted again? Not when the same gig may have been sent by
 * someone else too (its id was chosen here: another tab, or the queue): with no answer it is sent
 * again and its lineup completed; with musicians on it, it is a gig someone saved.
 */
const mayTakeBack = async (eventId: string, error: { message?: string }, sentAgain: boolean): Promise<boolean> => {
  if (!sentAgain) return true;
  if (isOfflineError(error) || isServerUnreachable(error)) return false;
  const { data, error: readErr } = await supabase.from('event_members').select('user_id').eq('event_id', eventId).limit(1);
  return !readErr && !data?.length;
};

/**
 * Create an event and its members atomically.
 * Uses a single function to ensure both operations succeed or fail together.
 * This prevents "Ghost Events" (events in the DB with zero members).
 */
export const createEvent = async (
  eventData: Partial<Event>,
  memberIds?: { user_id: string; role?: string; fee?: number; status?: string }[]
): Promise<{ data: Event | null; error: Error | null }> => {
  try {
    const { data: { user } } = await getSafeUser();
    if (!user) throw new Error('Not authenticated');
    if (!eventData.band_id) throw new Error('band_id is required');

    const forGig = (eventData as { for_event_id?: string | null }).for_event_id;
    // Sanitize and prepare the event payload to match DB schema
    const sanitizedPayload = {
      // Client-generated UUID (offline queue) makes retried creates idempotent.
      ...(typeof eventData.id === 'string' && /^[0-9a-f-]{36}$/i.test(eventData.id) ? { id: eventData.id } : {}),
      band_id: eventData.band_id,
      title: eventData.title || t('Untitled Event'),
      event_type: eventData.event_type || 'gig',
      status: eventData.status || 'confirmed',
      event_date: eventData.event_date || todayLocal(),
      start_time: eventData.start_time || null,
      end_time: eventData.end_time || null,
      load_in_time: eventData.load_in_time || null,
      soundcheck_time: eventData.soundcheck_time || null,
      venue: eventData.venue_name || (eventData as any).venue || null,
      venue_name: eventData.venue_name || null,
      venue_address: eventData.venue_address || null,
      venue_city: eventData.venue_city || null,
      client_name: eventData.client_name || null,
      // How to reach them (a quote's date on hold brings them): only what was written. Read back through
      // bw_event_private only (081): the returned row below never asks for them.
      ...Object.fromEntries((['client_email', 'client_phone', 'client_company'] as const).filter((c) => eventData[c]).map((c) => [c, eventData[c]])),
      fee: eventData.fee != null ? eventData.fee : 0,
      // The fee's currency: the one the caller names (a quote's date on
      // hold: the quote's), else the band's (hub 12-17: a USD band's gigs
      // were stored in the column's default, EUR). Another band than the one
      // on screen: left out, the server gives it that band's (261).
      ...(eventData.currency || bandCurrencyIfActive(eventData.band_id)
        ? { currency: eventData.currency || bandCurrencyIfActive(eventData.band_id) }
        : {}),
      price: (eventData as any).price != null ? (eventData as any).price : 0,
      // "Fee TBD" from the wizard; otherwise the column default applies.
      ...(eventData.payment_status ? { payment_status: eventData.payment_status } : {}),
      description: eventData.description || null,
      notes: eventData.notes || null,
      indoor_outdoor: eventData.indoor_outdoor || null,
      estimated_guests: eventData.estimated_guests ?? null,
      performance_minutes: eventData.performance_minutes ?? null,
      // What the gig form said it doesn't need (307). Not said: nobody chose, everything is asked.
      ...(Array.isArray(eventData.not_needed) ? { not_needed: eventData.not_needed } : {}),
      // "For the band" (359): only what was written.
      ...Object.fromEntries(['dress_code', ...FOR_BAND_COLUMNS].filter((c) => (eventData as any)[c] != null).map((c) => [c, (eventData as any)[c]])),
      is_recurring: eventData.is_recurring || false,
      recurrence_rule: eventData.recurrence_rule || null,
      // "Only this date" without 195 (rehearsalSkip): the copy names its series.
      ...(eventData.parent_event_id ? { parent_event_id: eventData.parent_event_id } : {}),
      // The gig a rehearsal is for (291): its subs' email, page and cancel read it. A gig still
      // waiting on this phone has no id on the server yet.
      ...(typeof forGig === 'string' && /^[0-9a-f-]{36}$/i.test(forGig) ? { for_event_id: forGig } : {}),
      setlist_id: eventData.setlist_id || null,
      capacity: (eventData as any).capacity || null,
      created_by: user.id,
    };

    // Insert the event
    const insert = (row: Partial<typeof sanitizedPayload>) => supabase.from('events').insert(row).select(EVENT_PUBLIC_COLUMNS).single();
    let { data: newEvent, error: eventError } = await insert(sanitizedPayload);
    // A database without 291 yet: the rehearsal is saved, without its gig.
    if (sanitizedPayload.for_event_id && ['PGRST204', '42703'].includes(eventError?.code ?? '') && /for_event_id/.test(eventError?.message ?? '')) {
      const { for_event_id: _gig, ...row } = sanitizedPayload;
      ({ data: newEvent, error: eventError } = await insert(row));
    }

    if (eventError || !newEvent) throw eventError ?? new Error('Event not created');

    // If memberIds are provided, insert them into event_members
    if (memberIds && memberIds.length > 0) {
      const eventMemberPayloads = memberIds.map(m => ({
        event_id: newEvent.id,
        user_id: m.user_id,
        role: m.role || null,
        fee: m.fee != null ? m.fee : 0,
        status: m.status || 'confirmed',
      }));

      let { error: membersError } = await supabase
        .from('event_members')
        .insert(eventMemberPayloads);
      // The same gig sent twice (two tabs, or a slow save and its queued copy): the other one put its
      // lineup there already. Only who is missing is added (final audit H2).
      if (membersError?.code === '23505') {
        ({ error: membersError } = await supabase
          .from('event_members')
          .upsert(eventMemberPayloads, { onConflict: 'event_id,user_id', ignoreDuplicates: true }));
      }

      if (membersError) {
        // Rollback: delete the event if member insertion fails
        console.error('Event member insertion failed, rolling back event creation:', membersError);
        if (await mayTakeBack(newEvent.id, membersError, !!sanitizedPayload.id)) await supabase.from('events').delete().eq('id', newEvent.id);
        throw Object.assign(new Error(`Failed to add event members: ${membersError.message}`), membersError.code === '23505' ? {} : { code: membersError.code }); // 23505 is the event's own: "it is there already"
      }
    }

    // A first gig or rehearsal is a moment to ask about notifications (lib/notifyAsk).
    noteNotifyMoment();
    // Return the event with member count
    return {
      data: {
        ...newEvent,
        ...privateFieldsOf(sanitizedPayload as any),
        member_count: memberIds?.length || 0,
      } as any,
      error: null,
    };
  } catch (error: any) {
    return { data: null, error };
  }
};

export const updateEvent = async (
  eventId: string,
  updates: Partial<Event>
): Promise<{ data: Event | null; error: Error | null }> => {
  try {
    // Ensure fee/price are numbers
    const sanitizedUpdates = {
      ...updates,
      fee: updates.fee != null ? updates.fee : undefined,
      price: (updates as any).price != null ? (updates as any).price : undefined,
    };
    // A repeat rewritten from its cadence (wizard, overview card, offline
    // replay) keeps the stored rule's other keys: dates deleted on their own
    // (skip_dates) do not come back (Codex #297 B2).
    const nextRule = (updates as any).recurrence_rule;
    if (nextRule && typeof nextRule === 'object') {
      const { data: stored, error: readErr } = await supabase
        .from('events')
        .select('id, recurrence_rule')
        .eq('id', eventId)
        .maybeSingle();
      if (readErr) throw readErr;
      const storedRule = (stored as any)?.recurrence_rule;
      // Same repeat as stored (a rename, a time change): the rule is not
      // written, so it can never undo a date deleted meanwhile (Codex #297 round 3).
      if (sameCadence(storedRule, nextRule) && sameEnd(storedRule, nextRule)) delete (sanitizedUpdates as any).recurrence_rule;
      else (sanitizedUpdates as any).recurrence_rule = mergeRecurrenceRule(storedRule, nextRule);
    }

    const { data, error } = await supabase
      .from('events')
      .update(sanitizedUpdates)
      .eq('id', eventId)
      .select(EVENT_PUBLIC_COLUMNS)
      .single();

    if (error) throw error;
    if (sanitizedUpdates.fee !== undefined) tellPriceSaved(eventId);

    return { data: { ...(data as any), ...privateFieldsOf(sanitizedUpdates as any) }, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

export const deleteEvent = async (eventId: string): Promise<{ error: Error | null }> => {
  try {
    const { data, error } = await supabase
      .from('events')
      .delete()
      .eq('id', eventId)
      .select('id');

    if (error) throw error;
    // Not allowed: no rows and no error, and its chat stays.
    if (data?.length) chatsGone({ eventIds: [eventId] });

    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

// ============================================
// PERSONAL GIGS (Solo / Non-Admin Members)
// ============================================

export interface CreatePersonalGigInput {
  /** Optional client-generated UUID so retried offline creates are idempotent. */
  id?: string;
  userId: string;
  title: string;
  eventDate: string;
  startTime?: string;
  endTime?: string;
  venueName?: string;
  fee?: number;
  notes?: string;
}

export interface UpdatePersonalGigInput {
  eventId: string;
  userId: string;
  title?: string;
  eventDate?: string;
  startTime?: string;
  endTime?: string;
  venueName?: string;
  fee?: number;
  notes?: string;
}

export const createPersonalGig = async (
  input: CreatePersonalGigInput
): Promise<{ data: Event | null; error: Error | null }> => {
  try {
    const { userId, title, eventDate, startTime, endTime, venueName, fee, notes } = input;
    const { data: { user } } = await getSafeUser();
    const effectiveUserId = user?.id || userId;

    if (!effectiveUserId) throw new Error('User authentication is required');
    if (!title?.trim()) throw new Error('Gig title is required');
    if (!eventDate) throw new Error('Event date is required');

    const personalFee = fee != null && !isNaN(Number(fee)) ? Number(fee) : 0;

    // 1. Insert into public.events
    const eventPayload = {
      ...(input.id && /^[0-9a-f-]{36}$/i.test(input.id) ? { id: input.id } : {}),
      band_id: null,
      created_by: effectiveUserId,
      event_type: 'gig' as const,
      status: 'confirmed' as const,
      title: title.trim(),
      event_date: eventDate,
      start_time: startTime || null,
      end_time: endTime || null,
      venue_name: venueName?.trim() || null,
      fee: personalFee,
      notes: notes?.trim() || null,
    };

    const { data: newEvent, error: eventError } = await supabase
      .from('events')
      .insert(eventPayload)
      .select(EVENT_PUBLIC_COLUMNS)
      .single();

    if (eventError) throw eventError;

    // 2. Insert single confirmed record into public.event_members
    const memberPayload = {
      event_id: newEvent.id,
      user_id: effectiveUserId,
      role: 'solo',
      fee: personalFee,
      status: 'confirmed',
    };

    const { error: memberError } = await supabase
      .from('event_members')
      .insert(memberPayload);

    // 23505: the row is there already (the offline queue's replay of this
    // same gig repaired it first): saved, never rolled back (that deleted
    // the gig the queue had just counted as synced).
    if (memberError && (memberError as { code?: string }).code !== '23505') {
      console.error('Failed to create personal gig event_member record, rolling back:', memberError);
      await supabase.from('events').delete().eq('id', newEvent.id);
      throw errorFrom(memberError, `Failed to save earnings tracker record: ${memberError.message}`);
    }

    noteNotifyMoment();
    return { data: { ...newEvent, ...privateFieldsOf(eventPayload as any) }, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/** The earnings row of a personal gig follows its fee (`updatePersonalGig`, and the queue). */
export const savePersonalGigFee = async (eventId: string, userId: string, fee: unknown): Promise<{ error: Error | null }> => {
  const { data: { user } } = await getSafeUser();
  const { error } = await supabase
    .from('event_members')
    .update({ fee: Number(fee) || 0 })
    .eq('event_id', eventId)
    .eq('user_id', user?.id || userId);
  return { error: error as Error | null };
};

export const updatePersonalGig = async (
  input: UpdatePersonalGigInput
): Promise<{ data: Event | null; error: Error | null }> => {
  try {
    const { eventId, userId, title, eventDate, startTime, endTime, venueName, fee, notes } = input;
    if (!eventId) throw new Error('Event ID is required');

    const { data: { user } } = await getSafeUser();
    const effectiveUserId = user?.id || userId;

    const updates: Record<string, any> = {};
    if (title !== undefined) updates.title = title.trim();
    if (eventDate !== undefined) updates.event_date = eventDate;
    if (startTime !== undefined) updates.start_time = startTime || null;
    if (endTime !== undefined) updates.end_time = endTime || null;
    if (venueName !== undefined) {
      updates.venue_name = venueName?.trim() || null;
    }
    if (notes !== undefined) updates.notes = notes?.trim() || null;
    if (fee !== undefined) {
      updates.fee = fee != null && !isNaN(Number(fee)) ? Number(fee) : 0;
    }

    let eventQuery = supabase
      .from('events')
      .update(updates)
      .eq('id', eventId)
      .is('band_id', null);

    if (effectiveUserId) {
      eventQuery = eventQuery.eq('created_by', effectiveUserId);
    }

    const { data: updatedEvent, error: eventError } = await eventQuery
      .select(EVENT_PUBLIC_COLUMNS)
      .single();

    if (eventError) throw eventError;

    if (fee !== undefined && effectiveUserId) {
      const personalFee = fee != null && !isNaN(Number(fee)) ? Number(fee) : 0;
      // The earnings row follows the fee; its failure is the save's failure
      // (Codex review 12-13 A16), so the change is retried or queued (both
      // writes can run again) instead of the gig and its earnings disagreeing.
      const { error: memberError } = await savePersonalGigFee(eventId, effectiveUserId, personalFee);
      if (memberError) throw memberError;
    }

    if (fee !== undefined) tellPriceSaved(eventId);

    return { data: { ...(updatedEvent as any), ...privateFieldsOf(updates as any) }, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

export const deletePersonalGig = async (
  eventId: string,
  userId?: string
): Promise<{ error: Error | null }> => {
  try {
    if (!eventId) throw new Error('Event ID is required');

    // Remove matching event_members first
    let memberQuery = supabase.from('event_members').delete().eq('event_id', eventId);
    if (userId) memberQuery = memberQuery.eq('user_id', userId);
    await memberQuery;

    // Delete personal event
    let eventQuery = supabase.from('events').delete().eq('id', eventId).is('band_id', null);
    if (userId) eventQuery = eventQuery.eq('created_by', userId);
    const { data, error } = await eventQuery.select('id');
    if (error) throw error;
    if (data?.length) chatsGone({ eventIds: [eventId] });

    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

// ============================================
// EVENT MEMBERS
// ============================================

export const getEventMembers = async (
  eventId: string,
): Promise<{ data: EventMember[] | null; error: Error | null; /** The lineup was read, its fees were not. */ moneyError?: Error }> => {
  try {
    const { data: lineup, error } = await supabase
      .from('event_members')
      .select(EVENT_MEMBER_COLUMNS)
      .eq('event_id', eventId);

    if (error) throw error;
    const { rows: data, error: moneyError } = await readWithMoney((lineup || []) as any[], eventId);

    const safeData = (data || []).map((m: any) => ({
      ...m,
      profile: m.profile || null,
    })) as EventMember[];

    return { data: safeData, error: null, ...(moneyError ? { moneyError } : {}) };
  } catch (error: any) {
    return { data: null, error };
  }
};

export const inviteToEvent = async (
  eventId: string,
  userId: string,
  role?: string,
  fee?: number
): Promise<{ data: EventMember | null; error: Error | null }> => {
  try {
    const { data, error } = await supabase
      .from('event_members')
      .insert({
        event_id: eventId,
        user_id: userId,
        role: role || null,
        fee: fee != null ? fee : 0,
        status: 'pending',
      })
      .select(EVENT_MEMBER_COLUMNS)
      .single();

    if (error) throw error;

    return { data, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/**
 * The event's day and start time as they are now (coalesce(event_date, date), start_time), for an
 * answer given offline: a yes for Friday must not confirm a gig moved to Saturday since (Codex
 * audit 12-17; 258 asks everyone again for a new date). `data` is null when the event is gone.
 */
export const getEventWhen = async (
  eventId: string
): Promise<{
  data: { date: string | null; startTime: string | null; isRecurring?: boolean; recurrenceRule?: unknown } | null;
  error: Error | null;
}> => {
  try {
    const { data, error } = await supabase
      .from('events')
      .select('event_date, date, start_time, time, is_recurring, recurrence_rule')
      .eq('id', eventId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return { data: null, error: null };
    const row = data as { event_date?: string | null; date?: string | null; start_time?: string | null; time?: string | null; is_recurring?: boolean | null; recurrence_rule?: unknown };
    // The repeat, for an answer given on a later date of a repeating rehearsal (M4).
    return {
      // The start time as the server reads it: coalesce(start_time, "time") (rev2 #12).
      data: { date: row.event_date || row.date || null, startTime: row.start_time || row.time || null, isRecurring: !!row.is_recurring, recurrenceRule: row.recurrence_rule ?? null },
      error: null,
    };
  } catch (error: any) {
    return { data: null, error };
  }
};

/**
 * What the member saw when answering, and which answer this is (265, Codex delta 12-17 H12 / M4 /
 * M5, Codex rev2 of #703).
 * - `day`: the date shown (a date of a repeating rehearsal); `start`: the start time shown (null:
 *   none set; undefined: not kept, an answer queued by an older build: not checked).
 * - `requestId`: this answer's id; sent again after a lost reply, it gets the same reply.
 * - `memberId`: the row answered (Event Detail); `invitedAt`: when the invitation answered was made
 *   (the inbox). Another row since (removed, invited again): 'replaced'.
 * - `seenAt` (an answer kept on the phone): the row's responded_at when the phone read it (null:
 *   none); undefined: not checked. `own`: this phone's earlier requests for the event.
 */
export interface OwnAnswerWhen {
  day?: string | null;
  start?: string | null;
  requestId?: string;
  memberId?: string;
  invitedAt?: string;
  seenAt?: string | null;
  /** This phone's requests for the event begun before this one. */
  own?: string[];
  /** The account that gave the answer (265: another one signed in since answers nothing). */
  user?: string;
  /** The series as the member saw it (265: another cadence or first date is 'moved'). */
  series?: SeriesSeen;
}

// 'cancelled' (269): the event was cancelled, nothing written; final, as 'not_on_event' (both
// queues end it as refused).
export type OwnAnswerResult = 'saved' | 'unchanged' | 'moved' | 'replaced' | 'stale' | 'other_user' | 'not_on_event' | 'cancelled';

/**
 * The user's own row as it is now (265: an answer sent at once is written over this, or over the
 * phone's own earlier requests, nothing else). By row id (Event Detail) or by event and user.
 */
export const readOwnAnswerRow = async (
  eventId: string,
  by: { memberId?: string; userId?: string },
): Promise<{ data: { id: string; responded_at: string | null; created_at: string | null; status?: string | null } | null; error: any }> => {
  try {
    let q: any = supabase.from('event_members').select('id, status, responded_at, created_at');
    q = by.memberId ? q.eq('id', by.memberId) : q.eq('event_id', eventId).eq('user_id', by.userId ?? '');
    const { data, error } = await q.maybeSingle();
    if (error) return { data: null, error };
    return { data: data ? { id: data.id, status: data.status ?? null, responded_at: data.responded_at ?? null, created_at: data.created_at ?? null } : null, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/** 265's RPC is not on this database yet: the caller answers the way it did before. */
const isMissingRpc = (error: any): boolean =>
  error?.code === 'PGRST202' || error?.code === '42883' || /could not find the function/i.test(String(error?.message || ''));

/**
 * The user's own answer, written by the server only if the event is still what they saw, on the
 * row they answered, and (kept on the phone) over nothing newer (265's bw_answer_own_invite).
 * `missing`: the RPC isn't there yet.
 */
export const answerOwnInvite = async (
  eventId: string,
  status: 'confirmed' | 'declined' | 'maybe',
  when: OwnAnswerWhen = {},
): Promise<{
  data: { result: OwnAnswerResult; member?: EventMember; previous?: string | null; retry?: boolean } | null;
  error: any;
  missing?: boolean;
}> => {
  try {
    const { data, error } = await supabase.rpc('bw_answer_own_invite', {
      p_event: eventId,
      p_status: status,
      p_day: when.day ? when.day.slice(0, 10) : null,
      p_start: when.start ?? null,
      p_check_start: when.start !== undefined,
      p_request: when.requestId ?? null,
      p_member: when.memberId || null,
      p_invited_at: when.invitedAt || null,
      p_check_seen: when.seenAt !== undefined,
      p_seen_at: when.seenAt ?? null,
      p_own: when.own?.length ? when.own : null,
      p_user: when.user || null,
      p_series: when.series ?? null,
    });
    if (error) return { data: null, error, missing: isMissingRpc(error) };
    const out = (data || {}) as { result?: OwnAnswerResult; member?: EventMember; previous?: string | null; retry?: boolean };
    if (!out.result) return { data: null, error: new Error('BW_RSVP_REFUSED') };
    return { data: { result: out.result, member: out.member, previous: out.previous ?? null, retry: !!out.retry }, error: null };
  } catch (error: any) {
    return { data: null, error, missing: isMissingRpc(error) };
  }
};

/**
 * Case 116: the note a member wrote with their answer, on their own row. `error` when it wasn't
 * written (0 rows: not on the event any more).
 */
export const saveOwnAnswerNote = async (eventId: string, userId: string, note: string): Promise<{ error: any }> => {
  try {
    const { data, error } = await supabase
      .from('event_members')
      .update({ notes: note })
      .eq('event_id', eventId)
      .eq('user_id', userId)
      .select('id');
    if (error) return { error };
    if (!Array.isArray(data) || data.length === 0) return { error: new Error('BW_RSVP_REFUSED') };
    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

export const respondToEventInvite = async (
  eventMemberId: string,
  status: 'confirmed' | 'declined' | 'maybe'
): Promise<{ data: EventMember | null; error: Error | null }> => {
  try {
    const { data, error } = await supabase
      .from('event_members')
      .update({
        status,
        responded_at: new Date().toISOString(),
      })
      .eq('id', eventMemberId)
      .select(EVENT_MEMBER_COLUMNS)
      .maybeSingle();

    if (error) throw error;

    return { data, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

export const removeFromEvent = async (eventMemberId: string): Promise<{ error: Error | null }> => {
  try {
    const { error } = await supabase
      .from('event_members')
      .delete()
      .eq('id', eventMemberId);

    if (error) throw error;

    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

export const getUserEventMembership = async (
  eventId: string,
  userId: string
): Promise<{ data: EventMember | null; error: Error | null }> => {
  try {
    const { data: row, error } = await supabase
      .from('event_members')
      .select(EVENT_MEMBER_COLUMNS)
      .eq('event_id', eventId)
      .eq('user_id', userId)
      .maybeSingle();

    if (error) throw error;
    const data = row ? (await withMoney([row as any], eventId))[0] : null;

    return { data: data || null, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

// ============================================
// STATISTICS
// ============================================

export const getEventStats = async (
  bandId: string,
  year?: number
): Promise<{
  data: {
    totalEvents: number;
    confirmedEvents: number;
    totalRevenue: number;
    /** This year's fees in other currencies than the band's, per currency (never in totalRevenue). */
    otherRevenue: Record<string, number>;
    /** The currency totalRevenue is in (the band's), or null when it could not be read. */
    currency: string | null;
    upcomingEvents: number;
    revenueChange: number;
  } | null;
  error: Error | null;
}> => {
  try {
    const currentYear = year || new Date().getFullYear();
    const startOfYear = `${currentYear}-01-01`;
    const endOfYear = `${currentYear}-12-31`;
    
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentMonthStart = toLocalDateString(new Date(now.getFullYear(), currentMonth, 1));
    const currentMonthEnd = toLocalDateString(new Date(now.getFullYear(), currentMonth + 1, 0));
    
    const prevMonthStart = toLocalDateString(new Date(now.getFullYear(), currentMonth - 1, 1));
    const prevMonthEnd = toLocalDateString(new Date(now.getFullYear(), currentMonth, 0));

    // What repeats may have begun in a year before: it is still to come.
    const { data: read, error } = await supabase
      .from('events')
      .select(`id, status, event_type, currency, ${NIGHT_COLUMNS}`)
      .eq('band_id', bandId)
      .or(`and(event_date.gte.${startOfYear},event_date.lte.${endOfYear}),is_recurring.eq.true`);

    if (error) throw error;
    const rows = ((read || []) as any[]).filter((r) => r.event_date >= startOfYear && r.event_date <= endOfYear);
    const toBePlayed = byNextNight((read || []) as any[], now).filter((r) => r.night >= startOfYear && r.night <= endOfYear);
    // Codex rev 2 #6: sums in the band's currency; a gig in another one apart.
    const bandCurrency = bandCurrencyIfActive(bandId)
      ?? ((await supabase.from('bands').select('pricing_currency').eq('id', bandId).maybeSingle()).data as { pricing_currency?: string | null } | null)?.pricing_currency
      ?? null;
    // Gig fees from bw_event_private (078): admins only, members count 0.
    const { data: priv } = await getEventPrivate((rows || []).map((r: any) => r.id));
    const feeOf = new Map(priv.map((p) => [p.event_id, Number(p.private.fee) || 0]));
    const events = (rows || []).map((r: any) => ({ ...r, fee: feeOf.get(r.id) || 0 }));

    // Confirmed gigs only (exclude rehearsals)
    const confirmedGigs = events?.filter(e => 
      (e.status === 'confirmed' || e.status === 'completed') &&
      e.event_type !== 'rehearsal'
    ) || [];

    const currentMonthRevenue = feesByCurrency(confirmedGigs
      .filter(e =>
        e.event_date >= currentMonthStart &&
        e.event_date <= currentMonthEnd
      ), bandCurrency).total;

    const prevMonthRevenue = feesByCurrency(confirmedGigs
      .filter(e =>
        e.event_date >= prevMonthStart &&
        e.event_date <= prevMonthEnd
      ), bandCurrency).total;
    const yearFees = feesByCurrency(confirmedGigs, bandCurrency);
    
    let revenueChange = 0;
    if (prevMonthRevenue > 0) {
      revenueChange = Math.round(((currentMonthRevenue - prevMonthRevenue) / prevMonthRevenue) * 100);
    } else if (currentMonthRevenue > 0) {
      revenueChange = 100;
    }

    // Upcoming confirmed gigs only (exclude past gigs & rehearsals)
    const upcomingConfirmedGigs = toBePlayed.filter(e => (e.status === 'confirmed' || e.status === 'completed') && e.event_type !== 'rehearsal');

    const stats = {
      totalEvents: events?.length || 0,
      confirmedEvents: upcomingConfirmedGigs.length,
      totalRevenue: yearFees.total,
      otherRevenue: yearFees.other,
      currency: bandCurrency,
      upcomingEvents: toBePlayed.filter(e => e.status !== 'cancelled').length,
      revenueChange,
    };

    return { data: stats, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

export const getMemberPersonalStats = async (
  bandId: string | null | undefined,
  userId: string,
  year?: number
): Promise<{
  data: {
    /** Own fees on gigs played this year, in the band's currency. */
    totalEarned: number;
    confirmedFee: number;
    pendingFee: number;
    revenueChange: number;
    confirmedCount: number;
    /** Review M3 (180): `totalEarned`'s gigs in other currencies than the band's, per currency (never added in). */
    otherEarned: Record<string, number>;
  } | null;
  error: Error | null;
}> => {
  try {
    const currentYear = year || new Date().getFullYear();
    const startOfYear = `${currentYear}-01-01`;
    const endOfYear = `${currentYear}-12-31`;
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const curStart = toLocalDateString(new Date(now.getFullYear(), now.getMonth(), 1));
    const curEnd = toLocalDateString(new Date(now.getFullYear(), now.getMonth() + 1, 0));
    const prevStart = toLocalDateString(new Date(now.getFullYear(), now.getMonth() - 1, 1));
    const prevEnd = toLocalDateString(new Date(now.getFullYear(), now.getMonth(), 0));

    // Query user's event_memberships
    let query = supabase
      .from('event_members')
      .select(`event_id, status, events!inner(band_id, status, event_type, created_by, currency, ${NIGHT_COLUMNS})`)
      .eq('user_id', userId);

    if (year) {
      query = query
        .gte('events.event_date', startOfYear)
        .lte('events.event_date', endOfYear);
    }

    const { data: memberships, error } = await query;

    if (error) throw error;

    // Own fees come from bw_event_member_money (071).
    const { data: ownMoney } = await getEventMemberMoney();
    const feeByEvent = new Map(ownMoney.filter((m) => m.user_id === userId).map((m) => [m.event_id, m.fee]));
    const rawRows = ((memberships || []) as any[]).map((r) => ({ ...r, fee: feeByEvent.get(r.event_id) ?? 0 }));
    // Include events for the specific bandId (if given) PLUS any personal gigs (events.band_id IS NULL)
    const rows = rawRows.filter(r => {
      if (bandId && bandId !== 'all') {
        return r.events?.band_id === bandId || !r.events?.band_id;
      }
      return true;
    });

    const confirmed = rows.filter(r => 
      r.status === 'confirmed' && 
      (r.events?.status === 'confirmed' || r.events?.status === 'completed') &&
      r.events?.event_type !== 'rehearsal'
    );
    const upcomingConfirmed = confirmed.filter(r => (r.events?.event_date || '') >= today);
    // One that repeats is still to come; its fee is the row's, on its own day.
    const stillToCome = confirmed.filter(r => r.events?.event_date && nextNight(r.events, now));
    const pastConfirmed = confirmed.filter(r => (r.events?.event_date || '') < today);

    // Review M3 (180): sums in the band's currency, as getEventStats; a band gig saved in another
    // currency apart (a personal gig counts in the band's, as on Home).
    const bandCurrency = bandId && bandId !== 'all'
      ? bandCurrencyIfActive(bandId)
        ?? ((await supabase.from('bands').select('pricing_currency').eq('id', bandId).maybeSingle()).data as { pricing_currency?: string | null } | null)?.pricing_currency
        ?? null
      : null;
    const sums = (list: any[]) => feesByCurrency(list.map((r) => ({ fee: r.fee, currency: r.events?.band_id ? r.events?.currency : null })), bandCurrency);
    const confirmedFee = sums(upcomingConfirmed).total;
    const earned = sums(pastConfirmed);
    const totalEarned = earned.total;
    const pending = rows.filter(r => r.status === 'pending');
    const pendingFee = sums(pending).total;
    const curMonth = sums(confirmed.filter((r: any) => r.events?.event_date >= curStart && r.events?.event_date <= curEnd)).total;
    const prevMonth = sums(confirmed.filter((r: any) => r.events?.event_date >= prevStart && r.events?.event_date <= prevEnd)).total;
    let revenueChange = 0;
    if (prevMonth > 0) revenueChange = Math.round(((curMonth - prevMonth) / prevMonth) * 100);
    else if (curMonth > 0) revenueChange = 100;

    return { data: { totalEarned, confirmedFee, pendingFee, revenueChange, confirmedCount: stillToCome.length, otherEarned: earned.other }, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};
