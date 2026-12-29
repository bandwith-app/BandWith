/**
 * The gig's page for who plays it (review of 2.0, points 1 to 3): what changed,
 * the rehearsals for it, when to leave, how to get in, the band in one list.
 * Only what somebody wrote or this phone knows: a tile with nothing to say isn't there.
 */
import React, { useMemo, useState } from 'react';
import { AlertCircle, ArrowUpRight, ChevronRight } from '@/app/components/icons';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton, Selector } from '@/app/components/bw/Form';
import { HomeLabel, ROW_TITLE } from '@/app/components/home/HomeLabel';
import { KeyValueRow } from '@/app/components/event/parts';
import { Toggle } from '@/app/components/bw/Toggle';
import { TravelStartForm } from '@/app/components/travel/Travel';
import { cn } from '@/app/components/ui/utils';
import { forBandSeenWords } from '@/lib/forBand';
import { clockLabel, clockRange } from '@/lib/clock';
import { addDaysLocal } from '@/lib/assetStatus';
import { parseLocalDate } from '@/lib/dates';
import { durationLabel } from '@/lib/gigDuration';
import type { DayStep, DayTime } from '@/lib/gigDaySteps';
import type { GigChange, SeenPart } from '@/lib/gigSeen';
import { haptic } from '@/lib/haptics';
import { dateName, useT } from '@/lib/i18n';
import { leaveFor, leaveNow, type Leave } from '@/lib/leaveBy';
import { canTellWhenToLeave, leaveClock, noticeAt, leaveNoticeWanted, openExactSetting, setLeaveNotice, useExactAlarms, useLeaveNotice, useLeaveNoticeWanted, useNoticesRefused } from '@/lib/leaveNotice';
import { openNotificationSettings } from '@/lib/services/pushNotifications';
import type { GigRehearsal } from '@/lib/services/rehearsalSubs';
import { setTravelSpare, SPARE_MINUTES, useTravelSpare, useTravelStart, useTravelTo, type Travel, type TravelStart } from '@/lib/travel';
import { formatDistance, KM_PER_MILE, useDistanceUnit } from '@/lib/units';
import { DetailTile } from './DetailTiles';

