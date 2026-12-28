/**
 * Rhythm (3.27) and Phrase (3.28) in the bar's tools: what `useBars` puts under
 * the bar's name, and the button that opens the rhythm.
 */
import React from 'react';
import { RhythmMarks } from '@/app/components/score/RhythmMarks';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useT } from '@/lib/i18n';
import type { ChartBar, SongChart } from '@/lib/ireal';
import { phraseAt, type Phrase } from '@/lib/phrase';
import { asPhrase, readRhythm, sayRhythm } from '@/lib/rhythm';
import { scoreBarIndex } from '@/lib/score/parts';
import { bandScore } from '@/lib/score/stage';
import { scoreText, useSongScore } from '@/lib/score/store';
import { chartFits, staffAt } from '@/lib/songPage/barMusic';
import { editBar } from '@/lib/songPage/build';
import { phrasesInKey } from '@/lib/transpose';
import { cn } from '@/app/components/ui/utils';
import { PhraseBox } from './PhraseBox';
import { RhythmBox } from './RhythmBox';

export interface BarMusicProps {
  chart: SongChart;
  /** The bar picked: section, bar. */
  at: readonly [number, number];
  /** Changes a bar of that section: the one picked, or `bar` (the one that carries the phrase over it). */
  change: (f: (b: ChartBar) => ChartBar, bar?: number) => void;
  wide: boolean;
  /** The song being edited: its tempo to play at, its digital score to take bars from, its key and words to measure it by. */
  song?: { id?: string | null; band_id?: string | null; bpm?: number | string | null; key?: string | null; lyrics?: string | null };
  /** "Make it a phrase": the tools show Phrase. */
  onPhrase?: () => void;
  /** Phrase: where its line goes when it isn't over the keys. */
  lineAt?: HTMLElement | null;
}

/** `bar` with a field set, or taken out. */
const withField = <K extends 'rhythm' | 'phrase'>(key: K, value: ChartBar[K]) => (bar: ChartBar): ChartBar => {
  const next = { ...bar, [key]: value };
  if (value === undefined) delete next[key];
  return next;
};
const tempo = (chart: SongChart, song?: BarMusicProps['song']) => Number(song?.bpm) || chart.bpm || undefined;

/** The chords row's way to the rhythm: the word, or the figures the bar has. */
export const RhythmButton: React.FC<{ rhythm?: string; onClick: () => void; className?: string }> = ({ rhythm, onClick, className }) => {
  const t = useT();
  const word = t('Rhythm', { context: 'figures' });
  return (
    <button type="button" data-rhythm-open aria-label={rhythm ? t('Rhythm: {figures}', { figures: sayRhythm(readRhythm(rhythm), t) }) : word} onClick={onClick}
      className={cn('h-11 min-w-11 px-4 shrink-0 rounded-full border-[1.5px] border-foreground inline-flex items-center justify-center bw-label-md normal-case', className)}>
      {rhythm ? <RhythmMarks rhythm={rhythm} height={22} decorative /> : word}
    </button>
  );
};

export const RhythmPad: React.FC<BarMusicProps> = ({ chart, at: [s, b], change, song, onPhrase }) => {
  const t = useT();
  const bar = chart.sections[s]?.bars[b];
  const [full, setFull] = React.useState(false);
  if (!bar) return null;
  const staff = staffAt(chart, s, b, 1, 'drums');
  const put = (f: (x: ChartBar) => ChartBar) => {
    const ok = chartFits(editBar(chart, s, b, f));
    setFull(!ok);
    if (ok) change(f);
    return ok;
  };
  // A bar under a phrase already has its notes there.
  const free = phraseAt(chart.sections[s].bars, b) < 0;
  return (
    <>
      <RhythmBox key={`${s}:${b}`} value={bar.rhythm} staff={staff} bpm={tempo(chart, song)} onChange={(x) => put(withField('rhythm', x))}
        onPhrase={onPhrase && free ? () => { if (put((x) => withField('phrase', asPhrase(readRhythm(bar.rhythm), staff))(withField('rhythm', undefined)(x)))) onPhrase(); } : undefined} />
      {full && <p role="alert" className="bw-body-sm">{t('The chart has no room left. Take a phrase out, or write a shorter one.')}</p>}
    </>
  );
};

const PLAYER_KEY = 'bw-phrase-player';
const lastPlayer = () => { try { return localStorage.getItem(PLAYER_KEY) || 'Guitar'; } catch { return 'Guitar'; } };

/** Any bar of a phrase opens it, and the panel stays on the bar that carries it while its bars change. */
export const PhrasePad: React.FC<BarMusicProps> = (props) => <Carried key={props.at.join(':')} {...props} />;

const Carried: React.FC<BarMusicProps> = ({ chart: draft, at: [s, b], change, wide, song, lineAt }) => {
  const chart = phrasesInKey(draft);
  const [player, setPlayer] = React.useState(lastPlayer);
  const userId = useOptionalAuth()?.user?.id;
  const digital = useSongScore(song?.band_id, song?.id);
  const [j] = React.useState(() => { const over = phraseAt(chart.sections[s]?.bars ?? [], b); return over < 0 ? b : over; });
  const bars = chart.sections[s]?.bars;
  if (!bars?.[j]) return null;
  const onChange = (p?: Phrase) => {
    const f = withField('phrase', p);
    if (p && !chartFits(editBar(chart, s, j, f))) return false;
    change(f, j);
    return true;
  };
  return (
    <PhraseBox
      chart={chart}
      at={[s, j]}
      wide={wide}
      lineAt={lineAt}
      bpm={tempo(chart, song)}
      score={digital ? () => scoreText(userId, digital.path) : undefined}
      scoreShift={digital ? (bandScore(digital, { key: song?.key, chart: draft, lyrics: song?.lyrics }).shift ?? 0) : undefined}
      measure={digital?.form ? (scoreBarIndex(chart, digital.form)?.(s, j) ?? undefined) : undefined}
      onChange={onChange}
      player={player}
      onPlayer={(x) => { setPlayer(x); try { localStorage.setItem(PLAYER_KEY, x); } catch { /* this time only */ } }}
    />
  );
};
