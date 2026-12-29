import React from 'react';
import { AlertTriangle, Check, Loader2, X } from '@/app/components/icons';
import { AlsoThatDay } from '@/app/components/event/AlsoThatDay';
import { cn } from '@/app/components/ui/utils';
import { PillButton } from '@/app/components/bw/Form';
import { AnswerPair } from '@/app/components/answers/AnswerPair';
import { PollPads, PollPadsComing } from '@/app/components/answers/PollPads';
import { MetaLine } from '@/app/components/ui/MetaLine';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';
import { useCardOpen } from '@/app/hooks/useCardOpen';
import type { OverWhy, RowState } from '@/lib/inboxAsk';
import type { GivenAnswer, RowAnswer } from '@/lib/rowAnswer';
import { useT } from '@/lib/i18n';
import { NoteText } from '@/app/components/ui/Accidentals';

/**
 * One notice of the inbox (2.0). A question has its answers on it; a tap on its
 * words opens the real thing. One answered or over says so and has no button.
 */
export interface InboxRowProps {
  state: RowState;
  icon: React.ReactNode;
  /** The kind's color, on the dot before its word. */
  dot: string;
  typeLine: string;
  time: string;
  title: string;
  /** Day, time and place as they are now: "Mon, Nov 30 · 10 PM–1 AM · Blue Lantern". */
  facts?: string;
  /** The day before it moved: "Was Fri, Nov 27". */
  was?: string;
  body?: string;
  /** What someone wrote with their answer. */
  note?: string;
  /** Something else that day: "Rooftop Session · 9 PM". */
  alsoThatDay?: string;
  /** The day a question asks about: "You're away that day". */
  askDate?: string;
  /** A repeating rehearsal: the answer is for all its dates. */
  repeats?: boolean;
  unread: boolean;
  /** An answer kept on this phone, with no signal. */
  waiting?: 'confirmed' | 'declined';
  given?: GivenAnswer;
  /** None: a line to read, nothing to open. */
  onOpen?: () => void;
  onAnswer: (a: RowAnswer) => void;
  onUndo: () => void;
  onNote?: (a: RowAnswer) => void;
  /** The answer is saved but the admins weren't told: says so, and sends the notice again. */
  onTellAdmins?: () => void;
  /** The one button of a question that needs its page. */
  openLabel?: string;
  /** The poll's dates are on their way: their place is kept. */
  reading?: boolean;
  poll?: Pick<React.ComponentProps<typeof PollPads>, 'userId' | 'onTouched' | 'touched' | 'onDone' | 'onOpen' | 'onUpdated' | 'onShowToast'>;
}

