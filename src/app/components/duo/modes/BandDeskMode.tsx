import React, { useEffect, useRef, useState } from 'react';
import { EventMark, type EventKind } from '@/app/components/bw';
import { ChevronRight, MapPin, Plus } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { money } from '@/lib/currency';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { gigNow } from '@/lib/gigTiming';
import { useRailSnapshot } from '@/lib/railActions';
import { setStatusBarTone, toneForForeground } from '@/lib/systemBars';
import type { EventItem } from '@/app/data/events';
import { FoldSplit } from '../FoldSplit';
import { DeckButton, DeckHeading, ModeEmpty, dayLabel, clockText, daysFromToday, relativeDays } from './shared';
import { watchSize } from '@/lib/watchSize';

/**
 * Band desk (Home in Laptop pose). Display: the next gig as a poster (the
 * next rehearsal, in its own colour, when no gig is confirmed).
 * Deck: what needs doing, the create buttons and a compact tab bar.
 */

export interface DeskGig {
  id?: string;
  /** The poster shows the next gig; with none confirmed, the next rehearsal. */
  /** The event's type colour (personal = a solo gig with no band). */
  kind?: 'gig' | 'rehearsal' | 'personal';
  title: string;
  /** YYYY-MM-DD */
  date: string;
  /** Whose it is (band id): its day goes by that band's clock too. */
  band?: string | null;
  venue?: string | null;
  city?: string | null;
  loadIn?: string | null;
  soundcheck?: string | null;
  start?: string | null;
  end?: string | null;
  /** Names, where no `facts` are given. */
  lineup?: string[];
  /** Shown to admins only. */
  fee?: number | string | null;
  /** The fee's; none: the band's. */
  currency?: string | null;
}

/** Maps the app's EventItem (AuthenticatedApp `eventToEventItem`) to a poster. */
export function deskGigFromEvent(e: EventItem): DeskGig {
  const fee = e.price !== undefined && e.price !== null && e.price !== '' ? Number(e.price) : null;
  return {
    id: e.eventId ?? String(e.id),
    title: e.title,
    date: e.date,
    band: e.band_id ?? null,
    venue: e.venueName || e.location || null,
    city: e.venueName ? e.venueCity ?? null : null,
    loadIn: e.loadInTime ?? null,
    soundcheck: e.soundcheckTime ?? null,
    start: e.time || null,
    end: e.endTime ?? null,
    lineup: e.members ?? [],
    fee: fee !== null && Number.isFinite(fee) && fee > 0 ? fee : null,
  };
}

export interface DeskActionItem {
  id: string;
  title: string;
  detail?: string;
  kind?: EventKind;
  /** Listed first and marked (overdue, waiting on you). */
  urgent?: boolean;
  onSelect?: () => void;
}

export interface BandDeskModeProps {
  nextGig: DeskGig | null;
  isAdmin: boolean;
  /** Under the poster's times: who is in and what is missing, or my answer and fee (Home's DeskFacts). */
  facts?: React.ReactNode;
  /** Directions to the place on the poster. */
  onDirections?: () => void;
  /** Older desk list; ignored when `turn` is given. */
  actionItems?: DeskActionItem[];
  /**
   * Home's own "Your turn" list (UX audit 12-15 A-2): the same rows and
   * actions in every posture, so nothing (a "Received" to confirm, a "Close")
   * is lost when the phone is half folded.
   */
  turn?: React.ReactNode;
  /** What else Home has (coming up, drafts, the tools): every pose reaches everything. */
  rest?: React.ReactNode;
  /** The Gig button opens a personal gig (members, solo): it says so (A-4). */
  gigIsPersonal?: boolean;
  /** The Rehearsal button proposes one to the admins (members): it says so (A-4). */
  rehearsalIsProposal?: boolean;
  /** Data still loading: the poster says so instead of "no gigs". */
  loading?: boolean;
  /** Opens the event on the poster (the same as tapping it on Home). */
  onOpenGig?: () => void;
  onCreateGig?: () => void;
  onCreateRehearsal?: () => void;
  onCreateQuote?: () => void;
  onCreateTask?: () => void;
  /** Opens Analytics (admins: Home's "View Analytics", which the desk covers). */
  onOpenAnalytics?: () => void;
  /** Compact tab bar for the Deck's bottom edge. */
  children?: React.ReactNode;
  /** See FoldSplit. Default 70 (page level). */
  zIndex?: number;
}

