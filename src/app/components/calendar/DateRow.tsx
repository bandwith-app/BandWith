/**
 * App 2.0 · Calendar: one coming date as a compact card in its event colour
 * (the whole card was about 220 px tall: the next date was two screens down).
 * Left the day, then the title, the time and place, and one line of facts:
 * what it is, my answer, who is in. A date still waiting for my answer has
 * the button that gives it.
 */
import React from 'react';
import { Check, Loader2, X } from '@/app/components/icons';
import { DOT_GAP, GapDot } from '@/app/components/ui/MetaLine';
import { cn } from '@/app/components/ui/utils';
import { EventMark, type EventKind } from '@/app/components/bw';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';
import { dateName, useT } from '@/lib/i18n';
import { parseLocalDate } from '@/lib/dates';
import { longestWord } from '@/lib/textScale';

/** The viewer's own answer to a date: in, can't, still to say. */
export type MyAnswer = 'in' | 'out' | 'ask';

/** An event_members status as the viewer's answer; not on its lineup: none. */
export function myAnswerOf(members: readonly { userId: string; status?: string | null }[] | undefined, userId?: string | null): MyAnswer | undefined {
  const me = userId ? members?.find((m) => m.userId === userId) : undefined;
  if (!me) return undefined;
  const status = String(me.status || '').toLowerCase();
  return status === 'confirmed' ? 'in' : status === 'declined' ? 'out' : 'ask';
}

/** The day at the left of a row: "TUE" over "17". */
export const DayColumn: React.FC<{ date?: string | null }> = ({ date }) => {
  const t = useT();
  const d = date ? parseLocalDate(date) : null;
  const ok = !!d && !isNaN(d.getTime());
  return (
    <span data-part="date" className="w-10 shrink-0 flex flex-col items-center gap-1 leading-none pt-0.5">
      <span className="bw-label-xs">{ok ? dateName(d!, { weekday: 'short' }) : t('TBD')}</span>
      <span className="[font-family:var(--font-display)] font-bold text-[26px] leading-none tabular-nums">{ok ? String(d!.getDate()).padStart(2, '0') : '–'}</span>
    </span>
  );
};

/**
 * "Today · 9 PM–12 AM · Rooftop Bar" on one line, or more: a dot stays between
 * two parts of a line and is never left alone where the line breaks (each part
 * carries its dot at its left, and the left edge hides the first one's).
 */
export const DotLine: React.FC<{ parts: (string | null | undefined | false)[]; className?: string }> = ({ parts, className }) => (
  // Words only: a tap on them goes to the card's button under them (its parts are positioned, so they would stand over it).
  <span className={cn('block overflow-hidden bw-label-sm pointer-events-none', className)}>
    <span className="flex flex-wrap" style={{ marginLeft: `calc(-1 * ${DOT_GAP})` }}>
      {parts.filter((p): p is string => !!p).map((p, i) => (
        <span key={i} className="relative flex min-w-0 max-w-full" style={{ paddingLeft: DOT_GAP }}>
          {i > 0 && <GapDot />}
          <span className="min-w-0 line-clamp-2">{p.replace(/(\d) ([AP]M)\b/g, '$1\u00a0$2')}</span>
        </span>
      ))}
    </span>
  </span>
);

/** A small fact on a colored card ("4 of 5 in"). */
export const Fact: React.FC<{ children: React.ReactNode; className?: string } & React.HTMLAttributes<HTMLSpanElement>> = ({ children, className, ...rest }) => (
  <span
    {...rest}
    className={cn('bw-label-xs h-5 px-2 rounded-full inline-flex items-center gap-1 max-w-full whitespace-nowrap bg-[color-mix(in_srgb,currentColor_12%,transparent)]', className)}
  >
    {children}
  </span>
);

export interface DateRowProps {
  domId: string;
  /** A series once, on its next date. */
  series?: boolean;
  kind: EventKind;
  /** The card's surface: its event colour, or neutral for a draft and a cancelled gig. */
  neutral?: boolean;
  /** Only its author sees it: desaturated and dashed, as in the month. */
  draft?: boolean;
  typeLabel: string;
  title: string;
  date?: string | null;
  /** "Today", "9 PM–12 AM", "Rooftop Bar". */
  meta: (string | null)[];
  answer?: MyAnswer;
  onAnswer?: () => void;
  /** What a date I said no to offers instead: change my mind, or Undo. `name` is read in place of the label. */
  action?: { label: string; name: string; busy?: boolean; onClick: () => void };
  /** More facts after the answer (band, who is in, what is missing…). */
  facts?: React.ReactNode;
  /** At the end of the facts: the fee. */
  value?: { label: string; text: string };
  selected?: boolean;
  /** A list is open under this card: it lies over the cards below, also while a finger is down. */
  raised?: boolean;
  /** Read instead of the card's text. */
  label?: string;
  onOpen: () => void;
}

