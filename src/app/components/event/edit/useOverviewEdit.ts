import { useCallback, useEffect, useRef } from 'react';
import type { EventData } from '@/app/components/dashboard/EventCard';
import { useT } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { useOptionalAuth } from '@/lib/AuthContext';
import { personName } from '@/lib/personName';
import { userMessage } from '@/lib/userError';
import { dropUnsavedPart } from '@/lib/unsavedEventParts';
import { eventDataPatch, type EditKind } from '@/lib/eventOverviewEdit';
import { FORM_NEEDS, knownNotNeeded, neededByNewKind, rememberNotNeeded, syncGigNeeds } from '@/lib/gigNeeds';
import { notNeededOf, type ReadinessKey } from '@/lib/readiness';
import { setNightsNeed, upcomingNights } from '@/lib/services/nightsNeeds';
import { dismissAppToast, showAppToast } from '@/lib/appToast';
import { saveEventFees, saveEventFields, saveLineupEdit, isStaleFeeError } from '@/lib/services/eventEdits';
import { hasRowChange, openedRow } from '@/lib/eventRowChange';
import { settleFirst } from '@/lib/changedMeanwhile';
import type { EditedAs } from '@/lib/services/cancelledMeanwhile';
import { getEventPrivate } from '@/lib/services/eventPrivate';
import { moveRehearsalDateOnly } from '@/lib/services/rehearsalSkip';
import { getIsNetworkOnline } from '@/lib/offline/networkState';
import { rehearsalWhen, tellSubsNotEmailed } from '@/lib/rehearsalTell';
import type { LineupRow } from '@/lib/services/eventMemberMoney';
import type { FeeSheetSave } from '@/lib/services/eventFees';
import type { LineupLeaving } from '@/lib/services/editPageSave';

/** Where a check is left out or asked again: this gig, a residency's upcoming nights, or the nights the last such tap changed. */
export type NeededOn = 'this' | 'upcoming' | 'undo';
/** 'some': this gig was saved, but not every other night. */
export type NeededSaved = boolean | 'some';

/**
 * "Try again" for a residency's nights that weren't saved, by residency and check. It outlives the page
 * (the toast stays), so any later tap on that check, here or on another night, takes it away.
 */
const retries = new Map<string, { tap: number; toast?: string; running?: Promise<unknown> }>();

/** What a sub of a rehearsal hears about, beside its day (291). */
const HEARD_BY_SUBS = ['start_time', 'time', 'venue', 'venue_name', 'venue_city'];

export type OverviewToast = (message: string, type: 'success' | 'error' | 'info') => void;

export interface OverviewEditApi {
  /**
   * One card's event fields (null: nothing changed), over the event as the card opened with it: a field
   * someone else changed too is asked first. Resolves an error message, or null when saved.
   */
  saveFields: (patch: Record<string, unknown> | null, opened: EventData) => Promise<string | null>;
  /**
   * The fee sheet: the gig's fields (null: they stay) and the musicians' fees, one save. Refused if
   * a fee is no longer the one the sheet loaded (12-20 #118(b)).
   */
  saveFees: (patch: Record<string, unknown> | null, sheet: FeeSheetSave) => Promise<string | null>;
  /**
   * The whole lineup after the edit. `loadedIds`: the lineup the sheet showed (only the change from
   * it is saved, A3). `fees`: a gig's fees changed in the sheet, refused if changed elsewhere;
   * `onFeesSaved`: they went in, but a later step failed. `leaving`: who the sheet's earlier saves took off.
   */
  saveLineup: (
    wanted: LineupRow[],
    eventPatch: Record<string, unknown> | null,
    feeTbd?: boolean,
    loadedIds?: string[],
    fees?: FeeSheetSave,
    onFeesSaved?: () => void,
    leaving?: LineupLeaving,
  ) => Promise<string | null>;
  /**
   * One check this gig goes without (needed: false), or asked for again (307): shown at once, put back
   * when it can't be saved. The row says what happened, so no "Event updated!" on top. True when saved
   * (or kept for later). On a residency's upcoming nights it needs the network, and says which nights
   * were not saved.
   */
  saveNeeded: (key: ReadinessKey, needed: boolean, on?: NeededOn) => Promise<NeededSaved>;
  /** A change to one date of a series, that date only (Claude #297 round 3): a new day, or the same one with other times, place, notes. */
  moveDateOnly?: (values: { date: string; patch: Record<string, unknown>; opened: EventData; clientId?: string }) => Promise<string | null>;
}

