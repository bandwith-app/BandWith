import React from 'react';
import { ArrowUpRight, MapPin, Play } from '@/app/components/icons';
import { DotText } from '@/app/components/bw/DotText';
import { FitText, FIT } from '@/app/components/bw/FitText';
import { cn } from '@/app/components/ui/utils';
import { useT, dateName } from '@/lib/i18n';
import { parseLocalDate } from '@/lib/dates';
import { money } from '@/lib/currency';
import { openMaps } from '@/app/components/ui/MapsLink';
import { useGigReadiness } from '@/app/hooks/useGigReadiness';
import { lineupPlaces } from '@/lib/readiness';
import { readinessItemLabel } from '@/app/components/event/ReadinessSection';
import { personInitials } from '@/lib/personName';
import { clockLabel } from './homeFormat';
import { ROW_TITLE } from './HomeLabel';
import { eventKindOf, type EventKind } from '@/app/components/bw/EventMark';
import { BandDot } from '@/app/components/bw/BandDot';
import { useCardOpen } from '@/app/hooks/useCardOpen';
import type { BandMark } from '@/lib/bandColor';

/**
 * Part U · Home A rev 2: the "Next up" card. The whole card is the event's
 * colour, as the calendar's event card (owner, 30 Nov: a rehearsal is blue
 * here too, not lime): a gig is lime with black text, a rehearsal blue with
 * white, a quote beige, a personal gig pink. The filled action is the
 * card's ink ("Open", or "Live" on the day), "Directions" a ghost; the date
 * as dot numerals. Admins see the line-up and how ready the show is; members
 * their own fee and call time. A tap anywhere on the card opens the event.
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
}

const Tag: React.FC<{ children: React.ReactNode; solid?: boolean }> = ({ children, solid }) => (
  <span
    className={cn(
      'inline-flex items-center h-7 px-3 rounded-full bw-label-sm whitespace-nowrap',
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
  lineup?: { name: string; userId?: string; status?: string }[];
  /** Member: their own fee for this event. */
  myFee?: number;
  onOpen: () => void;
  onLive?: () => void;
  /** Began the day before and still on (a show past midnight, case 85): its end time, said instead of "Today". */
  until?: string;
  /** People in several bands: whose event it is (a tag with the band's dot). */
  band?: BandMark;
}> = ({ event, kind: kindProp, isAdmin, isToday, lineup, myFee, onOpen, onLive, band, until }) => {
  const t = useT();
  const read = eventKindOf({ event_type: event.event_type ?? undefined, status: event.status ?? undefined });
  const kind: NextUpKind = kindProp ?? (read === 'past' ? 'gig' : read);
  const isRehearsal = kind === 'rehearsal';
  const readiness = useGigReadiness(isAdmin && !isRehearsal ? event : null, lineup, isAdmin);
  const d = event.date ? parseLocalDate(event.date) : null;
  const valid = !!d && !isNaN(d.getTime());
  const when = [
    valid ? dateName(d!, { weekday: 'short', month: 'short', day: 'numeric' }) : '',
    [clockLabel(event.start_time), clockLabel(event.end_time)].filter(Boolean).join('–'),
  ]
    .filter(Boolean)
    .join(' · ');
  const place = event.venue_city || event.venue_name || '';
  const loadIn = clockLabel(event.load_in_time);
  const where = [place, loadIn ? t('Load-in {time}', { time: loadIn }) : ''].filter(Boolean).join(' · ');
  const mapQuery = [event.venue_address, event.venue_name, event.venue_city].filter(Boolean).join(', ');
  const going = (lineup ?? []).filter((m) => m.status !== 'declined');
  // The same count as the readiness line: a place left empty by a "no" is in it.
  const places = readiness?.items.find((i) => i.key === 'lineup')?.count ?? lineupPlaces(lineup ?? []);
  const callTime = clockLabel(event.soundcheck_time || event.load_in_time);
  const statusLabel = (event.status || '').toLowerCase() === 'confirmed' ? t('Confirmed') : null;
  const liveFirst = isToday && !!onLive;

  const filled = 'bg-[var(--nu-fg)] text-[var(--nu-bg)]';
  const ghost = 'border-[1.5px] border-[color:color-mix(in_srgb,var(--nu-fg)_40%,transparent)]';
  const btn =
    'min-h-12 px-5 rounded-full inline-flex items-center justify-center gap-2 bw-label-sm whitespace-nowrap transition-transform active:scale-[var(--press-scale,0.97)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nu-fg)]';
  const typeLabel = kind === 'rehearsal' ? t('Rehearsal') : kind === 'personal' ? t('Personal') : kind === 'quote' ? t('Quote') : t('Gig');
  // A tap anywhere on the card opens the event (Live and Directions keep theirs).
  const card = useCardOpen(onOpen);

  return (
    <article
      {...card}
      className="rounded-[32px] p-5 sm:p-6 flex flex-col gap-4"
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
        <div className="flex-1 min-w-0 flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <Tag solid>{typeLabel}</Tag>
            {until ? <Tag>{t('Until {time}', { time: until })}</Tag> : isToday ? <Tag>{t('Today')}</Tag> : statusLabel && <Tag>{statusLabel}</Tag>}
            {band && (
              <span data-band-chip className={cn('inline-flex items-center gap-1.5 h-7 px-3 rounded-full bw-label-sm min-w-0 max-w-full', INK_SOFT)}>
                <BandDot color={band.color} />
                <span className="min-w-0 truncate">{band.name}</span>
              </span>
            )}
          </div>
          <FitText as="h3" text={event.title || t('Untitled Event')} sizes={FIT.display} maxLines={2} className="bw-display-lg uppercase leading-[0.95]" />
        </div>
        {valid && (
          <div className="shrink-0 flex flex-col items-end gap-1" aria-hidden>
            <DotText text={String(d!.getDate()).padStart(2, '0')} size={30} />
            <span className="bw-label-sm">{dateName(d!, { month: 'short' })}</span>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-1.5 bw-label-sm">
        {when && <span>{when}</span>}
        {where && (
          <span className="flex items-center gap-2">
            <MapPin className="w-4 h-4 shrink-0" aria-hidden />
            <span className="min-w-0">{where}</span>
          </span>
        )}
      </div>

      {isAdmin && !isRehearsal && (going.length > 0 || readiness) && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {going.length > 0 && (
            <span className="flex items-center gap-3">
              <span className="flex -space-x-2" aria-hidden>
                {going.slice(0, 5).map((m, i) => (
                  <span key={m.userId ?? i} className="w-9 h-9 rounded-full bg-white text-black border-2 border-[var(--nu-bg)] flex items-center justify-center text-[11px] font-semibold">
                    {personInitials({ full_name: m.name })}
                  </span>
                ))}
              </span>
              <span className="bw-label-sm">{t('{done} of {total} in', places)}</span>
            </span>
          )}
          {readiness && (
            <span className="bw-label-sm">
              {t('Ready {done}/{total}', { done: readiness.done, total: readiness.total })}
              {readiness.next && readiness.done < readiness.total
                ? ` · ${readinessItemLabel(readiness.next, t)}`
                : readiness.skipped.length > 0
                  ? ` · ${t('{count} not needed', { count: readiness.skipped.length })}`
                  : ''}
            </span>
          )}
        </div>
      )}

      {!isAdmin && (myFee || callTime) && (
        <div className="flex flex-wrap gap-2">
          {myFee ? <Tag>{t('Your fee {amount}', { amount: money(myFee, 'auto') })}</Tag> : null}
          {callTime ? <Tag>{t('Call time {time}', { time: callTime })}</Tag> : null}
        </div>
      )}

      {liveFirst && (
        <button type="button" className={cn(btn, filled, 'w-full min-h-14 text-[14px]')} onClick={onLive}>
          <Play className="w-5 h-5" aria-hidden />
          {t('Live')}
        </button>
      )}
      <div className="flex flex-wrap gap-3 pt-1">
        <button type="button" data-card-primary className={cn(btn, liveFirst ? ghost : filled)} onClick={onOpen}>
          <ArrowUpRight className="w-4 h-4" aria-hidden />
          {t('Open', { context: 'verb' })}
        </button>
        {mapQuery && (
          <button type="button" className={cn(btn, ghost)} onClick={() => openMaps(mapQuery)}>
            <MapPin className="w-4 h-4" aria-hidden />
            {t('Directions')}
          </button>
        )}
      </div>
    </article>
  );
};

/** Admin, no dates ahead: a dashed card with the next step. Member: a calm line. */
export const NextUpEmpty: React.FC<{ isAdmin: boolean; onNewGig?: () => void; onDateOnHold?: () => void }> = ({ isAdmin, onNewGig, onDateOnHold }) => {
  const t = useT();
  if (!isAdmin) {
    return (
      <div className="rounded-[24px] border-[1.5px] border-dashed border-border p-5 flex flex-col gap-1" data-testid="next-up-empty">
        <span className={ROW_TITLE}>{t('No new dates yet')}</span>
        <span className="bw-body-sm text-muted-foreground">{t('The band hasn’t added new dates yet. You’ll get a notification when they do.')}</span>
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
