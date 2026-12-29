import React from 'react';
import { cantNightText } from '@/lib/oneNight';
import type { PayoutMethod } from '@/lib/payouts';
import { StatusDot, type StatusTone } from '@/app/components/bw/StatusDot';
import { ArrowUpRight, Pencil } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { instrumentText } from '@/lib/instruments';
import { PERSON_NAME } from '@/app/components/home/HomeLabel';
import { spot } from '@/lib/spotlight';
import { coverOf, type CoveredBy } from '@/lib/covers';
import { leftWord } from '@/lib/lineupAbsent';
import { personInitials } from '@/lib/personName';

/* Figma kit pieces shared by the event detail screens (Figma 22:674 · 22:895 · 23:862 · 23:993 · 23:1104). */

/** A 36 px control is touched on 44: the height a finger needs, not drawn. */
export const TAP_44 = "after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-['']";

/** Figma Button / Ghost SM: text-only action under the main CTAs. */
export const LINK_CLASS =
  `relative ${TAP_44} h-9 inline-flex items-center gap-2 bw-button-sm text-muted-foreground hover:text-foreground transition-colors cursor-pointer disabled:opacity-50`;

export const KeyValueRow: React.FC<{ label: React.ReactNode; value: React.ReactNode; muted?: boolean; strong?: boolean }> = ({
  label,
  value,
  muted,
  strong,
}) => (
  <span className="flex items-baseline justify-between gap-3 w-full min-w-0">
    <span className={cn(strong ? 'bw-label-sm' : 'bw-body-md', 'min-w-0 truncate', muted && 'text-muted-foreground')}>{label}</span>
    <span className={cn(strong ? 'bw-value-md' : 'bw-label-md', 'shrink-0 text-right')}>{value}</span>
  </span>
);

/** Changes what it stands beside: a pencil and the word, the same on every page (ASPETTO, "What you can touch"). */
export const EditAction: React.FC<{ label?: string; ariaLabel?: string; onClick: () => void; className?: string }> = ({ label, ariaLabel, onClick, className }) => {
  const t = useT();
  const word = label ?? t('EDIT');
  return (
    <button type="button" onClick={onClick} aria-label={ariaLabel} className={cn('shrink-0 min-h-11 min-w-11 -mr-1 px-1 inline-flex items-center justify-end gap-2 bw-button-sm cursor-pointer active:opacity-70', className)}>
      <Pencil className="w-[18px] h-[18px] shrink-0" aria-hidden />
      {word}
    </button>
  );
};

export const SectionTitle: React.FC<{
  title: string;
  /** Next to the title, quieter: "· 22 songs" (the setlist's count, 12-11). */
  meta?: string;
  actionLabel?: string;
  onAction?: () => void;
  /** What the action says to a screen reader, when "EDIT: STAGE PLOT" is not its name. */
  actionName?: string;
  /** What a tap does, told by its shape (ASPETTO, "What you can touch"): a pencil changes that thing, an arrow opens it, a button does something. */
  action?: 'edit' | 'open' | 'do';
}> = ({ title, meta, actionLabel, onAction, actionName, action = 'do' }) => (
  // The title takes what is left beside the action; the action goes under it when not even its longest word fits (large text).
  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 min-h-11">
    {/* The dot hangs left of the meta: on a line of its own it is clipped, so no line starts with it. */}
    <h2 className="bw-h1 grow w-min max-w-full [overflow-x:clip] [overflow-wrap:break-word]">
      {meta ? <span className="pr-3.5">{title}</span> : title}
      {meta && (
        <>
          {' '}
          <span className="relative inline-block -ml-3.5 pl-3.5 bw-label-md normal-case text-muted-foreground align-middle">
            <span className="absolute left-0">·</span> {meta}
          </span>
        </>
      )}
    </h2>
    {actionLabel && onAction && (action === 'edit' ? (
      <EditAction label={actionLabel} ariaLabel={actionName ?? `${actionLabel}: ${title}`} onClick={onAction} />
    ) : (
      <button
        type="button"
        onClick={onAction}
        aria-label={actionName ?? `${actionLabel}: ${title}`}
        className={cn(
          'shrink-0 inline-flex items-center gap-2 bw-button-sm cursor-pointer',
          action === 'open' ? 'min-h-11 -mr-1 px-1' : `relative h-9 px-4 rounded-full border-[1.5px] border-foreground ${TAP_44}`,
        )}
      >
        {actionLabel}
        {action === 'open' && <ArrowUpRight className="w-[18px] h-[18px]" aria-hidden />}
      </button>
    ))}
  </div>
);

