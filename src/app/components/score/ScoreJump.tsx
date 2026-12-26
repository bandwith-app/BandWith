import React from 'react';
import { FormSheet } from '@/app/components/bw';
import { useT } from '@/lib/i18n';
import type { ScoreForm } from '@/lib/score/parts';

/**
 * Whoever leads, while the song plays or is paused: moves the band to a chart
 * cell ("section:bar"), like holding that bar. Null for everyone else.
 * Given by StageFollow's FollowArea.
 */
export const ScoreJumpContext = React.createContext<((cell: string) => boolean) | null>(null);

/** In Live: opens the song's words, which follow when its score can't (ScorePane says so). Given by Stage mode. */
export const ScoreWordsContext = React.createContext<(() => void) | null>(null);

/** The bar numbers printed in a score, by measure: "0" or "X1" for a pickup, as its first part has them. */
export function barNumbers(xml: string): string[] {
  const from = xml.search(/<part\s/);
  const to = xml.indexOf('</part>', from);
  return from < 0 || to < 0 ? [] : [...xml.slice(from, to).matchAll(/<measure\b[^>]*?\bnumber\s*=\s*["']([^"']*)["']/g)].map((m) => m[1]);
}

/** The chart cell a measure of the file is. */
function cellOf(form: ScoreForm, measure: number): string | null {
  let n = 0;
  for (const [s, section] of form.chart.sections.entries()) for (let b = 0; b < section.bars.length; b++) if (form.measures[n++] === measure) return `${s}:${b}`;
  return null;
}

/** The chart cell a printed bar number is; null when the score hasn't got it. */
export function cellOfBar(form: ScoreForm, numbers: string[], bar: string): string | null {
  const measure = numbers.indexOf(String(Number(bar)));
  return measure < 0 ? null : cellOf(form, measure);
}

/** The letters of the score, each with the cell the song follows there (`form`): the song's own chart may have no letters. */
export function scoreLetters(score: ScoreForm, form: ScoreForm): { label: string; cell: string }[] {
  let n = 0;
  return score.chart.sections.flatMap((s) => {
    const cell = s.bars.length ? cellOf(form, score.measures[n]) : null;
    n += s.bars.length;
    return s.label && cell ? [{ label: s.label, cell }] : [];
  });
}

/** "From B!": the letters of the score, or a bar number, and the whole band is there. */
export const ScoreJumpSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  title?: string;
  /** The score's own form, with its letters. */
  score: ScoreForm;
  /** The bars the song follows (followedForm). */
  form: ScoreForm;
  xml: string;
  jump: (cell: string) => boolean;
}> = ({ open, onClose, title, score, form, xml, jump }) => {
  const t = useT();
  const numbers = React.useMemo(() => barNumbers(xml), [xml]);
  const [bar, setBar] = React.useState('');
  const [missing, setMissing] = React.useState<'bar' | 'now' | null>(null);
  React.useEffect(() => {
    if (!open) return;
    setBar('');
    setMissing(null);
  }, [open]);
  const letters = scoreLetters(score, form);
  const last = numbers[numbers.length - 1];
  const go = (cell: string | null) => {
    if (!cell || !jump(cell)) {
      setMissing(cell ? 'now' : 'bar');
      return;
    }
    onClose();
  };
  return (
    <FormSheet
      open={open}
      onClose={onClose}
      overline={title}
      title={t('Take everyone to')}
      zIndex={140}
      primary={{ label: bar ? t('Go to bar {n}', { n: bar }) : t('Go to bar'), onClick: () => go(cellOfBar(form, numbers, bar)), disabled: !bar }}
    >
      <div className="flex flex-col gap-5">
        {letters.length > 0 && (
          <div role="group" aria-label={t('Parts of the song')} className="flex flex-wrap gap-2">
            {letters.map((l) => (
              <button
                key={l.cell}
                type="button"
                onClick={() => go(l.cell)}
                className="min-h-14 min-w-14 max-w-full px-5 rounded-full border border-sheet-foreground/30 bw-body-lg font-semibold truncate"
              >
                {l.label}
              </button>
            ))}
          </div>
        )}
        <label className="flex flex-col gap-2">
          <span className="bw-label-md">{t('Bar number')}</span>
          <input
            value={bar}
            onChange={(e) => {
              setBar(e.target.value.replace(/\D/g, '').slice(0, 4));
              setMissing(null);
            }}
            onKeyDown={(e) => e.key === 'Enter' && bar && go(cellOfBar(form, numbers, bar))}
            inputMode="numeric"
            enterKeyHint="go"
            className="min-h-14 w-full rounded-[16px] bg-sheet-foreground/[0.08] px-4 bw-body-lg"
          />
          <span className="bw-body-sm text-sheet-foreground/70" role={missing ? 'alert' : undefined}>
            {missing === 'now' ? t('Not possible now: the song isn’t playing, or this version skips that part.') : missing ? t('Bar {n} isn’t in this score.', { n: bar }) : last ? t('This score ends at bar {n}.', { n: last }) : null}
          </span>
        </label>
      </div>
    </FormSheet>
  );
};
