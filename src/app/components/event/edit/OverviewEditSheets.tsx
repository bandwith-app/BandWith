import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { MapPin, Plus } from '@/app/components/icons';
import { BwSheet } from '@/app/components/bw/Screen';
import { FormError, PillButton, PillField, Selector } from '@/app/components/bw/Form';
import { UnsavedChangesSheet } from '@/app/components/bw/UnsavedChanges';
import { useUnsavedGuard } from '@/lib/unsavedGuard';
import { Segmented } from '@/app/components/composer/Composer';
import { DotCheckbox } from '@/app/components/ui/DotCheckbox';
import { KeepAddress, useVenueRetype } from '@/app/components/ui/KeepAddress';
import { VenueAutocomplete } from '@/app/components/ui/VenueAutocomplete';
import { TimePicker } from '@/app/components/ui/TimePicker';
import { DatePicker, DayConflictHint, toDatePickerEvents } from '@/app/components/ui/DatePicker';
import { cn } from '@/app/components/ui/utils';
import type { EventData } from '@/app/components/dashboard/EventCard';
import type { ResolvedMember } from '@/app/components/event/parts';
import { useBand } from '@/lib/BandContext';
import { dateName, useT, intlLocale } from '@/lib/i18n';
import { getActiveSymbol as sym } from '@/lib/currency';
import { venueFields } from '@/lib/services/location';
import { getBandPricing, hasBandRates, unreadPricing, type BandPricingSettings } from '@/lib/services/pricing';
import { changedInForm, openedRow } from '@/lib/eventRowChange';
import { newLineupLeaving } from '@/lib/services/editPageSave';
import type { LineupRow } from '@/lib/services/eventMemberMoney';
import type { MemberFeeEdit } from '@/lib/services/eventFees';
import { personInitials, personName } from '@/lib/personName';
import { memberInstrument } from '@/lib/bandMembership';
import { instrumentText } from '@/lib/instruments';
import { hasLeft, leftWord } from '@/lib/lineupAbsent';
import { lineupPresetMembers, selectedLineupPreset } from '@/lib/lineupPresets';
import {
  amountOf,
  changedPatch,
  costCardPatch,
  eventCardPatch,
  eventCardValues,
  extraFeeOf,
  gigFeePatch,
  notesCardPatch,
  venueCardPatch,
  venueCardValues,
  type EditCard,
  type EditKind,
  type EventCardValues,
  type Recurrence,
  type VenueCardValues,
} from '@/lib/eventOverviewEdit';
import type { OverviewEditApi } from './useOverviewEdit';
import { newUuid } from '@/lib/uuid';
import { asksLineupAgain, reaskNote } from '@/lib/dateReask';
import { likelyTime, type SuggestedTime } from '@/lib/timeSuggest';
import { localToday } from '@/lib/audioPrefetch';
import { SeriesEndsField } from '@/app/components/series/SeriesEndsField';
import { defaultSeriesEnd } from '@/lib/seriesEnds';
import { rehearsalCadence } from '@/app/components/event/format';
import { differsFromAgreed, extraToMatch, feeNoteOf, withFeeNote, type AgreedAmount } from '@/lib/gigAmount';
import { PERSON_NAME } from '@/app/components/home/HomeLabel';
import { windowMinutes } from '@/lib/gigDuration';
import { forBandRow, forBandValues } from '@/lib/forBand';
import { AREA, ForBandFields, PICKER_FIELD } from '@/app/components/event/ForBand';
import { tickWords } from '@/lib/tickWords';

/**
 * The editors behind the overview's EDIT actions (one sheet per card), so a
 * gig or a rehearsal is edited where it is read instead of on a separate
 * Edit page. Same fields, rules and saves as that page (lib/eventOverviewEdit,
 * lib/services/eventEdits). Each sheet starts from what is saved every time
 * it opens; closing it (✕, the scrim, a swipe, system Back) with
 * edits asks first: save them, discard them or keep editing.
 */

const Label: React.FC<{ children: React.ReactNode; htmlFor?: string; trailing?: React.ReactNode }> = ({ children, htmlFor, trailing }) => (
  <div className="flex items-center justify-between gap-2">
    <label htmlFor={htmlFor} className="bw-label-sm text-muted-foreground">
      {children}
    </label>
    {trailing}
  </div>
);

/** What a change on a repeating rehearsal is for. */
export type EditScope = 'date' | 'series';

interface SheetBase {
  open: boolean;
  onClose: () => void;
  event: EventData;
  kind: EditKind;
  api: OverviewEditApi;
  /** Already chosen where the sheet was opened from: "Only this date" (nothing else can change then) or "Edit the whole series". */
  scope?: EditScope | null;
}

/** Another card's pencil was tapped while this editor is open (iPhone Duo rail). */
const SwitchRequest = createContext<{ pending: boolean; resolve: (go: boolean) => void } | null>(null);

/** One way out, the ✕ (it asks when something changed), and one button, Save, off until something changed. */
const EditSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  overline: string;
  dirty: boolean;
  canSave?: boolean;
  /** Why Save is off, shown under Save and tied to it (aria-describedby). */
  saveHint?: string | null;
  /** What Save waits for is further down the sheet: a tap on the hint goes there. */
  onSaveHint?: () => void;
  /** A question Save waits for: in the bar with it, in sight wherever the change was made. */
  ask?: React.ReactNode;
  saving: boolean;
  error: string | null;
  onSave: () => void;
  /** The question on leaving, e.g. "Save the lineup?" (default "Save your changes?"). */
  leaveTitle?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, overline, dirty, canSave = true, saveHint, onSaveHint, ask, saving, error, onSave, leaveTitle, children }) => {
  const hintId = React.useId();
  const t = useT();
  // Leaving with edits (closing, opening another card's editor, or the tab
  // bar / another screen through runGuarded) asks first: Save / Discard /
  // Keep editing.
  const [leaveFor, setLeaveFor] = useState<'close' | 'switch' | 'nav' | null>(null);
  const switchRequest = useContext(SwitchRequest);
  // Dec 20 feedback 94: Home, Calendar or Chat (open Duo, upright tablet)
  // closed the sheet with no question. Navigation asks here first and goes
  // on after Discard, or once Save has saved (the sheet closes).
  const navRef = useRef<{ proceed: () => void; cancel: () => void } | null>(null);
  const savingForNav = useRef<{ proceed: () => void; cancel: () => void } | null>(null);
  useUnsavedGuard(open && dirty, (proceed, cancel) => {
    // While Save runs (shared pieces: busy), the move waits for it: it goes
    // on once saved (the sheet closes), and is dropped if the save fails.
    if (saving) {
      savingForNav.current?.cancel();
      savingForNav.current = { proceed, cancel };
      return;
    }
    navRef.current?.cancel();
    navRef.current = { proceed, cancel };
    setLeaveFor('nav');
  });
  useEffect(() => {
    if (!open) setLeaveFor(null);
    // Saved and closed: the navigation that asked goes on.
    if (!open && savingForNav.current) {
      const nav = savingForNav.current;
      savingForNav.current = null;
      nav.proceed();
    }
  }, [open]);
  // Not saved: the sheet stays with the error; the navigation that asked does not happen.
  useEffect(() => {
    if (!error || !savingForNav.current) return;
    savingForNav.current.cancel();
    savingForNav.current = null;
  }, [error]);
  useEffect(() => {
    if (!open || !switchRequest?.pending) return;
    if (dirty && !saving) setLeaveFor('switch');
    else switchRequest.resolve(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, switchRequest?.pending]);
  const requestClose = () => {
    // Review: while Save runs, X / tap outside / Back wait for it (the sheet
    // closes itself when saved; an error keeps it open with the edits).
    if (saving) return;
    if (dirty) setLeaveFor('close');
    else onClose();
  };
  const stay = () => {
    if (leaveFor === 'switch') switchRequest?.resolve(false);
    if (leaveFor === 'nav') navRef.current?.cancel();
    navRef.current = null;
    setLeaveFor(null);
  };
  return (
    <>
    <BwSheet
      open={open}
      onClose={requestClose}
      closeLabel={t('Close')}
      tone="light"
      picker
      zIndex={112}
      overline={overline}
      title={title}
      footer={
        // A phone on its side: the question and Save share a line, or the fields would have no room.
        <div className={cn('flex flex-col gap-2', !!ask && '[@media(max-height:480px)_and_(min-width:640px)]:flex-row [@media(max-height:480px)_and_(min-width:640px)]:items-start [@media(max-height:480px)_and_(min-width:640px)]:gap-4')}>
          {ask && <div className="min-w-0 flex-1 empty:hidden">{ask}</div>}
          <div className={cn('flex flex-col gap-2', !!ask && 'min-w-0 flex-1')}>
            {error && <FormError>{error}</FormError>}
            <PillButton
              variant="primary"
              size="main"
              onClick={onSave}
              loading={saving}
              disabled={!dirty || !canSave}
              aria-describedby={saveHint && dirty && !canSave ? hintId : undefined}
            >
              {t('Save')}
            </PillButton>
            {saveHint && dirty && !canSave && (
              /* Why Save is off: beside it at every text size. */
              <p id={hintId} className="text-sm text-muted-foreground text-center">
                {onSaveHint ? (
                  <button type="button" onClick={onSaveHint} className="min-h-11 px-3 text-base font-semibold text-foreground underline underline-offset-4 [overflow-wrap:anywhere]">
                    {saveHint}
                  </button>
                ) : (
                  saveHint
                )}
              </p>
            )}
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-5">{children}</div>
    </BwSheet>
    <UnsavedChangesSheet
      open={open && !!leaveFor}
      // With Save off (a reason still to write) nothing here saves: the same words as every other form.
      title={!canSave ? t('Leave without saving?') : leaveTitle ?? t('Save your changes?')}
      saving={saving}
      error={error}
      onSave={
        canSave
          ? () => {
              if (leaveFor === 'nav') {
                savingForNav.current = navRef.current;
                navRef.current = null;
                setLeaveFor(null);
              } else stay();
              onSave();
            }
          : undefined
      }
      onDiscard={() => {
        const target = leaveFor;
        const nav = navRef.current;
        navRef.current = null;
        setLeaveFor(null);
        if (target === 'switch') switchRequest?.resolve(true);
        else {
          onClose();
          if (target === 'nav') nav?.proceed();
        }
      }}
      onKeepEditing={stay}
    />
    </>
  );
};

/** Runs a save: the sheet closes once it worked, or shows why it didn't. */
function useSaving(onClose: () => void) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (save: () => Promise<string | null>) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    const err = await save();
    setSaving(false);
    if (err) setError(err);
    else onClose();
  };
  return { saving, error, setError, run };
}