export const GigPoster: React.FC<{ gig: DeskGig | null; isAdmin: boolean; loading?: boolean; onOpen?: () => void; facts?: React.ReactNode; onDirections?: () => void }> = ({
  gig,
  isAdmin,
  loading,
  onOpen,
  facts,
  onDirections,
}) => {
  const t = useT();
  // The clock and Wi-Fi sit on the poster: they take its text's tone. A full-screen page over Home
  // (Home stays mounted under it) gives them back to the theme, and so does a hub: the desk steps
  // aside for it (display: none in index.css), which leaves the poster with no size.
  const { fullScreen } = useRailSnapshot();
  const posterRef = useRef<HTMLElement>(null);
  const [aside, setAside] = useState(false);
  const hasGig = !!gig;
  useEffect(() => {
    const el = posterRef.current;
    if (!el) return;
    const stop = watchSize(el, () => setAside(el.getClientRects().length === 0));
    return () => {
      stop();
      setAside(false);
    };
  }, [hasGig]);
  const posterFg = gig && !fullScreen && !aside ? `var(--accent-${gig.kind ?? 'gig'}-fg)` : null;
  useEffect(() => {
    if (!posterFg) return;
    return setStatusBarTone(toneForForeground(posterFg));
  }, [posterFg]);
  if (!gig) {
    return (
      <div className="bw-fold-pad min-h-full flex items-center">
        <ModeEmpty
          title={loading ? t('Loading your next gig…') : t('Nothing coming up')}
          detail={loading ? undefined : t('Your next gig or rehearsal shows here.')}
        />
      </div>
    );
  }
  const when = relativeDays(daysFromToday(gig.date, gigNow({ date: gig.date, start: gig.start, end: gig.end, band: gig.band })));
  const times = [
    { label: t('Load-in'), value: clockText(gig.loadIn) },
    { label: t('Soundcheck'), value: clockText(gig.soundcheck) },
    { label: t('Start'), value: clockText(gig.start) },
  ].filter((time) => !!time.value);
  const place = [gig.venue, gig.city].filter(Boolean).join(', ');
  const kind = gig.kind ?? 'gig';
  const fee = kind !== 'rehearsal' && isAdmin && gig.fee !== null && gig.fee !== undefined && gig.fee !== '' ? money(gig.fee, 'auto', gig.currency) : null;

  return (
    // Hero card, edge to edge (Figma: hero cards run to the Display's edges).
    <article
      ref={posterRef}
      className="bw-fold-hero relative min-h-full flex flex-col"
      style={{ backgroundColor: `var(--accent-${kind})`, color: `var(--accent-${kind}-fg)` }}
      aria-label={kind === 'rehearsal' ? t('Next rehearsal: {title}', { title: gig.title }) : t('Next gig: {title}', { title: gig.title })}
    >
      <div className="bw-fold-pad flex-1 flex flex-col gap-4 pb-5">
        <p className="flex items-center gap-2 bw-label-sm uppercase">
          <EventMark kind={kind} bare size={20} />
          <span>{kind === 'rehearsal' ? t('Next rehearsal') : t('Next gig')}{when ? ` · ${when}` : ''}</span>
        </p>
        <h1 className="bw-display-lg line-clamp-2 [overflow-wrap:anywhere]">{gig.title}</h1>
        <p className="bw-h3">
          {dayLabel(gig.date)}
          {place && <span className="opacity-85"> · {place}</span>}
        </p>
        {times.length > 0 && (
          <dl data-desk-times="" className="grid gap-3" style={{ gridTemplateColumns: `repeat(${times.length}, minmax(0, 1fr))` }}>
            {times.map((time) => (
              <div key={time.label} className="flex flex-col gap-1">
                <dt className="bw-label-sm uppercase opacity-85">{time.label}</dt>
                <dd className="bw-value-md">{time.value}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="mt-auto flex items-end justify-between gap-4">
          <div className="min-w-0 flex-1">{facts ?? (gig.lineup && gig.lineup.length > 0 && <p className="bw-body-lg [overflow-wrap:anywhere]">{gig.lineup.join(' · ')}</p>)}</div>
          {fee && (
            <p className="flex flex-col items-end shrink-0">
              <span className="bw-label-sm uppercase opacity-85">{t('Fee')}</span>
              <span className="bw-value-md">{fee}</span>
            </p>
          )}
          {onDirections && place && (
            // Above the poster's own tap, which opens the date.
            <button
              type="button"
              onClick={() => {
                haptic.tap();
                onDirections();
              }}
              className="relative z-[1] shrink-0 min-h-12 px-5 rounded-full inline-flex items-center gap-2 bw-label-sm border-[1.5px] border-current active:scale-[var(--press-scale,0.97)] transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
            >
              <MapPin className="w-4 h-4" aria-hidden />
              {t('Directions')}
            </button>
          )}
        </div>
      </div>
      {onOpen && (
        <button
          type="button"
          aria-label={t('Open {title}', { title: gig.title })}
          onClick={() => {
            haptic.tap();
            onOpen();
          }}
          className="absolute inset-0 cursor-pointer active:bg-black/5 transition-colors"
        />
      )}
    </article>
  );
};

export const BandDeskMode: React.FC<BandDeskModeProps> = ({
  nextGig,
  isAdmin,
  facts,
  onDirections,
  actionItems = [],
  turn,
  rest,
  gigIsPersonal,
  rehearsalIsProposal,
  loading,
  onOpenGig,
  onCreateGig,
  onCreateRehearsal,
  onCreateQuote,
  onCreateTask,
  onOpenAnalytics,
  children,
  zIndex,
}) => {
  const t = useT();
  const items = [...actionItems].sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent));
  const creates: { label: string; aria: string; kind: EventKind | null; run?: () => void }[] = [
    gigIsPersonal
      ? { label: t('Personal gig'), aria: t('New personal gig'), kind: 'personal' as const, run: onCreateGig }
      : { label: t('Gig'), aria: t('New gig'), kind: 'gig' as const, run: onCreateGig },
    rehearsalIsProposal
      ? { label: t('Propose'), aria: t('Propose rehearsal'), kind: 'rehearsal' as const, run: onCreateRehearsal }
      : { label: t('Rehearsal'), aria: t('New rehearsal'), kind: 'rehearsal' as const, run: onCreateRehearsal },
    { label: t('Quote'), aria: t('New quote'), kind: 'quote' as const, run: onCreateQuote },
    { label: t('To-do'), aria: t('New to-do'), kind: null, run: onCreateTask },
  ].filter((c) => !!c.run);

  const deck = (
    <div className="min-h-full flex flex-col">
      <div className="flex-1 flex flex-col gap-4 px-4 pt-3 pb-3">
        {turn !== undefined ? (
          turn
        ) : (
          <section className="flex flex-col gap-2" aria-label={t('Action items')}>
            <DeckHeading>{t('Action items')}</DeckHeading>
            {items.length === 0 ? (
              <ModeEmpty title={t('Nothing needs you right now')} className="py-2" />
            ) : (
              <ul className="flex flex-col gap-1.5">
                {items.map((it) => (
                  <li key={it.id}>
                    <button
                      type="button"
                      disabled={!it.onSelect}
                      onClick={() => {
                        haptic.tap();
                        it.onSelect?.();
                      }}
                      className="w-full min-h-14 flex items-center gap-3 rounded-[16px] bg-muted px-3 py-2 text-left cursor-pointer active:scale-[0.99] transition-transform disabled:cursor-default"
                    >
                      {it.kind ? <EventMark kind={it.kind} size={24} /> : <span className="w-6 h-6 rounded-[8px] bg-foreground/10 shrink-0" aria-hidden />}
                      <span className="flex-1 min-w-0 flex flex-col">
                        <span className="bw-body-md font-semibold truncate">{it.title}</span>
                        {it.detail && <span className="bw-body-sm text-muted-foreground truncate">{it.detail}</span>}
                      </span>
                      {it.urgent && <span className="w-2 h-2 rounded-full bg-destructive-solid shrink-0" aria-label={t('Needs attention')} />}
                      {it.onSelect && <ChevronRight className="w-5 h-5 shrink-0 text-muted-foreground" />}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        {creates.length > 0 && (
          <section className="flex flex-col gap-2" aria-label={t('Create')}>
            <DeckHeading>{t('Create')}</DeckHeading>
            <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${creates.length}, minmax(0, 1fr))` }}>
              {creates.map((c) => (
                <DeckButton
                  key={c.label}
                  className="flex-col gap-1.5 py-2"
                  onClick={() => {
                    haptic.tap();
                    c.run?.();
                  }}
                  aria-label={c.aria}
                >
                  {c.kind ? <EventMark kind={c.kind} size={24} /> : <Plus className="w-6 h-6" />}
                  <span>{c.label}</span>
                </DeckButton>
              ))}
            </div>
          </section>
        )}
        {onOpenAnalytics && (
          <DeckButton
            tone="inverse"
            className="w-full"
            onClick={() => {
              haptic.tap();
              onOpenAnalytics();
            }}
          >
            {t('View Analytics')}
          </DeckButton>
        )}
        {rest && <div className="flex flex-col gap-8 pt-4">{rest}</div>}
      </div>
      {children && (
        // Navigation sits on the Deck's bottom edge.
        <nav aria-label={t('Tabs')} className={cn('sticky bottom-0 px-4 pt-2 pb-2 bg-background')}>
          {children}
        </nav>
      )}
    </div>
  );

  return (
    <FoldSplit
      zIndex={zIndex}
      displayLabel={t('Next gig')}
      deckLabel={t('Band desk')}
      display={<GigPoster gig={nextGig} isAdmin={isAdmin} loading={loading} onOpen={onOpenGig} facts={facts} onDirections={onDirections} />}
      deck={deck}
    />
  );
};

export default BandDeskMode;
