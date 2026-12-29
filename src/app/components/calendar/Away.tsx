/**
 * Days I can't make (walk C2, C7): a time away from one day to another, and, whenever a day is marked,
 * the dates on it I had said yes to. Marking a day tells nobody, so each date is asked about on its own.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from '@/app/components/icons';
import { BwSheet, PillButton } from '@/app/components/bw';
import { FormError } from '@/app/components/bw/Form';
import { DatePicker } from '@/app/components/ui/DatePicker';
import { AnswerPair } from '@/app/components/answers/AnswerPair';
import type { SaveToast } from '@/app/hooks/useSaveToast';
import { addDaysLocal } from '@/lib/assetStatus';
import { clockRange } from '@/lib/clock';
import { holdDay } from '@/lib/dateHolds';
import { todayLocal } from '@/lib/dates';
import { markedText, type SaidYes } from '@/lib/dropOut';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { shortNight } from '@/lib/oneNight';
import { useGivenAnswers } from '@/lib/rowAnswer';
import { AWAY_MAX_DAYS, daysBetween, listBusyDays, setMyBusyDays, stretches, useMyBusyDays } from '@/lib/services/busyDays';

const span = (from: string, to: string) => (from === to ? holdDay(from) : `${holdDay(from)} – ${holdDay(to)}`);

/** "Drop out too?": each date with its own answer, its Undo and its note, as on Home. */
export const DropOutSheet: React.FC<{
  days: readonly string[];
  rows: readonly SaidYes[];
  onNo: (row: SaidYes) => void;
  onUndo: (id: string) => void;
  onNote: (row: SaidYes) => void;
  /** Closed, with the dates dropped out of. */
  onClose: (dropped: ReadonlySet<string>) => void;
}> = ({ days, rows, onNo, onUndo, onNote, onClose }) => {
  const t = useT();
  const given = useGivenAnswers();
  // A sent answer leaves the list of those given after a while: here it stays said.
  const sent = useRef(new Set<string>());
  for (const r of rows) if (given[r.id]?.answer === 'no' && given[r.id].state === 'sent') sent.current.add(r.id);
  const close = () => onClose(new Set(rows.filter((r) => sent.current.has(r.id) || given[r.id]?.answer === 'no').map((r) => r.id)));
  const sorted = [...days].sort();
  return (
    <BwSheet
      open={rows.length > 0}
      onClose={close}
      overline={sorted.length ? span(sorted[0], sorted[sorted.length - 1]) : undefined}
      title={t('Drop out too?')}
      footer={<PillButton onClick={close}>{t('Done')}</PillButton>}
    >
      <div className="flex flex-col gap-4" data-testid="drop-out">
        <p className="bw-body-md">
          {rows.length === 1
            ? t('You said yes to this date. Being busy doesn’t take you off it: drop out if you can’t make it.')
            : t('You said yes to these dates. Being busy doesn’t take you off them: drop out of the ones you can’t make.')}
        </p>
        <ul className="flex flex-col gap-3">
          {rows.map((r) => (
            <li key={r.id} data-drop-out={r.id} className="rounded-[16px] bg-sheet-foreground/[0.08] p-4 flex flex-col gap-3 min-w-0">
              <div className="flex flex-col gap-1 min-w-0">
                <span className="bw-label-md [overflow-wrap:anywhere]">{r.title}</span>
                <span className="bw-body-sm [overflow-wrap:anywhere]">{[r.bandName, holdDay(r.date), clockRange(r.time, r.endTime)].filter(Boolean).join(' · ')}</span>
                {r.night && <span className="bw-body-sm">{t('Only this date: you’re in for the others.')}</span>}
                {r.repeats && <span className="bw-body-sm">{t('It repeats: dropping out is for all its dates.')}</span>}
              </div>
              {given[r.id] && given[r.id].state !== 'sent' ? (
                <AnswerPair ask={r.kind === 'possible' ? 'possible' : 'booked'} subject={r.title} given={given[r.id]} onAnswer={() => {}} onUndo={() => onUndo(r.id)} onNote={() => onNote(r)} />
              ) : sent.current.has(r.id) ? (
                <div className="flex items-center justify-between gap-3">
                  <p role="status" className="flex items-center gap-2 bw-label-sm min-w-0"><X className="w-4 h-4 shrink-0" aria-hidden /><span className="min-w-0">{r.night ? t("You can't make {date}", { date: shortNight(r.date) }) : t("You said you can't")}</span></p>
                  <PillButton size="md" variant="outline" fullWidth={false} onClick={() => onNote(r)}>{t('Add a note')}</PillButton>
                </div>
              ) : (
                <PillButton size="md" variant="outline" aria-label={r.night ? `${t('Skip the rehearsal on {date}', { date: shortNight(r.date) })}: ${r.title}` : `${t('Drop out')}: ${r.title}`} onClick={() => { haptic.selection(); onNo(r); }}>{r.night ? t('Skip the rehearsal on {date}', { date: shortNight(r.date) }) : t('Drop out')}</PillButton>
              )}
            </li>
          ))}
        </ul>
      </div>
    </BwSheet>
  );
};