export interface ResolvedMember {
  userId?: string;
  name: string;
  initials: string;
  /** "Guitar" or "Guitar · Band leader". */
  role: string;
  fee: number;
  status: 'confirmed' | 'pending' | 'declined' | 'maybe';
  /** They can't make this one night of a rehearsal that repeats, in for the others (355). */
  cantNight?: string;
  /** A sub plays in their place: only while they can't. */
  coveredBy?: CoveredBy | null;
  /** event_members.paid_at (057). undefined when the column is not available. */
  paidAt?: string | null;
  /** How, when and a note (207); only on rows the viewer may see the money of. */
  paidMethod?: PayoutMethod | null;
  /** YYYY-MM-DD. */
  paidOn?: string | null;
  paidNote?: string | null;
  /**
   * M1 (221): when the member confirmed the payout; null: sent, not
   * confirmed. Absent on a database before 221: paid is closed, as it was.
   */
  receivedAt?: string | null;
  /** An admin closed the payout after 30 days with no "Received" (221). */
  closedByAdmin?: boolean;
  /** The fees could not be loaded (05 #5): `fee` is not the real one, so nothing may save it. */
  feeUnknown?: boolean;
  /** Never loaded, not even before: there is no amount to show, nor whether it was paid (never "$0"). */
  feeNotRead?: boolean;
  /**
   * Declined because they are no longer in the band (292 frees a leaver's
   * gigs to come): reads "No longer in the band", never "DECLINED" (review of #736, L7).
   */
  leftBand?: boolean;
}

export const MEMBER_STATUS: Record<ResolvedMember['status'], { label: string; dot: StatusTone }> = {
  confirmed: { label: 'CONFIRMED', dot: 'yes' },
  pending: { label: 'PENDING', dot: 'wait' },
  maybe: { label: 'MAYBE', dot: 'wait' },
  declined: { label: 'DECLINED', dot: 'no' },
};

/** A quote's availability check: the answer is about the date only. */
const AVAILABILITY_LABEL: Record<ResolvedMember['status'], string> = {
  confirmed: 'FREE',
  pending: 'NO ANSWER',
  maybe: 'MAYBE',
  declined: "CAN'T",
};

/** Shown role: the app's own instruments, 'Musician' and ' · Band leader' (useEventMembers) are translated; what someone typed stays as typed. */
export const memberRoleLabel = (role: string, t: ReturnType<typeof useT>): string => {
  const suffix = ' · Band leader';
  const leader = role.endsWith(suffix);
  const instrument = leader ? role.slice(0, -suffix.length) : role;
  const shown = instrumentText(instrument);
  return leader ? t('{instrument} · Band leader', { instrument: shown }) : shown;
};