const timeOverlineOf = (t: ReturnType<typeof useT>, kind: EditKind, date: string) => {
  const label = kind === 'rehearsal' ? t('Rehearsal') : t('Gig');
  const d = date ? new Date(date + 'T00:00:00') : null;
  if (!d || isNaN(d.getTime())) return label;
  return `${label} · ${dateName(d, { weekday: 'short', day: 'numeric', month: 'short' })}`;
};

/**
 * The event as the card opened with it: a card saves only what was changed over that (second audit
 * E1), also when the page gets someone else's newer version while the card is open.
 */
function useOpened(open: boolean, event: EventData): EventData {
  const [opened, setOpened] = useState(event);
  const [was, setWas] = useState(open);
  if (open !== was) {
    setWas(open);
    if (open) setOpened(event);
  }
  return open === was ? opened : event;
}

/** The card's fields changed over the ones it opened with; null when none is. */
const changedInCard = (opened: EventData, before: Record<string, unknown>, after: Record<string, unknown>): Record<string, unknown> | null => {
  const patch = changedInForm(before, after, openedRow(opened));
  return Object.keys(patch).length > 0 ? patch : null;
};

/**
 * A change on a repeating rehearsal is for this date or for all of them, and nobody can tell which by
 * looking: asked before it saves (B1: a new time from "Only this date" went to every week). Opened from
 * "Only this date", the answer is given and can't become the series.
 */
function useWhichDates({ open, event, opened, kind, api, scope, to }: SheetBase & { opened: EventData; /** The day the sheet would save. */ to?: string }) {
  const t = useT();
  const [picked, setPicked] = useState<EditScope | null>(scope ?? null);
  // One request id per opening: a retry of "This date" creates nothing more.
  const request = useRef('');
  useEffect(() => {
    if (!open) return;
    setPicked(scope ?? null);
    request.current = newUuid(); // a real uuid on every browser (Codex #297 r7 M3)
  }, [open, scope]);
  const repeats = kind === 'rehearsal' && !!event.is_recurring && !!event.recurrence_rule;
  // A date gone by can be changed on its own where it is (356); a new day for it is one still to come (195).
  const day = (opened.date ?? '').slice(0, 10);
  const newDay = (to ?? day).slice(0, 10);
  const past = repeats && newDay !== day && newDay < localToday();
  const only = repeats && !past && picked === 'date';
  return {
    repeats,
    past,
    /** Only this date changes: the series is never written. */
    only,
    picked: repeats && !(past && picked === 'date') ? picked : null,
    pick: setPicked,
    /** Opened for this date alone. */
    locked: repeats && scope === 'date',
    /** Save waits for the answer. */
    waits: repeats && (!picked || (past && picked === 'date')),
    hint: past && scope === 'date' ? t('This date is past, so it can’t be changed on its own.') : t('Choose which dates change to save.'),
    save: (patch: Record<string, unknown> | null, date: string = opened.date) =>
      !only
        ? api.saveFields(patch, opened)
        : api.moveDateOnly
          ? api.moveDateOnly({ date, patch: patch ?? {}, opened, clientId: request.current })
          : Promise.resolve(t('Could not save the event. Please try again.')),
  };
}

const WhichDates: React.FC<{ dates: ReturnType<typeof useWhichDates>; /** Something is changed. */ changed: boolean; onPick?: (s: EditScope) => void }> = ({ dates, changed, onPick }) => {
  const t = useT();
  if (!dates.repeats || (!changed && !dates.locked)) return null;
  return (
    <div className="flex flex-col gap-2 pb-2" data-testid="which-dates">
      {!dates.locked && (
        <>
          <Label>{t('Change which dates?')}</Label>
          <Segmented<EditScope | ''>
            label={t('Change which dates?')}
            value={dates.picked ?? ''}
            options={[
              ...(dates.past ? [] : [{ value: 'date' as const, label: t('This date') }]),
              { value: 'series', label: t('All dates') },
            ]}
            onChange={(s) => {
              if (!s) return;
              dates.pick(s);
              onPick?.(s);
            }}
          />
        </>
      )}
      {dates.past && (
        <p className="bw-body-sm text-muted-foreground" role="note">
          {t('This date is past, so it can’t be changed on its own.')}
        </p>
      )}
      {dates.only && (
        <p className="bw-body-sm text-muted-foreground" role="note">
          {t('Only this date leaves the series as a one-off; the other dates stay as they are.')}
        </p>
      )}
    </div>
  );
};

/* ─────────────── Title, type / repeat, date and times ─────────────── */

const GIG_TYPES = ['wedding', 'corporate', 'private', 'festival', 'club', 'pub', 'other'] as const;

/** The doors and the curfew of a gig (Day of show): undefined where they can't be read or written now. */
export interface VenueTimesEdit {
  doors?: string;
  curfew?: string;
  save: (times: { doors?: string; curfew?: string }) => Promise<boolean>;
}

