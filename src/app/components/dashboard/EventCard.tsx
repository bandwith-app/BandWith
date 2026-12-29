import React from 'react';
import { motion } from 'motion/react';
import { springs } from '@/styles/motion';
import { ArrowUpRight } from '@/app/components/icons';
import { EventMark, type EventKind } from '@/app/components/bw/EventMark';
import { parseLocalDate } from '@/lib/dates';
import { getActiveSymbol as sym, useCurrency } from '@/lib/currency';
import { useT, dateName } from '@/lib/i18n';
import type { DateHold } from '@/lib/dateHolds';
import type { BandMark } from '@/lib/bandColor';
import type { OnNight } from '@/lib/oneNight';

export interface EventData {
  id: number;
  band_id?: string;
  band_name?: string;
  eventId?: string;
  title: string;
  status: string;
  date: string;
  time: string;
  /** The gig has a real start time; `time` falls back to 19:00 without one. */
  timeSet?: boolean;
  location: string;
  price: string;
  /** events.currency: the currency the fee was stored in (final total audit #1). */
  currency?: string;
  members: string[];
  /** How many of them said yes. */
  goingCount?: number;
  /** What is different on a night somebody can't make (lib/oneNight). */
  onNight?: Record<string, OnNight>;
  /** The viewer's own answer, when they are on its lineup (App 2.0: shown on the Calendar's dates). */
  myAnswer?: 'in' | 'out' | 'ask';
  color: string;
  notes?: string;
  createdBy?: string;
  setlistId?: string;
  /** events.stage_manager_user_id (219): the member who leads this event's Stage like an admin. */
  stageManagerUserId?: string;
  /** events.series_id (250): the residency this night belongs to. */
  seriesId?: string;
  clientName?: string;
  /** Admins only (bw_event_private): internal notes, e.g. why the fee differs from the quote (F1). */
  internalNotes?: string;
  venueAddress?: string;
  venueCity?: string;
  guests?: number;
  /** events.performance_minutes (247): how long the band plays; unset = start to end. */
  performanceMinutes?: number;
  /** events.not_needed (307): checks this gig goes without. */
  notNeeded?: string[];
  /** 359, "For the band" (lib/forBand.ts). */
  setCount?: number;
  mealIncluded?: boolean;
  mealTime?: string;
  mealPlace?: string;
  arrivalNotes?: string;
  onSite?: string[];
  /** events.created_at. */
  createdAt?: string;
  eventType?: string;
  loadInTime?: string;
  soundcheckTime?: string;
  endTime?: string;
  indoorOutdoor?: 'indoor' | 'outdoor' | 'hybrid';
  quoteId?: string;
  quoteStatus?: string;
  is_recurring?: boolean;
  recurrence_rule?: { freq?: string; frequency?: string; interval?: number; until?: string; count?: number; skip_dates?: string[]; [key: string]: unknown };
  /** Opened on a later date of a repeating rehearsal: the series' first date (Codex #297). */
  seriesDate?: string;
  /** A one-off made from one date of a series ("Only this date"): the series' id (events.parent_event_id). */
  parentEventId?: string;
  /** The series date a moved one-off replaced, when the row keeps it. */
  movedFrom?: string;
  /** The event's status is cancelled (shown as a draft): a residency's cancelled night stays in its history only (final total audit 12-18 #8). */
  cancelled?: boolean;
  memberUserIds?: string[];
  /** The lineup without those who declined: who the date books in "Who's free" (final audit #15). */
  bookedUserIds?: string[];
  memberFeeMap?: Record<string, string>;
  /** DB financial/contact fields (events table) */
  paymentStatus?: 'pending' | 'partial' | 'paid' | 'tbd';
  /** What the client had paid, the part that came later, what was kept after a cancelled gig (338, lib/paidAmount). Absent: a database before 338. */
  paidAmount?: number | null;
  paidLaterAmount?: number | null;
  keptAmount?: number | null;
  depositAmount?: number;
  depositPaid?: boolean;
  dressCode?: string;
  clientEmail?: string;
  clientPhone?: string;
  clientCompany?: string;
  venueName?: string;
  venueCoordinates?: { lat: number; lng: number };
  _isPendingSync?: boolean;
  /** Opened from its live pack (no signal): no notes, fee, client or details to go by. */
  fromPack?: boolean;
  /** A saved draft shown in the calendar (only its author sees it). */
  draftOf?: 'gig' | 'rehearsal' | 'quote';
  /** lib/wizardDrafts id, for gig and rehearsal drafts. */
  draftId?: string;
  /** A date on hold (178) in a member's calendar: day, time and place only. */
  holdOf?: DateHold;
  /** Another band's date with me as a sub, only for my own eyes: it opens in Sub gigs. `asked`: no yes given. */
  subOf?: { requestId: string; band: BandMark; asked: boolean; maybe?: boolean };
  /** Month grid: a later date of a series, drawn outlined with the repeat icon (owner request Dec 15). */
  seriesRepeat?: boolean;
}