type T = ReturnType<typeof useT>;
const CARD = 'bg-card text-card-foreground rounded-[16px]';
const clockOf = (d: Date) => clockLabel(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
const shortDay = (d: Date) => dateName(d, { weekday: 'short', month: 'short', day: 'numeric' });

const stepName = (key: DayTime['key'] | SeenPart, t: T): string =>
  key === 'loadIn' ? t('Load-in') : key === 'soundcheck' ? t('Soundcheck') : key === 'show' ? t('Show') : key === 'end' ? t('End') : key === 'doors' ? t('Doors') : '';
/** Said wherever the time to leave is aimed at the doors. */
const forTheDoors = (leave: Leave | null, t: T): string => (leave?.step.key === 'doors' ? t('To be there for the doors') : '');

/* ─── What changed since this phone last showed it ─── */

/** "Load-in 3 PM / Changed from 4 PM", until it is closed. */
export const GigChangedCard: React.FC<{ changes: GigChange[]; onGotIt?: () => void }> = ({ changes, onGotIt }) => {
  const t = useT();
  if (changes.length === 0) return null;
  // 359: what is for the band is said with its name, "Dress code · Suits".
  const forBand = { sets: t('Sets'), dress: t('Dress code'), meal: t('Meal'), arrival: t('Parking and entrance'), there: t('Already there') };
  const isForBand = (key: SeenPart): key is keyof typeof forBand => key in forBand;
  const say = (key: SeenPart, v: string) => (!v ? '' : isForBand(key) ? forBandSeenWords(key, v, t) : key === 'date' ? shortDay(parseLocalDate(v)) : key === 'place' ? v : clockLabel(v) || v);
  return (
    <section aria-label={t('Something changed')} data-testid="gig-changed" className={cn(CARD, 'pl-3.5 pr-2.5 py-2 flex items-center gap-2.5')}>
      <AlertCircle className="w-[18px] h-[18px] shrink-0" aria-hidden />
      <ul className="flex-1 min-w-0 flex flex-col gap-2">
        {changes.map((c) => {
          const name = c.key === 'date' ? '' : c.key === 'place' ? (c.now ? '' : t('Venue')) : isForBand(c.key) ? forBand[c.key] : stepName(c.key, t);
          return (
            <li key={c.key} className="flex flex-col gap-0.5">
              <span className="bw-body-md font-semibold [overflow-wrap:anywhere]">{[name, say(c.key, c.now) || t('Not set')].filter(Boolean).join(isForBand(c.key) ? ' · ' : ' ')}</span>
              <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{c.before ? t('Changed from {what}', { what: say(c.key, c.before) }) : t('Not set before')}</span>
            </li>
          );
        })}
      </ul>
      {onGotIt && (
        <PillButton size="sm" variant="outline" fullWidth={false} className="min-h-11 shrink-0" onClick={onGotIt}>
          {t('Close')}
        </PillButton>
      )}
    </section>
  );
};

/* ─── The rehearsals for it ─── */

const dayName = (day: string, today: string, t: T) => (day === today ? t('Today') : day === addDaysLocal(today, 1) ? t('Tomorrow') : shortDay(parseLocalDate(day)));

export const GigRehearsalTile: React.FC<{ rehearsal: GigRehearsal; today: string; onOpen?: () => void }> = ({ rehearsal: r, today, onOpen }) => {
  const t = useT();
  const Box = onOpen ? 'button' : 'div';
  const sub = [clockRange(r.time, r.end), [r.venue, r.city].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
  return (
    <Box
      {...(onOpen ? { type: 'button' as const, onClick: () => { haptic.tap(); onOpen(); } } : {})}
      data-testid="gig-rehearsal"
      className={cn(CARD, 'min-w-0 px-3.5 py-2.5 flex gap-2.5 text-left', onOpen && 'cursor-pointer active:scale-[0.99] motion-reduce:active:scale-100 transition-transform')}
    >
      <span className="w-1.5 self-stretch rounded-full shrink-0" style={{ background: 'var(--accent-rehearsal)' }} aria-hidden />
      <span className="flex-1 min-w-0 flex flex-col gap-1">
        <span className="flex items-start justify-between gap-1">
          <span className="bw-label-xs text-muted-foreground">{t('Rehearsal')}</span>
          {onOpen && <ArrowUpRight className="w-[18px] h-[18px] -mt-0.5 -mb-1 shrink-0" aria-hidden />}
        </span>
        <span className="[font-family:var(--font-display)] font-bold text-[17px] leading-[1.15] tracking-[-0.02em]">{dayName(r.date, today, t)}</span>
        {sub && <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{sub}</span>}
      </span>
    </Box>
  );
};

/* ─── Getting there ─── */

export interface Trip {
  /** '' : the place isn't known enough to ask the way. */
  to: string;
  start: TravelStart | null;
  signedIn: boolean;
  /** undefined: being asked; null: it can't be known now. */
  travel: Travel | null | undefined;
  spare: number;
  steps: DayStep[];
  leave: Leave | null;
  /** To a rehearsal: its start has another name, and no notice is told. */
  rehearsal?: boolean;
  /** Another gig first that day: how far this one is, never when to leave from home. */
  otherFirst?: boolean;
}

export function useTrip(to: string, steps: DayStep[], rehearsal?: boolean, otherFirst?: boolean, doors?: string): Trip {
  const { start, signedIn } = useTravelStart();
  const travel = useTravelTo(to);
  const spare = useTravelSpare();
  const leave = useMemo(() => (otherFirst ? null : leaveFor(steps, travel?.minutes, spare, doors)), [steps, travel, spare, otherFirst, doors]);
  return { to, start, signedIn, travel, spare, steps, leave, rehearsal, otherFirst };
}

const useFar = () => {
  const unit = useDistanceUnit();
  return (travel: Travel) => formatDistance(Math.max(travel.km, unit === 'mi' ? KM_PER_MILE : 1), unit);
};
/** "2 h by car, without traffic": under the time to leave, on the day. */
export const tripHow = (trip: Trip, t: T) =>
  trip.travel?.minutes ? [t('{time} by car, without traffic', { time: durationLabel(trip.travel.minutes, t) }), forTheDoors(trip.leave, t)].filter(Boolean).join(' · ') : '';

/** `wide`: the day of the gig, only while there is no start. */
export const GettingThereTile: React.FC<{ trip: Trip; wide?: boolean; onOpen: () => void }> = ({ trip, wide, onOpen }) => {
  const t = useT();
  const far = useFar();
  if (!trip.to || !trip.signedIn) return null;
  if (wide) {
    return trip.start ? null : (
      <button type="button" data-testid="tile-travel" onClick={() => { haptic.tap(); onOpen(); }} className={cn(CARD, 'p-4 flex items-center gap-3 text-left cursor-pointer active:scale-[0.99] motion-reduce:active:scale-100 transition-transform')}>
        <span className="flex-1 min-w-0 flex flex-col gap-1.5">
          <span className="bw-label-xs text-muted-foreground">{t('Getting there')}</span>
          <span className={ROW_TITLE}>{t('Add where you start from')}</span>
          <span className="bw-body-sm text-muted-foreground">{trip.otherFirst ? t('See how far it is') : t('See when to leave')}</span>
        </span>
        <ArrowUpRight className="w-[18px] h-[18px] shrink-0" aria-hidden />
      </button>
    );
  }
  const { start, travel, leave } = trip;
  const drive = travel?.minutes ? t('{time} by car', { time: durationLabel(travel.minutes, t) }) : '';
  const [value, sub] = !start
    ? [t('Add your start'), trip.otherFirst ? t('See how far it is') : t('See when to leave')]
    : travel === undefined
      ? [null, undefined]
      : travel === null
        ? [t('Not loaded'), undefined]
        : leave
          ? [t('Leave {time}', { time: leaveClock(leave) }), [drive, forTheDoors(leave, t)].filter(Boolean).join(' · ')]
          : [drive || t('About {distance} away', { distance: far(travel) }), undefined];
  return <DetailTile testId="tile-travel" label={t('Getting there')} value={value} sub={sub} onOpen={onOpen} />;
};

/** A rehearsal: one line under its place, only for who wrote where they start from. */
export const LeaveLine: React.FC<{ trip: Trip; onOpen: () => void }> = ({ trip, onOpen }) => {
  const t = useT();
  const { leave, travel } = trip;
  if (!leave || !travel?.minutes) return null;
  return (
    <button
      type="button"
      data-testid="leave-line"
      onClick={() => { haptic.tap(); onOpen(); }}
      className="relative self-start max-w-full min-h-7 py-1 px-2.5 rounded-[14px] border border-current inline-flex items-center text-left bw-label-xs cursor-pointer active:opacity-70 after:absolute after:-inset-x-0 after:-inset-y-2 after:content-['']"
    >
      {leaveNow(leave) ? t('Leave now') : t('Leave by {time}', { time: leaveClock(leave) })} · {durationLabel(travel.minutes, t)}
      <span className="sr-only">{t('By car')}</span>
    </button>
  );
};

/** Told by the phone before it is time to go: off until somebody wants it, then for every gig. */
const LeaveNoticeRow: React.FC<{ leave: Leave | null }> = ({ leave }) => {
  const t = useT();
  const on = useLeaveNotice();
  const [said, setRefused] = useState(false);
  const offSince = useNoticesRefused(on);
  const exact = useExactAlarms();
  const wanted = useLeaveNoticeWanted();
  // Asked for, or on and taken away since: the switch is off and says what is missing.
  const late = exact === false && (on || wanted);
  const checked = on && exact !== false;
  const refused = said || offSince;
  if (!canTellWhenToLeave()) return null;
  const turn = async (next: boolean) => {
    haptic.tap();
    const done = await setLeaveNotice(next);
    // Not done for the alarms alone says itself below.
    setRefused(!done && !leaveNoticeWanted());
  };
  return (
    <section className="flex flex-col gap-3">
      <label className="flex items-center gap-3">
        <span className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span className="bw-body-md font-semibold">{t('Tell me when to leave')}</span>
          <span className="bw-body-sm text-muted-foreground">
            {checked && leave && noticeAt(leave) > new Date() ? t('At {time}, then for the first gig of each day', { time: leaveClock({ ...leave, at: noticeAt(leave) }) }) : t('15 minutes before, for the first gig of each day')}
          </span>
        </span>
        <Toggle checked={checked} onCheckedChange={(next) => void turn(next)} aria-label={t('Tell me when to leave')} />
      </label>
      {late && (
        <div role="alert" className="flex items-center gap-3">
          <span className="flex-1 min-w-0 bw-body-sm">{t('To tell you on time, BandWith needs “Alarms & reminders” allowed in Settings.')}</span>
          <PillButton size="sm" variant="outline" fullWidth={false} className="min-h-11 shrink-0" onClick={openExactSetting}>{t('Settings')}</PillButton>
        </div>
      )}
      {refused && (
        <div role="alert" className="flex items-center gap-3">
          <span className="flex-1 min-w-0 bw-body-sm">{t('Notifications are off on this device')}</span>
          <PillButton size="sm" variant="outline" fullWidth={false} className="min-h-11 shrink-0" onClick={() => void openNotificationSettings().catch(() => {})}>{t('Settings')}</PillButton>
        </div>
      )}
    </section>
  );
};

/** Where you start from, how early you like to be, and the time to leave they give. */
export const GettingThereSheet: React.FC<{ trip: Trip; today: boolean; open: boolean; onClose: () => void }> = ({ trip, today, open, onClose }) => {
  const t = useT();
  const far = useFar();
  const [editing, setEditing] = useState(false);
  const { start, travel, leave, steps, spare } = trip;
  const form = !start || editing;
  const first = leave?.step ?? steps.find((s) => s.key !== 'end');
  const close = () => {
    setEditing(false);
    onClose();
  };
  return (
    <BwSheet portal open={open} onClose={close} title={t('Getting there')} overline={t('Only you see this')} tone="light" zIndex={110} footer={form ? undefined : <PillButton onClick={close}>{t('Done')}</PillButton>}>
      {open && (form ? (
        <TravelStartForm onDone={() => setEditing(false)} />
      ) : (
        <div className="flex flex-col gap-6">
          <section className="flex flex-col gap-2">
            <HomeLabel>{t('Start from')}</HomeLabel>
            <div className="flex items-center gap-3">
              <span className="flex-1 min-w-0 bw-body-md font-semibold [overflow-wrap:anywhere]">{start.label}</span>
              <PillButton size="sm" variant="outline" fullWidth={false} className="min-h-11 shrink-0" onClick={() => setEditing(true)}>{t('Change')}</PillButton>
            </div>
          </section>
          {travel?.minutes && first ? (
            <section className="flex flex-col gap-3">
              <HomeLabel>{t('Time to spare')}</HomeLabel>
              <div className="flex flex-wrap gap-2" role="group" aria-label={t('Time to spare')}>
                {SPARE_MINUTES.map((m) => (
                  <Selector key={m} size="md" selected={spare === m} onClick={() => setTravelSpare(m)}>{m ? t('{count} min', { count: m }) : t('None', { context: 'time' })}</Selector>
                ))}
              </div>
            </section>
          ) : null}
          <section className="flex flex-col gap-3" aria-live="polite">
            {first && <KeyValueRow label={trip.rehearsal ? t('Rehearsal') : stepName(first.key, t)} value={clockLabel(first.time)} />}
            {travel && <KeyValueRow label={t('By car')} value={[travel.minutes ? durationLabel(travel.minutes, t) : '', far(travel)].filter(Boolean).join(' · ')} />}
            {leave && (leaveNow(leave)
              ? <KeyValueRow strong label={t('When to leave')} value={t('Leave now')} />
              : <KeyValueRow strong label={today ? t('Leave by') : t('Leave around')} value={leaveClock(leave)} />)}
            {forTheDoors(leave, t) && <p className="bw-body-md font-semibold">{forTheDoors(leave, t)}</p>}
            <p className="bw-body-sm text-muted-foreground">
              {travel === undefined
                ? t('Loading…')
                : !travel
                  ? t('The route can’t be read now. Look again with signal.')
                  : !travel.minutes
                    ? t('No route by car found: this is only about how far it is.')
                    : trip.otherFirst
                      ? t('This is from your start: you have another gig first that day.')
                      : first
                      ? t('Without traffic: on a busy road leave earlier.')
                      : t('Without traffic. The gig has no times yet.')}
            </p>
          </section>
          {!trip.rehearsal && !!travel?.minutes && <LeaveNoticeRow leave={leave} />}
        </div>
      ))}
    </BwSheet>
  );
};

/* ─── The day: how to get in ─── */

export interface GigContact {
  name: string;
  /** In the admin's words: "Venue manager". */
  does?: string;
  phone: string;
}

export const GettingInCard: React.FC<{ how?: string; contact: GigContact | null }> = ({ how, contact }) => {
  const t = useT();
  if (!how && !contact) return null;
  return (
    <section aria-label={t('Getting in')} data-testid="gig-getting-in" className={cn(CARD, 'pl-4 pr-3 py-3 flex items-center gap-3')}>
      <span className="flex-1 min-w-0 flex flex-col gap-1">
        <span className="bw-label-xs text-muted-foreground">{t('Getting in')}</span>
        {how && <span className="bw-body-md [overflow-wrap:anywhere] whitespace-pre-wrap select-text">{how}</span>}
        {contact && <span className={cn('[overflow-wrap:anywhere]', how ? 'bw-body-sm text-muted-foreground' : 'bw-body-md')}>{[contact.name, contact.does].filter(Boolean).join(' · ')}</span>}
      </span>
      {contact && (
        <a
          href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`}
          aria-label={t('Call {name}', { name: contact.name })}
          className="shrink-0 min-h-11 px-4 rounded-full border-[1.5px] border-current inline-flex items-center bw-button-sm active:opacity-70"
        >
          {t('Call')}
        </a>
      )}
    </section>
  );
};

/* ─── The band, in one list ─── */

export interface BandRow {
  key: string;
  label: string;
  value: string | null;
  onOpen: () => void;
  spot?: Record<string, unknown>;
}

export const GigBandList: React.FC<{ rows: BandRow[]; children?: React.ReactNode }> = ({ rows, children }) => {
  const t = useT();
  return (
    <section className="flex flex-col gap-3" aria-label={t('The band')} data-testid="gig-band-list">
      <HomeLabel>{t('The band')}</HomeLabel>
      <div className={cn(CARD, 'px-4 flex flex-col divide-y divide-border')}>
        {rows.map(({ key, label, value, onOpen, spot }) => (
          <div key={key} {...spot} className="flex">
            <button type="button" data-testid={`row-${key}`} onClick={() => { haptic.tap(); onOpen(); }} className="min-h-14 py-2 w-full flex items-center gap-3 text-left cursor-pointer active:opacity-70">
              <span className="flex-1 min-w-[5.5rem] bw-body-md font-semibold">{label}</span>
              {value !== '' && <span className="min-w-0 text-right bw-label-sm text-muted-foreground [overflow-wrap:anywhere]">{value ?? '…'}</span>}
              <ChevronRight className="w-4 h-4 shrink-0" aria-hidden />
            </button>
          </div>
        ))}
      </div>
      {children}
    </section>
  );
};
