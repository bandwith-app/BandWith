import { invitePossible } from '@/lib/inboxAsk';
import { TravelLine } from '@/app/components/travel/Travel';
import { placeToReach } from '@/lib/placeToReach';
import React, { useState, useMemo, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  X,
  MapPin,
  Clock,
  Calendar,
  CurrencyIcon,
  AlertTriangle,
  CheckCircle2,
} from '@/app/components/icons';
import { IconButton } from '@/app/components/bw/Screen';
import { RailSheet } from '@/lib/railActions';
import { PillButton, PillField, FormError } from '@/app/components/bw/Form';
import { usePeekingScroll } from '@/app/components/ui/PeekingScrollContainer';
import type { Notification } from '@/lib/services/notifications';
import { currencySymbol, useCurrency } from '@/lib/currency';
import { useOptionalBand } from '@/lib/BandContext';
import { notificationBandId } from '@/lib/notificationRouting';
import { MapsLink } from '@/app/components/ui/MapsLink';
import { supabase } from '@/lib/supabase';
import { findCalendarEvent, findEventConflicts, isSameCalendarEvent } from '@/lib/eventConflicts';
import { otherBandOf } from '@/app/components/event/AlsoThatDay';
import { SheetTitle } from '@/app/components/bw/SheetTitle';
import { cn } from '@/app/components/ui/utils';
import { formatDayShort, formatTime12 } from '@/app/components/event/format';
import { inviteFeeCurrency, inviteFeeToShow } from '@/lib/inviteFee';
import { inviteWhen, isResidencyInvite, type InviteWhen } from '@/lib/inviteWhen';
import { isSurelyOver } from '@/lib/gigTiming';
import { residencyInviteAnswer } from '@/lib/residency';
import { useSheetDrag } from '@/app/components/bw/useSheetDrag';
import { useSystemBack } from '@/lib/backStack';
import { useFocusTrap } from '@/lib/focusTrap';
import { useT, intlLocale } from '@/lib/i18n';
import { oneDateLine } from '@/lib/everyDate';
import { UserError } from '@/lib/userError';
import { beforeCutoff, SEND_CUTOFF_MS } from '@/lib/offline/cutoff';
import { isKeepable } from '@/lib/offline/keptActions';
import { useOnline } from '@/lib/offline/useOnline';
import { pendingRsvps } from '@/lib/offline/rsvpQueue';
import { residencyOfflineRefusal } from '@/lib/residency';
import { declinedNights, invitePay, invitePayKey, nightTimesDiffer, readInviteNights, type InviteNight } from '@/lib/residencyInviteNights';
import { useGigCurrency } from '@/app/hooks/useGigCurrency';
import { useLineupSoFar } from '@/app/hooks/useLineupSoFar';
import { LineupSoFar } from '@/app/components/event/LineupSoFar';

export type RsvpStatus = 'confirmed' | 'maybe' | 'declined';

export interface EventRSVPSheetProps {
  notification: Notification;
  /**
   * I'm in. The optional note is also saved by the sheet itself (event_members.notes).
   * `shown`: the day and time the sheet showed, the ones the answer is for (H12).
   */
  /** `keep`: the note found no signal, so the answer waits on this phone with it and both go together. */
  onAccept: (note?: string, shown?: InviteWhen, keep?: boolean) => Promise<void>;
  /** I can't. */
  onDecline: (note?: string, shown?: InviteWhen, keep?: boolean) => Promise<void>;
  /**
   * Optional single handler for both answers (I'm in / I can't). When
   * given it is used instead of onAccept / onDecline. Maybe is no longer offered.
   */
  onRespond?: (status: RsvpStatus, note?: string, shown?: InviteWhen) => Promise<void>;
  onClose: () => void;
  /** The user's calendar (not declined, theirs): for schedule conflicts only (Codex rev4 of #703 #8). */
  calendarEvents?: any[];
  /**
   * Every event on this phone, a declined one or one a no given offline hid too (rev3 #11): for the
   * invite's own day and time. Absent: calendarEvents.
   */
  inviteEvents?: any[];
  currentUserId?: string;
  /** Answer to preselect (e.g. the member's current status). */
  initialStatus?: RsvpStatus;
}

const kindOf = (e: any): 'personal gig' | 'rehearsal' | 'gig' => {
  if (!e?.band_id) return 'personal gig';
  return String(e.status || '').toUpperCase() === 'REHEARSAL' ? 'rehearsal' : 'gig';
};

