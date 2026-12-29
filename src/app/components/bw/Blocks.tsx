import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { t } from '@/lib/i18n';
import { ArrowUpRight, Check } from '@/app/components/icons';
import { EventMark, type EventKind } from './EventMark';

/* ─────────────────────────── Section Header ─────────────────────────── */

interface SectionHeaderProps {
  title: string;
  onSeeAll?: () => void;
  seeAllLabel?: string;
  className?: string;
}

// The default label is read at render; the screens using this header re-render on a language change.
export const SectionHeader: React.FC<SectionHeaderProps> = ({ title, onSeeAll, seeAllLabel = t('See all'), className }) => (
  <div className={cn('flex items-center gap-2.5', className)}>
    <h2 className="bw-h1 flex-1 min-w-0 break-words hyphens-auto">{title}</h2>
    {onSeeAll && (
      <button
        type="button"
        onClick={onSeeAll}
        className="flex items-center gap-2.5 shrink-0 text-foreground cursor-pointer group"
        aria-label={`${seeAllLabel}: ${title}`}
      >
        <ArrowUpRight className="w-6 h-6" />
        <span className="bw-button-sm text-muted-foreground group-hover:text-foreground transition-colors">
          {seeAllLabel}
        </span>
      </button>
    )}
  </div>
);

/* ─────────────────────────────── Step Pad ─────────────────────────────── */

interface StepPadProps {
  day: string;
  date: string | number;
  time?: string;
  /** One entry per member; true = available. */
  votes?: boolean[];
  selected?: boolean;
  /** Pad sits on a card: a line around it instead of a grey fill, which reads as switched off there. */
  onCard?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  /** Its day is over: read, not tapped. No surface of its own, so it doesn't look like a pad. */
  passed?: boolean;
}

/** The pads of a poll, everywhere: three to a row, fewer with large text. */
export const STEP_PADS = 'grid grid-cols-3 gap-2 [.bw-large-text_&]:grid-cols-[repeat(auto-fill,minmax(min(100%,calc(5.25rem*var(--bw-text-scale))),1fr))]';

/** A step-sequencer pad: one option of a rehearsal poll. */
export const StepPad: React.FC<StepPadProps> = ({ day, date, time, votes = [], selected, onCard, onClick, disabled, passed }) => {
  // Part U · U1.4: selected = the inverse surface with a check, never lime.
  const lit = selected && !passed;
  const fg = passed ? 'var(--muted-fg)' : lit ? 'var(--surface-inverse-fg)' : 'var(--fg)';
  const bg = passed ? 'transparent' : lit ? 'var(--surface-inverse)' : onCard ? 'transparent' : 'var(--muted)';
  const dotOn = lit || passed ? 'currentColor' : 'var(--dot-on)';
  const dotOff = lit || passed ? 'color-mix(in srgb, currentColor 22%, transparent)' : 'var(--dot-off)';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || passed}
      aria-pressed={!!selected}
      className="@container flex-1 min-w-0 flex flex-col gap-1.5 rounded-[16px] px-3 py-2.5 text-left cursor-pointer active:scale-[0.97] transition-[transform,background-color] disabled:cursor-default"
      style={{ backgroundColor: bg, color: fg, ...(onCard && !passed ? { boxShadow: `inset 0 0 0 1.5px ${lit ? 'transparent' : 'color-mix(in srgb, var(--fg) 40%, transparent)'}` } : {}) }}
    >
      <span className="flex items-center justify-between">
        <span className="bw-label-sm">{day}</span>
        {selected ? (
          <Check className="w-3.5 h-3.5 shrink-0" aria-hidden />
        ) : onCard ? null : (
          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: dotOff }} />
        )}
      </span>
      <span className="bw-num">{date}</span>
      {passed && <span className="sr-only">{t('This date has passed')}</span>}
      {time && (() => {
        // Two 12-hour times don't fit side by side on a phone: the end goes under
        // the start. On the narrowest pads only the start is there (container query).
        const [start, end] = time.split('–');
        return (
          <span className="bw-label-xs opacity-85 flex flex-wrap" aria-label={time}>
            <span className="whitespace-nowrap">
              {start}
              {end && <span className="@max-[70px]:hidden">–</span>}
            </span>
            {end && <span className="whitespace-nowrap @max-[70px]:hidden">{end}</span>}
          </span>
        );
      })()}
      {votes.length > 0 && (
        <span className="flex justify-between pt-1" aria-label={t('{count} of {total} available', { count: votes.filter(Boolean).length, total: votes.length })}>
          {votes.map((v, i) => (
            <span key={i} className="w-2 h-2 rounded-full" style={{ backgroundColor: v ? dotOn : dotOff }} />
          ))}
        </span>
      )}
    </button>
  );
};
