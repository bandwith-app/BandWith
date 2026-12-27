/**
 * App 2.0 · Calendar: one coming date as a compact card in its event colour
 * (the whole card was about 220 px tall: the next date was two screens down).
 * Left the day, then the title, the time and place, and one line of facts:
 * what it is, my answer, who is in. A date still waiting for my answer has
 * the button that gives it.
 */
import React from 'react';
import { Check, Loader2, X } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { BandDot, EventMark, type EventKind } from '@/app/components/bw';
import { Facts } from '@/app/components/strong/Facts';
import { WordsBeside } from '@/app/components/bw/WordsBeside';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';
import type { BandColor } from '@/lib/bandColor';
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
    <span data-part="date" data-date-col className="w-10 shrink-0 flex flex-col items-center gap-1 leading-none pt-0.5">
      <span className="bw-label-xs">{ok ? dateName(d!, { weekday: 'short' }) : t('TBD')}</span>
      <span className="[font-family:var(--font-display)] font-bold text-[26px] leading-none tabular-nums">{ok ? String(d!.getDate()).padStart(2, '0') : '–'}</span>
    </span>
  );
};

/** "Today · 9 PM–12 AM · Rooftop Bar" on one line, or more: each part whole, never cut. */
export const DotLine: React.FC<{ parts: (string | null | undefined | false)[]; className?: string }> = ({ parts, className }) => (
  // Words only: a tap on them goes to the card's button under them (its parts are positioned, so they would stand over it).
  <Facts className={cn('bw-label-sm pointer-events-none', className)}>
    {parts.filter((p): p is string => !!p).map((p, i) => (
      <span key={i} className="min-w-0 max-w-full">
        <span data-name="" className="block [overflow-wrap:break-word]">{p.replace(/(\d) ([AP]M)\b/g, '$1\u00a0$2')}</span>
      </span>
    ))}
  </Facts>
);

/** One fact of a card ("4 of 5 in"), a word among `Facts`: never a pill, that is what a button looks like. It goes down whole; wider than the row, it takes two lines and is never cut. */
export const Fact: React.FC<{ children: React.ReactNode; className?: string } & React.HTMLAttributes<HTMLSpanElement>> = ({ children, className, ...rest }) => (
  <span
    {...rest}
    className={cn('inline-flex items-center gap-1 max-w-full', className)}
  >
    {children}
  </span>
);

/** Whose date it is, where bands are mixed: its calm mark and its name. */
export const BandFact: React.FC<{ name: string; color?: BandColor }> = ({ name, color }) => (
  <Fact data-band-chip className="gap-1.5">
    {color && <BandDot color={color} />}
    <span data-name="" className="min-w-0 [overflow-wrap:break-word]">{name}</span>
  </Fact>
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
  /** More facts after the answer (who is in, the band…): each one a `Fact`. */
  facts?: React.ReactNode;
  /** After the facts, the one thing to press there (what is missing). */
  todo?: React.ReactNode;
  /** At the end of the facts: the fee. `quiet`: words in its place ("No fee set"), one more fact, so long ones wrap instead of cutting the others. */
  value?: { label?: string; text: string; quiet?: boolean };
  selected?: boolean;
  /** A list is open under this card: it lies over the cards below, also while a finger is down. */
  raised?: boolean;
  /** Read instead of the card's text. */
  label?: string;
  onOpen: () => void;
}

export const DateRow: React.FC<DateRowProps> = ({ domId, series, kind, neutral, draft, typeLabel, title, date, meta, answer, onAnswer, action, facts, todo, value, selected, raised, label, onOpen }) => {
  const t = useT();
  const bg = neutral ? 'var(--muted)' : `var(--accent-${kind})`;
  const fg = neutral ? 'var(--fg)' : `var(--accent-${kind}-fg)`;
  const asks = answer === 'ask' && !!onAnswer;
  return (
    <div
      id={domId}
      data-testid={series ? 'series-card' : 'date-row'}
      data-date={date ? date.slice(0, 10) : undefined}
      data-asks={asks ? '' : undefined}
      className={cn('relative rounded-[24px] px-4 py-3 flex items-start gap-3 cursor-pointer active:scale-[0.99] transition-transform', asks && 'flex-wrap', raised && 'z-10')}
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
      {/* Answer stands beside the words while its names have the room to be whole, else under them. */}
      <WordsBeside id={`${domId}-name`} on={asks} lead={52} className="flex flex-col gap-1.5">
        <h3 data-name="" className={cn(ROW_TITLE, '[overflow-wrap:break-word]')} style={{ '--longest': longestWord(title) } as React.CSSProperties}>{title}</h3>
        <DotLine parts={meta} />
        {/* What is missing stands beside the facts while there is room, else under them. */}
        <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
          <div data-part="facts" className="grow min-w-0 max-w-full flex flex-wrap items-end gap-x-3 gap-y-1">
            {/* The amount goes under them when their longest word has no room beside it. */}
            <Facts className="grow basis-0 min-w-min bw-label-sm pointer-events-none">
              <span className="inline-flex items-center gap-1.5 max-w-full">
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
              {value?.quiet && <Fact data-testid="no-fee">{value.text}</Fact>}
            </Facts>
            {value && !value.quiet && (
              <span className="shrink-0 ml-auto bw-label-md whitespace-nowrap">
                {value.label && <span className="sr-only">{value.label} </span>}
                {value.text}
              </span>
            )}
          </div>
          {todo}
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
      </WordsBeside>
      {asks && (
        <button
          type="button"
          data-testid="answer-date"
          onClick={(e) => {
            e.stopPropagation();
            onAnswer?.();
          }}
          aria-label={`${t('Answer')}: ${title}`}
          className="relative self-center ml-auto shrink-0 min-h-11 px-4 rounded-full bw-label-sm whitespace-nowrap bg-surface-inverse text-surface-inverse-foreground cursor-pointer active:scale-[var(--press-scale,0.97)] transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
        >
          {t('Answer')}
        </button>
      )}
    </div>
  );
};