/**
 * The saves behind the overview's card editors. The overview shows a save at
 * once (onPatched), then the events list reloads (onSaved), which also brings
 * the change to everyone else with the event open.
 */
export function useOverviewEdit(opts: {
  event: EventData;
  kind: EditKind;
  currentUserId?: string;
  /** What the event was when the card opened: cancelled by someone else since, its save is refused. */
  openedAs: EditedAs | null;
  onPatched: (patch: Partial<EventData>) => void;
  onSaved?: () => void;
  /**
   * A card's event fields were saved online (case 194: booked subs with no
   * account are told of a new date, time or place). Returns true when it
   * shows the toast itself ("Saved. 4 people told"), in place of "Event updated!".
   */
  onFieldsSaved?: (patch: Record<string, unknown>) => boolean | void;
  onToast?: OverviewToast;
  reloadMembers: () => void;
  /** One date left its series: it is an event of its own now, and the page goes there. */
  onDateAlone?: (eventId: string) => void;
}): OverviewEditApi {
  const { event, kind, currentUserId, openedAs, onPatched, onSaved, onFieldsSaved, onToast, reloadMembers, onDateAlone } = opts;
  const t = useT();
  const auth = useOptionalAuth();

  const done = useCallback(
    (offline?: boolean, online?: boolean, toastShown?: boolean) => {
      haptic.confirm();
      const kept = online ? t('Saved here · Sent as soon as the server answers') : t('Saved offline · Will sync when connected');
      if (!toastShown) onToast?.(offline ? kept : t('Event updated!'), offline ? 'info' : 'success');
      onSaved?.();
    },
    [onToast, onSaved, t],
  );

  // A fee was changed by someone else (12-20 #118(b)): read it again so the
  // sheet shows the latest (the lineup's fees too). Best effort: the refusal
  // is what the person sees either way.
  const refreshFee = useCallback(async () => {
    if (!event.eventId) return;
    try {
      const { data } = await getEventPrivate([event.eventId]);
      const priv = data.find((r) => r.event_id === event.eventId)?.private;
      if (priv && 'fee' in priv) {
        const fresh: Record<string, unknown> = { fee: priv.fee };
        if (typeof priv.payment_status === 'string') fresh.payment_status = priv.payment_status;
        onPatched(eventDataPatch(fresh, event) as Partial<EventData>);
      }
    } catch {
      /* the message stays */
    }
    reloadMembers();
  }, [event, onPatched, reloadMembers]);

  const saveFields = useCallback<OverviewEditApi['saveFields']>(
    async (fields, opened) => {
      if (!fields) return null;
      // Now a wedding: its rider and contract are asked for, unless somebody chose by hand.
      const asked = typeof fields.event_type === 'string' ? neededByNewKind(event.band_id, opened.eventType, fields.event_type, opened.notNeeded) : null;
      const patch: Record<string, unknown> = asked ? { ...fields, not_needed: asked } : fields;
      if (!event.eventId) return t('Could not save the event. Please try again.');
      try {
        const res = await saveEventFields(event.eventId, { updates: patch, opened: openedRow(opened) }, event.title, openedAs);
        if (res.error) return userMessage(res.error, t('Could not save the event. Please try again.'));
        // The fields as they are now: the other version, where that one was picked.
        const now = res.row ? Object.fromEntries(Object.keys(patch).filter((c) => c in res.row!).map((c) => [c, res.row![c]])) : patch;
        onPatched(eventDataPatch(now, event) as Partial<EventData>);
        // Kept offline: nobody is told yet, so nobody is counted.
        const toastShown = !res.offline && onFieldsSaved?.(res.written ?? patch) === true;
        // Theirs picked for all of it: nothing was written, so nothing is "updated".
        const nothing = !!res.written && !hasRowChange(res.written);
        done(res.offline, res.online, toastShown || nothing);
        return null;
      } catch (err) {
        return userMessage(err, t('Could not save the event. Please try again.'));
      }
    },
    [event, openedAs, onPatched, onFieldsSaved, done, t],
  );

  // Checks tapped one right after the other: sent in order, each over what the one before left.
  const needs = useRef<{ list: string[]; waiting: number; last: Promise<unknown> }>({ list: [], waiting: 0, last: Promise.resolve() });
  // The nights each check was last left out on, for its Undo.
  const nightsOf = useRef<Partial<Record<ReadinessKey, string[]>>>({});
  // What the page shows now, another admin's changes included.
  const shownNow = useRef(event.notNeeded);
  shownNow.current = event.notNeeded;
  // The last tap left some nights out but not this one: the next one goes on from there.
  const partly = useRef<Partial<Record<ReadinessKey, boolean>>>({});
  // Skipped on this page: asking again is an Undo, not something the band uses.
  const skipped = useRef(new Set<ReadinessKey>());
  // The band's choices by kind, so this phone doesn't go by the app's start alone.
  useEffect(() => {
    if (event.band_id) void syncGigNeeds(event.band_id);
  }, [event.band_id]);
  const saveNeeded = useCallback<OverviewEditApi['saveNeeded']>(
    (key, needed, on = 'this') => {
      const q = needs.current;
      if (!event.eventId) return Promise.resolve(false);
      const eventId = event.eventId;
      // Added by hand: the next gig of this kind asks for it too. Skipping one is about this gig only.
      if (!needed) skipped.current.add(key);
      else if (!skipped.current.delete(key) && FORM_NEEDS.includes(key)) {
        const kept = rememberNotNeeded(event.band_id, event.eventType, knownNotNeeded(event.band_id, event.eventType).filter((k) => k !== key));
        if (kept) onToast?.(t('Your next gigs of this kind will ask for it too.'), 'info');
      }
      if (!q.waiting) q.list = notNeededOf(event.notNeeded);
      const change = (list: string[], asked: boolean) => (asked ? list.filter((k) => k !== key) : [...list.filter((k) => k !== key), key]);
      const show = (list: string[]) => {
        q.list = list;
        onPatched({ notNeeded: list });
      };
      const before = q.list;
      const next = change(before, needed);
      show(next);
      q.waiting += 1;
      const retryKey = `${event.seriesId || eventId}:${key}`;
      const { tap = 0, toast, running } = retries.get(retryKey) ?? {};
      const mine = tap + 1;
      dismissAppToast(toast);
      retries.set(retryKey, { tap: mine, running });
      const latest = () => retries.get(retryKey)?.tap === mine;
      const offerAgain = (text: string, ids: string[]) => {
        if (latest()) retries.set(retryKey, { ...retries.get(retryKey), tap: mine, toast: showAppToast(text, 'error', { label: t('Try again'), onClick: () => again(ids) }) });
      };
      // A residency's nights: this one with the others, and the ones that weren't saved are named.
      const saveNights = async (nights: () => Promise<string[]>): Promise<NeededSaved> => {
        let ids: string[] = [];
        let failed: string[];
        try {
          ids = await nights();
          const res = await setNightsNeed(ids, key, needed);
          failed = res.failed;
          // Undo keeps the nights it couldn't take back, for the next one.
          nightsOf.current[key] = needed ? (on === 'undo' ? res.failed : []) : [...new Set([...(nightsOf.current[key] ?? []), ...res.changed])];
        } catch {
          failed = [eventId];
        }
        q.waiting -= 1;
        const here = !failed.includes(eventId);
        partly.current[key] = !here && !needed;
        // Said again when saved too: a refresh meanwhile may have shown what the server had before, or what
        // another admin changed (that stays). With a later tap on its way (Undo), what that one asked for stays.
        show(q.waiting ? (here ? q.list : change(q.list, !needed)) : change(notNeededOf(shownNow.current), here ? needed : !needed));
        if (failed.length > 0) {
          const text = ids.length === 0 ? t('Could not save the event. Please try again.') : t('Not saved on {n} of {total} nights.', { n: failed.length, total: ids.length });
          // This night is saved: the others can be sent again from here.
          if (here) offerAgain(text, failed);
          else onToast?.(text, 'error');
        }
        onSaved?.();
        return here ? (failed.length > 0 ? 'some' : true) : false;
      };
      // In line with the taps: an Undo after it takes these nights back too, one before it calls it off.
      const again = (ids: string[]): Promise<void> => {
        const run = q.last.then(async () => {
          if (!latest()) return;
          const res = await setNightsNeed(ids, key, needed);
          nightsOf.current[key] = needed ? res.failed : [...new Set([...(nightsOf.current[key] ?? []), ...res.changed])];
          if (res.failed.length > 0) offerAgain(t('Not saved on {n} of {total} nights.', { n: res.failed.length, total: ids.length }), res.failed);
          else if (latest()) showAppToast(t('Saved on every night.'), 'success');
          onSaved?.();
        });
        q.last = run;
        retries.set(retryKey, { tap: mine, ...retries.get(retryKey), running: run.catch(() => {}) });
        return run;
      };
      const save = async (): Promise<NeededSaved> => {
        if (on === 'undo') return saveNights(async () => [...new Set([eventId, ...(nightsOf.current[key] ?? [])])]);
        if (on === 'upcoming') {
          if (!partly.current[key]) nightsOf.current[key] = [];
          return saveNights(() => upcomingNights(event.seriesId || '', event.band_id || '', eventId));
        }
        let res: Awaited<ReturnType<typeof saveEventFields>>;
        try {
          res = await saveEventFields(eventId, { updates: { not_needed: next }, opened: { not_needed: before } }, event.title);
          if (res.error) throw res.error;
        } catch (err) {
          q.waiting -= 1;
          // Only this one goes back.
          show(change(q.list, !needed));
          onToast?.(userMessage(err, t('Could not save the event. Please try again.')), 'error');
          return false;
        }
        q.waiting -= 1;
        // As it is on the server now (another admin's too), once nothing of mine is on its way.
        if (!q.waiting && res.row && 'not_needed' in res.row) show(notNeededOf(res.row.not_needed));
        done(res.offline, res.online, !res.offline);
        return true;
      };
      // What this gig's page sent before it was closed lands first; one that never answers doesn't hold this one.
      const before30s = running && Promise.race([running, new Promise((r) => setTimeout(r, 30_000))]);
      const run = Promise.all([q.last, before30s]).then(save);
      q.last = run;
      retries.set(retryKey, { tap: mine, ...retries.get(retryKey), running: run.catch(() => {}) });
      return run;
    },
    [event, onPatched, onSaved, onToast, done, t],
  );

  const saveFees = useCallback<OverviewEditApi['saveFees']>(
    async (patch, sheet) => {
      if (!event.eventId) return t('Could not save the event. Please try again.');
      try {
        const res = await saveEventFees(event.eventId, patch, event.title, sheet, openedAs);
        if (res.error) {
          if (isStaleFeeError(res.error)) await refreshFee();
          return userMessage(res.error, t('Could not save the event. Please try again.'));
        }
        if (patch) onPatched(eventDataPatch(patch, event) as Partial<EventData>);
        reloadMembers();
        done(res.offline, res.online);
        return null;
      } catch (err) {
        return userMessage(err, t('Could not save the event. Please try again.'));
      }
    },
    [event, openedAs, onPatched, reloadMembers, done, refreshFee, t],
  );

  const saveLineup = useCallback<OverviewEditApi['saveLineup']>(
    async (wanted, eventPatch, feeTbd, loadedIds, fees, onFeesSaved, leaving) => {
      if (!event.eventId || !event.band_id) return t('Could not save the lineup.');
      const user = auth?.user;
      const actorId = currentUserId || user?.id || '';
      const actorName = personName(
        { full_name: auth?.profile?.full_name || user?.user_metadata?.full_name, email: user?.email },
        'Someone',
      );
      try {
        const res = await saveLineupEdit(
          {
            eventId: event.eventId,
            bandId: event.band_id,
            eventType: kind === 'rehearsal' ? 'rehearsal' : event.eventType || 'other',
            title: event.title,
            date: event.date,
            time: event.timeSet === false ? '' : (event.time || '').slice(0, 5),
            venue: event.venueName || undefined,
            actorId,
            actorName,
            feeTbd,
            loadedIds,
            fees,
            editedAs: openedAs,
            leaving,
          },
          wanted,
          eventPatch,
        );
        if (res.error) {
          if (isStaleFeeError(res.error)) await refreshFee();
          else if (res.feesSaved) onFeesSaved?.();
          return userMessage(res.error, t('Could not save the lineup.'));
        }
        if (eventPatch) onPatched(eventDataPatch(eventPatch, event) as Partial<EventData>);
        reloadMembers();
        // Filled in by hand: "Lineup not saved" must not write the old one back.
        dropUnsavedPart(event.eventId, 'lineup');
        if (res.invitesFailed) {
          haptic.confirm();
          onToast?.(t('Lineup saved, but the invites were not sent.'), 'error');
          onSaved?.();
          return null;
        }
        if (res.otherFee) {
          haptic.confirm();
          const names = res.otherFee.map((id) => fees?.lineup?.find((x) => x.user_id === id)?.name || t('Unknown musician')).join(', ');
          onToast?.(t('Saved. Someone else added {names} meanwhile with another fee: theirs stays.', { names }), 'info');
          onSaved?.();
          return null;
        }
        done(res.offline, res.online);
        return null;
      } catch (err) {
        return userMessage(err, t('Could not save the lineup.'));
      }
    },
    [event, kind, openedAs, auth, currentUserId, onPatched, reloadMembers, done, refreshFee, t, onToast, onSaved],
  );

  const moveDateOnly = useCallback<NonNullable<OverviewEditApi['moveDateOnly']>>(
    async (values) => {
      // Never kept for later: replayed, it could only be an edit of the series.
      if (!getIsNetworkOnline()) return t('Changing one date needs a connection. Try again when you are online.');
      try {
        // The copy has the series' own fields as they are now, with only what was changed here.
        const { event_date: _d, is_recurring: _r, recurrence_rule: _u, ...updates } = values.patch;
        const edit = await settleFirst(event.eventId || '', event.title, { updates, opened: openedRow(values.opened) }, { movedTo: values.date });
        if (!edit) return t('Not saved');
        const { error, eventId: alone } = await moveRehearsalDateOnly(event, { date: values.date, clientId: values.clientId, fields: edit.updates });
        if (error) return userMessage(error, t('Could not save the event. Please try again.'));
        // 284: the subs not emailed that the date moved (291). On its own day a cost or a note is nothing to tell them.
        const { eventId, band_id, date } = event;
        const news = values.date.slice(0, 10) !== date?.slice(0, 10) || HEARD_BY_SUBS.some((k) => k in edit.updates);
        if (eventId && band_id && date && news) void tellSubsNotEmailed({ what: 'skipped', bandId: band_id, eventId, date, whenLabel: rehearsalWhen(date) });
        done();
        if (alone) onDateAlone?.(alone);
        return null;
      } catch (err) {
        return userMessage(err, t('Could not save the event. Please try again.'));
      }
    },
    [event, done, onDateAlone, t],
  );

  return { saveFields, saveNeeded, saveFees, saveLineup, moveDateOnly };
}
