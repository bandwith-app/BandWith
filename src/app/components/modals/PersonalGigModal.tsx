import React, { useState, useEffect, useMemo, useRef } from 'react';
import { AboveButton, AboveButtonHome, AboveButtonSlot } from '@/app/components/bw/AboveButton';
import { motion, AnimatePresence } from 'motion/react';
import { CurrencyIcon, Users, Check } from '@/app/components/icons';
import { BarTitle } from '@/app/components/bw/BarTitle';
import { NavBackButton } from '@/app/components/bw/Screen';
import { EventMark } from '@/app/components/bw/EventMark';
import { PillButton, FormError } from '@/app/components/bw/Form';
import { FormCard, FormRow, ROW_FIELD, ROW_LEAD, RowInput } from '@/app/components/bw/FormRow';
import { HomeLabel } from '@/app/components/home/HomeLabel';
import { cn } from '@/app/components/ui/utils';
import { DatePicker, DayConflictHint, toDatePickerEvents } from '@/app/components/ui/DatePicker';
import { TimePicker } from '@/app/components/ui/TimePicker';
import { VenueAutocomplete } from '@/app/components/ui/VenueAutocomplete';
import { venueFields } from '@/lib/services/location';
import { changedInForm, editToQueue, type EventRow, type RowEdit } from '@/lib/eventRowChange';
import { saveRowAsking } from '@/lib/changedMeanwhile';
import { createPersonalGig, savePersonalGigFee, type Event } from '@/lib/services/events';
import { enqueueMutation, eventChangeWaiting, OFFLINE_SAVE_FAILED } from '@/lib/offline/syncQueue';
import { requestSync } from '@/lib/offline/syncNow';
import { isOfflineError, reportNetworkStatus, getIsNetworkOnline } from '@/lib/offline/useNetworkStatus';
import { isNoAnswer } from '@/lib/offline/networkErrors';
import { parseLocalDate, todayLocal } from '../../../lib/dates';
import { newOfflineId, newUuid } from '@/lib/uuid';
import { dateName, useT } from '@/lib/i18n';
import { clockRange } from '@/lib/clock';
import { money } from '@/lib/currency';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { LiveGigPreview } from '@/app/components/duo/previews/LiveGigPreview';
import { useToastClear } from '@/app/hooks/useToastClear';
import { userMessage } from '@/lib/userError';
import { useErrorInView } from '@/app/components/bw/useErrorInView';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { formDraftKey, readFormDraft, useFormDraft, keepFormDraft } from '@/lib/formDraft';
import { useSystemBack } from '@/lib/backStack';
import { useLeavesWithList } from '@/app/nav/useLeavesWithList';
import { showAppToast } from '@/lib/appToast';

interface GigForm {
  title: string;
  eventDate: string;
  startTime: string;
  endTime: string;
  venueName: string;
  fee: string;
  notes: string;
}

/** The form as it opens: the gig being edited, or a new one today. */
const formFrom = (initialData: PersonalGigModalProps['initialData']): GigForm =>
  initialData
    ? {
        title: initialData.title || '',
        eventDate: initialData.eventDate || '',
        startTime: initialData.startTime || '20:00',
        endTime: initialData.endTime || '23:00',
        // Dec 20 feedback 111: a venue never filled reaches the form as the
        // gig page's "TBD" placeholder; it opens empty.
        venueName: initialData.venueName && initialData.venueName !== 'TBD' ? initialData.venueName : '',
        fee: initialData.fee != null ? String(initialData.fee) : '',
        notes: initialData.notes || '',
      }
    : { title: '', eventDate: todayLocal(), startTime: '20:00', endTime: '23:00', venueName: '', fee: '', notes: '' };

