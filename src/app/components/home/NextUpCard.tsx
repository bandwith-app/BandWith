import React, { useRef } from 'react';
import { ArrowUpRight, ChevronRight, MapPin, Play } from '@/app/components/icons';
import { DotText } from '@/app/components/bw/DotText';
import { FitText, FIT } from '@/app/components/bw/FitText';
import { longestWord } from '@/lib/textScale';
import { cn } from '@/app/components/ui/utils';
import { useT, dateName } from '@/lib/i18n';
import { parseLocalDate } from '@/lib/dates';
import { money } from '@/lib/currency';
import { openMaps } from '@/app/components/ui/MapsLink';
import { coverOf, type CoveredBy } from '@/lib/covers';
import { useGigReadiness } from '@/app/hooks/useGigReadiness';
import { leftOutCount, lineupPlaces, placesIn } from '@/lib/readiness';
import { lineupNo, readinessItemLabel } from '@/app/components/event/ReadinessSection';
import { personInitials } from '@/lib/personName';
import { clockLabel } from './homeFormat';
import { MetaLine } from '@/app/components/ui/MetaLine';
import { ROW_TITLE } from './HomeLabel';
import { eventKindOf, type EventKind } from '@/app/components/bw/EventMark';
import { BandDot } from '@/app/components/bw/BandDot';
import { Facts } from '@/app/components/strong/Facts';
import { useCardOpen } from '@/app/hooks/useCardOpen';
import type { BandMark } from '@/lib/bandColor';
import { leaveCard } from '@/app/components/strong/CardGrow';
import { BigDate } from '@/app/components/strong/BigDate';
import { NextStep } from '@/app/components/strong/NextStep';
import { daySteps } from '@/lib/gigDaySteps';
import { gigNow } from '@/lib/gigTiming';

/**
 * Part U · Home A rev 2: the "Next up" card. The whole card is the event's
 * colour, as the calendar's event card (owner, 30 Nov: a rehearsal is blue
 * here too, not lime): a gig is lime with black text, a rehearsal blue with
 * white, a quote beige, a personal gig pink. The filled action is the
 * card's ink ("Open", or "Live" on the day), "Directions" a ghost; the date
 * as dot numerals. Admins see the line-up and how ready the show is; members
 * their own fee. Load-in and soundcheck are each called by name. A tap anywhere on the card opens the event.
 */

/** The event kinds Next up can show (never past: it is today or later). */
export type NextUpKind = Exclude<EventKind, 'past'>;

/** Card colour (--nu-bg) and its ink (--nu-fg), from the event type tokens. */
const INK_SOFT = 'bg-[color:color-mix(in_srgb,var(--nu-fg)_10%,transparent)]';

export interface NextUpEvent {
  eventId: string;
  date?: string;
  title?: string | null;
  status?: string | null;
  event_type?: string | null;
  band_id?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  load_in_time?: string | null;
  soundcheck_time?: string | null;
  venue_name?: string | null;
  venue_city?: string | null;
  venue_address?: string | null;
  setlist_id?: string | null;
  deposit_amount?: number | string | null;
  deposit_paid?: boolean | null;
  not_needed?: string[] | null;
  /** The date of its series this night was moved from. */
  movedFrom?: string | null;
}

const Tag: React.FC<{ children: React.ReactNode; solid?: boolean }> = ({ children, solid }) => (
  <span
    className={cn(
      // As tall as its words, as the band's chip beside it: "Deine Gage $300" with the phone's larger text.
      'inline-flex items-center min-h-7 max-w-full px-3 py-1 rounded-[14px] bw-label-sm',
      solid ? 'bg-[var(--nu-fg)] text-[var(--nu-bg)]' : INK_SOFT,
    )}
  >
    {children}
  </span>
);

