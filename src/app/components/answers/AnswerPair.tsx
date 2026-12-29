import React, { useEffect, useRef, useState } from 'react';
import { Check, Loader2, RotateCcw, X } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { RollNumber } from '@/app/components/strong/RollNumber';
import { everyDateLine, oneDateLine } from '@/lib/everyDate';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { shortNight } from '@/lib/oneNight';
import type { GivenAnswer, RowAnswer } from '@/lib/rowAnswer';

/**
 * The two answers to "can you play?", on the row that asks (Home's Your turn,
 * the inbox). Two word pairs in the whole app: "I'm in / I can't" for a booked
 * date, "I'm free / I can't" for a possible one. One tap answers; for 10 s the
 * same place says the answer and offers Undo.
 */
export type AskKind = 'booked' | 'possible';

export const AnswerPair: React.FC<{
  ask: AskKind;
  /** What it is about, for screen readers: "I'm in: Jazz Club Night". */
  subject: string;
  given?: GivenAnswer;
  onAnswer: (answer: RowAnswer) => void;
  onUndo: () => void;
  /** A note to write with the answer. */
  onNote?: (answer: RowAnswer) => void;
  /** Home: the check answers the tap, the seconds roll. */
  strong?: boolean;
  /** A repeating rehearsal: one answer for all its dates, said before it and after. */
  repeats?: boolean;
}> = ({ ask, subject, given, onAnswer, onUndo, onNote, strong, repeats }) => {
  const t = useT();
  const undoRef = useRef<HTMLButtonElement | null>(null);
  const yesRef = useRef<HTMLButtonElement | null>(null);
  const tapped = useRef(false);
  const waiting = given?.state === 'waiting';
  // The button pressed is gone: the keyboard goes on to Undo, and back to the answers after it.
  useEffect(() => {
    if (!tapped.current) return;
    tapped.current = false;
    (waiting ? undoRef : yesRef).current?.focus({ preventScroll: true });
  }, [waiting]);

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!waiting) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [waiting, given?.dueAt]);

  const act = (fn: () => void) => () => {
    tapped.current = true;
    haptic.selection();
    fn();
  };
  const yes = ask === 'possible' ? t("I'm free") : t("I'm in");
  const said =
    given?.night ? (given.answer === 'no' ? t("You can't make {date}", { date: shortNight(given.night) }) : t("You're in on {date}", { date: shortNight(given.night) }))
    : given?.answer === 'no' ? t("You said you can't") : ask === 'possible' ? t("You said you're free") : t("You said you're in");
  const pill = 'min-w-0 px-3 whitespace-normal leading-tight h-auto min-h-11 py-2';

  return (
    <div className="flex flex-col gap-2 min-w-0" data-card-ignore data-testid="answer-pair">
      {/* Always there, so a screen reader hears it fill. */}
      <p role="status" className={given ? 'flex items-center gap-2 bw-label-sm text-foreground' : 'sr-only'}>
        {given && (
          <>
            {strong && given.answer === 'yes' ? (
              <span aria-hidden className="bw-check-disc w-7 h-7 shrink-0 rounded-full bg-primary text-primary-foreground flex items-center justify-center">
                <Check className="bw-check-draw w-4 h-4" />
              </span>
            ) : given.answer === 'yes' ? <Check className="w-4 h-4 shrink-0" aria-hidden /> : <X className="w-4 h-4 shrink-0" aria-hidden />}
            <span className="min-w-0">{said}</span>
          </>
        )}
      </p>
      {repeats && <p className="bw-body-sm">{!given ? oneDateLine() : given.night ? t('Only this date: you’re in for the others.') : everyDateLine()}</p>}
      {!given ? (
        <div className="grid grid-cols-2 gap-2" role="group" aria-label={subject}>
          <PillButton ref={yesRef} size="md" className={pill} aria-label={`${yes}: ${subject}`} onClick={act(() => onAnswer('yes'))}>
            {yes}
          </PillButton>
          <PillButton size="md" variant="outline" className={pill} aria-label={`${t("I can't")}: ${subject}`} onClick={act(() => onAnswer('no'))}>
            {t("I can't")}
          </PillButton>
        </div>
      ) : waiting ? (
        <div className="grid grid-cols-2 gap-2">
          <PillButton
            ref={undoRef}
            size="md"
            variant="dark"
            className={pill}
            icon={<RotateCcw className="w-4 h-4 shrink-0" />}
            aria-label={`${t('Undo')}: ${subject}`}
            onClick={act(onUndo)}
          >
            {t('Undo')}
            <span aria-hidden className="tabular-nums opacity-70">
              {strong ? <RollNumber value={Math.max(0, Math.ceil((given.dueAt - now) / 1000))} /> : Math.max(0, Math.ceil((given.dueAt - now) / 1000))}
            </span>
          </PillButton>
          {onNote && (
            <PillButton size="md" variant="outline" className={pill} onClick={() => onNote(given.answer)}>
              {t('Add a note')}
            </PillButton>
          )}
        </div>
      ) : (
        <p className="min-h-11 flex items-center gap-2 bw-label-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" aria-hidden />
          {t('Sending…')}
        </p>
      )}
    </div>
  );
};
