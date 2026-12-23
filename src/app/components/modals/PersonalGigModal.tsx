import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Calendar, Clock, MapPin, CurrencyIcon, Users, Check } from '@/app/components/icons';
import { HeaderAction, IconButton } from '@/app/components/bw/Screen';
import { RailCover } from '@/lib/railActions';
import { PillButton, PillField, FormError } from '@/app/components/bw/Form';
import { DatePicker } from '@/app/components/ui/DatePicker';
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
import { todayLocal } from '../../../lib/dates';
import { newOfflineId, newUuid } from '@/lib/uuid';
import { useT } from '@/lib/i18n';
import { useToastClear } from '@/app/hooks/useToastClear';
import { userMessage } from '@/lib/userError';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { formDraftKey, readFormDraft, useFormDraft, keepFormDraft } from '@/lib/formDraft';
import { useSystemBack } from '@/lib/backStack';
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
  onSaved?: (event: Event) => void;
  /** Opens band creation on top of this form (the form stays open). */
  onCreateBand?: () => void;
}

export const PersonalGigModal: React.FC<PersonalGigModalProps> = ({
  isOpen,
  onClose,
  userId,
  initialData,
  onSaved,
  onCreateBand,
}) => {
  const t = useT();
  // A message ("Practice stopped · Resume") shows above its buttons.
  const barRef = useToastClear();
  const isEditing = Boolean(initialData?.id);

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
  const draft = useFormDraft(draftKey, typed, dirty);
  const guard = useLeaveGuard({
    dirty,
    // The form's own save is running: ways out wait for it.
    busy: isSubmitting,
    kind: 'draft',
    // Save draft: the draft stays on this device and the form closes; not stored, it stays open.
    onSave: () => keepFormDraft(draftKey, typed),
    onDiscard: () => draft.clear(),
    onLeave: onClose,
  });
  const close = () => guard.leave(onClose);
  // System Back asks too (the app's back chain asks this stack first).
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
      onClose();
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
      onClose();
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

  if (!isOpen) return null;

  const canSubmit = !!title.trim() && !!eventDate && !!startTime && !!endTime;

  return (
    <>
    <AnimatePresence>
      {/* Figma: Modal / Log personal gig — full screen, pink header block */}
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
          {/* Laptop pose: the header holds the Display, the form starts on the Deck. */}
          <div className="bw-fold-form flex-1 overflow-y-auto">
            {/* Header block */}
            <header
              className="bg-accent-personal text-accent-personal-foreground px-4 pb-6 flex flex-col gap-3"
              style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}
            >
              <div className="max-w-xl mx-auto w-full flex flex-col gap-3">
                <div className="flex items-end gap-3">
                  <div className="flex-1 min-w-0 flex flex-col gap-1">
                    <p className="bw-label-sm opacity-80">{t('Personal gig')}</p>
                    <h2 id="personal-gig-title" className="bw-display-lg [overflow-wrap:anywhere]">
                      {isEditing ? t('Edit personal gig') : t('Add personal gig')}
                    </h2>
                  </div>
                  <RailCover pane />
                  <HeaderAction pane label={t('Close')} variant="event" icon={<X />} onClick={close} className="self-start" />
                </div>
                <p className="bw-body-md">
                  {t('Only you can see it. It blocks the date for your bands and syncs to your earnings.')}
                </p>
              </div>
            </header>

            <div className="px-4 pt-6 pb-6 max-w-xl mx-auto w-full flex flex-col gap-5">
              {error && <FormError>{error}</FormError>}

              <PillField
                label={t('Gig title *')}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t('e.g. Solo acoustic set @ The Blue Room')}
                required
                autoFocus
              />

              <FieldShell label={t('Date *')} icon={<Calendar className="w-5 h-5" />}>
                <DatePicker
                  value={eventDate}
                  onChange={setEventDate}
                  accentColor="var(--accent-personal)"
                  placeholder={t('Select date…')}
                  showIcon={false}
                  className={PICKER_CLASS}
                />
              </FieldShell>

              <div className="grid grid-cols-2 gap-3">
                <FieldShell label={t('Start *')} icon={<Clock className="w-5 h-5" />}>
                  <TimePicker
                    value={startTime}
                    onChange={setStartTime}
                    accentColor="var(--accent-personal)"
                    align="start"
                    textSize="bw-body-lg"
                    showIcon={false}
                    className={PICKER_CLASS}
                  />
                </FieldShell>
                <FieldShell label={t('End *')} icon={<Clock className="w-5 h-5" />}>
                  <TimePicker
                    value={endTime}
                    onChange={setEndTime}
                    accentColor="var(--accent-personal)"
                    align="end"
                    textSize="bw-body-lg"
                    showIcon={false}
                    className={PICKER_CLASS}
                  />
                </FieldShell>
              </div>

              <FieldShell label={t('Venue / location (optional)')} icon={<MapPin className="w-5 h-5" />}>
                <VenueAutocomplete
                  value={venueName}
                  onChange={setVenueName}
                  onSelect={(place) => setVenueName(venueFields(place).location)}
                  placeholder={t('Search venue…')}
                  className="h-[50px] border-0 pb-0 bw-body-lg normal-case font-medium text-foreground placeholder:text-muted-foreground/60"
                />
              </FieldShell>

              <PillField
                label={t('My personal fee (optional)')}
                icon={<CurrencyIcon className="w-5 h-5" />}
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={fee}
                onChange={(e) => setFee(e.target.value)}
                placeholder="0.00"
                hint={t('Syncs to your personal earnings tracker')}
              />

              <label className="flex flex-col gap-2 p-4 rounded-[24px] bg-field border border-border focus-within:border-foreground transition-colors">
                <span className="bw-label-xs text-muted-foreground">{t('Personal notes (optional)')}</span>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t('Parking, load-in gate, wardrobe, gear checklist…')}
                  rows={2}
                  className="w-full bg-transparent bw-body-lg text-foreground placeholder:text-muted-foreground/60 outline-none resize-none"
                />
              </label>

              <p className="flex items-center gap-2 bw-body-sm text-muted-foreground">
                <Users className="w-4 h-4 shrink-0 text-foreground" />
                <span>
                  {t('Want to invite bandmates?')}{' '}
                  <button type="button" onClick={() => onCreateBand?.()} className="text-foreground underline underline-offset-2">
                    {t('Create a free band')}
                  </button>
                </span>
              </p>
            </div>
          </div>

          {/* Actions */}
          <div ref={barRef} className="shrink-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
            <div className="max-w-xl mx-auto w-full flex items-center gap-3">
              <PillButton variant="outline" className="flex-[0_0_36%]" onClick={close}>
                {t('Cancel')}
              </PillButton>
              <PillButton
                type="submit"
                className="flex-1"
                disabled={!canSubmit}
                loading={isSubmitting}
                icon={<Check className="w-[18px] h-[18px]" />}
              >
                {isSubmitting ? t('Saving…') : isEditing ? t('Save changes') : t('Create personal gig')}
              </PillButton>
            </div>
          </div>
        </form>
      </motion.div>
    </AnimatePresence>
    {guard.sheet}
    </>
  );
};

/** Picker trigger inside a FieldShell pill: drop the pickers' underline look. */
const PICKER_CLASS = 'h-[50px] border-0 pb-0 font-medium bw-body-lg text-foreground [&_span]:font-medium';

/** Figma Input chrome (label above a 52pt pill with a leading icon) for non-<input> controls. */
const FieldShell: React.FC<{ label: string; icon: React.ReactNode; children: React.ReactNode }> = ({ label, icon, children }) => (
  <div className="flex flex-col gap-2 min-w-0">
    <span className="bw-label-sm text-muted-foreground">{label}</span>
    <div className="flex items-center gap-3 h-[52px] pl-4 pr-3 rounded-full bg-field border border-border text-foreground focus-within:border-2 focus-within:border-foreground transition-[border-color]">
      <span className="shrink-0 flex">{icon}</span>
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  </div>
);
