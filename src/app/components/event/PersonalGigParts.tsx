import React, { useState } from 'react';
import { AlertTriangle, Lock, Bell } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { Toggle } from '@/app/components/bw/Toggle';
import { supabase } from '@/lib/supabase';
import { findEventConflicts } from '@/lib/eventConflicts';
import type { EventData } from '@/app/components/dashboard/EventCard';
import { formatDayShort, formatTime12 } from './format';
import { useT } from '@/lib/i18n';
import type { PaidGap } from '@/lib/paidAmount';
import { setRestPaid } from '@/lib/services/gigPayment';
import { userMessage } from '@/lib/userError';

/* Personal gig (Figma 23:993): privacy note, band-event conflict, paid toggle. */

export const PersonalPrivacyCard: React.FC = () => {
  const t = useT();
  return (
    <div className="bg-card rounded-[16px] p-4 flex items-start gap-3">
      <Lock className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
      <p className="bw-body-md">
        {t('Private to you. Your bands only see you as “busy” on this date.')}
      </p>
    </div>
  );
};

/** First band gig / rehearsal on the same date as the personal gig. */
export const findBandConflict = (event: EventData, allEvents?: EventData[]): EventData | null => {
  if (!allEvents?.length) return null;
  const sameDay = findEventConflicts(allEvents, { eventId: event.eventId, date: event.date });
  return (
    sameDay.find((e) => {
      if (!e.band_id || e.id === event.id) return false;
      const s = String(e.status || '').toUpperCase();
      return s === 'CONFIRMED' || s === 'COMPLETED' || s === 'REHEARSAL';
    }) ?? null
  );
};

export const ScheduleConflictCard: React.FC<{
  conflict: EventData;
  onNotify?: (bandId: string, eventId: string) => Promise<void> | void;
}> = ({ conflict, onNotify }) => {
  const t = useT();
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);
  const band = conflict.band_name || t('Your band');
  const rehearsal = String(conflict.status || '').toUpperCase() === 'REHEARSAL';
  const when = [formatDayShort(conflict.date), formatTime12(conflict.time)].filter(Boolean).join(', ');

  const notify = async () => {
    if (!onNotify || !conflict.band_id || !conflict.eventId || state !== 'idle') return;
    setState('sending');
    setError(null);
    try {
      await onNotify(conflict.band_id, conflict.eventId);
      setState('sent');
    } catch (e: any) {
      // Dec 20 feedback 316: in words, never the server's own text.
      setError(userMessage(e, t('Could not notify the admin.')));
      setState('idle');
    }
  };

  return (
    <section className="bg-card rounded-[16px] p-5 flex flex-col gap-3">
      <span className="bw-label-sm inline-flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 text-foreground" aria-hidden />
        {t('SCHEDULE CONFLICT')}
      </span>
      <p className="bw-body-md [overflow-wrap:anywhere]">
        {rehearsal
          ? t('{band} has a Rehearsal on the same evening{when}. Let the admin know.', { band, when: when ? ` (${when})` : '' })
          : t('{band} has a Gig on the same evening{when}. Let the admin know.', { band, when: when ? ` (${when})` : '' })}
      </p>
      {error && (
        <p role="alert" className="bw-body-sm text-destructive">
          {error}
        </p>
      )}
      {onNotify && conflict.band_id && conflict.eventId && (
        <PillButton
          variant="outline"
          size="md"
          onClick={notify}
          loading={state === 'sending'}
          disabled={state === 'sent'}
          icon={<Bell className="w-4 h-4" />}
          className="whitespace-normal"
        >
          {state === 'sent' ? t('ADMIN NOTIFIED') : t('NOTIFY {band} ADMIN', { band: band.toUpperCase() })}
        </PillButton>
      )}
    </section>
  );
};

/** "Paid" row: saves events.payment_status ('paid' | 'pending'). */
export const PaidToggleRow: React.FC<{
  eventId?: string;
  initial?: 'pending' | 'partial' | 'paid';
  /** Paid, then its fee changed (338): what is still to collect, or how much was paid. */
  gap?: PaidGap | null;
  money?: (n: number) => string;
  onHowMuch?: () => void;
  onSaved?: () => void;
}> = ({ eventId, initial, gap, money = String, onHowMuch, onSaved }) => {
  const t = useT();
  const [paid, setPaid] = useState(initial === 'paid' && !gap?.owed);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = async (next: boolean) => {
    if (!eventId || saving) return;
    setPaid(next);
    setSaving(true);
    setError(null);
    // What was still open of a raised fee: only that part came in today.
    const { data, error: upErr } = next && gap?.owed
      ? await setRestPaid(eventId).then(({ error: e }) => ({ data: e ? null : [eventId], error: e as Parameters<typeof userMessage>[0] }))
      : await supabase
          .from('events')
          .update({ payment_status: next ? 'paid' : 'pending' })
          .eq('id', eventId)
          .select('id');
    setSaving(false);
    if (upErr || !data?.length) {
      setPaid(!next);
      setError(userMessage(upErr, t('This gig could not be updated.')));
      return;
    }
    onSaved?.();
  };

  return (
    <div className="flex flex-col gap-2">
      <label className="flex items-center justify-between gap-3 w-full min-w-0">
        <span className="bw-body-md text-muted-foreground">{t('Paid')}</span>
        <Toggle checked={paid} onCheckedChange={change} disabled={!eventId || saving} aria-label={t('Paid')} />
      </label>
      {gap && (
        <p className="bw-body-sm text-muted-foreground">
          {gap.owed
            ? t('{paid} paid, {rest} still to collect', { paid: money(gap.paid), rest: money(gap.owed) })
            : t('{paid} was marked as paid, the price is now {price}.', { paid: money(gap.paid), price: money(gap.price) })}
        </p>
      )}
      {gap?.unsettled && onHowMuch && (
        <PillButton variant="outline" size="md" fullWidth={false} onClick={onHowMuch}>
          {t('Say how much was paid')}
        </PillButton>
      )}
      {error && (
        <p role="alert" className="bw-body-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
};
