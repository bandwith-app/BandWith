import React, { useState } from 'react';
import { ChevronDown } from '@/app/components/icons';
import { StatusDot, type StatusTone } from '@/app/components/bw/StatusDot';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { lineupInitials, type LineupPerson, type LineupStatus, type LineupSummary } from '@/lib/lineupSoFar';
import { instrumentText } from '@/lib/instruments';
import { readinessItemLabel } from '@/app/components/event/ReadinessSection';

const DOT: Record<LineupStatus, StatusTone> = { in: 'yes', maybe: 'wait', pending: 'wait', out: 'no' };

/** Status dot + label ("● IN", "● PENDING"). */
export const LineupStatusTag: React.FC<{ status: LineupStatus; className?: string }> = ({ status, className }) => {
  const t = useT();
  const label = { in: t('In', { context: 'rsvp' }), maybe: t('Maybe'), pending: t('Pending'), out: t('Declined') }[status];
  return (
    <span className={cn('flex items-center gap-1.5 shrink-0 bw-label-xs uppercase', className)}>
      <StatusDot tone={DOT[status]} />
      {label}
    </span>
  );
};

/** One person (a booked sub in the place of who can't): initials, "Name · Instrument", status. */
export const LineupPersonRow: React.FC<{ person: LineupPerson; tone?: 'card' | 'sheet' }> = ({ person, tone = 'card' }) => {
  const t = useT();
  const sub = person.coveredBy;
  const part = sub?.role || person.instrument;
  const about = [part && instrumentText(part), sub && (person.isViewer ? t('plays for you') : t('plays for {name}', { name: person.name }))].filter(Boolean).join(' · ');
  return (
    <li className="flex items-center gap-3 py-2.5 min-w-0">
      <span
        aria-hidden
        className={cn(
          'w-8 h-8 rounded-full flex items-center justify-center bw-label-xs shrink-0',
          tone === 'sheet' ? 'bg-sheet-foreground text-sheet' : 'bg-background text-foreground',
        )}
      >
        {sub ? lineupInitials(sub.name) : person.initials}
      </span>
      <span className={cn('flex-1 min-w-0 bw-body-md', sub ? '[overflow-wrap:anywhere]' : 'truncate')}>
        <span className="font-semibold">{sub ? sub.name : person.isViewer ? t('You') : person.name}</span>
        {about && <span className={tone === 'sheet' ? 'text-sheet-foreground/70' : 'text-muted-foreground'}> · {about}</span>}
      </span>
      <LineupStatusTag status={sub ? 'in' : person.status} />
    </li>
  );
};

/**
 * Figma "Phone · Next / Notifications / Gig invitation – lineup so far":
 * who else is on the gig and whether they answered. No fees, ever.
 */
export const LineupSoFar: React.FC<{
  lineup: LineupSummary;
  /** `sheet`: on the dark RSVP sheet. */
  tone?: 'card' | 'sheet';
  /**
   * One line (avatars + "Lineup · 1 of 3 confirmed") that opens the list on
   * tap: the RSVP sheet keeps its answers in reach on a small phone.
   */
  collapsible?: boolean;
}> = ({ lineup, tone = 'card', collapsible = false }) => {
  const t = useT();
  const [open, setOpen] = useState(false);
  if (lineup.others.length === 0) return null;
  // The heading, the avatars, the strip and the rows all count the same people (sim gate 12-18:
  // "3 of 3 in" over two avatars and "2 in"), and the heading is the gig's own line: everyone who
  // is on it, you included, who plays for whom, and whose place is empty.
  const { counts, people } = lineup;
  const summary = [
    counts.in > 0 && t('{count} in', { count: counts.in }),
    counts.maybe > 0 && t('{count} maybe', { count: counts.maybe }),
    counts.pending > 0 && t('{count} pending', { count: counts.pending }),
    counts.out > 0 && t('{count} out', { count: counts.out }),
  ]
    .filter(Boolean)
    .join(' · ');
  const out = people.filter((p) => p.status === 'out' && !p.coveredBy);
  const covers = people.flatMap((p) => (p.coveredBy ? [{ sub: p.coveredBy.name, name: p.name }] : []));
  const heading = readinessItemLabel(
    { key: 'lineup', done: false, count: { done: counts.in, total: people.length }, ...(covers.length ? { covers } : {}), ...(out.length ? { cannot: out.map((p) => p.name) } : {}) },
    t,
  );
  const muted = tone === 'sheet' ? 'text-sheet-foreground/70' : 'text-muted-foreground';

  const avatars = (
    <span className="flex -space-x-2 shrink-0" aria-hidden>
      {people.slice(0, 5).map((p) => (
        <span
          key={p.userId}
          className={cn(
            'w-8 h-8 rounded-full border-2 flex items-center justify-center bw-label-xs',
            tone === 'sheet' ? 'bg-sheet-foreground text-sheet border-sheet' : 'bg-background text-foreground border-card',
          )}
        >
          {p.coveredBy ? lineupInitials(p.coveredBy.name) : p.initials}
        </span>
      ))}
    </span>
  );

  if (collapsible) {
    return (
      <section className="flex flex-col min-w-0" aria-label={heading}>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className={cn(
            'flex items-center gap-3 min-h-12 px-3 rounded-[16px] text-left min-w-0 cursor-pointer',
            tone === 'sheet' ? 'bg-sheet-foreground/[0.08]' : 'bg-card text-card-foreground',
          )}
        >
          {avatars}
          <span className="flex-1 min-w-0 flex flex-col">
            <span className="bw-label-sm truncate">{heading}</span>
            {summary && <span className={cn('bw-label-xs uppercase truncate', muted)}>{summary}</span>}
          </span>
          <ChevronDown aria-hidden className={cn('w-4 h-4 shrink-0 transition-transform', open && 'rotate-180')} />
        </button>
        {open && (
          <ul className={cn('flex flex-col divide-y px-3', tone === 'sheet' ? 'divide-sheet-foreground/10' : 'divide-border')}>
            {people.map((p) => (
              <LineupPersonRow key={p.userId} person={p} tone={tone} />
            ))}
          </ul>
        )}
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-3 min-w-0" aria-label={heading}>
      <h3 className={cn('bw-label-sm', muted)}>{heading}</h3>
      <div
        className={cn(
          'flex flex-col px-4 pt-3 pb-1 rounded-[24px] min-w-0',
          tone === 'sheet' ? 'bg-sheet-foreground/[0.08]' : 'bg-card text-card-foreground',
        )}
      >
        <div className="flex items-center justify-between gap-3 pb-2 min-w-0">
          {avatars}
          <span className={cn('bw-label-xs uppercase text-right min-w-0', muted)}>{summary}</span>
        </div>
        <ul className={cn('flex flex-col divide-y', tone === 'sheet' ? 'divide-sheet-foreground/10' : 'divide-border')}>
          {people.map((p) => (
            <LineupPersonRow key={p.userId} person={p} tone={tone} />
          ))}
        </ul>
      </div>
    </section>
  );
};