interface EventCardProps {
  event: EventData;
  onClick: () => void;
}

/** Figma "Event Card": the whole card is the event colour (see EventsView). */
export const EventCard: React.FC<EventCardProps> = ({ event, onClick }) => {
  const t = useT();
  useCurrency(); // re-render money labels when the band currency changes
  const status = (event.status || '').toUpperCase();
  const kind: EventKind =
    status === 'REHEARSAL' ? 'rehearsal'
    : status === 'QUOTE' || status === 'QUOTED' ? 'quote'
    : !event.band_id ? 'personal'
    : 'gig';
  const typeLabel = kind === 'personal' ? t('Personal') : kind === 'rehearsal' ? t('Rehearsal') : kind === 'quote' ? t('Possible gig') : t('Gig');
  const d = event.date ? parseLocalDate(event.date) : null;
  const valid = !!d && !isNaN(d.getTime());
  const chipBg = `color-mix(in srgb, var(--accent-${kind}-fg) 12%, transparent)`;
  const statusChip = ['REHEARSAL', 'QUOTE', 'QUOTED'].includes(status) ? '' : status;
  const meta = [event.time, event.location].filter(Boolean).join(' · ');

  return (
    <motion.div
      layoutId={`card-${event.id}`}
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } }}
      className="relative flex flex-col gap-4 rounded-[24px] p-5 cursor-pointer active:scale-[0.99] transition-transform"
      transition={springs.smooth}
      style={{ backgroundColor: `var(--accent-${kind})`, color: `var(--accent-${kind}-fg)`, borderRadius: 24 }}
    >
      {/* Top: chips + title, open affordance */}
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0 flex flex-col gap-2">
          <motion.div layoutId={`status-${event.id}`} className="flex items-center gap-1.5 flex-wrap">
            <EventMark kind={kind} size={20} bare />
            <span className="bw-label-xs">{typeLabel}</span>
            {statusChip && (
              <span className="bw-label-xs h-4 px-1.5 rounded-full inline-flex items-center" style={{ backgroundColor: chipBg }}>
                {statusChip === 'CONFIRMED' ? t('CONFIRMED')
                  : statusChip === 'COMPLETED' ? t('COMPLETED')
                  : statusChip === 'PENDING' ? t('PENDING')
                  : statusChip === 'DRAFT' ? t('DRAFT')
                  : statusChip === 'CANCELLED' ? t('CANCELED')
                  : statusChip === 'TENTATIVE' ? t('TENTATIVE')
                  : statusChip}
              </span>
            )}
          </motion.div>
          <motion.h4 layoutId={`title-${event.id}`} className="bw-h1 [overflow-wrap:anywhere]">
            {event.title}
          </motion.h4>
        </div>
        <span className="w-8 h-8 rounded-full bg-surface-inverse text-surface-inverse-foreground flex items-center justify-center shrink-0" aria-hidden="true">
          <ArrowUpRight className="w-[18px] h-[18px]" />
        </span>
      </div>

      {/* Meta: date tile + time · venue */}
      <motion.div layoutId={`meta-${event.id}`} className="flex items-end justify-between gap-3">
        <motion.span layoutId={`date-block-${event.id}`} className="flex items-baseline gap-1.5 shrink-0">
          <span className="bw-num">{valid ? String(d!.getDate()).padStart(2, '0') : '--'}</span>
          <span className="bw-label-xs">{valid ? dateName(d!, { month: 'short' }) : t('TBD')}</span>
        </motion.span>
        {meta && <span className="bw-label-md truncate min-w-0 text-right">{meta}</span>}
      </motion.div>

      {/* Footer: team + fee */}
      <motion.div
        layoutId={`footer-${event.id}`}
        className="flex items-center justify-between gap-3 pt-3"
        style={{ borderTop: `1px solid ${chipBg}` }}
      >
        {event.members.length > 0 ? (
          <span data-faces className="flex -space-x-2">
            {event.members.map((m, i) => (
              <span key={i} className="w-8 h-8 rounded-full bg-white text-black border-[1.5px] border-black/15 flex items-center justify-center bw-label-sm">
                {m}
              </span>
            ))}
          </span>
        ) : (
          <span className="bw-label-xs opacity-85">{t('No team')}</span>
        )}
        {event.price && <span className="bw-num whitespace-nowrap">{sym()}{event.price}</span>}
      </motion.div>
    </motion.div>
  );
};