export const NextUpCard: React.FC<{
  event: NextUpEvent;
  /** The event's type colour; read from the event when not given. */
  kind?: NextUpKind;
  isAdmin: boolean;
  isToday: boolean;
  lineup?: { name: string; userId?: string; status?: string; coveredBy?: CoveredBy | null }[];
  /** Member: their own fee for this event. */
  myFee?: number;
  /** The gig's own; none: the band's. */
  feeCurrency?: string | null;
  onOpen: () => void;
  onLive?: () => void;
  /** Opens the gig on its list of what is ready. */
  onOpenReadiness?: () => void;
  /** Began the day before and still on (a show past midnight, case 85): its end time, said instead of "Today". */
  until?: string;
  /** Past its written end and still within reach (gigTiming.runsLate): its day is yesterday's (the large date says so), Live stays. */
  late?: boolean;
  /** People in several bands: whose event it is (a tag with the band's dot). */
  band?: BandMark;
  /**
   * Home's right side on two panes: how far off it is, the day's times in
   * order and the full place. The lineup, the readiness and the own fee have
   * their own sections there.
   */
  day?: { when: string };
}> = ({ event, kind: kindProp, isAdmin, isToday, lineup, myFee, feeCurrency, onOpen, onLive, onOpenReadiness, band, until, late, day }) => {
  const t = useT();
  const read = eventKindOf({ event_type: event.event_type ?? undefined, status: event.status ?? undefined });
  const kind: NextUpKind = kindProp ?? (read === 'past' ? 'gig' : read);
  const isRehearsal = kind === 'rehearsal';
  const readiness = useGigReadiness(isAdmin && !isRehearsal && !day ? event : null, lineup, isAdmin);
  const d = event.date ? parseLocalDate(event.date) : null;
  const valid = !!d && !isNaN(d.getTime());
  const when = [
    valid ? dateName(d!, { weekday: 'short', month: 'short', day: 'numeric' }) : '',
    [clockLabel(event.start_time), clockLabel(event.end_time)].filter(Boolean).join('–'),
  ]
    .filter(Boolean)
    .join(' · ');
  const place = event.venue_city || event.venue_name || '';
  // Never "6:30" on one line and "PM" on the next.
  const loadIn = clockLabel(event.load_in_time).replace(' ', '\u00a0');
  const soundcheck = clockLabel(event.soundcheck_time).replace(' ', '\u00a0');
  const where = day
    ? [event.venue_name, event.venue_address, event.venue_city && !(event.venue_address || '').includes(event.venue_city) ? event.venue_city : ''].filter(Boolean).join(', ')
    : isToday && !until && !late
      ? [event.venue_name, event.venue_city].filter(Boolean).join(' · ')
    : [place, loadIn ? t('Load-in {time}', { time: loadIn }) : '', soundcheck ? t('Soundcheck {time}', { time: soundcheck }) : ''].filter(Boolean).join(' · ');
  const mapQuery = [event.venue_address, event.venue_name, event.venue_city].filter(Boolean).join(', ');
  // A sub's face is in the place of who can't.
  const going = (lineup ?? []).flatMap((m) => { const sub = coverOf(m); return sub ? [{ ...m, name: sub.name }] : m.status !== 'declined' ? [m] : []; });
  // The same count as the readiness line: a place left empty by a "no" is in it.
  const places = readiness?.items.find((i) => i.key === 'lineup')?.count ?? lineupPlaces(lineup ?? []);
  const statusLabel = (event.status || '').toLowerCase() === 'confirmed' ? t('Confirmed') : null;
  const liveFirst = isToday && !!onLive;

  const filled = 'bg-[var(--nu-fg)] text-[var(--nu-bg)]';
  const ghost = 'border-[1.5px] border-[color:color-mix(in_srgb,var(--nu-fg)_40%,transparent)]';
  const btn =
    'min-h-12 px-5 rounded-full inline-flex items-center justify-center gap-2 bw-label-sm whitespace-nowrap transition-transform active:scale-[var(--press-scale,0.97)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nu-fg)]';
  // Three on a small phone, or with the phone's text enlarged.
  const tight = '@max-[270px]:px-4 [.bw-large-text_&]:px-4';
  const typeLabel = kind === 'rehearsal' ? t('Rehearsal') : kind === 'personal' ? t('Personal') : kind === 'quote' ? t('Possible gig') : t('Gig');
  // A tap anywhere on the card opens the event (Live and Directions keep theirs).
  const article = useRef<HTMLElement | null>(null);
  const open = () => {
    leaveCard(event.eventId ?? (event as { id?: string }).id, article.current);
    onOpen();
  };
  const card = useCardOpen(open);
  const ownTimes = { date: event.date, start: event.start_time, end: event.end_time, band: event.band_id };
  // One large thing on the card: its day, or on the day what comes next. The same on Home's right side.
  const strong = valid;
  const steps = strong && isToday && !until && !late ? daySteps(event.date, { loadIn: event.load_in_time, soundcheck: event.soundcheck_time, show: event.start_time, end: event.end_time }) : [];

  // What comes next has every time of the day already.
  const times = day && steps.length === 0 ? dayTimes(event, isRehearsal, t) : [];
  const shareLine = steps.length > 0 && going.length > 0;
  const readyFacts = readiness && isAdmin && !isRehearsal ? [
    t('{done} of {total} things ready', { done: readiness.done, total: readiness.total }),
    readiness.next && readiness.done < readiness.total
      // The count is beside the faces already: here only who can't.
      ? readiness.next.key === 'lineup' && going.length > 0 ? lineupNo(readiness.next, t) : readinessItemLabel(readiness.next, t)
      : readiness.skipped.length > 0 ? leftOutCount(readiness.skipped.length, t) : '',
  ].filter(Boolean) : [];
  return (
    <article
      ref={article}
      {...card}
      className={cn('@container rounded-[32px] p-5 sm:p-6 flex flex-col', day ? 'gap-4' : 'gap-3')}
      style={{
        ['--nu-bg' as string]: `var(--accent-${kind})`,
        ['--nu-fg' as string]: `var(--accent-${kind}-fg)`,
        backgroundColor: `var(--accent-${kind})`,
        color: `var(--accent-${kind}-fg)`,
      }}
      aria-label={t('Next up: {title}', { title: event.title || t('Untitled Event') })}
      data-testid="next-up"
      data-kind={kind}
      data-date={event.date || undefined}
    >
      <div className="flex items-start gap-3">
        <div className={cn('flex-1 min-w-0 flex flex-col', strong ? 'gap-3.5' : 'gap-3')} data-day-head={day ? '' : undefined}>
          {strong ? (
            // Facts, not buttons: words on one line.
            <Facts className="bw-label-sm">
              <span>{typeLabel}</span>
              {until ? <span>{t('Until {time}', { time: until })}</span> : late ? null : isToday ? <span>{t('Today')}</span> : statusLabel && <span>{statusLabel}</span>}
              {band && (
                <span data-band-chip className="inline-flex items-center gap-1.5 min-w-0 max-w-full">
                  <BandDot color={band.color} />
                  <span className="min-w-0 [overflow-wrap:break-word]">{band.name}</span>
                </span>
              )}
            </Facts>
          ) : (
          <div className="flex flex-wrap gap-2">
            <Tag solid>{typeLabel}</Tag>
            {until ? <Tag>{t('Until {time}', { time: until })}</Tag> : late ? null : day ? <Tag>{day.when}</Tag> : isToday ? <Tag>{t('Today')}</Tag> : statusLabel && <Tag>{statusLabel}</Tag>}
            {band && (
              <span data-band-chip className={cn('inline-flex items-center gap-1.5 min-h-7 px-3 py-1 rounded-[14px] bw-label-sm min-w-0 max-w-full', INK_SOFT)}>
                <BandDot color={band.color} />
                <span className="min-w-0 [overflow-wrap:break-word]">{band.name}</span>
              </span>
            )}
          </div>
          )}
          {strong && (steps.length > 0 ? <NextStep steps={steps} rehearsal={isRehearsal} personal={kind === 'personal'} clock={(at) => gigNow(ownTimes, at)} /> : <BigDate date={event.date} size={84} of={ownTimes} />)}
          <FitText as="h3" text={event.title || t('Untitled Event')} sizes={day ? DAY_TITLE : strong ? STRONG_TITLE : FIT.display} maxLines={2} wholeWords className="bw-display-lg uppercase leading-[0.95]" data-day-title={day ? '' : undefined} style={day ? ({ '--longest': longestWord(event.title || t('Untitled Event')) } as React.CSSProperties) : undefined} />
        </div>
        {valid && !strong && (
          <div className="shrink-0 flex flex-col items-end gap-1" aria-hidden>
            <DotText text={String(d!.getDate()).padStart(2, '0')} size={30} />
            <span className="bw-label-sm">{dateName(d!, { month: 'short' })}</span>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-1.5 bw-label-sm">
        {/* On the day its times are above, in order; the day itself is above too. On Home's right side they have their own tiles. */}
        {when && !day && steps.length === 0 && <MetaLine text={when} />}
        {where && (
          <span className="flex items-start gap-2">
            <MapPin className="w-4 h-4 shrink-0" aria-hidden />
            <MetaLine text={where} />
          </span>
        )}
        {event.movedFrom && <MetaLine text={t('Moved from {date}', { date: dateName(parseLocalDate(event.movedFrom), { weekday: 'short', month: 'short', day: 'numeric' }) })} />}
      </div>

      {times.length > 0 && (
        <dl data-day-times className="flex flex-wrap gap-2">
          {times.map((x) => (
            <div key={x.label} className={cn('flex-1 min-w-[min(100%,calc(6.5rem*var(--bw-text-scale,1)))] rounded-[16px] p-4 flex flex-col gap-1', INK_SOFT)}>
              <dt className="bw-label-xs">{x.label}</dt>
              <dd className="bw-h3 tabular-nums whitespace-nowrap">{x.time}</dd>
            </div>
          ))}
        </dl>
      )}

      {!day && isAdmin && !isRehearsal && (going.length > 0 || readiness) && (
        <div className={cn('flex flex-wrap items-center gap-y-2', steps.length > 0 ? 'gap-x-3' : 'gap-x-5')}>
          {going.length > 0 && (
            <span className="flex items-center gap-3">
              <span data-faces className="flex -space-x-2" aria-hidden>
                {going.slice(0, 5).map((m, i) => (
                  <span key={m.userId ?? i} data-held-size style={{ '--held-size': steps.length > 0 ? '10px' : '11px' } as React.CSSProperties} className={cn(steps.length > 0 ? 'w-7 h-7 text-[10px]' : 'w-8 h-8 text-[11px]', 'rounded-full bg-white text-black border-2 border-[var(--nu-bg)] flex items-center justify-center font-semibold')}>
                    {personInitials({ full_name: m.name })}
                  </span>
                ))}
              </span>
              {steps.length > 0 ? (
                // On the day the faces and what is ready share a line.
                <span className="bw-label-sm">
                  <span aria-hidden>{places.done}/{places.total}</span>
                  <span className="sr-only">{placesIn(t, places)}</span>
                </span>
              ) : <span className="bw-label-sm">{placesIn(t, places)}</span>}
            </span>
          )}
          {readiness && (
            // What is ready and what isn't: the gig's own list, lit.
            <button
              type="button"
              onClick={onOpenReadiness ?? onOpen}
              className={cn('min-h-11 -my-3 flex items-center gap-2 text-left', shareLine && 'grow max-w-full justify-between', 'bw-label-sm rounded-[12px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nu-fg)]')}
            >
              {shareLine ? (
                // Beside the faces only when each fact fits on its line; else they go under, together.
                <span className="flex flex-col">
                  {readyFacts.map((x) => <span key={x}>{x}</span>)}
                </span>
              ) : <MetaLine text={readyFacts.join(' · ')} />}
              <ChevronRight className="w-4 h-4 shrink-0" aria-hidden />
            </button>
          )}
        </div>
      )}

      {!day && !isAdmin && !!myFee && (
        <div className="flex flex-wrap gap-2">
          <Tag>{t('Your fee {amount}', { amount: money(myFee, 'auto', feeCurrency) })}</Tag>
        </div>
      )}

      {/* One line at every width: the thing to do, then the page, then the way there. On the day three share it:
          Directions is its icon, said aloud (GigDayCard has the word). */}
      <div className="flex flex-wrap gap-2 pt-1">
        {liveFirst && (
          <button type="button" className={cn(btn, tight, filled, 'grow text-[14px] [.bw-large-text_&]:@max-[270px]:basis-full')} onClick={onLive}>
            <Play className="w-5 h-5" aria-hidden />
            {kind === 'rehearsal' ? t('Rehearse') : t('Live')}
          </button>
        )}
        <button type="button" data-card-primary className={cn(btn, tight, liveFirst ? ghost : cn(filled, 'grow'))} onClick={open}>
          <ArrowUpRight className={cn('w-4 h-4', liveFirst && '@max-[270px]:hidden [.bw-large-text_&]:hidden')} aria-hidden />
          {t('Open', { context: 'verb' })}
        </button>
        {mapQuery && (
          <button type="button" className={cn(btn, ghost, 'px-4')} aria-label={t('Directions')} title={t('Directions')} onClick={() => openMaps(mapQuery)}>
            <MapPin className="w-4 h-4" aria-hidden />
            <span className={cn('[.bw-large-text_&]:hidden', liveFirst && '@max-[380px]:hidden')} aria-hidden>{t('Directions')}</span>
          </button>
        )}
      </div>
    </article>
  );
};

/** Under a large date or time the name is second: on one line when it can. */
const STRONG_TITLE = [30, 26, 22] as const;

/** Home's right side: smaller steps too, for a long word in a narrow page or with the phone's text enlarged. */
const DAY_TITLE = [...FIT.display, 20, 17, 14] as const;

/** The day's times in the order they come, as the gig's page has them: a soundcheck before midnight and a show after it stay in this order. */
function dayTimes(e: NextUpEvent, isRehearsal: boolean, t: (k: string) => string): { label: string; time: string }[] {
  return [
    { label: t('Load-in'), at: e.load_in_time },
    { label: t('Soundcheck'), at: e.soundcheck_time },
    { label: isRehearsal ? t('Start') : t('Show'), at: e.start_time },
    { label: t('End'), at: e.end_time },
  ]
    .map((x) => ({ label: x.label, time: clockLabel(x.at) || '' }))
    .filter((x) => !!x.time);
}

/** Admin, no dates ahead: a dashed card with the next step. Member: a calm line. */
export const NextUpEmpty: React.FC<{ isAdmin: boolean; onNewGig?: () => void; onDateOnHold?: () => void; onPersonalGig?: () => void; quiet?: boolean }> = ({ isAdmin, onNewGig, onDateOnHold, onPersonalGig, quiet }) => {
  const t = useT();
  // The first date's button is in Start here, beside it.
  if (quiet) {
    return (
      <div className="rounded-[24px] border-[1.5px] border-dashed border-border p-5" data-testid="next-up-empty">
        <span className={ROW_TITLE}>{t('No upcoming dates')}</span>
      </div>
    );
  }
  // A solo account has no band to wait for: its dates are the ones it adds.
  if (onPersonalGig) {
    return (
      <div className="rounded-[24px] border-[1.5px] border-dashed border-border p-5 flex flex-col items-start gap-4" data-testid="next-up-empty">
        <span className={ROW_TITLE}>{t('No upcoming dates')}</span>
        <button
          type="button"
          onClick={onPersonalGig}
          className="min-h-12 px-5 rounded-full bg-accent text-accent-foreground bw-label-sm active:scale-[var(--press-scale,0.97)] transition-transform"
        >
          {t('New personal gig')}
        </button>
      </div>
    );
  }
  // A member sees only the dates they are on (eventVisibility.ts): the band may well have others (2-A3).
  if (!isAdmin) {
    return (
      <div className="rounded-[24px] border-[1.5px] border-dashed border-border p-5 flex flex-col gap-1" data-testid="next-up-empty">
        <span className={ROW_TITLE}>{t('No dates with you yet')}</span>
        <span className="bw-body-sm text-muted-foreground">{t('An admin adds you to each lineup. You’ll get a notification when they do.')}</span>
      </div>
    );
  }
  return (
    <div className="rounded-[32px] border-[1.5px] border-dashed border-foreground/30 p-5 flex flex-col gap-4" data-testid="next-up-empty">
      <div className="flex flex-col gap-1">
        <span className={ROW_TITLE}>{t('No upcoming dates')}</span>
        <span className="bw-body-sm text-muted-foreground">{t('Add the next gig, or send a quote: members are asked to keep the date free while you wait for the client.')}</span>
      </div>
      <div className="flex flex-wrap gap-3">
        {onNewGig && (
          <button
            type="button"
            onClick={onNewGig}
            className="min-h-12 px-5 rounded-full bg-accent text-accent-foreground bw-label-sm active:scale-[var(--press-scale,0.97)] transition-transform"
          >
            {t('New gig')}
          </button>
        )}
        {onDateOnHold && (
          <button
            type="button"
            onClick={onDateOnHold}
            className="min-h-12 px-5 rounded-full border-[1.5px] border-foreground/40 bw-label-sm active:scale-[var(--press-scale,0.97)] transition-transform"
          >
            {/* A-8: it opens the quote wizard, so it says so. */}
            {t('New quote')}
          </button>
        )}
      </div>
    </div>
  );
};