export const MemberRow: React.FC<{
  member: ResolvedMember;
  availability?: boolean;
  /** A notification about this person lights this row. */
  spotted?: boolean;
  /** In place of the instrument ("Not on the lineup"). */
  detail?: string;
  /** Their answer is not known: no word. */
  noWord?: boolean;
  /** Next to a button or a fee: how much of the line it keeps before they go under it. */
  className?: string;
}> = ({ member, availability, spotted, detail, noWord, className }) => {
  const t = useT();
  const shownLabel: Record<string, string> = {
    CONFIRMED: t('CONFIRMED', { context: 'member' }),
    PENDING: t('PENDING'),
    MAYBE: t('MAYBE'),
    DECLINED: t('DECLINED', { context: 'member' }),
    FREE: t('FREE'),
    'NO ANSWER': t('NO ANSWER'),
    "CAN'T": t("CAN'T"),
  };
  // Their place is taken: the row is who plays, and says for whom.
  const sub = coverOf(member);
  const base = sub ? MEMBER_STATUS.confirmed : MEMBER_STATUS[member.status] || MEMBER_STATUS.pending;
  const status = member.leftBand && !sub
    ? { label: leftWord(t), dot: 'off' as const }
    : availability
      ? { ...base, label: AVAILABILITY_LABEL[member.status] || base.label }
      : base;
  const faded = member.status === 'declined' && !sub && !member.cantNight;
  const declined = member.status === 'declined' && !sub && !member.leftBand;
  return (
    <span className={cn('flex items-center gap-3 flex-1 min-w-0 w-full', className)} {...(spotted && member.userId ? { ...spot('lineup', member.userId), 'data-spot-around': '' } : {})}>
      <span
        className={cn(
          'w-11 h-11 rounded-full bg-white text-black border-[1.5px] border-black/15 flex items-center justify-center bw-h3 shrink-0',
          faded && 'opacity-50',
        )}
      >
        {sub ? personInitials({ full_name: sub.name }) : member.initials}
      </span>
      {/* The answer beside the name; under it where the name would have no room for its words. */}
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5 flex-1 min-w-0">
        <span className={cn('flex flex-col gap-1 flex-[1_1_calc(6.5rem*var(--bw-text-scale,1))] min-w-0', faded && 'opacity-60')}>
          <span data-part="name" className={PERSON_NAME}>{sub ? sub.name : member.name}</span>
          <span className="bw-body-sm text-muted-foreground break-words">
            {sub ? [memberRoleLabel(sub.role || member.role.split(' · ')[0], t), t('plays for {name}', { name: member.name })].join(' · ') : detail ?? memberRoleLabel(member.role, t)}
          </span>
        </span>
        {!noWord && (
          <span
            data-part="word"
            className={cn('inline-flex items-center gap-2 bw-label-sm shrink-0', declined && 'text-destructive')}
          >
            <StatusDot tone={status.dot} />
            {member.cantNight && !sub ? cantNightText(member.cantNight) : shownLabel[status.label] ?? status.label}
          </span>
        )}
      </span>
    </span>
  );
};

/**
 * PAID (accent), (221) SENT: marked by the admin, waiting for the member's
 * "Received", or not paid yet: COMING UP before the gig, OWED after it
 * (UX audit 12-15 D-7: the same words as My money; PENDING is the RSVP word).
 */
/** Where a thing stands, said: a dot and its word. Never a pill, which would look like a button. */
export const StatusWord: React.FC<{ tone: StatusTone; className?: string; children: React.ReactNode }> = ({ tone, className, children }) => (
  <span className={cn('inline-flex items-center gap-1.5 bw-label-xs shrink-0 whitespace-nowrap', className)}>
    <StatusDot tone={tone} />
    <span>{children}</span>
  </span>
);

/** `toPay`: in the admins' list, where the money still goes out; without it, to the musician it comes to. */
export const PaidBadge: React.FC<{ paid: boolean; sent?: boolean; closed?: boolean; ahead?: boolean; toPay?: boolean }> = ({ paid, sent, closed, ahead, toPay }) => {
  const t = useT();
  if (sent && !paid) return <StatusWord tone="wait">{t('SENT', { context: 'payout' })}</StatusWord>;
  // Closed by an admin: nobody said it arrived.
  if (paid && closed) return <span className="bw-label-xs text-muted-foreground">{t('CLOSED', { context: 'payout' })}</span>;
  if (paid) return <StatusWord tone="yes">{t('RECEIVED', { context: 'payout' })}</StatusWord>;
  // Nothing to do about it yet: words, not a pill like a button's.
  if (ahead) return <span className="bw-label-xs text-muted-foreground">{t('COMING UP', { context: 'payout' })}</span>;
  return <StatusWord tone="wait">{toPay ? t('OWED', { context: 'toPay' }) : t('OWED', { context: 'payout' })}</StatusWord>;
};

export const initialsOf = (name: string): string =>
  name
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || '?';