/** The form as the gig's fields. */
const rowOf = (f: GigForm): EventRow => ({
  title: f.title.trim(),
  event_date: f.eventDate,
  start_time: f.startTime,
  end_time: f.endTime,
  venue_name: f.venueName.trim() || null,
  fee: feeOf(f.fee),
  notes: f.notes.trim() || null,
});
/** What the form was filled over: the form as it opened, and the gig's fields then. */
interface GigBase { form: GigForm; opened: EventRow }
/** `from`: kept in the draft of an edit, so a later visit still knows what was changed in it. */
type GigDraft = GigForm & { from?: GigBase };
/** The form's fields that are one thing (eventRowChange.ts), with the gig's. */
const PARTS: ReadonlyArray<{ fields: ReadonlyArray<keyof GigForm>; columns: readonly string[] }> = [
  { fields: ['title'], columns: ['title'] },
  { fields: ['eventDate', 'startTime', 'endTime'], columns: ['event_date', 'start_time', 'end_time'] },
  { fields: ['venueName'], columns: ['venue_name', 'venue_address', 'venue_city'] },
  { fields: ['fee'], columns: ['fee'] },
  { fields: ['notes'], columns: ['notes'] },
];

/**
 * A draft reopened on a gig saved elsewhere since (review of E1, M2): what was typed in it is back, over
 * the gig as it was then (the same field changed there too is asked), and the rest is the gig as it is now.
 */
function resumeDraft(draft: GigDraft, now: GigBase): { form: GigForm; base: GigBase } {
  const { from, ...typed } = draft;
  if (!from) return { form: typed, base: now };
  const form = { ...now.form };
  const base = { form: { ...now.form }, opened: { ...now.opened } };
  for (const { fields, columns } of PARTS) {
    if (fields.every((f) => typed[f] === from.form[f])) continue;
    for (const f of fields) {
      form[f] = typed[f];
      base.form[f] = from.form[f];
    }
    for (const c of columns) if (c in from.opened) base.opened[c] = from.opened[c];
  }
  return { form, base };
}
const feeOf = (typed: string): number => parseFloat(typed.replace(/[^0-9.]/g, '')) || 0;

interface PersonalGigModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Something else was opened: the edit closes, and its gig does not open again in front of it. */
  onDismiss?: () => void;
  userId: string;
  initialData?: {
    id: string;
    title: string;
    eventDate: string;
    startTime?: string;
    endTime?: string;
    venueName?: string;
    fee?: number;
    notes?: string;
    /** The gig's fields as it was opened: only what changed over them is saved. */
    opened?: EventRow;
  } | null;
  /** The person's own dates, gigs as a sub too: the form says what the day holds already. It never stops the save. */
  existingEvents?: Parameters<typeof toDatePickerEvents>[0];
  onSaved?: (event: Event) => void;
  /** Opens band creation on top of this form (the form stays open). Left out for who has a band: no such line. */
  onCreateBand?: () => void;
}