const EventFieldsSheet: React.FC<SheetBase & { allEvents?: EventData[]; venueTimes?: VenueTimesEdit }> = ({ open, onClose, event, kind, api, allEvents, scope, venueTimes }) => {
  const t = useT();
  const { saving, error, setError, run } = useSaving(onClose);
  const [v, setV] = useState<EventCardValues>(() => eventCardValues(event));
  const [initial, setInitial] = useState(v);
  // Only for the gigs that have them: a button each, then its field.
  const [venueV, setVenueV] = useState({ doors: '', curfew: '' });
  const [venueWas, setVenueWas] = useState(venueV);
  const [asked, setAsked] = useState<('doors' | 'curfew')[]>([]);
  const venueDirty = !!venueTimes && (venueV.doors !== venueWas.doors || venueV.curfew !== venueWas.curfew);
  // Gigs only: where the wheel of a time not written yet opens, and its quick buttons.
  const likely = (field: SuggestedTime) =>
    kind === 'gig' ? likelyTime(field, { show: v.startTime, end: v.endTime, loadIn: v.loadInTime, soundcheck: v.soundcheckTime, minutes: event.performanceMinutes }) : {};
  const opened = useOpened(open, event);
  const dates = useWhichDates({ open, onClose, event, opened, kind, api, scope, to: v.date });
  useEffect(() => {
    if (!open) return;
    const now = eventCardValues(event);
    setV(now);
    setInitial(now);
    const times = { doors: venueTimes?.doors ?? '', curfew: venueTimes?.curfew ?? '' };
    setVenueV(times);
    setVenueWas(times);
    setAsked([]);
        setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (p: Partial<EventCardValues>) => setV((prev) => ({ ...prev, ...p }));
  // Only the fields the admin changed are written (urgent 12-20 #73: a title
  // edit on a gig with no start time saved 20:00 and asked the lineup again).
  // What belongs to one date: its title, day and times. The repeat and its end belong to all of them.
  const ofDate = v.title !== initial.title || v.date !== initial.date || v.startTime !== initial.startTime || v.endTime !== initial.endTime;
  // Switched to "One time", the whole rehearsal is the one on screen: nothing to ask.
  const asks = dates.repeats && v.recurrence !== 'once' && (ofDate || dates.locked);
  const only = asks && dates.only;
  const form: EventCardValues = only ? { ...v, recurrence: initial.recurrence, seriesEnd: initial.seriesEnd } : v;
  const patch = JSON.stringify(form) !== JSON.stringify(initial)
    ? changedInCard(opened, eventCardPatch(kind, initial, opened), eventCardPatch(kind, form, opened, asks ? dates.picked ?? undefined : undefined))
    : null;
  // 258: a new day or start time asks the lineup's yes again (server-side): said before Save.
  // "This date" too: the copy for that date asks its lineup again.
  const reask = asksLineupAgain(event, initial, v, localToday());
  const accent = kind === 'rehearsal' ? 'var(--accent-rehearsal)' : 'var(--accent-gig)';
  const overline = timeOverlineOf(t, kind, v.date);
  const pickerEvents = useMemo(() => toDatePickerEvents(allEvents, event.eventId), [allEvents, event.eventId]);
  const typeLabels: Record<string, string> = {
    wedding: t('Wedding'),
    corporate: t('Corporate'),
    private: t('Private party'),
    festival: t('Festival'),
    club: t('Club'),
    pub: t('Pub'),
    other: t('Other'),
  };
  const repeat: { value: Recurrence; label: string }[] = [
    { value: 'once', label: t('One time') },
    { value: 'weekly', label: t('Weekly') },
    { value: 'biweekly', label: t('Biweekly') },
    { value: 'monthly', label: t('Monthly') },
  ];
  return (
    <EditSheet
      open={open}
      onClose={onClose}
      overline={event.title}
      title={t('Title, date & times')}
      dirty={!!patch || (asks && ofDate) || venueDirty}
      canSave={!!v.title.trim() && !!v.date && !(asks && dates.waits)}
      // Dec 20 feedback 93: Save off says why.
      saveHint={
        !v.title.trim()
          ? t('Add a title to save.')
          : !v.date
            ? t('Pick a date to save.')
            : asks && dates.waits
              ? dates.hint
              : null
      }
      saving={saving}
      error={error}
      ask={
        <WhichDates
          dates={dates}
          changed={asks}
          // One date has no repeat of its own: what was changed there goes back, in sight.
          onPick={(s) => s === 'date' && set({ recurrence: initial.recurrence, seriesEnd: initial.seriesEnd })}
        />
      }
      onSave={() =>
        run(async () => {
          if (venueDirty && venueTimes) {
            const changed = Object.fromEntries((['doors', 'curfew'] as const).filter((k) => venueV[k] !== venueWas[k]).map((k) => [k, venueV[k]]));
            if (!(await venueTimes.save(changed))) return t('Could not save the event. Please try again.');
            setVenueWas(venueV);
            if (!patch) return null;
          }
          return only ? dates.save(patch, v.date) : api.saveFields(patch, opened);
        })
      }
    >
      <PillField
        label={kind === 'rehearsal' ? t('Session title') : t('Event title')}
        value={v.title}
        onChange={(e) => set({ title: e.target.value })}
      />
      {kind === 'gig' && (
        <div className="flex flex-col gap-2">
          <Label>{t('Event type')}</Label>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('Event type')}>
            {GIG_TYPES.map((type) => (
              <Selector key={type} size="md" selected={v.eventType === type} onClick={() => set({ eventType: type })}>
                {typeLabels[type]}
              </Selector>
            ))}
          </div>
        </div>
      )}
      {kind === 'rehearsal' && !only && !dates.locked && (
        <div className="flex flex-col gap-2">
          <Label>{t('Repeats')}</Label>
          <Segmented
            label={t('Repeats')}
            value={v.recurrence}
            options={repeat}
            // A one-time rehearsal made a series ends after 3 months, as a new one does.
            onChange={(r) => set({ recurrence: r, ...(v.recurrence === 'once' && r !== 'once' && v.seriesEnd.mode === 'never' && v.date ? { seriesEnd: defaultSeriesEnd(v.date, { frequency: r === 'biweekly' ? 'weekly' : r, interval: r === 'biweekly' ? 2 : 1 }) } : {}) })}
            size="sm"
            twoRows
          />
          {v.recurrence !== 'once' && !!v.date && (() => {
            const cadence = { frequency: v.recurrence === 'biweekly' ? 'weekly' : v.recurrence, interval: v.recurrence === 'biweekly' ? 2 : 1 };
            // Cancelled dates are left out of the summary's count.
            const counted = { ...cadence, skip_dates: (event as { recurrence_rule?: { skip_dates?: string[] } | null }).recurrence_rule?.skip_dates ?? [] };
            return (
              <div className="pt-2">
                <SeriesEndsField
                  idPrefix="ovw-ends"
                  startYmd={String(event.seriesDate || v.date).slice(0, 10)}
                  cadence={counted}
                  value={v.seriesEnd}
                  onChange={(end) => set({ seriesEnd: end })}
                  cadenceLabel={rehearsalCadence(true, cadence, v.date)}
                  countLabel={(count) => (count === 1 ? t('1 rehearsal') : t('{count} rehearsals', { count }))}
                  accentColor={accent}
                />
              </div>
            );
          })()}
        </div>
      )}
      <div className="flex flex-col gap-2">
        <Label htmlFor="ovw-date">{kind === 'rehearsal' ? t('Rehearsal date') : t('Event date')}</Label>
        <DatePicker
          id="ovw-date"
          value={v.date}
          onChange={(d) => set({ date: d })}
          accentColor={accent}
          placeholder={t('Select event date')}
          className={PICKER_FIELD}
          events={pickerEvents}
          availability={{ bandId: event.band_id, start: v.startTime, end: v.endTime, excludeEventId: event.eventId }}
        />
        {/* A new day that has something already: the same words as a new gig (B3). */}
        {v.date !== initial.date && <DayConflictHint value={v.date} events={pickerEvents} onPick={(d) => set({ date: d })} className="pt-1" />}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-2 min-w-0">
          <Label htmlFor="ovw-start">{t('Starts')}</Label>
          {/* No start time yet: it stays empty until one is picked (8 PM too, #73). */}
          <TimePicker id="ovw-start" value={v.startTime} onChange={(x) => set({ startTime: x })} accentColor={accent} textSize="text-lg" showIcon allowEmpty={!initial.startTime} emptyLabel={t('Add')} className={PICKER_FIELD} overline={overline} />
        </div>
        <div className="flex flex-col gap-2 min-w-0">
          <Label htmlFor="ovw-end">{t('Ends')}</Label>
          <TimePicker id="ovw-end" {...likely('end')} value={v.endTime} onChange={(x) => set({ endTime: x })} accentColor={accent} align="end" textSize="text-lg" showIcon allowEmpty emptyLabel={t('Add')} className={PICKER_FIELD} overline={overline} />
        </div>
      </div>
      {reask && (
        <p className="bw-body-sm text-muted-foreground" role="note">
          {reaskNote(t, reask)}
        </p>
      )}
      {kind === 'gig' && (
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-2 min-w-0">
            <Label htmlFor="ovw-loadin">{t('Load-in (optional)')}</Label>
            <TimePicker id="ovw-loadin" {...likely('loadIn')} value={v.loadInTime} onChange={(x) => set({ loadInTime: x })} accentColor={accent} textSize="text-lg" showIcon allowEmpty emptyLabel={t('Add')} className={PICKER_FIELD} overline={overline} />
          </div>
          <div className="flex flex-col gap-2 min-w-0">
            <Label htmlFor="ovw-soundcheck">{t('Soundcheck (optional)')}</Label>
            <TimePicker id="ovw-soundcheck" {...likely('soundcheck')} value={v.soundcheckTime} onChange={(x) => set({ soundcheckTime: x })} accentColor={accent} align="end" textSize="text-lg" showIcon allowEmpty emptyLabel={t('Add')} className={PICKER_FIELD} overline={overline} />
          </div>
          {venueTimes && (['doors', 'curfew'] as const).filter((k) => venueWas[k] || asked.includes(k)).map((k, i) => (
            <div key={k} className="flex flex-col gap-2 min-w-0">
              <Label htmlFor={`ovw-${k}`}>{k === 'doors' ? t('Doors') : t('Curfew')}</Label>
              <TimePicker id={`ovw-${k}`} {...likely(k)} value={venueV[k]} onChange={(x) => setVenueV((s) => ({ ...s, [k]: x }))} accentColor={accent} align={i ? 'end' : 'start'} textSize="text-lg" showIcon allowEmpty emptyLabel={t('Add')} className={PICKER_FIELD} overline={overline} />
            </div>
          ))}
        </div>
      )}
      {kind === 'gig' && venueTimes && (['doors', 'curfew'] as const).some((k) => !venueWas[k] && !asked.includes(k)) && (
        <div className="flex flex-wrap items-center gap-2" data-testid="venue-times">
          <span className="bw-body-sm text-muted-foreground mr-1">{t('If it has them:')}</span>
          {(['doors', 'curfew'] as const).filter((k) => !venueWas[k] && !asked.includes(k)).map((k) => (
            <PillButton
              key={k}
              size="md"
              fullWidth={false}
              variant="outline"
              icon={<Plus className="w-3.5 h-3.5" />}
              onClick={() => {
                setAsked((a) => [...a, k]);
                // Its field takes the button's place, open to pick the time.
                window.setTimeout(() => document.getElementById(`ovw-${k}`)?.click(), 0);
              }}
            >
              {k === 'doors' ? t('Doors') : t('Curfew')}
            </PillButton>
          ))}
        </div>
      )}
    </EditSheet>
  );
};

/* ─────────────── Venue ─────────────── */

const VenueSheet: React.FC<SheetBase> = ({ open, onClose, event, kind, api, scope }) => {
  const t = useT();
  const { saving, error, setError, run } = useSaving(onClose);
  const [v, setV] = useState<VenueCardValues>(() => venueCardValues(kind, event));
  const [initial, setInitial] = useState(v);
  const opened = useOpened(open, event);
  // Walk 7, F2: another venue typed doesn't keep this one's address.
  const place = useVenueRetype(v);
  useEffect(() => {
    if (!open) return;
    const now = venueCardValues(kind, event);
    place.came(now);
    setV(now);
    setInitial(now);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const dates = useWhichDates({ open, onClose, event, opened, kind, api, scope });
  // Only what the admin changed (an address saved in another shape stays as it is).
  const patch = JSON.stringify(v) !== JSON.stringify(initial) ? changedInCard(opened, venueCardPatch(kind, initial), venueCardPatch(kind, v)) : null;
  return (
    <EditSheet
      open={open}
      onClose={onClose}
      overline={event.title}
      title={t('Venue & location')}
      dirty={!!patch}
      canSave={!dates.waits}
      saveHint={dates.waits ? dates.hint : null}
      saving={saving}
      error={error}
      ask={<WhichDates dates={dates} changed={!!patch} />}
      onSave={() => run(() => dates.save(patch))}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="ovw-venue">{kind === 'rehearsal' ? t('Location / studio') : t('Venue / location')}</Label>
        <div className="relative">
          <MapPin className="w-5 h-5 absolute left-4 top-4 z-[1] pointer-events-none text-foreground" />
          <VenueAutocomplete
            inputId="ovw-venue"
            below={
              <KeepAddress
                offer={place.offer}
                onKeep={() => {
                  const kept = place.keep();
                  setV((prev) => ({ ...prev, ...kept }));
                }}
              />
            }
            value={v.venue}
            onChange={(val) => setV((prev) => ({ ...prev, ...place.retype(prev, val) }))}
            onSelect={(picked) => {
              const f = venueFields(picked);
              const came =
                kind === 'rehearsal'
                  ? { venue: f.location, address: f.address, city: v.city }
                  : {
                      venue: f.location,
                      // The street is the venue itself when the pick is just an address.
                      address: f.isNamedPlace ? picked.address || '' : '',
                      // A new place never keeps the previous place's city.
                      city: picked.city || '',
                    };
              place.came(came);
              setV((prev) => ({ ...prev, ...came }));
            }}
            placeholder={kind === 'rehearsal' ? t('Venue or studio name') : t('Search venue or location...')}
            className="h-[52px] pl-12 pr-10 pb-0 rounded-full bg-field border border-border text-foreground text-lg font-medium normal-case placeholder:text-muted-foreground/60 focus:border-2 focus:border-foreground"
          />
        </div>
      </div>
      <PillField
        label={t('Address')}
        value={v.address}
        onChange={(e) => setV((prev) => ({ ...prev, address: e.target.value }))}
        placeholder={t('Street, city, ZIP, country')}
      />
      {kind === 'gig' && (
        <>
          <PillField label={t('City')} value={v.city} onChange={(e) => setV((prev) => ({ ...prev, city: e.target.value }))} />
          <div className="flex flex-col gap-2">
            <Label>{t('Setting')}</Label>
            <div className="flex gap-2">
              {/* No setting saved: neither is picked (Dec 20 feedback 92); only a tap saves one. */}
              <Selector size="md" selected={v.setting === 'indoor'} onClick={() => setV((prev) => ({ ...prev, setting: 'indoor' }))}>
                {t('Indoor')}
              </Selector>
              <Selector size="md" selected={v.setting === 'outdoor'} onClick={() => setV((prev) => ({ ...prev, setting: 'outdoor' }))}>
                {t('Outdoor')}
              </Selector>
            </div>
          </div>
        </>
      )}
    </EditSheet>
  );
};

/* ─────────────── Lineup (gig: with fees · rehearsal: who is invited) ─────────────── */

interface Person {
  userId: string;
  /** In the band's roster (not just on this lineup). */
  inRoster: boolean;
  name: string;
  initials: string;
  label: string;
  /** Role saved for someone new on the lineup, as the Edit page wrote it. */
  newRole: string;
  defaultFee: number;
}

/** The band's roster, then anyone on the lineup who isn't in it (left the band, a deputy). */
function usePeople(event: EventData, kind: EditKind, lineup: ResolvedMember[], currentUserId?: string): Person[] {
  const t = useT();
  const { bands, selectedBand } = useBand();
  const band = bands.find((b) => b.id === event.band_id) || (selectedBand?.id === event.band_id ? selectedBand : null);
  return useMemo(() => {
    const out: Person[] = [];
    (band?.members || [])
      .filter((m) => m.is_active !== false && !!m.user_id)
      .forEach((m) => {
        const instrument = memberInstrument(m);
        const role = instrument ? instrumentText(instrument) : m.role === 'admin' ? t('Admin') : t('Member');
        out.push({
          userId: m.user_id,
          inRoster: true,
          name: personName(m.profile, t('Unknown musician')),
          initials: personInitials(m.profile, 'M'),
          label: m.user_id === currentUserId ? t('You · {role}', { role }) : role,
          newRole: kind === 'rehearsal' ? instrument || m.role || 'Member' : m.role || m.instrument || 'Member',
          defaultFee: Number(m.default_fee || 0),
        });
      });
    lineup.forEach((m) => {
      if (!m.userId || out.some((p) => p.userId === m.userId)) return;
      out.push({ userId: m.userId, inRoster: false, name: m.name, initials: m.initials, label: instrumentText(m.role), newRole: 'Member', defaultFee: 0 });
    });
    return out;
  }, [band, lineup, kind, currentUserId, t]);
}

function usePricing(bandId: string | undefined, enabled: boolean): BandPricingSettings {
  const [pricing, setPricing] = useState<BandPricingSettings>(() => unreadPricing(bandId));
  useEffect(() => {
    if (!enabled || !bandId) return;
    let cancelled = false;
    getBandPricing(bandId).then((p) => {
      if (!cancelled) setPricing(p);
    });
    return () => {
      cancelled = true;
    };
  }, [bandId, enabled]);
  return pricing;
}

const Avatar: React.FC<{ initials: string }> = ({ initials }) => (
  <span className="w-7 h-7 rounded-full bg-white text-black border-[1.5px] border-border flex items-center justify-center bw-label-sm shrink-0">
    {initials}
  </span>
);

/** A fee nobody set is an empty field, not a "0" to delete before typing: only a 0 typed here reads as one. */
const FeeInput: React.FC<{ name: string; value: string; onChange: (v: string) => void }> = ({ name, value, onChange }) => {
  const t = useT();
  const [typed, setTyped] = useState(false);
  return (
    <label className="flex items-center gap-1 h-10 px-3 rounded-full bg-field border border-border focus-within:border-foreground shrink-0 cursor-text">
      <span className="bw-body-md text-muted-foreground">{sym()}</span>
      <input
        type="number"
        inputMode="decimal"
        min="0"
        aria-label={t('Fee for {name}', { name })}
        value={!typed && Number(value) === 0 ? '' : value}
        placeholder="0"
        onChange={(e) => {
          setTyped(true);
          onChange(e.target.value);
        }}
        className="w-16 bg-transparent text-right bw-label-md text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
      />
    </label>
  );
};

/** A fee as its field shows it: one that never loaded is empty, never "0". */
const feeText = (m: ResolvedMember) => (m.feeNotRead ? '' : String(m.fee || 0));

/** Fees are stored in cents. */
const cents = (n: number) => Math.round(n * 100) / 100;

const money = (n: number) => `${sym()}${(Math.round(n * 100) / 100).toLocaleString(intlLocale())}`;

const LineupSheet: React.FC<SheetBase & { lineup: ResolvedMember[]; currentUserId?: string; onFindSub?: (m: ResolvedMember) => void; onInvite?: () => void; onAddSub?: () => void }> = ({
  open,
  onClose,
  event,
  kind,
  api,
  lineup,
  currentUserId,
  onFindSub,
  onInvite,
  onAddSub,
}) => {
  const t = useT();
  const { saving, error, setError, run } = useSaving(onClose);
  const people = usePeople(event, kind, lineup, currentUserId);
  const pricing = usePricing(event.band_id, open && kind === 'gig');
  const tbd = event.paymentStatus === 'tbd';
  const initial = useMemo(() => {
    const ids = lineup.map((m) => m.userId).filter((id): id is string => !!id);
    const fees: Record<string, string> = {};
    lineup.forEach((m) => {
      if (m.userId) fees[m.userId] = feeText(m);
    });
    return { ids, fees };
  }, [lineup]);
  const [selected, setSelected] = useState<string[]>(initial.ids);
  const [fees, setFees] = useState<Record<string, string>>(initial.fees);
  // The lineup as the sheet opened: the base of the change. The live list
  // can move while the sheet is open (another admin's edit); the change is
  // still the one made from what was shown (Codex review 12-13 A3).
  const openedIds = useRef<string[]>(initial.ids);
  // 12-20 #118(b): and the fees it opened with: a fee changed here is saved only over that one.
  const openedFees = useRef<Record<string, string>>(initial.fees);
  // Second audit E2: who a save took off when its next step failed, still told by the next one.
  const leaving = useRef(newLineupLeaving());
  useEffect(() => {
    if (!open) return;
    leaving.current = newLineupLeaving();
    openedIds.current = initial.ids;
    openedFees.current = initial.fees;
    setSelected(initial.ids);
    setFees(initial.fees);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  /** Refused because someone else changed a fee meanwhile. Editing clears it (the reset below runs once). */
  const isStale = error === t('Changed elsewhere. Reload to see the latest.');
  const edited = () => {
    if (isStale) setError(null);
  };

  // A new musician's fee: their default, else the band's core / session rate. Rates nobody set
  // are no fee (Dec 22); who comes back on the lineup keeps the fee the gig had for them.
  const autoFee = (p: Person | undefined, index: number) => {
    // Already on it, with a fee that never loaded: theirs is coming, nothing takes its place.
    if (p && lineup.some((m) => m.userId === p.userId && m.feeNotRead)) return '';
    if (p && p.defaultFee > 0) return String(p.defaultFee);
    const core = index < (pricing.core_members_count ?? 1);
    if (!hasBandRates(pricing)) return (p && openedFees.current[p.userId]) || '';
    return String((core ? pricing.core_member_rate : pricing.session_musician_rate) || 0);
  };
  // Someone added before the band's rates came takes them as soon as they do.
  useEffect(() => {
    if (!open || kind !== 'gig' || !hasBandRates(pricing)) return;
    setFees((prev) => {
      const next = { ...prev };
      selected.forEach((id, i) => {
        if (next[id] === '' && !openedIds.current.includes(id)) next[id] = autoFee(people.find((x) => x.userId === id), i);
      });
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pricing]);
  const toggle = (userId: string) => {
    edited();
    if (selected.includes(userId)) {
      setSelected((prev) => prev.filter((id) => id !== userId));
      setFees((prev) => {
        const next = { ...prev };
        delete next[userId];
        return next;
      });
    } else {
      const p = people.find((x) => x.userId === userId);
      setSelected((prev) => [...prev, userId]);
      setFees((prev) => ({ ...prev, [userId]: kind === 'gig' ? prev[userId] ?? autoFee(p, selected.length) : prev[userId] ?? '0' }));
    }
  };
  const allSelected = people.length > 0 && people.every((p) => selected.includes(p.userId));
  // Gig presets (Solo, Duo, Trio, Full band): a shortcut that ticks the first musicians, you among them.
  const rosterIds = people.filter((p) => p.inRoster).map((p) => p.userId);
  const presets = [
    { label: t('Solo'), count: 1, type: 'solo' },
    { label: t('Duo'), count: 2, type: 'duo' },
    { label: t('Trio'), count: 3, type: 'trio' },
    { label: t('Full band'), count: rosterIds.length || 1, type: 'full_band' },
  ];
  const [presetType, setPresetType] = useState<string | null>(null);
  const shownPreset = selectedLineupPreset(presets, selected, rosterIds, currentUserId, presetType);
  const applyPreset = (preset: (typeof presets)[number]) => {
    edited();
    setPresetType(preset.type);
    const next = lineupPresetMembers(preset.count, rosterIds, currentUserId);
    setSelected(next);
    setFees((prev) => {
      const out: Record<string, string> = {};
      next.forEach((id, i) => {
        out[id] = prev[id] && prev[id] !== '0' ? prev[id] : autoFee(people.find((p) => p.userId === id), i);
      });
      return out;
    });
  };

  const known = new Set(openedIds.current);
  // Case 80: each person's answer stays visible while the lineup is edited ("Can't make it" is
  // not ticked like a yes), with Find a sub next to who can't make it.
  const answerOf = (userId: string) => lineup.find((m) => m.userId === userId)?.status;
  const answerWord = (status: ResolvedMember['status'] | undefined) =>
    status === 'confirmed' ? t('Going', { context: 'member' }) : status === 'declined' ? t("Can't make it", { context: 'member' }) : status === 'maybe' ? t('Maybe') : status === 'pending' ? t('Not answered') : null;
  const feesUnknown = lineup.some((m) => m.feeUnknown);
  const feesNotRead = lineup.some((m) => m.feeNotRead);
  // 05 #5: the real fees came in while the sheet was open (back online): who is already on the
  // lineup starts from them. What was typed stays; over a fee that was read, it still replaces that one.
  const feesWereUnknown = useRef(feesUnknown);
  useEffect(() => {
    if (open && feesWereUnknown.current && !feesUnknown) {
      const before = openedFees.current;
      const next = { ...fees };
      const base = { ...initial.fees };
      for (const id of Object.keys(initial.fees)) {
        if (!(id in next)) continue;
        if (next[id] === before[id]) next[id] = initial.fees[id];
        else if (before[id]) base[id] = before[id];
      }
      openedFees.current = base;
      setFees(next);
    }
    feesWereUnknown.current = feesUnknown;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the fees arrive, not on each key
  }, [open, feesUnknown, initial]);
  const feeOf = (id: string) => (kind === 'gig' && tbd ? 0 : cents(amountOf(fees[id])));
  const wanted: LineupRow[] = selected.map((id) => ({
    user_id: id,
    // Someone already on it keeps their role; the save keeps their RSVP.
    role: known.has(id) ? undefined : people.find((p) => p.userId === id)?.newRole ?? 'Member',
    fee: feeOf(id),
    status: id === currentUserId ? 'confirmed' : 'pending',
  }));
  const dirty =
    JSON.stringify([...selected].sort()) !== JSON.stringify([...initial.ids].sort()) ||
    (kind === 'gig' && selected.some((id) => amountOf(fees[id]) !== amountOf(initial.fees[id])));
  /** The musicians already on the gig whose fee was changed here, with the one it replaces. */
  const changedFees = (): MemberFeeEdit[] =>
    selected
      .filter((id) => known.has(id) && feeOf(id) !== amountOf(openedFees.current[id]))
      .map((id) => ({ user_id: id, expected: amountOf(openedFees.current[id]), fee: feeOf(id), name: people.find((p) => p.userId === id)?.name }));

  // The sheet starts again from the latest then, as the fee sheet does. Once edited, a later
  // refresh never wipes what was typed.
  useEffect(() => {
    if (!open || !isStale) return;
    leaving.current = newLineupLeaving();
    openedIds.current = initial.ids;
    openedFees.current = initial.fees;
    setSelected(initial.ids);
    setFees(initial.fees);
  }, [open, isStale, initial]);

  // What the client pays stays as it is (urgent 12-20 #70): a musician added
  // or taken off changes the band's share, never the gig's fee. Edit fee is
  // where the fee itself changes (and asks why it differs from a quote).
  const gigFee = amountOf(event.price);
  const bandShare = Math.round((gigFee - wanted.reduce((n, r) => n + (Number(r.fee) || 0), 0)) * 100) / 100;

  return (
    <EditSheet
      open={open}
      onClose={onClose}
      overline={event.title}
      title={kind === 'rehearsal' ? t('Band roster') : t('Lineup')}
      dirty={dirty}
      // A rehearsal for nobody isn't one (the Edit page read an empty list as the whole band).
      // 05 #5: a gig's lineup saves fees: not while the real fees are unknown.
      canSave={kind === 'gig' ? !feesUnknown : selected.length > 0}
      // Dec 20 feedback 93: Save off says why.
      saveHint={kind !== 'gig' && selected.length === 0 ? t('Pick at least one person to save.') : null}
      leaveTitle={t('Save the lineup?')}
      saving={saving}
      error={kind === 'gig' && feesUnknown ? t('The fees could not be loaded, so the lineup cannot be saved yet. Try again when you are back online.') : error}
      onSave={() => {
        if (kind === 'gig' && feesUnknown) return;
        const changed = changedFees();
        const names = selected.flatMap((id) => { const name = people.find((p) => p.userId === id)?.name; return name ? [{ user_id: id, name }] : []; });
        const save = kind === 'gig' ? { members: changed, symbol: sym(), lineup: names } : undefined;
        run(() =>
          api.saveLineup(wanted, null, tbd, openedIds.current, save, () => {
            // The fees went in, adding or taking someone off failed: Save again starts from them.
            openedFees.current = { ...openedFees.current, ...Object.fromEntries(changed.map((f) => [f.user_id, String(f.fee)])) };
          }, leaving.current),
        );
      }}
    >
      {kind === 'gig' && rosterIds.length > 1 && (
        <div className="flex flex-col gap-2">
          <Label>{t('Lineup preset')}</Label>
          <div className="flex flex-wrap gap-2">
            {presets.map((preset) => (
              <Selector key={preset.type} size="md" selected={shownPreset === preset.type} onClick={() => applyPreset(preset)}>
                {preset.label}
              </Selector>
            ))}
          </div>
        </div>
      )}
      {/* One lineup and one answer each for the whole series (339): said, never taken for this date's. */}
      {kind === 'rehearsal' && !!event.is_recurring && !!event.recurrence_rule && (
        <p className="bw-body-sm text-muted-foreground" role="note">
          {t('For all dates of this rehearsal.')}
        </p>
      )}
      {kind === 'rehearsal' && people.length > 1 && (
        <div className="flex gap-2">
          <Selector
            size="md"
            selected={allSelected}
            onClick={() => {
              const add = people.map((p) => p.userId).filter((id) => !selected.includes(id));
              setSelected((prev) => [...prev, ...add]);
            }}
          >
            {t('Select all')} · {people.length}
          </Selector>
        </div>
      )}
      <div className="flex flex-col">
        {people.map((p) => {
          const on = selected.includes(p.userId);
          // Only someone already on it has an answer (a person just ticked is asked on save).
          const answer = on && known.has(p.userId) ? answerOf(p.userId) : undefined;
          const cant = answer === 'declined';
          const member = cant ? lineup.find((m) => m.userId === p.userId) : undefined;
          return (
            <div key={p.userId} className="flex items-center gap-3 py-2 min-h-[57px]" data-answer={answer ?? undefined}>
              <div
                role="checkbox"
                aria-checked={on}
                aria-label={p.name}
                tabIndex={0}
                onClick={() => toggle(p.userId)}
                onKeyDown={(e) => {
                  if (e.key !== ' ' && e.key !== 'Enter') return;
                  e.preventDefault();
                  toggle(p.userId);
                }}
                className="flex items-center gap-3 min-w-0 flex-1 rounded-[12px] outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <DotCheckbox
                  checked={on}
                  activeColor={kind === 'rehearsal' ? 'var(--accent-rehearsal)' : 'var(--fg)'}
                  checkColor={kind === 'rehearsal' ? 'var(--accent-rehearsal-fg)' : 'var(--bg)'}
                  inactiveColor="var(--dot-mid)"
                />
                <Avatar initials={p.initials} />
                <span className={cn('min-w-0 flex flex-col', tickWords(on))}>
                  <span className={cn(PERSON_NAME, 'text-foreground')}>{p.name}</span>
                  <span className={cn('bw-body-sm [overflow-wrap:anywhere]', cant ? 'text-destructive' : 'text-muted-foreground')}>
                    {cant ? (member && hasLeft(member) ? leftWord(t) : answerWord(answer)) : [p.label, answerWord(answer)].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </div>
              {cant && member && onFindSub && (
                <PillButton size="sm" variant="outline" fullWidth={false} className="shrink-0" onClick={() => onFindSub(member)}>
                  {t('Find a sub', { context: 'button' })}
                </PillButton>
              )}
              {kind === 'gig' && on && !tbd && !(cant && member && onFindSub) && (
                <FeeInput name={p.name} value={fees[p.userId] ?? ''} onChange={(val) => { edited(); setFees((prev) => ({ ...prev, [p.userId]: val })); }} />
              )}
            </div>
          );
        })}
      </div>
      {/* Walk H3: whoever isn't here yet. Not over unsaved ticks: they would be left behind. */}
      {(onInvite || onAddSub) && !dirty && (
        <div className="flex flex-wrap gap-2">
          {onInvite && (
            <PillButton variant="outline" size="sm" fullWidth={false} onClick={onInvite}>{t('Invite the band')}</PillButton>
          )}
          {onAddSub && (
            <PillButton variant="outline" size="sm" fullWidth={false} onClick={onAddSub}>{t('Add a sub')}</PillButton>
          )}
        </div>
      )}
      {kind === 'gig' && (
        <div className="flex flex-col gap-2 pt-3 border-t border-border">
          {!tbd && !feesNotRead && (
            <div className="flex items-center justify-between gap-3">
              <span className="bw-label-sm text-muted-foreground">{t('Extra band fee / services')}</span>
              <span className="bw-label-md tabular-nums">
                {bandShare < 0 ? `-${money(-bandShare)}` : money(bandShare)}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <span className="bw-label-sm text-muted-foreground">{t('Gig fee')}</span>
            <span className="bw-h2 tabular-nums">{tbd ? t('TBD') : money(gigFee)}</span>
          </div>
          {!tbd && !feesNotRead && bandShare < 0 && (
            <p className="bw-body-sm text-muted-foreground" role="note">
              {t('The musicians cost more than the gig fee. To change what the client pays, use Edit fee.')}
            </p>
          )}
        </div>
      )}
    </EditSheet>
  );
};

/* ─────────────── Gig fee: musicians, extra band fee, Fee TBD ─────────────── */

const FeeSheet: React.FC<SheetBase & { lineup: ResolvedMember[]; agreed?: AgreedAmount | null }> = ({ open, onClose, event, kind, api, lineup, agreed }) => {
  const t = useT();
  const { saving, error, setError, run } = useSaving(onClose);
  const pricing = usePricing(event.band_id, open);
  const feesUnknown = lineup.some((m) => m.feeUnknown);
  /** The gig and its musicians as they are now. */
  const latest = useMemo(() => {
    const members = lineup.filter((m): m is ResolvedMember & { userId: string } => !!m.userId);
    const fees: Record<string, string> = {};
    members.forEach((m) => (fees[m.userId] = feeText(m)));
    const extra = extraFeeOf(event.price, members.map((m) => Number(m.fee) || 0));
    return { members, fees, extra: extra > 0 ? String(extra) : '', price: event.price, wasTbd: event.paymentStatus === 'tbd' };
  }, [lineup, event.price, event.paymentStatus]);
  // What the sheet starts from, taken once when it opens (12-20 #118(b)). The open gig refreshes
  // under it (Realtime, resume, poll), and neither the fees nor the musicians it counts may move
  // then: the save replaces the fees A saw, and someone B added or took off meanwhile never changes
  // what the client pays (#70). Taken again after a refused save, and when fees that could not be
  // read come in.
  const [base, setBase] = useState(latest);
  const { members, wasTbd } = base;
  const initial = base;
  const [tbd, setTbd] = useState(wasTbd);
  const [fees, setFees] = useState(initial.fees);
  const [extra, setExtra] = useState(initial.extra);
  // F1 (D5): a gig off its accepted quote says why (kept in the internal notes).
  const savedReason = feeNoteOf(event.internalNotes) ?? '';
  const [reason, setReason] = useState(savedReason);
  const reasonField = useRef<HTMLInputElement>(null);
  const startFrom = (from: typeof latest) => {
    setBase(from);
    setTbd(from.wasTbd);
    setFees(from.fees);
    setExtra(from.extra);
  };
  useEffect(() => {
    if (!open) return;
    startFrom(latest);
    setReason(savedReason);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  /** A fee that never loaded: no total can be told, nor the extra it leaves. */
  const feesNotRead = members.some((m) => m.feeNotRead);
  // 05 #5: the real fees came in while the sheet was open: start from them (and the extra band
  // fee they give). What was typed stays; over a fee that was read, it still replaces that one.
  const feesWereUnknown = useRef(feesUnknown);
  useEffect(() => {
    if (open && feesWereUnknown.current && !feesUnknown) {
      const typed = members.filter((m) => fees[m.userId] !== base.fees[m.userId]).map((m) => m.userId);
      if (!typed.length && extra === base.extra && tbd === base.wasTbd) startFrom(latest);
      else if (feesNotRead) {
        const read = typed.filter((id) => base.fees[id]);
        const pick = (from: Record<string, string>, ids: string[]) => Object.fromEntries(ids.map((id) => [id, from[id]]));
        setBase({ ...latest, fees: { ...latest.fees, ...pick(base.fees, read) } });
        setFees({ ...latest.fees, ...pick(fees, typed) });
        setExtra(latest.extra);
        // To be discussed or not, as it is now, unless it was switched here.
        if (tbd === base.wasTbd) setTbd(latest.wasTbd);
      }
    }
    feesWereUnknown.current = feesUnknown;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the fees arrive, not on each key
  }, [open, feesUnknown, latest]);

  const memberFee = (id: string) => (tbd ? 0 : cents(amountOf(id in fees ? fees[id] : initial.fees[id])));
  const feesChanged = members.some((m) => memberFee(m.userId) !== amountOf(initial.fees[m.userId]));
  // The lineup may cost more than the gig's fee (Edit lineup keeps the
  // client's price, #70). That shortfall stays as it is, out of sight: each
  // change moves the price only by what changed (second review of 25417754a:
  // musicians + extra reset it, $1,250 for Leo $50 lower on a $1,000 gig).
  const offset = wasTbd
    ? 0
    : Math.min(0, Math.round((amountOf(base.price) - members.reduce((n, m) => n + amountOf(initial.fees[m.userId]), 0)) * 100) / 100);
  const musicians = members.reduce((n, m) => n + memberFee(m.userId), 0);
  // Never below nothing: fees lowered past the shortfall bring the gig to 0.
  const bandShare = tbd ? 0 : Math.max(amountOf(extra) + offset, -musicians);
  const feePatch = gigFeePatch({
    memberFees: members.map((m) => memberFee(m.userId)),
    extra: bandShare,
    tbd,
    wasTbd,
  });
  const newFee = amountOf(feePatch.fee);
  const offAgreed = !!agreed && !tbd && differsFromAgreed(newFee, agreed);
  const missingReason = offAgreed && !reason.trim();
  // Compared with what the sheet opened on: a fee someone else changed meanwhile is not an edit made here.
  const eventPatch = changedPatch({ ...event, price: base.price, ...(wasTbd ? { paymentStatus: 'tbd' as const } : {}) }, {
    ...feePatch,
    // Back on the quote total, the reason goes.
    ...(agreed ? { internal_notes: withFeeNote(event.internalNotes, offAgreed ? reason : null) } : {}),
  });
  const dirty = feesChanged || !!eventPatch;
  const services = (pricing.custom_services || []).filter((s) => s.is_active);
  const total = musicians + bandShare;
  // The extra that brings the gig to the quote, the shortfall counted.
  const match = agreed ? extraToMatch([...members.map((m) => memberFee(m.userId)), offset], agreed.total) : null;

  // The save is refused, and the sheet starts again from the latest, if the fee
  // changed meanwhile.
  const staleMsg = t('Changed elsewhere. Reload to see the latest.');
  const isStale = error === staleMsg;
  // Editing after the message clears it: the reset below must not run again and
  // wipe what was typed since (L4).
  const edited = () => {
    if (isStale) setError(null);
  };
  useEffect(() => {
    if (!open || !isStale) return;
    startFrom(latest);
    setReason(savedReason);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStale, latest]);

  const save = () =>
    run(() =>
      api.saveFees(eventPatch, {
        expectedFee: base.price === '' || base.price == null ? null : amountOf(base.price),
        symbol: sym(),
        // Everyone the sheet opened with, changed or not: the gig's fee is their sum and the extra.
        // Same people: roles and answers stay, nobody is added or removed by a fee edit (A3).
        members: members.map((m) => ({ user_id: m.userId, expected: amountOf(base.fees[m.userId]), fee: memberFee(m.userId), name: m.name })),
      }),
    );

  return (
    <EditSheet
      open={open}
      onClose={onClose}
      overline={event.title}
      title={t('Edit fee')}
      dirty={dirty}
      // 05 #5: the fees shown are not the real ones: nothing to save from them.
      canSave={!feesUnknown && !missingReason}
      saveHint={!feesUnknown && missingReason ? t('Say why it differs to save.') : null}
      onSaveHint={() => {
        reasonField.current?.scrollIntoView?.({ block: 'center' });
        reasonField.current?.focus({ preventScroll: true });
      }}
      saving={saving}
      error={feesUnknown ? t('The fees could not be loaded, so they cannot be changed yet. Try again when you are back online.') : error}
      onSave={() => {
        if (!feesUnknown && !missingReason) save();
      }}
    >
      {kind === 'gig' && (
        <div className="flex flex-col gap-3">
          <Selector className="self-start" selected={tbd} onClick={() => { edited(); setTbd((v) => !v); }}>
            {t('Fee to be discussed (TBD)')}
          </Selector>
          {tbd && <span className="bw-body-sm text-muted-foreground">{t('The gig is confirmed on the calendar; set the fees once the deal is closed.')}</span>}
        </div>
      )}
      {!tbd && (
        <>
          {members.length > 0 && (
            <div className="flex flex-col">
              {members.map((m) => (
                <div key={m.userId} className={cn('flex items-center gap-3 py-2 min-h-[57px]', m.status === 'declined' && 'opacity-60')}>
                  <Avatar initials={m.initials} />
                  <span className="min-w-0 flex-1 flex flex-col">
                    <span className={PERSON_NAME}>{m.name}</span>
                    <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{instrumentText(m.role)}</span>
                  </span>
                  <FeeInput name={m.name} value={fees[m.userId] ?? ''} onChange={(val) => { edited(); setFees((prev) => ({ ...prev, [m.userId]: val })); }} />
                </div>
              ))}
            </div>
          )}
          {!feesNotRead && <div className="flex flex-col gap-3">
            <PillField
              label={t('Extra band fee / services')}
              type="number"
              inputMode="decimal"
              icon={<span className="bw-body-lg text-muted-foreground w-5 text-center">{sym()}</span>}
              value={extra}
              onChange={(e) => { edited(); setExtra(e.target.value); }}
              placeholder="0"
            />
            {services.length > 0 && (
              <div className="flex flex-wrap gap-x-2 gap-y-4">
                {services.map((s) => (
                  <Selector key={s.id} size="sm" selected={false} onClick={() => { edited(); setExtra(String(amountOf(extra) + s.price)); }}>
                    + {s.name} ({sym()}
                    {s.price})
                  </Selector>
                ))}
              </div>
            )}
          </div>}
        </>
      )}
      {(tbd || !feesNotRead) && <div className="flex items-center justify-between gap-3 pt-3 border-t border-border">
        <span className="bw-label-sm text-muted-foreground">{t('Total estimate')}</span>
        <span className="bw-h2 tabular-nums">{tbd ? t('TBD') : money(total)}</span>
      </div>}
      {!tbd && !feesNotRead && bandShare < 0 && (
        <p role="note" className="bw-body-sm text-muted-foreground">
          {t('The musicians cost more than the gig fee. The client’s price moves only by what you change.')}
        </p>
      )}
      {agreed && !tbd && !feesNotRead && (
        <div className="flex flex-col gap-3 rounded-[20px] bg-card px-4 py-3" data-testid="fee-agreed">
          <div className="flex items-center justify-between gap-3">
            <span className="bw-label-sm text-muted-foreground">
              {agreed.ref ? t('Accepted quote · {ref}', { ref: agreed.ref }) : t('Accepted quote')}
            </span>
            <span className="bw-label-md tabular-nums">{money(agreed.total)}</span>
          </div>
          {offAgreed ? (
            <>
              <span className="bw-body-sm">
                {t('The gig is {fee}, not the {total} the client accepted. Match the quote, or say why it differs.', {
                  fee: money(newFee),
                  total: money(agreed.total),
                })}
              </span>
              {match != null ? (
                <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => { edited(); setExtra(match > 0 ? String(match) : ''); }}>
                  {t('Match the quote')}
                </PillButton>
              ) : (
                <span className="bw-body-sm text-muted-foreground">{t('The musicians already cost more than the quote: lower their fees to match it.')}</span>
              )}
              <PillField
                ref={reasonField}
                label={t('Why it differs (required)')}
                value={reason}
                onChange={(e) => { edited(); setReason(e.target.value); }}
                placeholder={t('e.g. cash discount, agency commission')}
                maxLength={200}
              />
            </>
          ) : (
            <span className="bw-body-sm text-muted-foreground">{t('Same amount as the quote the client accepted.')}</span>
          )}
        </div>
      )}
    </EditSheet>
  );
};

/* ─────────────── Rehearsal studio cost ─────────────── */

const CostSheet: React.FC<SheetBase & { going: number }> = ({ open, onClose, event, kind, api, going, scope }) => {
  const t = useT();
  const { saving, error, setError, run } = useSaving(onClose);
  const opened = useOpened(open, event);
  const saved = amountOf(event.price);
  const [paid, setPaid] = useState(saved > 0);
  const [amount, setAmount] = useState(saved > 0 ? String(saved) : '');
  useEffect(() => {
    if (!open) return;
    setPaid(saved > 0);
    setAmount(saved > 0 ? String(saved) : '');
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const dates = useWhichDates({ open, onClose, event, opened, kind, api, scope });
  const patch = changedInCard(opened, { fee: amountOf(opened.price) }, costCardPatch({ paid, amount }));
  const cost = paid ? amountOf(amount) : 0;
  const perPerson = cost / Math.max(going, 1);
  return (
    <EditSheet
      open={open}
      onClose={onClose}
      overline={event.title}
      title={t('Studio cost')}
      dirty={!!patch}
      canSave={!dates.waits}
      saveHint={dates.waits ? dates.hint : null}
      saving={saving}
      error={error}
      ask={<WhichDates dates={dates} changed={!!patch} />}
      onSave={() => run(() => dates.save(patch))}
    >
      <Segmented
        label={t('Studio cost')}
        value={paid ? 'paid' : 'free'}
        options={[
          { value: 'free', label: t('Free') },
          { value: 'paid', label: t('Paid') },
        ]}
        onChange={(v) => setPaid(v === 'paid')}
      />
      {paid && (
        <div className="flex items-end justify-between gap-3 rounded-[24px] bg-card p-4">
          <label className="flex flex-col gap-2 min-w-0">
            <span className="bw-label-sm text-muted-foreground">{t('Total studio cost')}</span>
            <span className="flex items-baseline gap-2">
              <span className="bw-value-lg">{sym()}</span>
              <input
                type="number"
                min="0"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-28 min-w-0 bg-transparent outline-none bw-value-lg text-foreground placeholder:text-muted-foreground/40"
                placeholder="0"
              />
            </span>
          </label>
          <div className="flex flex-col gap-2 items-end text-right shrink-0">
            <span className="bw-label-sm text-muted-foreground">{t('Per person')}</span>
            <span className="bw-value-md">{`${sym().trim()} ${Number.isInteger(perPerson) ? perPerson : perPerson.toFixed(2)}`}</span>
          </div>
        </div>
      )}
    </EditSheet>
  );
};

/* ─────────────── Client (gig), Notes (rehearsal) ─────────────── */

const NotesSheet: React.FC<SheetBase> = ({ open, onClose, event, kind, api, scope }) => {
  const t = useT();
  const { saving, error, setError, run } = useSaving(onClose);
  const loaded = () => ({
    clientName: event.clientName || '',
    clientPhone: event.clientPhone || '',
    clientEmail: event.clientEmail || '',
    notes: event.notes || '',
  });
  const [v, setV] = useState(loaded);
  const set = (k: keyof ReturnType<typeof loaded>) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setV((prev) => ({ ...prev, [k]: e.target.value }));
  useEffect(() => {
    if (!open) return;
    setV(loaded());
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const opened = useOpened(open, event);
  const dates = useWhichDates({ open, onClose, event, opened, kind, api, scope });
  // Only the columns touched are written: a stale page never puts back old values in the others.
  const patch = changedInCard(opened, {}, notesCardPatch(kind, v));
  return (
    <EditSheet
      open={open}
      onClose={onClose}
      overline={event.title}
      title={kind === 'gig' ? t('Client') : t('Notes')}
      dirty={!!patch}
      canSave={!dates.waits}
      saveHint={dates.waits ? dates.hint : null}
      saving={saving}
      error={error}
      ask={<WhichDates dates={dates} changed={!!patch} />}
      onSave={() => run(() => dates.save(patch))}
    >
      {kind === 'gig' ? (
        <>
          <PillField label={t('Client / promoter')} value={v.clientName} onChange={set('clientName')} placeholder={t('e.g. Miller / Red Bull')} />
          <PillField label={t('Client phone')} type="tel" inputMode="tel" autoComplete="off" value={v.clientPhone} onChange={set('clientPhone')} />
          <PillField label={t('Client email')} type="email" inputMode="email" autoComplete="off" value={v.clientEmail} onChange={set('clientEmail')} />
          <p className="bw-body-sm text-muted-foreground">{t('Only admins see this.')}</p>
        </>
      ) : (
        <div className="flex flex-col gap-2">
          <Label htmlFor="ovw-notes">{t('Notes for the band')}</Label>
          <textarea
            id="ovw-notes"
            value={v.notes}
            onChange={set('notes')}
            placeholder={t('Any details or notes for the band...')}
            rows={5}
            className={AREA}
          />
        </div>
      )}
    </EditSheet>
  );
};

/* ─────────────── For the band ─────────────── */

const ForBandSheet: React.FC<SheetBase & { allEvents?: EventData[] }> = ({ open, onClose, event, api, allEvents }) => {
  const t = useT();
  const { saving, error, setError, run } = useSaving(onClose);
  const [v, setV] = useState(() => forBandValues(event));
  const [initial, setInitial] = useState(v);
  useEffect(() => {
    if (!open) return;
    const now = forBandValues(event);
    setV(now);
    setInitial(now);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const opened = useOpened(open, event);
  // Only what changed from the form as it opened: a length that doesn't divide by the sets, or 0 guests, stays as it is stored.
  const patch = changedInCard(opened, forBandRow(initial), forBandRow(v));
  const gigs = useMemo(() => (allEvents ?? []).filter((e) => e.band_id === event.band_id), [allEvents, event.band_id]);
  return (
    <EditSheet
      open={open}
      onClose={onClose}
      overline={event.title}
      title={t('For the band')}
      dirty={!!patch}
      saving={saving}
      error={error}
      onSave={() => run(() => api.saveFields(patch, opened))}
    >
      <ForBandFields value={v} onChange={setV} saved={initial} gigs={gigs} withGuests window={windowMinutes(event.timeSet === false ? null : event.time, event.endTime)} />
    </EditSheet>
  );
};

/* ─────────────── All of them ─────────────── */

export const OverviewEditSheets: React.FC<{
  card: EditCard | null;
  onClose: () => void;
  event: EventData;
  kind: EditKind;
  api: OverviewEditApi;
  lineup: ResolvedMember[];
  allEvents?: EventData[];
  currentUserId?: string;
  /** Another card's editor was asked for while `card` is open. */
  switchTo?: EditCard | null;
  /** The open editor let it go (true) or kept it (false). */
  onSwitch?: (go: boolean) => void;
  /** A gig whose quote the client accepted: the amount agreed (F1). */
  agreed?: AgreedAmount | null;
  /** Case 80: Find a sub for someone on the lineup who can't make it (admins, upcoming gigs). */
  onFindSub?: (m: ResolvedMember) => void;
  /** A repeating rehearsal's sheet opened for this date alone, or for the whole series. */
  scope?: EditScope | null;
  /** Walk H3: an admin's ways to add somebody not on the list yet. */
  onInvite?: () => void;
  onAddSub?: () => void;
  venueTimes?: VenueTimesEdit;
}> = ({ card, onClose, event, kind, api, lineup, allEvents, currentUserId, switchTo, onSwitch, agreed, onFindSub, scope, onInvite, onAddSub, venueTimes }) => {
  const base = { onClose, event, kind, api, scope };
  const going = lineup.filter((m) => m.status === 'confirmed').length;
  const switchRequest = useMemo(
    () => ({ pending: !!switchTo, resolve: (go: boolean) => onSwitch?.(go) }),
    [switchTo, onSwitch],
  );
  return (
    <SwitchRequest.Provider value={switchRequest}>
      <EventFieldsSheet {...base} open={card === 'event'} allEvents={allEvents} venueTimes={kind === 'gig' ? venueTimes : undefined} />
      <VenueSheet {...base} open={card === 'venue'} />
      <LineupSheet {...base} open={card === 'lineup'} lineup={lineup} currentUserId={currentUserId} onFindSub={kind === 'gig' ? onFindSub : undefined} onInvite={onInvite} onAddSub={kind === 'gig' ? onAddSub : undefined} />
      {kind === 'gig' && <FeeSheet {...base} open={card === 'fee'} lineup={lineup} agreed={agreed} />}
      {kind === 'rehearsal' && <CostSheet {...base} open={card === 'cost'} going={going || lineup.length} />}
      {kind === 'gig' && <ForBandSheet {...base} open={card === 'band'} allEvents={allEvents} />}
      <NotesSheet {...base} open={card === 'notes'} />
    </SwitchRequest.Provider>
  );
};
