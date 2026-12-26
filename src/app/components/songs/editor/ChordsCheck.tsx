import React from 'react';
import { AlertTriangle, Music2 } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw';
import type { SongDraft } from '@/lib/songDraft';
import { useT } from '@/lib/i18n';
import { chordLabel, keyLabel } from '@/lib/ireal';
import { applyKeyFix, checkChartKey, checkKey, chordsMissingFromChart, type KeyCheck } from '@/lib/songFormat';
import { transposeChart } from '@/lib/transpose';
import { EditorNote } from './parts';

/**
 * Do the chords on the words, the chart and the song's key say the same? If one
 * of them is only in another key, that is said, with the way to move it: a list
 * of chords would hide it. `text`: the words to look at (they wait while written).
 */
export const ChordsCheck: React.FC<{ draft: SongDraft; text?: string; onChange: (to: Partial<SongDraft>) => void }> = ({ draft, text = draft.lyrics, onChange }) => {
  const t = useT();
  const { chart, key } = draft;
  const words = React.useMemo(() => checkKey(text, key || null, chart?.key), [text, key, chart?.key]);
  const bars = React.useMemo(() => (words ? null : checkChartKey(text, key || null, chart)), [words, text, key, chart]);
  const missing = React.useMemo(() => (words || bars ? [] : chordsMissingFromChart(text, chart)), [words, bars, text, chart]);
  const note = (fix: KeyCheck, said: string, move: () => void) => (
    <EditorNote
      icon={<Music2 aria-hidden />}
      action={
        <PillButton size="sm" variant="outline" fullWidth={false} onClick={move}>
          {t('Transpose {n}', { n: `${fix.semitones > 0 ? '+' : '−'}${Math.abs(fix.semitones)}` })}
        </PillButton>
      }
    >
      {said}
    </EditorNote>
  );
  if (words) {
    const vars = { found: words.found, expected: key || keyLabel(chart?.key) || words.expected };
    return note(words, t('The chords on the words sound in {found}, the song is in {expected}.', vars), () => onChange({ lyrics: applyKeyFix(draft.lyrics, words) }));
  }
  if (bars && chart) return note(bars, t('The chart is in {found}, the song is in {expected}.', { found: bars.found, expected: key || bars.expected }), () => onChange({ chart: transposeChart(chart, bars.semitones) }));
  if (!missing.length) return null;
  return <EditorNote icon={<AlertTriangle aria-hidden />}>{t('On the words but not in the chart: {chords}', { chords: missing.map(chordLabel).join(', ') })}</EditorNote>;
};