export const PersonalGigModal: React.FC<PersonalGigModalProps> = ({
  isOpen,
  onClose,
  onDismiss,
  userId,
  initialData,
  existingEvents,
  onSaved,
  onCreateBand,
}) => {
  const t = useT();
  const laptop = useLaptopPose();
  // A message ("Practice stopped · Resume") shows above its buttons.
  const barRef = useToastClear();
  const isEditing = Boolean(initialData?.id);
  const pickerEvents = useMemo(() => toDatePickerEvents(existingEvents, initialData?.id), [existingEvents, initialData?.id]);

  const [title, setTitle] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [startTime, setStartTime] = useState('20:00');
  const [endTime, setEndTime] = useState('23:00');
  const [venueName, setVenueName] = useState('');
  const [fee, setFee] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Dec 20 feedback 22: like band gigs, a half-filled personal gig keeps a
  // draft (on this device): leaving asks "Save as a draft?", and the form
  // reopens with what was typed.
  const draftKey = formDraftKey('personal-gig', userId, initialData?.id || 'new');
  const baseline = useMemo(() => formFrom(initialData), [initialData, isOpen]);
  const now = (): GigBase => ({ form: baseline, opened: initialData?.opened ?? rowOf(baseline) });
  const [base, setBase] = useState<GigBase>(now);
  const apply = (f: GigForm) => {
    setTitle(f.title);
    setEventDate(f.eventDate);
    setStartTime(f.startTime);
    setEndTime(f.endTime);
    setVenueName(f.venueName);
    setFee(f.fee);
    setNotes(f.notes);
  };

  // Sync initialData when modal opens or initialData changes
  useEffect(() => {
    const kept = readFormDraft<GigDraft>(draftKey)?.value;
    const start = kept ? resumeDraft(kept, now()) : { form: baseline, base: now() };
    setBase(start.base);
    apply(start.form);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseline]);

  const form: GigForm = { title, eventDate, startTime, endTime, venueName, fee, notes };
  const dirty = isOpen && (Object.keys(form) as Array<keyof GigForm>).some((k) => form[k] !== base.form[k]);
  const typed: GigDraft = isEditing ? { ...form, from: base } : form;
  const draft = useFormDraft(draftKey, typed, dirty, undefined, isOpen);
  const guard = useLeaveGuard({
    dirty,
    // The form's own save is running: ways out wait for it.
    busy: isSubmitting,
    kind: 'draft',
    // Save draft: the draft stays on this device and the form closes; not stored, it stays open.
    onSave: () => keepFormDraft(draftKey, typed),
    onDiscard: () => draft.clear(),
    onLeave: onDismiss ?? onClose,
  });
  const close = () => guard.leave(onClose);
  // Something else was opened while it was saving: it is gone, and its gig does not open again in front of that.
  const shown = useRef(isOpen);
  useEffect(() => {
    shown.current = isOpen;
    return () => {
      shown.current = false;
    };
  }, [isOpen]);
  const closeSaved = () => {
    if (shown.current) onClose();
  };
  // System Back asks too (the app's back chain asks this stack first).
  useLeavesWithList(isOpen, onDismiss ?? onClose, { typed: true });
  useSystemBack(isOpen, () => {
    close();
    return true;
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError(t('Gig title is required.'));
      return;
    }
    if (!eventDate) {
      setError(t('Event date is required.'));
      return;
    }
    if (!startTime || !endTime) {
      setError(t('Start and end times are required.'));
      return;
    }

    setIsSubmitting(true);
    setError(null);

    // One id for every attempt at a new gig: a create that times out on the
    // phone but lands on the server is recognised when the queue replays it,
    // instead of making a second gig (Codex review 12-13 A5).
    const newGigId = isEditing ? undefined : newUuid();
    const cleanFee = feeOf(fee);
    // An edit writes only what changed on the form, over the gig as it opened with it (second audit
    // E1): saved on another device meanwhile, the rest stays, and the same field is asked.
    let edit: RowEdit = {
      updates: isEditing ? changedInForm(rowOf(base.form), rowOf(form), base.opened) : {},
      opened: base.opened,
    };

    // `online`: kept behind an earlier change of this gig, with signal: sent right away.
    const savePersonalGigOffline = async (online = false) => {
      if (!online) reportNetworkStatus(false);
      if (isEditing && initialData?.id) {
        // As it will be: theirs, where that one was picked before the signal went.
        const next = { ...edit.opened, ...edit.updates };
        const words = (v: unknown) => (typeof v === 'string' && v) || undefined;
        const gig = {
          title: words(next.title) ?? title.trim(),
          start: words(next.start_time) ?? startTime,
          end: words(next.end_time) ?? endTime,
          date: words(next.event_date) ?? eventDate,
          venue: words(next.venue_name),
          fee: Number(next.fee) || 0,
          notes: words(next.notes),
        };
        await enqueueMutation('update_event', {
          eventId: initialData.id,
          updates: { ...edit.updates, _isPendingSync: true },
          opened: editToQueue(edit).opened,
          isPersonalGig: true,
          personalGigInput: {
            eventId: initialData.id,
            userId,
            title: gig.title,
            eventDate: gig.date,
            startTime: gig.start,
            endTime: gig.end,
            venueName: gig.venue,
            fee: gig.fee,
            notes: gig.notes,
          },
        }, undefined, { owner: userId });
        if (onSaved) {
          onSaved({
            id: initialData.id,
            band_id: null,
            created_by: userId,
            title: gig.title,
            event_type: 'gig',
            status: 'confirmed',
            event_date: gig.date,
            start_time: gig.start,
            end_time: gig.end,
            venue_name: gig.venue,
            fee: gig.fee,
            notes: gig.notes,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            _isPendingSync: true,
          });
        }
      } else {
        const tempId = newOfflineId('offline_ev_');
        const offlineEv: Event = {
          id: tempId,
          band_id: null,
          created_by: userId,
          title: title.trim(),
          event_type: 'gig',
          status: 'confirmed',
          event_date: eventDate,
          start_time: startTime,
          end_time: endTime,
          venue_name: venueName.trim() || undefined,
          fee: cleanFee,
          notes: notes.trim() || undefined,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          _isPendingSync: true,
          _tempId: tempId,
        };
        await enqueueMutation(
          'create_event',
          {
            eventData: offlineEv,
            isPersonalGig: true,
            personalGigInput: {
              userId,
              title: title.trim(),
              eventDate,
              startTime,
              endTime,
              venueName: venueName.trim() || undefined,
              fee: cleanFee,
              notes: notes.trim() || undefined,
            },
            memberIds: [{ user_id: userId, role: 'solo', fee: cleanFee, status: 'confirmed' }],
            clientId: newGigId,
          },
          tempId,
          { owner: userId },
        );
        if (onSaved) onSaved(offlineEv);
      }
      draft.clear();
      showAppToast(online ? t('Saved here · Sent as soon as the server answers') : t('Saved offline · Will sync when connected'), 'success');
      if (online) requestSync();
      closeSaved();
    };

    try {
      if (!getIsNetworkOnline()) {
        await savePersonalGigOffline();
        return;
      }
      if (isEditing && initialData?.id && (await eventChangeWaiting(initialData.id, ['row']))) {
        await savePersonalGigOffline(true);
        return;
      }

      const withFastTimeout = <T,>(promise: Promise<T>, ms = 4500): Promise<T> =>
        Promise.race([
          promise,
          new Promise<T>((_, reject) =>
            setTimeout(() => reject(new Error('offline_timeout')), ms)
          ),
        ]);

      if (isEditing && initialData?.id) {
        const out = await saveRowAsking(initialData.id, title.trim(), edit, { timed: withFastTimeout, picked: (next) => { edit = next; } });
        // Went back to the form: nothing is saved, everything typed is there.
        if (!out) return;
        edit = out.edit;
        const updateErr = out.kind === 'error'
          ? out.error
          : 'fee' in edit.updates ? (await withFastTimeout(savePersonalGigFee(initialData.id, userId, edit.updates.fee))).error : null;
        if (updateErr) {
          if (isOfflineError(updateErr)) {
            await savePersonalGigOffline();
            return;
          }
          throw updateErr;
        }
        if (out.kind === 'saved' && onSaved) onSaved({ ...initialData.opened, band_id: null, created_by: userId, ...out.row } as unknown as Event);
      } else {
        const { data, error: createErr } = await withFastTimeout(createPersonalGig({
          id: newGigId,
          userId,
          title: title.trim(),
          eventDate,
          startTime,
          endTime,
          venueName: venueName.trim() || undefined,
          fee: cleanFee,
          notes: notes.trim() || undefined,
        }));

        if (createErr) {
          // It may be on the server: kept under the same id, never sent again as another gig.
          if (isOfflineError(createErr) || isNoAnswer(createErr)) {
            await savePersonalGigOffline();
            return;
          }
          throw createErr;
        }
        if (data && onSaved) onSaved(data);
      }

      // Dec 20 feedback 111: the save says so.
      draft.clear();
      showAppToast(t('Saved'), 'success');
      closeSaved();
    } catch (caught: any) {
      let err = caught;
      if (err?.message !== OFFLINE_SAVE_FAILED && isOfflineError(err)) {
        try {
          await savePersonalGigOffline();
          return;
        } catch (offlineErr) {
          err = offlineErr;
        }
      }
      console.error('Failed to save personal gig:', err);
      // The device would not store it offline (Codex review 12-13 A2): the
      // form stays open with the gig in it, never "saved".
      setError(err?.message === OFFLINE_SAVE_FAILED
        ? t('Failed to save personal gig. Please try again.')
        // Dec 20 feedback 316: in words, never the server's own text.
        : userMessage(err, t('Failed to save personal gig. Please try again.')));
    } finally {
      setIsSubmitting(false);
    }
  };

  const errorInView = useErrorInView();
  if (!isOpen) return null;

  const onlyYou = (
    <div className="max-w-xl mx-auto w-full flex items-start gap-3">
      <EventMark kind="personal" size={24} />
      <p className="flex-1 min-w-0 bw-body-sm text-muted-foreground">
        {t('Only you can see it. It blocks the date for your bands and syncs to your earnings.')}
      </p>
    </div>
  );
  const canSubmit = !!title.trim() && !!eventDate && !!startTime && !!endTime;

  return (
    <>
    <AnimatePresence>
      {/* A page like New gig and New rehearsal: the same bar on top, then the form (12-26: it had a pink block of its own). */}
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="personal-gig-title"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 24 }}
        transition={{ type: 'tween', duration: 0.25 }}
        className="bw-pane-detail fixed inset-0 z-[110] flex flex-col bg-background text-foreground"
      >
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <AboveButtonHome>
          {/* Laptop pose: the header holds the Display, with the gig as it will be saved (as New gig); the form starts on the Deck. */}
          <div ref={errorInView} className="bw-fold-form flex-1 overflow-y-auto scroll-pt-[calc(var(--safe-top)+72px)]">
            {/* Header block */}
            <header className="sticky top-0 z-10 bg-background px-4" style={{ paddingTop: 'var(--wizard-header-pt, var(--safe-top))' }}>
              <div className="max-w-xl mx-auto w-full min-h-14 py-1 flex items-center gap-3">
                <NavBackButton pane label={t('Close')} onClick={close} />
                <BarTitle as="h2" id="personal-gig-title">{isEditing ? t('Edit personal gig') : t('New personal gig')}</BarTitle>
              </div>
              {laptop && (
                // Under the clock: as wide as the form, not stopped at the clock's side like the title.
                <div className="max-w-xl mx-auto pt-1 flex flex-col gap-2" style={{ marginRight: 'calc(1rem - max(1rem, var(--bw-status-clear-x, 0px)))' }}>
                  <div className="-mx-4">
                  <LiveGigPreview
                    compact
                    kindLabel={t('Personal gig')}
                    title={title.trim() || t('Personal gig')}
                    dateLabel={eventDate ? dateName(parseLocalDate(eventDate), { weekday: 'short', month: 'short', day: 'numeric' }) : null}
                    timeLabel={clockRange(startTime, endTime) || null}
                    venue={venueName}
                    fee={Number(fee) > 0 ? money(fee, 'auto') : null}
                    accent="var(--accent-personal)"
                    accentFg="var(--accent-personal-fg)"
                  />
                  </div>
                  {onlyYou}
                </div>
              )}
            </header>
            {!laptop && <div className="px-4 pt-2">{onlyYou}</div>}

            <div className="px-4 pt-6 pb-6 max-w-[608px] mx-auto w-full flex flex-col gap-6">
              {error && <FormError>{error}</FormError>}

              {/* The same cards, rows and order as New gig (12-26: it had a column of bare fields). */}
              <FormCard>
                <FormRow label={t('Date')} cue="pick">
                  <DatePicker
                    value={eventDate}
                    onChange={setEventDate}
                    accentColor="var(--accent-personal)"
                    placeholder={t('Select date…')}
                    showIcon={false}
                    lead
                    className={cn(ROW_FIELD, ROW_LEAD)}
                    events={pickerEvents}
                  />
                  {/* As in New gig: what the day holds already, and the next one with nothing on it. */}
                  <DayConflictHint value={eventDate} events={pickerEvents} onPick={setEventDate} className="pt-1 pb-1" />
                </FormRow>
                <div className="grid grid-cols-2 divide-x divide-border">
                  <FormRow label={t('Starts')} htmlFor="pgm-start" cue="pick">
                    <TimePicker
                      id="pgm-start"
                      value={startTime}
                      onChange={setStartTime}
                      accentColor="var(--accent-personal)"
                      textSize="text-[19px]"
                      showIcon={false}
                      className={ROW_FIELD}
                    />
                  </FormRow>
                  <FormRow label={t('Ends')} htmlFor="pgm-end" cue="pick">
                    <TimePicker
                      id="pgm-end"
                      value={endTime}
                      onChange={setEndTime}
                      accentColor="var(--accent-personal)"
                      align="end"
                      textSize="text-[19px]"
                      showIcon={false}
                      className={ROW_FIELD}
                    />
                  </FormRow>
                </div>
                <FormRow label={t('Place')} cue="type">
                  <VenueAutocomplete
                    value={venueName}
                    onChange={setVenueName}
                    onSelect={(place) => setVenueName(venueFields(place).location)}
                    placeholder={t('Venue or address')}
                    className={ROW_FIELD}
                  />
                </FormRow>
                <FormRow
                  label={t('Name', { context: 'event' })}
                  htmlFor="pgm-title"
                  cue="type"
                  // The one thing it can't be saved without: said while it is missing.
                  side={title.trim() ? undefined : <span className="bw-label-sm text-muted-foreground">{t('Required')}</span>}
                >
                  <RowInput
                    id="pgm-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={t('e.g. Solo acoustic set @ The Blue Room')}
                    required
                  />
                </FormRow>
              </FormCard>

              <section className="flex flex-col gap-3">
                <HomeLabel>{t('Add only if you need it')}</HomeLabel>
                <FormCard>
                  <FormRow label={t('Your fee')} htmlFor="pgm-fee" cue="type">
                    <div className="flex items-center gap-2">
                      <CurrencyIcon className="w-5 h-5 shrink-0" />
                      <RowInput
                        id="pgm-fee"
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        value={fee}
                        onChange={(e) => setFee(e.target.value)}
                        placeholder="0.00"
                        // The pencil's place, free of a computer's little arrows.
                        className="pr-8 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      />
                    </div>
                  </FormRow>
                  <FormRow label={t('Notes')} htmlFor="pgm-notes" cue="type">
                    <textarea
                      id="pgm-notes"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={t('Parking, load-in gate, wardrobe, gear checklist…')}
                      rows={2}
                      className="w-full py-2 pr-8 bg-transparent bw-body-lg text-foreground placeholder:text-muted-foreground outline-none resize-none rounded-[12px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                    />
                  </FormRow>
                </FormCard>
              </section>

              {/* Only with no band yet: who has one was told to create another (B11). */}
              {onCreateBand && <p className="flex items-center gap-2 bw-body-sm text-muted-foreground">
                <Users className="w-4 h-4 shrink-0 text-foreground" />
                <span>
                  {t('Want to invite bandmates?')}{' '}
                  <button type="button" onClick={onCreateBand} className="text-foreground underline underline-offset-2">
                    {t('Create a free band')}
                  </button>
                </span>
              </p>}
              <AboveButtonSlot className="" />
            </div>
          </div>

          {/* Actions */}
          <div ref={barRef} className="shrink-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
            {/* min-w-min: with large text the two go one under the other when a word has no room. */}
            <div className="max-w-xl mx-auto w-full flex flex-wrap-reverse items-center gap-3">
              <AboveButton>
              <PillButton variant="outline" className="flex-[2_2_0%] min-w-min" onClick={close}>
                {t('Cancel')}
              </PillButton>
              </AboveButton>
              <PillButton spoken={isSubmitting ? undefined : isEditing ? t('Save changes') : t('Create personal gig')}
                type="submit"
                className="flex-[3_3_0%] min-w-min px-4 whitespace-normal leading-tight"
                disabled={!canSubmit}
                idle={isEditing && !dirty && !error}
                loading={isSubmitting}
                icon={<Check className="w-[18px] h-[18px]" />}
              >
                {isSubmitting ? t('Saving…') : isEditing ? t('Save') : t('Create')}
              </PillButton>
            </div>
          </div>
          </AboveButtonHome>
        </form>
      </motion.div>
    </AnimatePresence>
    {guard.sheet}
    </>
  );
};