export const DateRow: React.FC<DateRowProps> = ({ domId, series, kind, neutral, draft, typeLabel, title, date, meta, answer, onAnswer, action, facts, value, selected, raised, label, onOpen }) => {
  const t = useT();
  const bg = neutral ? 'var(--muted)' : `var(--accent-${kind})`;
  const fg = neutral ? 'var(--fg)' : `var(--accent-${kind}-fg)`;
  return (
    <div
      id={domId}
      data-testid={series ? 'series-card' : 'date-row'}
      data-date={date ? date.slice(0, 10) : undefined}
      className={cn('relative rounded-[24px] px-4 py-3 flex items-start gap-3 cursor-pointer active:scale-[0.99] transition-transform', raised && 'z-10')}
      style={{
        backgroundColor: bg,
        color: fg,
        ...(draft
          ? { filter: 'saturate(0.3)', outline: `2px dashed color-mix(in srgb, ${fg} 45%, transparent)`, outlineOffset: -6 }
          : selected
            ? { outline: '2px solid var(--color-foreground)', outlineOffset: 3 }
            : null),
      }}
      onClick={onOpen}
    >
      {/* The card's button for keys and screen readers, under its own buttons: no button inside another. */}
      <button
        type="button"
        className="absolute inset-0 rounded-[24px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
        aria-labelledby={label ? undefined : `${domId}-name`}
        aria-label={label}
        aria-current={selected ? 'true' : undefined}
      />
      <DayColumn date={date} />
      <div id={`${domId}-name`} className="flex-1 min-w-0 flex flex-col gap-1.5">
        <h3 className={cn(ROW_TITLE, 'line-clamp-2')} style={{ '--longest': longestWord(title) } as React.CSSProperties}>{title}</h3>
        <DotLine parts={meta} />
        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
          <span className="inline-flex items-center gap-1 bw-label-xs whitespace-nowrap">
            <EventMark kind={kind} size={20} bare />
            {typeLabel}
          </span>
          {answer === 'in' && (
            <Fact data-testid="my-answer">
              <Check className="w-3 h-3 shrink-0" aria-hidden />
              {t("You're in")}
            </Fact>
          )}
          {answer === 'out' && (
            <Fact data-testid="my-answer">
              <X className="w-3 h-3 shrink-0" aria-hidden />
              {t("You can't make it")}
            </Fact>
          )}
          {facts}
          {value && (
            <span className="ml-auto bw-label-sm whitespace-nowrap">
              <span className="sr-only">{value.label} </span>
              {value.text}
            </span>
          )}
        </div>
        {/* Under the facts, as the possible gig's answers are: beside them it left the title and the chip no room at 360 px. */}
        {action && (
          <button
            type="button"
            data-testid="change-answer"
            // Busy, not disabled: focus stays on it.
            aria-busy={action.busy || undefined}
            onClick={(e) => {
              e.stopPropagation();
              if (!action.busy) action.onClick();
            }}
            aria-label={action.name}
            className="relative self-start mt-1 max-w-full min-h-11 px-4 py-2 rounded-full inline-flex items-center justify-center gap-1.5 bw-label-sm text-center border-[1.5px] border-current/40 cursor-pointer active:scale-[var(--press-scale,0.97)] transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            {action.busy && <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />}
            {action.label}
          </button>
        )}
      </div>
      {answer === 'ask' && onAnswer && (
        <button
          type="button"
          data-testid="answer-date"
          onClick={(e) => {
            e.stopPropagation();
            onAnswer();
          }}
          aria-label={`${t('Answer')}: ${title}`}
          className="relative self-center shrink-0 min-h-11 px-4 rounded-full bw-label-sm whitespace-nowrap bg-surface-inverse text-surface-inverse-foreground cursor-pointer active:scale-[var(--press-scale,0.97)] transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
        >
          {t('Answer')}
        </button>
      )}
    </div>
  );
};
