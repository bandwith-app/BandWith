import React from 'react';
import { PillButton, PillField } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { SIGN_MAX } from '@/lib/songPage/bandMarks';
import { BAR_SIGNS, isRoadMap, SECTION_SIGNS } from '@/lib/songPage/charts';
import { signText } from '@/lib/songPage/signWords';
import { SideRow } from './parts';

/** Which of a few things the pad changes: the one in use is full. */
export const Segments = <T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: readonly (readonly [T, string])[] }) => {
  const t = useT();
  return (
    <span role="group" aria-label={t('What to change')} className="flex max-w-full overflow-x-auto scrollbar-hide rounded-full bg-card p-1">
      {tabs.map(([v, l]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={cn('relative min-h-9 px-3 rounded-full bw-label-sm whitespace-nowrap after:absolute after:-inset-1 after:content-[""]', value === v ? 'bg-foreground text-background' : 'text-muted-foreground')}
        >
          {l}
        </button>
      ))}
    </span>
  );
};

/**
 * One pad for the band's signs, over a word, a bar or a whole section: the
 * ready ones (the same one again takes it off), and the band's own words. A
 * repeat written by hand is sent where it changes what is played.
 */
export const SignPad: React.FC<{
  whole: boolean;
  /** What is written there now, besides a hold. */
  t?: string;
  hold?: boolean;
  /** What to do for "D.S." or "2x": the road map isn't a sign. */
  road: string;
  onSet: (t?: string) => void;
  onHold: () => void;
  onDone: () => void;
}> = ({ whole, t: now, hold, road, onSet, onHold, onDone }) => {
  const t = useT();
  const ready = whole ? SECTION_SIGNS : BAR_SIGNS;
  const own = now && !ready.includes(now) ? signText(now, t) : '';
  const [note, setNote] = React.useState(own);
  const [bad, setBad] = React.useState(false);
  React.useEffect(() => {
    setNote(own);
    setBad(false);
  }, [own]);
  const waits = note.trim() !== own;
  const write = () => {
    const x = note.trim();
    if (x && isRoadMap(x)) return setBad(true);
    // Written by hand, a ready one is the ready one: it is said in every language.
    if (waits) onSet(x ? (ready.find((r) => signText(r, t).toLowerCase() === x.toLowerCase()) ?? x) : undefined);
  };
  return (
    <>
      <SideRow role="group" aria-label={t('Signs for the band')} className="-mx-4 px-4">
        {ready.map((x) => {
          const on = x === 'Hold' ? !!hold : now === x;
          return (
            <button
              key={x}
              type="button"
              aria-pressed={on}
              onClick={() => (x === 'Hold' ? onHold() : onSet(on ? undefined : x))}
              className={cn('h-11 min-w-11 px-4 rounded-full shrink-0 border-[1.5px] border-foreground bw-label-md normal-case whitespace-nowrap', on && 'bg-foreground text-background')}
            >
              {signText(x, t)}
            </button>
          );
        })}
      </SideRow>
      <form
        data-done-row
        className="flex items-start gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          write();
        }}
      >
        <PillField
          className="flex-1 min-w-0"
          label={t('Your own words')}
          hideLabel
          maxLength={SIGN_MAX}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setBad(false);
          }}
          placeholder={whole ? t('e.g. guitar solo') : t('e.g. drums only')}
          error={bad ? road : undefined}
          autoComplete="off"
          enterKeyHint="done"
        />
        <span className="mt-1">
          {waits ? (
            <PillButton type="submit" size="md" variant="dark" fullWidth={false}>
              {t('Add')}
            </PillButton>
          ) : (
            <PillButton size="md" variant="outline" fullWidth={false} onClick={onDone}>
              {t('Done')}
            </PillButton>
          )}
        </span>
      </form>
    </>
  );
};