export const InboxRow: React.FC<InboxRowProps> = ({
  state, icon, dot, typeLine, time, title, facts, was, body, note, alsoThatDay, askDate, repeats, unread, waiting, given,
  onOpen, onAnswer, onUndo, onNote, onTellAdmins, openLabel, reading, poll,
}) => {
  const t = useT();
  const card = useCardOpen(onOpen);
  const Head = onOpen ? 'button' : 'div';
  // A button that turns into something else under the keyboard (the poll's dates, once read; an answer
  // given) would drop the focus out of the inbox: it stays on the row.
  const row = React.useRef<HTMLDivElement>(null);
  const held = !!row.current?.contains(document.activeElement);
  React.useLayoutEffect(() => {
    if (!held || !row.current || row.current.contains(document.activeElement)) return;
    (row.current.querySelector<HTMLElement>('[data-row-answers] button:not([disabled])') ?? row.current.querySelector<HTMLElement>('[data-card-primary]'))?.focus({ preventScroll: true });
  });
  const over: Record<OverWhy, string> = {
    cancelled: t('Canceled'),
    past: t('This date has passed'),
    free: t('The date is free again'),
    closed: t('Voting closed'),
    gone: t('No longer needed'),
  };
  const said = (answer: 'yes' | 'no', maybe: boolean) => (answer === 'no' ? t("You said you can't") : maybe ? t("You said you're free") : t("You said you're in"));
  // The words of the question asked: a possible gig is "free", never "in".
  const possible = (state.kind === 'ask' && state.ask === 'possible') || (state.kind === 'answered' && state.possible);
  const asking = !waiting && (state.kind === 'ask' || state.kind === 'poll' || state.kind === 'open');
  const status = waiting
    ? { icon: <Loader2 className="w-4 h-4 shrink-0" aria-hidden />, text: said(waiting === 'confirmed' ? 'yes' : 'no', possible) }
    : state.kind === 'answered'
      ? {
          icon: state.answer === 'yes' ? <Check className="w-4 h-4 shrink-0" aria-hidden /> : <X className="w-4 h-4 shrink-0" aria-hidden />,
          text: said(state.answer, state.possible),
        }
      : state.kind === 'voted'
        ? { icon: <Check className="w-4 h-4 shrink-0" aria-hidden />, text: t('You answered') }
        : state.kind === 'over'
          ? { icon: null, text: over[state.why] }
          : null;

  return (
    <div
      {...card}
      ref={row}
      data-inbox-row={state.kind}
      className={cn(
        '@container w-full rounded-[24px] text-foreground',
        asking || unread ? 'bg-card' : 'border border-border',
      )}
    >
      <div className={cn('flex flex-col gap-3 p-4', asking && '@min-[560px]:flex-row @min-[560px]:items-center')}>
        <Head
          {...(onOpen ? { type: 'button' as const, 'data-card-primary': true, onClick: onOpen } : {})}
          className="flex-1 min-w-0 min-h-11 text-left flex items-start gap-3 rounded-[16px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
        >
          <span aria-hidden className="w-11 h-11 rounded-full bg-background/60 dark:bg-black/25 flex items-center justify-center shrink-0 [&_svg]:w-5 [&_svg]:h-5">
            {icon}
          </span>
          <span className="flex-1 min-w-0 flex flex-col gap-1">
            {/* Narrow (a tablet's inbox beside the list, German, French): the date goes under the
                type line before a word of it is cut in two (walk 2-I I7). */}
            <span className="flex flex-wrap items-start gap-x-2">
              <span className="flex-1 basis-0 min-w-min max-w-full flex items-baseline gap-2 bw-label-xs text-muted-foreground">
                <span aria-hidden data-testid="inbox-kind-dot" className={cn('w-2 h-2 rounded-full shrink-0', state.kind === 'over' ? 'bg-muted-foreground/60' : dot)} />
                <span className="min-w-0 [overflow-wrap:break-word]"><NoteText text={typeLine} /></span>
              </span>
              <span className="ml-auto flex items-start gap-2 shrink-0">
                <span className="bw-label-xs text-muted-foreground">{time}</span>
                {unread && <span role="img" className="mt-[0.2em] w-2 h-2 rounded-full bg-destructive shrink-0" aria-label={t('Unread')} />}
              </span>
            </span>
            <span className={cn(ROW_TITLE, 'line-clamp-3')}>{title}</span>
            {facts && <MetaLine text={facts} className="bw-label-sm text-muted-foreground" />}
            {was && <span className="bw-body-sm text-muted-foreground">{was}</span>}
            {note ? (
              <span className="bw-body-sm text-foreground line-clamp-3" data-testid="inbox-note">{`“${note}”`}</span>
            ) : (
              body && <span className="bw-body-sm text-muted-foreground line-clamp-2">{body}</span>
            )}
            <AlsoThatDay what={alsoThatDay} date={askDate} className="text-foreground" testId="inbox-conflict" />
            {status && (
              <span className="flex items-center gap-1.5 pt-1 bw-label-sm text-foreground" data-testid={waiting ? 'inbox-answer-sending' : 'inbox-row-status'}>
                {status.icon}
                <span className="min-w-0">{status.text}</span>
              </span>
            )}
          </span>
        </Head>
        {onTellAdmins && (
          <div className="flex flex-wrap items-center justify-between gap-3 min-w-0" data-card-ignore data-testid="inbox-untold">
            <span className="flex items-start gap-2 bw-body-sm text-foreground min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
              <span className="min-w-0">{t('The admins weren’t told yet')}</span>
            </span>
            <PillButton size="md" variant="outline" fullWidth={false} className="ml-auto" onClick={onTellAdmins} aria-label={`${t('Try again')}: ${title}`}>
              {t('Try again')}
            </PillButton>
          </div>
        )}
        {asking && (
          <div data-row-answers className="min-w-0 @min-[560px]:w-[280px] @min-[560px]:shrink-0">
            {state.kind === 'ask' ? (
              <AnswerPair ask={state.ask} subject={title} given={given} onAnswer={onAnswer} onUndo={onUndo} onNote={onNote} repeats={repeats} />
            ) : state.kind === 'poll' && state.poll && poll ? (
              <PollPads poll={state.poll} {...poll} />
            ) : (
              openLabel && (state.kind === 'poll' && reading ? (
                <PollPadsComing label={openLabel} name={title} onOpen={onOpen!} />
              ) : (
                <PillButton size="md" onClick={onOpen} data-card-ignore aria-label={`${openLabel}: ${title}`}>
                  {openLabel}
                </PillButton>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