/** Figma "Event / RSVP – conflict" (23:1213): sheet, two answers, optional note. */
export const EventRSVPSheet: React.FC<EventRSVPSheetProps> = ({
  notification,
  onAccept,
  onDecline,
  onRespond,
  onClose,
  calendarEvents = [],
  inviteEvents,
  currentUserId,
  initialStatus,
}) => {
  const t = useT();
  const drag = useSheetDrag(onClose);
  // Android Back and Escape close this sheet, not the screen beneath.
  useSystemBack(true, onClose);
  // Its own focus trap: opened from the inbox or the urgent pop-up (which
  // close as it opens), it takes the focus over, and gives it back to what
  // opened them (the bell) when it closes.
  const sheetRef = React.useRef<HTMLDivElement | null>(null);
  useFocusTrap(sheetRef, true);
  const { code: activeCurrency } = useCurrency(); // re-render money labels when the band currency changes
  const bandsForCurrency = useOptionalBand()?.bands;
  const [isSubmitting, setIsSubmitting] = useState(false);
  // An older "maybe" preselects nothing: the member picks a firm answer.
  const [choice, setChoice] = useState<RsvpStatus | null>(initialStatus === 'maybe' ? null : initialStatus ?? null);
  // What the member typed (null: nothing yet), and the note waiting on this phone with its answer.
  const [typed, setTyped] = useState<string | null>(null);
  const [kept, setKept] = useState<{ text: string; status: string } | null>(null);
  // The waiting note is that answer's: untouched, it never goes with the other one (case 116).
  const note = typed ?? (kept && (!choice || choice === kept.status) ? kept.text : '');
  const [error, setError] = useState<string | null>(null);
  const { containerRef, maskStyle } = usePeekingScroll<HTMLDivElement>();

  const KIND_LABEL = { 'personal gig': t('personal gig'), rehearsal: t('rehearsal'), gig: t('gig') };

  const data = notification.data || {};
  const eventId = data.event_id as string | undefined;
  // An answer waiting on this phone keeps its note: changed, it is still there to send (case 116).
  useEffect(() => {
    if (!eventId) return;
    let alive = true;
    void pendingRsvps()
      .then((waiting) => {
        const last = [...waiting].reverse().find((w) => w.eventId === eventId);
        if (alive && last?.note) setKept({ text: last.note, status: last.status });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [eventId]);
  // Calendar items keep a numeric `id` and the UUID in `eventId`.
  const matchedEvent = useMemo<any>(() => findCalendarEvent(inviteEvents ?? calendarEvents, eventId), [inviteEvents, calendarEvents, eventId]);

  const matchedStatus = String(matchedEvent?.status || '').toUpperCase();
  const eventType =
    (data.event_type as string) ||
    (matchedStatus === 'REHEARSAL' ? 'rehearsal' : matchedStatus === 'QUOTE' || matchedStatus === 'QUOTED' ? 'quote' : 'gig');
  const eventTitle = (data.event_title as string) || matchedEvent?.title || notification.title;
  // An invite whose gig isn't in this member's calendar yet: read it from the event itself,
  // public columns only (no fee or client), instead of "TBD", and for the day and time as they
  // are now, not the notification's copy (H12).
  type Fetched = { date?: string; time?: string | null; endTime?: string | null; venue?: string; address?: string; city?: string; is_recurring?: boolean; recurrence_rule?: unknown };
  const [fetched, setFetched] = useState<Fetched | null>(null);
  const online = useOnline();
  /** The read came back, with the event or without it (no signal, not readable). */
  const [readDone, setReadDone] = useState(false);
  const needsFetch = !!eventId && !matchedEvent;
  /** The event as it is now (null: not readable, or no signal). */
  const readEvent = async (): Promise<Fetched | null> => {
    if (!eventId) return null;
    try {
      const { data: row } = await supabase
        .from('events')
        .select('event_date, date, start_time, time, end_time, venue_name, venue, venue_address, address, venue_city, is_recurring, recurrence_rule')
        .eq('id', eventId)
        .maybeSingle();
      if (!row) return null;
      const r = row as Record<string, any>;
      return {
        date: r.event_date || r.date || undefined,
        // null: read, and none set (an answer is checked against it).
        time: r.start_time || r.time || null,
        endTime: r.end_time || null,
        venue: r.venue_name || r.venue || r.venue_city || undefined,
        address: r.venue_address || r.address || undefined,
        city: r.venue_city || undefined,
        is_recurring: !!r.is_recurring,
        recurrence_rule: r.recurrence_rule ?? undefined,
      };
    } catch {
      /* offline: the sheet keeps what the notification had */
      return null;
    }
  };
  useEffect(() => {
    if (!needsFetch || !eventId) return;
    let alive = true;
    void readEvent().then((row) => {
      if (!alive) return;
      if (row) setFetched(row);
      setReadDone(true);
    });
    return () => {
      alive = false;
    };
    // Back online, it is read again: a copy's passed day may have moved.
  }, [needsFetch, eventId, online]);

  // One version of the day and time, shown and answered for (H12): the live event before the
  // notification's copy, which keeps the date it was sent with after the gig moves.
  // A residency night read on send that differs from the phone's copy: shown from then on, so the
  // member answers for it (Codex rev6 of #703 #8).
  const [serverWhen, setServerWhen] = useState<InviteWhen | null>(null);
  const when = serverWhen ?? inviteWhen(data, matchedEvent, fetched);
  const askingBand = notification.band_id || (data.band_id as string | undefined) || matchedEvent?.band_id || null;
  /**
   * The night asked about is over: nothing to answer (not a repeating event's, nor a residency's, which
   * covers all its nights). The notice's own day counts only once the event couldn't be read: it may have moved.
   */
  const nightOver = (at: InviteWhen, end: string | null | undefined, read: boolean): boolean =>
    !isResidencyInvite(data) && !at.series?.repeats && !!at.date && (at.source === 'event' || (at.source === 'notification' && read))
    && isSurelyOver({ date: at.date, start: at.time, end, band: askingBand });
  const over = nightOver(when, matchedEvent ? matchedEvent.endTime : fetched?.endTime, readDone || !needsFetch);
  const eventDate = when.date;
  const eventTime = when.time;

  // A residency invite answers all its nights at once (263: the invite's event_ids). Every night is
  // shown, conflicts are checked on each, and the sheet says the answer covers them all (final
  // audit #5: one date shown, "No schedule conflicts" with a booking on night two).
  const nightIds = useMemo(() => residencyInviteAnswer(data, 'confirmed')?.eventIds ?? [], [data]);
  const manyNights = nightIds.length > 1;
  // Every residency invite, one night included, is read and checked (pay, answers, send); manyNights
  // is only how the dates are shown (Codex 12-18 F2: a one-night extension skipped both checks).
  const series = nightIds.length > 0;
  const [readNightsRows, setReadNightsRows] = useState<Night[] | null>(null);
  const [serverNights, setServerNights] = useState<Night[] | null>(null);
  /**
   * The invite's nights as the server has them now (null: not readable, or no signal): days,
   * times, and the member's own fee, currency and answer on each (final total audit 12-18 #5–#7).
   */
  const readNights = (): Promise<Night[] | null> => readInviteNights(nightIds, currentUserId);
  // Nights not on this phone: read once, to show them.
  const nightsOnPhone = useMemo(
    () => nightIds.map((id) => findCalendarEvent(inviteEvents ?? calendarEvents, id)),
    [nightIds, inviteEvents, calendarEvents],
  );
  const missingNight = manyNights && nightsOnPhone.some((e, i) => !e && nightIds[i] !== eventId);
  // Read once for every residency invite: a night not on this phone, and the pay and answers the
  // invite's copy can't tell (final total audit 12-18 #5, #7).
  useEffect(() => {
    if (!series) return;
    let alive = true;
    void readNights().then((rows) => {
      if (alive && rows) setReadNightsRows(rows);
    });
    return () => {
      alive = false;
    };
  }, [series, nightIds.join(','), currentUserId]);
  const nights = useMemo<Night[]>(() => {
    if (!series) return [];
    if (serverNights) return sortNights(serverNights);
    return sortNights(
      nightIds.map((id, i): Night => {
        const read = readNightsRows?.find((r) => r.id === id);
        // The pay and the member's answer only come from the read (the phone's copy has neither).
        const extra = read ? { fee: read.fee, currency: read.currency, status: read.status } : {};
        if (id === eventId) return { id, date: eventDate, time: eventTime ?? null, ...extra };
        const ev = nightsOnPhone[i];
        if (ev?.date) return { id, date: String(ev.date).slice(0, 10), time: ev.timeSet === false ? null : ev.time || null, ...extra };
        return read ?? { id };
      }),
    );
  }, [series, serverNights, nightIds, nightsOnPhone, readNightsRows, eventId, eventDate, eventTime]);
  const venue = (data.venue as string) || matchedEvent?.location || fetched?.venue;
  const venueAddress = (data.venue_address as string) || matchedEvent?.venueAddress || fetched?.address;

  // Who else is on the gig so far: names, parts and answers, never fees.
  const lineup = useLineupSoFar(
    eventId,
    notification.band_id || (data.band_id as string | undefined) || matchedEvent?.bandId || null,
    currentUserId,
  );

  // Re-audit #4 (final audit 12-18): an invite whose data has no currency (residency
  // invites) reads the gig's stored one, which members may read (never its fee): a
  // residency made in EUR stays in EUR after the band prices in GBP.
  // Round 3: never a guessed symbol. Until it is read ('reading') or when it can't be
  // ('failed'), the fee shows no amount; back online, it is read again.
  const ownCurrency = /^[A-Za-z]{3}$/.test(String(data.currency ?? '').trim());
  const gigCurrency = useGigCurrency(eventId, ownCurrency);
  const gigCode = typeof gigCurrency === 'object' ? gigCurrency.code : null;
  const currencyKnown = ownCurrency || !eventId || typeof gigCurrency === 'object';

  // Members see only their own fee, never the gig total.
  const memberFee = inviteFeeToShow(data);
  // The inviting band's currency, not the selected band's (final audit #16; as the notification detail, i18n #9).
  const feeCode = inviteFeeCurrency(gigCode ? { ...data, currency: gigCode } : data, notificationBandId(notification), bandsForCurrency as { id?: string; pricing_currency?: string }[] | undefined, activeCurrency);
  const feeSymbol = currencySymbol(feeCode);
  // A residency's nights as read (final total audit 12-18): each its own start time when they
  // differ (#6), the pay as it is now, night by night when it differs (#7), and the nights the
  // member already said they can't make (#5).
  const timesDiffer = manyNights && nightTimesDiffer(nights);
  const pay = series ? invitePay(nights) : null;
  const shownPay = nights.map((n) => ({
    id: n.id,
    fee: n.fee !== undefined ? n.fee : memberFee,
    currency: n.currency !== undefined ? n.currency : feeCode,
  }));
  const answersKnown = series && nights.length > 0 && nights.every((n) => n.status !== undefined);
  const declinedCount = answersKnown ? declinedNights(nights) : 0;
  const allDeclined = answersKnown && declinedCount === nights.length;
  // Opened from Going (sim gate 12-18 #4) while every night is declined: Going isn't on offer,
  // so it isn't left chosen either.
  useEffect(() => {
    if (allDeclined && choice === 'confirmed') setChoice(null);
  }, [allDeclined, choice]);
  const moneyText = (fee: number | null, code: string | null) =>
    fee != null && fee > 0 ? `${currencySymbol(code || feeCode)}${fee.toLocaleString(intlLocale())}` : '—';
  const creatorName = (data.creator_name as string) || (data.creator_id ? t('Band Admin') : null);

  const loadInTime = matchedEvent?.loadInTime as string | undefined;
  const soundcheckTime = matchedEvent?.soundcheckTime as string | undefined;
  const showTime = matchedEvent && eventTime ? eventTime : undefined;

  // Calendar conflict: another active event on the same date; a residency's, on any of its nights
  // (its own nights are no conflict).
  const conflict = useMemo<{ event: any; date?: string } | null>(() => {
    if (!manyNights) {
      const event = findEventConflicts(calendarEvents, { eventId, date: eventDate })[0];
      return event ? { event } : null;
    }
    for (const n of nights) {
      const event = findEventConflicts(calendarEvents, { eventId: n.id, date: n.date })
        .find((e: any) => !nightIds.some((id) => isSameCalendarEvent(e, id)));
      if (event) return { event, date: n.date };
    }
    return null;
  }, [calendarEvents, eventDate, eventId, manyNights, nights, nightIds]);
  const conflictEvent = conflict?.event ?? null;

  const isRehearsal = eventType === 'rehearsal';
  const isQuote = !isRehearsal && invitePossible(data.tentative === true || eventType === 'quote', matchedStatus);
  // The same two answers as everywhere: a booked date, or a possible one.
  const CHOICES: { value: RsvpStatus; label: string }[] = [
    { value: 'confirmed', label: isQuote ? t("I'm free") : t("I'm in") },
    { value: 'declined', label: t("I can't") },
  ];
  const label = isRehearsal ? t('Rehearsal') : isQuote ? t('Possible gig') : t('Gig');

  const dayLabel = formatDayShort(eventDate);
  const dateLabel = dayLabel || t('Date TBD');
  const timeLabel = eventTime ? formatTime12(eventTime) : t('TBD');
  const schedule = [
    loadInTime && t('Load {time}', { time: formatTime12(loadInTime) }),
    soundcheckTime && t('Sound {time}', { time: formatTime12(soundcheckTime) }),
    showTime && t('Show {time}', { time: formatTime12(showTime) }),
  ]
    .filter(Boolean)
    .join(' · ');

  const conflictLine = conflictEvent
    ? (() => {
        const start = formatTime12(conflictEvent.time);
        const end = formatTime12(conflictEvent.endTime);
        const when = start ? (end ? `${start} – ${end}` : start) : t('same day');
        const band = otherBandOf(conflictEvent, { bandId: notification.band_id });
        const line = `${conflictEvent.title || t('Event')}${band ? ` · ${band}` : ''} · ${when} (${KIND_LABEL[kindOf(conflictEvent)]})`;
        return conflict?.date ? `${formatDayShort(conflict.date)} · ${line}` : line;
      })()
    : '';

  /** Writes the note on the member's own row. */
  const saveOwnRow = async (patch: Record<string, unknown>): Promise<string | null | 'no signal'> => {
    if (!eventId || !currentUserId) return t('Could not find your invitation for this event.');
    const answer = await beforeCutoff(
      Promise.resolve(supabase.from('event_members').update(patch).eq('event_id', eventId).eq('user_id', currentUserId).select('id')),
      Date.now() + SEND_CUTOFF_MS,
    ).catch((error: unknown) => ({ done: true as const, value: { data: null, error } }));
    if (!answer.done || (answer.value.error && isKeepable(answer.value.error))) return 'no signal';
    const { data: rows, error: upErr } = answer.value;
    // Never the raw server text (offline, permissions): a sentence the user can act on.
    if (upErr) return t('Check your connection and try again.');
    if (!rows || rows.length === 0) return t('Could not find your invitation for this event.');
    return null;
  };

  // Codex re-review 12-17 (#701 rev 2): a residency's answer is never kept for
  // later (it covers all its nights at once), so offline the sheet says so
  // instead of promising to send it, and Send waits for signal.
  const offlineRefusal = online ? null : residencyOfflineRefusal(notification.data);
  const handleSend = async () => {
    if (isSubmitting || !choice || over) return;
    setIsSubmitting(true);
    setError(null);
    const trimmed = note.trim();
    let keep = false;
    try {
      // Sent before the first read came back: a night that is over saves nothing, not the note either.
      if (online && needsFetch && !readDone && !isResidencyInvite(data)) {
        const row = await readEvent();
        if (row) setFetched(row);
        setReadDone(true);
        if (nightOver(inviteWhen(data, matchedEvent, row), row?.endTime, true)) return;
      }
      // Save the note first: the parent closes the sheet once it has the answer.
      // Offline the answer waits on the phone (C-14) and the note waits with it (case 116).
      if (trimmed && online) {
        const err = await saveOwnRow({ notes: trimmed });
        // A residency's answer is never kept for later: its note doesn't either.
        keep = err === 'no signal' && !residencyOfflineRefusal(notification.data) && when.source === 'event' && !onRespond;
        if (err === 'no signal' && !keep) {
          setError(t('Your note was not saved: {error}', { error: t('Check your connection and try again.') }));
          return;
        }
        if (err && !keep) {
          setError(t('Your note was not saved: {error}', { error: err }));
          return;
        }
      }
      // Answered only for a day read from the event (Codex rev2 of #703 #1): sent before the first
      // read came back, it is read now, and sent only if it is what the sheet shows; else the sheet
      // shows it and the member answers again (rev3 #2).
      let at = when;
      // A residency is answered for its nights from the series (250), which doesn't check the night
      // shown: that night is read from the server first, never taken from the phone's copy (Codex
      // rev5 of #703 #4: deleted since, it would answer for nights the member never saw).
      const residency = online && choice !== 'maybe' && !!residencyInviteAnswer(data, choice);
      if (residency) {
        const row = await readEvent();
        const fresh = row ? inviteWhen(data, undefined, row) : null;
        if (!fresh || fresh.source !== 'event') {
          setError(t('We couldn’t check the date of this event, so your answer wasn’t sent. Try again.'));
          return;
        }
        const hhmm = (x: string | null | undefined) => (x ? x.slice(0, 5) : null);
        // The time too, a time first known now included (Time TBD shown: rev6 #6).
        if (fresh.date !== when.date || hhmm(fresh.time) !== hhmm(when.time)) {
          setServerWhen(fresh);
          setError(fresh.date !== when.date ? t('The date changed. Check it and answer again.') : t('The time changed. Check it and answer again.'));
          return;
        }
        at = fresh;
        // Every night, as shown: one moved, deleted or first known now is shown, then answered.
        if (series) {
          const freshNights = await readNights();
          if (!freshNights) {
            setError(t('We couldn’t check the date of this event, so your answer wasn’t sent. Try again.'));
            return;
          }
          if (nightsKey(freshNights) !== nightsKey(nights)) {
            setServerNights(freshNights);
            setError(t('The dates changed. Check them and answer again.'));
            return;
          }
          // The pay too (final total audit 12-18 #7): lowered since the invite, the member sees it first.
          if (invitePayKey(freshNights) !== invitePayKey(shownPay)) {
            setServerNights(freshNights);
            setError(t('Your pay changed. Check it and answer again.'));
            return;
          }
          // Every night already declined: Going would change nothing (#5).
          if (choice === 'confirmed' && freshNights.length > 0 && declinedNights(freshNights) === freshNights.length) {
            setServerNights(freshNights);
            setChoice(null);
            setError(t('You said you can’t make these nights, so Going isn’t available here. Ask an admin to add you back.'));
            return;
          }
          // Case 103: the day of every night shown goes with the answer, not only the invited one.
          at = { ...at, nightsSeen: Object.fromEntries(freshNights.flatMap((n) => (n.date ? [[n.id, n.date.slice(0, 10)]] : []))) };
        }
      }
      if (at.source !== 'event' && online && needsFetch && !residency) {
        const row = await readEvent();
        if (row) {
          setFetched(row);
          at = inviteWhen(data, matchedEvent, row);
          const hhmm = (x: string | null | undefined) => (x ? x.slice(0, 5) : null);
          if (at.date !== when.date) {
            setError(t('The date changed. Check it and answer again.'));
            return;
          }
          if (hhmm(at.time) !== hhmm(when.time)) {
            setError(t('The time changed. Check it and answer again.'));
            return;
          }
        }
      }
      // Online, nothing is sent for a day not read from the event: neither answer, a residency's
      // neither (Codex rev4 of #703 #3). Offline, the answer is kept only for one read before
      // (the caller says "No connection" otherwise).
      if (at.source !== 'event' && online) {
        setError(t('We couldn’t check the date of this event, so your answer wasn’t sent. Try again.'));
        return;
      }
      if (onRespond) await onRespond(choice, trimmed || undefined, at);
      else if (choice === 'confirmed') await onAccept(trimmed || undefined, at, ...(keep ? [true] : []));
      else await onDecline(trimmed || undefined, at, ...(keep ? [true] : []));
    } catch (err: any) {
      console.error('RSVP action error:', err);
      // Only words written for people (188, 316): anything else is the server's own.
      setError(err instanceof UserError ? err.message : t('Could not send your RSVP. Please try again.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        className="bw-rail-sheet fixed inset-0 z-[184] bg-black/60"
        onClick={onClose}
      />

      {/* Figma: Event / RSVP – conflict */}
      <motion.div
        ref={sheetRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={t('RSVP: {title}', { title: eventTitle })}
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'tween', duration: 0.32, ease: [0.32, 0.72, 0, 1] }}
        className="bw-rail-sheet bw-sheet-card outline-none fixed bottom-0 left-0 right-0 z-[185] bw-sheet-page bg-background text-foreground rounded-t-[32px] sm:rounded-[32px] px-5 pt-3 sm:max-w-lg sm:mx-auto sm:bottom-6 max-h-[90vh] overflow-hidden flex flex-col"
        style={{ paddingBottom: 'calc(16px + var(--safe-bottom))' }}
        {...drag.sheet}
      >
        {/* Sheet header (fixed) */}
        <div className="shrink-0 flex flex-col gap-3 pb-3" {...drag.handle}>
          <span className="bw-grabber mx-auto w-10 h-[5px] rounded-full bg-muted-foreground/55" />
          <div className="flex items-start gap-3">
            <div className="flex-1 min-w-0 flex flex-col gap-1">
              <p className="bw-label-sm text-muted-foreground">{t('RSVP')}{dayLabel ? ` · ${dayLabel}` : ''}</p>
              <SheetTitle>{over ? t('This date has passed') : t('Can you make it?')}</SheetTitle>
              {creatorName && (
                <p className="bw-body-sm text-muted-foreground mt-1">{t('Scheduled by {name}', { name: creatorName })}</p>
              )}
            </div>
            <RailSheet onClose={onClose} />
            <IconButton label={t('Close')} icon={<X />} size="sm" onClick={onClose} />
          </div>
        </div>

        {/* The details scroll and fade out at the bottom, not the sheet: a
            mask on the sheet itself let the screen behind show through. The
            answers stay in the footer below, always in reach (P3, 28 Nov). */}
        <div
          ref={containerRef}
          data-testid="rsvp-scroll"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain flex flex-col gap-4 pb-2"
          style={maskStyle}
        >
        {/* Event details */}
        <div className="flex flex-col gap-3 p-4 rounded-[16px] bg-card">
          <div className="flex flex-col gap-1 min-w-0">
            <span className="bw-label-xs text-muted-foreground">{label}</span>
            <span className="bw-label-md [overflow-wrap:anywhere]">{eventTitle}</span>
          </div>
          {manyNights ? (
            <SheetKV
              icon={<Calendar className="w-4 h-4" />}
              k={t('Dates')}
              v={
                <span className="flex flex-col items-end gap-0.5" data-testid="rsvp-nights">
                  {nights.map((n) => (
                    <span key={n.id} className="flex flex-col items-end">
                      <span>
                        {formatDayShort(n.date) || t('Date TBD')}
                        {timesDiffer ? ` · ${(n.time && formatTime12(n.time)) || t('TBD')}` : ''}
                      </span>
                      {/* A night already declined: its own line, kept whole (a phone broke it as "Can't make / it"). */}
                      {String(n.status ?? '').toLowerCase() === 'declined' && (
                        <span className="whitespace-nowrap opacity-60" data-testid="rsvp-night-declined">
                          {t("Can't make it")}
                        </span>
                      )}
                    </span>
                  ))}
                </span>
              }
            />
          ) : (
            <SheetKV icon={<Calendar className="w-4 h-4" />} k={t('Date')} v={dateLabel} />
          )}
          {/* Nights at different times: each date carries its own (final total audit 12-18 #6). */}
          {!timesDiffer && <SheetKV icon={<Clock className="w-4 h-4" />} k={t('Time')} v={timeLabel} />}
          {schedule && !timesDiffer && <SheetKV k={t('Timings')} v={schedule} />}
          <SheetKV
            icon={<MapPin className="w-4 h-4" />}
            k={t('Venue')}
            v={
              <span className="flex flex-col items-end gap-1">
                <MapsLink
                  query={[venue, venueAddress && venueAddress !== venue ? venueAddress : ''].filter(Boolean).join(', ')}
                  className="justify-end"
                >
                  {venue || t('Venue TBD')}
                </MapsLink>
                {venueAddress && venueAddress !== venue && (
                  <span className="block bw-body-sm normal-case text-muted-foreground">{venueAddress}</span>
                )}
                {!over && eventType !== 'rehearsal' && <TravelLine to={placeToReach({ venue, address: venueAddress, city: matchedEvent?.venueCity ?? fetched?.city })} className="self-end normal-case" />}
              </span>
            }
          />
          {pay?.kind === 'each' ? (
            <SheetKV
              icon={<CurrencyIcon className="w-4 h-4" />}
              k={t('Your fee')}
              v={
                <span className="flex flex-col items-end gap-0.5" data-testid="rsvp-night-fees">
                  {pay.nights.map((n) => (
                    <span key={n.id}>{`${formatDayShort(n.date) || t('Date TBD')} · ${moneyText(n.fee, n.currency)}`}</span>
                  ))}
                </span>
              }
            />
          ) : pay?.kind === 'one' ? (
            pay.fee != null && pay.fee > 0 && (
              <SheetKV icon={<CurrencyIcon className="w-4 h-4" />} k={t('Your fee')} v={<span data-testid="rsvp-fee">{moneyText(pay.fee, pay.currency)}</span>} />
            )
          ) : memberFee != null && (
            <SheetKV
              icon={<CurrencyIcon className="w-4 h-4" />}
              k={t('Your fee')}
              v={<span data-testid="rsvp-fee">{currencyKnown ? `${feeSymbol}${memberFee.toLocaleString(intlLocale())}` : '…'}</span>}
            />
          )}
        </div>

        {manyNights && (
          <p className="bw-body-sm px-1" data-testid="rsvp-nights-scope">
            {t('Your answer is for all {n} nights.', { n: nightIds.length })}
          </p>
        )}
        {!manyNights && when.series?.repeats && <p className="bw-body-sm px-1">{oneDateLine()}</p>}
        {/* A no stays a no here (263 confirms only nights still waiting): said before Going is picked (#5). */}
        {declinedCount > 0 && (
          <p className="bw-body-sm px-1" data-testid="rsvp-declined-note">
            {allDeclined
              ? t('You said you can’t make these nights, so Going isn’t available here. Ask an admin to add you back.')
              : t('Going is for the nights you haven’t declined. For the {n} you said you can’t make, ask an admin to add you back.', { n: declinedCount })}
          </p>
        )}

        {/* Schedule conflict: one line */}
        {!over && <div data-testid="rsvp-conflict" className="flex items-start gap-2.5 px-1 min-w-0">
          {conflictEvent ? (
            <>
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span className="bw-body-sm min-w-0 [overflow-wrap:anywhere]">
                <span className="font-semibold">{t("You're already booked")}</span>
                <span className="text-muted-foreground"> · {conflictLine}</span>
              </span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-5 h-5 shrink-0 text-success" />
              <span className="bw-body-sm">{t('No schedule conflicts in your calendar')}</span>
            </>
          )}
        </div>}

        {lineup && <LineupSoFar lineup={lineup} collapsible />}

        {!over && <PillField
          label={t('Note for the band (optional)')}
          value={note}
          maxLength={280}
          onChange={(e) => setTyped(e.target.value)}
          disabled={isSubmitting || !!offlineRefusal}
        />}
        {/* Case 116: offline the note waits on this phone with the answer and goes with it. */}
        {!online && !offlineRefusal && !over && (
          <p className="bw-body-sm text-muted-foreground" data-testid="rsvp-note-offline">
            {t('You’re offline: your answer and your note are saved on this device and sent together when you’re back online.')}
          </p>
        )}
        </div>

        {/* Answers + Send: a fixed footer, outside the scroller */}
        <div data-testid="rsvp-footer" className="shrink-0 flex flex-col gap-3 pt-3">
          {over ? <PillButton onClick={onClose}>{t('Close')}</PillButton> : <>
          {error && <FormError>{error}</FormError>}
          {/* In the footer, next to the Send it turns off, so it shows on every screen. */}
          {offlineRefusal && !error && (
            <p className="bw-body-sm text-muted-foreground" role="status" data-testid="rsvp-offline-refusal">
              {offlineRefusal}
            </p>
          )}
          <div role="radiogroup" aria-label={t('Your answer')} className="grid grid-cols-2 gap-2">
            {CHOICES.map((c) => {
              const on = choice === c.value;
              return (
                <button
                  key={c.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={isSubmitting || (c.value === 'confirmed' && allDeclined)}
                  onClick={() => setChoice(c.value)}
                  className={cn(
                    'flex items-center justify-center gap-2 min-h-14 px-3 rounded-full text-center transition-colors cursor-pointer',
                    'active:scale-[var(--press-scale,0.97)] disabled:opacity-60',
                    // Part U · U1.4: the chosen answer is the inverse of the sheet, not lime.
                    on ? 'bg-foreground text-background' : 'bg-card',
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      'w-5 h-5 rounded-full border-[1.5px] shrink-0 flex items-center justify-center',
                      on ? 'border-current' : 'border-foreground/60',
                    )}
                  >
                    {on && <span className="w-2.5 h-2.5 rounded-full bg-current" />}
                  </span>
                  <span className="bw-label-md min-w-0 [overflow-wrap:anywhere]">{c.label}</span>
                </button>
              );
            })}
          </div>
          <PillButton onClick={handleSend} loading={isSubmitting} disabled={!choice || !!offlineRefusal}>
            {isSubmitting ? t('Sending…') : t('Send RSVP')}
          </PillButton>
          </>}
        </div>
      </motion.div>
    </>
  );
};

/** One night of a residency invite: its day and start time (null: none set), and, once read, the pay and the member's answer. */
type Night = InviteNight;
const sortNights = (ns: Night[]): Night[] => [...ns].sort((a, b) => String(a.date ?? '9999').localeCompare(String(b.date ?? '9999')) || a.id.localeCompare(b.id));
/** The nights as compared on send: ids, days and start times (HH:MM). */
const nightsKey = (ns: Night[]): string =>
  [...ns]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((n) => `${n.id}|${String(n.date ?? '').slice(0, 10)}|${n.time ? n.time.slice(0, 5) : ''}`)
    .join(',');

/** Key/value row on the sheet. */
const SheetKV: React.FC<{ k: string; v: React.ReactNode; icon?: React.ReactNode }> = ({ k, v, icon }) => (
  <div className="flex items-start gap-3">
    <span className="flex items-center gap-2 bw-body-md text-muted-foreground shrink-0">
      {icon}
      {k}
    </span>
    <span className="flex-1 min-w-0 text-right bw-label-md pt-[3px] [overflow-wrap:anywhere]">{v}</span>
  </div>
);