/** "Away": from a day to another, the days marked before, and the way back. */
export const AwaySheet: React.FC<{
  open: boolean;
  userId?: string;
  /** The day it was opened from. */
  from?: string | null;
  onClose: () => void;
  /** Marked: the days that were not already. */
  onAway: (days: string[], added: string[]) => void;
}> = ({ open, userId, from: opened, onClose, onAway }) => {
  const t = useT();
  const today = todayLocal();
  const last = addDaysLocal(today, AWAY_MAX_DAYS);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const { days: marked } = useMyBusyDays(open ? userId : undefined, today, last);
  useEffect(() => {
    if (!open) return;
    setFrom(opened ?? '');
    setTo('');
    setFailed(false);
  }, [open, opened]);

  const wrong = (from && from < today) || (to && to > last) || (from && to && to < from);
  const days = from && to && !wrong ? daysBetween(from, to) : [];
  const save = async () => {
    if (!userId || !days.length || saving) return;
    setSaving(true);
    setFailed(false);
    try {
      const had = new Set((await listBusyDays(from, to, [userId])).map((d) => d.day));
      const added = days.filter((d) => !had.has(d));
      const { error } = await setMyBusyDays(userId, added, true);
      if (error) throw error;
      onAway(days, added);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };
  const free = async (s: { from: string; to: string }) => {
    if (!userId) return;
    setFailed(false);
    const { error } = await setMyBusyDays(userId, daysBetween(s.from, s.to), false);
    if (error) setFailed(true);
  };

  const list = stretches(marked);
  return (
    <BwSheet
      open={open}
      onClose={onClose}
      title={t('Away')}
      footer={<PillButton disabled={!days.length} loading={saving} onClick={() => void save()}>{t('Mark as away')}</PillButton>}
    >
      <div className="flex flex-col gap-5" data-testid="away">
        <p className="bw-body-md">{t('Your bands see you as busy on these days when they look for a date. No one gets a notification.')}</p>
        <div className="flex flex-col gap-2 min-w-0">
          <label htmlFor="away-from" className="bw-label-md">{t('First day')}</label>
          <DatePicker id="away-from" value={from} onChange={(d) => { setFrom(d); if (to && to < d) setTo(''); }} placeholder={t('Pick the first day')} showShortcuts={false} />
        </div>
        <div className="flex flex-col gap-2 min-w-0">
          <label htmlFor="away-to" className="bw-label-md">{t('Last day')}</label>
          <DatePicker id="away-to" min={from || today} value={to} onChange={setTo} placeholder={t('Pick the last day')} showShortcuts={false} />
        </div>
        {wrong && <FormError>{from && to && to < from ? t('The last day is before the first.') : t('Pick days from today to a year from now.')}</FormError>}
        {failed && <FormError>{t("Couldn't save. Try again.")}</FormError>}
        {list.length > 0 && (
          <section aria-label={t('Days you marked')} className="flex flex-col gap-1">
            <h3 className="bw-label-md">{t('Days you marked')}</h3>
            <ul className="flex flex-col">
              {list.map((s) => (
                <li key={s.from} className="flex items-center justify-between gap-3 py-1">
                  <span className="bw-body-md min-w-0">{span(s.from, s.to)}</span>
                  <PillButton size="md" variant="outline" fullWidth={false} aria-label={`${t('Remove')}: ${span(s.from, s.to)}`} onClick={() => void free(s)}>{t('Remove')}</PillButton>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </BwSheet>
  );
};

/** What the calendar or the create menu asked for. */
export type AwayAsk = { away: string | null } | { marked: string[] };

/** The two sheets and what is said after them, for the whole app. */
export const AwayHost: React.FC<{
  ask: AwayAsk | null;
  setAsk: (ask: AwayAsk | null) => void;
  userId?: string;
  /** My dates on these days, as they are now. */
  yesOn: (days: readonly string[]) => SaidYes[];
  onNo: (row: SaidYes) => void;
  onUndo: (id: string) => void;
  onNote: (row: SaidYes) => void;
  isTold: (row: SaidYes) => boolean;
  say: (toast: SaveToast) => void;
}> = ({ ask, setAsk, userId, yesOn, onNo, onUndo, onNote, isTold, say }) => {
  const t = useT();
  const [asked, setAsked] = useState<{ days: string[]; rows: SaidYes[] } | null>(null);
  const done = (days: string[], added: string[], rows: SaidYes[], dropped: ReadonlySet<string>) =>
    say({
      message: markedText(days, rows, dropped, isTold),
      type: 'info',
      // Dropped out of something: what goes back is said on that date, not here.
      ...(added.length && userId && !dropped.size
        ? { action: { label: t('Undo'), onClick: () => void setMyBusyDays(userId, added, false).then(({ error }) => error && say({ message: t("Couldn't save. Try again."), type: 'error' })) } }
        : { duration: 8000 }),
    });
  const added = useRef<string[]>([]);
  const mark = (days: string[], news: string[]) => {
    added.current = news;
    // The rows as they were at the tap: one answered stays, with its Undo.
    const rows = yesOn(days);
    if (rows.length) setAsked({ days, rows });
    else done(days, news, [], new Set());
  };
  const marked = ask && 'marked' in ask ? ask.marked : null;
  useEffect(() => {
    if (!marked) return;
    setAsk(null);
    mark(marked, marked);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per ask
  }, [marked]);
  const rows = useMemo(() => asked?.rows ?? [], [asked]);
  return (
    <>
      <AwaySheet open={!!ask && 'away' in ask} userId={userId} from={ask && 'away' in ask ? ask.away : null} onClose={() => setAsk(null)} onAway={(days, news) => { setAsk(null); mark(days, news); }} />
      <DropOutSheet
        days={asked?.days ?? []}
        rows={rows}
        onNo={onNo}
        onUndo={onUndo}
        onNote={onNote}
        onClose={(dropped) => {
          const now = asked;
          setAsked(null);
          if (now) done(now.days, added.current, now.rows, dropped);
        }}
      />
    </>
  );
};
