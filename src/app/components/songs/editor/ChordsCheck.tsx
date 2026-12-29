import React from 'react';
import { AlertTriangle, Music2 } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw';
import type { SongDraft } from '@/lib/songDraft';
import { useT } from '@/lib/i18n';
import { chordLabel, keyLabel } from '@/lib/ireal';
import { applyKeyFix, checkChartKey, checkKey, chordsMissingFromChart, guessKey, soundsLike, type KeyCheck } from '@/lib/songFormat';
import { chartChords } from '@/lib/keyMove';
import { foldSemitones, parseKey, transposeChart } from '@/lib/transpose';
import { EditorNote } from './parts';
import { useSuggesting } from './suggesting';

/** A key's major tonic: C for Am. */
const tonic = (k: { pc: number; minor: boolean }) => (k.minor ? (k.pc + 3) % 12 : k.pc);

/** Songs whose key was offered and refused: not asked again on the other page, nor when the song is opened again, until the app restarts. */
const refused = new Set<string>();

/** "In another key" answered Not now: kept on this device, so a song written that way on purpose isn't told again. A number, never the title. */
const KEPT = 'bw-chords-as-written';
const mark = (s: string) => [...s].reduce((n, c) => (Math.imul(n, 31) + c.codePointAt(0)!) | 0, 7);
const readKept = (): number[] => {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEPT) || '[]');
    return Array.isArray(kept) ? kept : [];
  } catch {
    return [];
  }
};
function keepAsWritten(id: number) {
  refused.add(String(id));
  try {
    localStorage.setItem(KEPT, JSON.stringify([...readKept().filter((x) => x !== id), id].slice(-300)));
  } catch {
    /* kept until the app restarts */
  }
}

/**
 * Do the chords on the words, the chart and the song's key say the same? If one
 * of them is only in another key, that is said, with the way to move it: a list
 * of chords would hide it. A song with no key yet is offered the one its chords
 * say, when they do; it is never set alone. `text`: the words to look at (they wait while written).
 */
export const ChordsCheck: React.FC<{ draft: SongDraft; text?: string; onChange: (to: Partial<SongDraft>) => void }> = ({ draft, text = draft.lyrics, onChange }) => {
  const t = useT();
  const { chart, key } = draft;
  const words = React.useMemo(() => checkKey(text, key || null, chart?.key), [text, key, chart?.key]);
  const bars = React.useMemo(() => (words ? null : checkChartKey(text, key || null, chart)), [words, text, key, chart]);
  // An admin's answer to a suggestion has the words and the chart only: no key to set there.
  const suggest = useSuggesting();
  const [, again] = React.useReducer((n: number) => n + 1, 0);
  const keyless = !key && !chart?.key && (!suggest || !!suggest.details);
  const like = React.useMemo(() => (keyless ? soundsLike(text) : null), [keyless, text]);
  const missing = React.useMemo(() => (words || bars ? [] : chordsMissingFromChart(text, chart)), [words, bars, text, chart]);
  const idOf = (what: 'words' | 'chart', fix: KeyCheck) => mark(`${what}|${draft.title}|${draft.artist}|${fix.found}|${fix.expected}`);
  const left = (id: number) => refused.has(String(id)) || readKept().includes(id);
  const note = (id: number, fix: KeyCheck, said: string, move: () => void) => (
    <EditorNote
      icon={<Music2 aria-hidden />}
      action={
        <span className="flex flex-wrap gap-2">
          <PillButton size="sm" variant="outline" fullWidth={false} onClick={move}>
            {t('Transpose {n}', { n: `${fix.semitones > 0 ? '+' : '−'}${Math.abs(fix.semitones)}` })}
          </PillButton>
          <PillButton size="sm" variant="ghost" fullWidth={false} onClick={() => (keepAsWritten(id), again())}>
            {t('Not now')}
          </PillButton>
        </span>
      }
    >
      {said}
    </EditorNote>
  );
  if (words && left(idOf('words', words))) return null;
  if (bars && left(idOf('chart', bars))) return null;
  if (words) {
    const vars = { found: words.found, expected: key || keyLabel(chart?.key) || words.expected };
    // A chart off by the same goes with the words, in the one tap (walk 2-D2).
    const bars = chart ? guessKey(chartChords(chart)) : null;
    const together = bars && parseKey(vars.expected) && foldSemitones(tonic(parseKey(vars.expected)!) - tonic(bars)) === words.semitones;
    return note(idOf('words', words), words, t('The chords on the words sound in {found}, the song is in {expected}.', vars), () => onChange({ lyrics: applyKeyFix(draft.lyrics, words), ...(together ? { chart: transposeChart(chart!, words.semitones) } : {}) }));
  }
  if (bars && chart) return note(idOf('chart', bars), bars, t('The chart is in {found}, the song is in {expected}.', { found: bars.found, expected: key || bars.expected }), () => onChange({ chart: transposeChart(chart, bars.semitones) }));
  const asked = `${draft.title}|${like}`;
  const offer = like && !refused.has(asked) && (
    <EditorNote
      icon={<Music2 aria-hidden />}
      action={
        <span className="flex flex-wrap gap-2">
          <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => onChange({ key: like })}>
            {t('Use it', { context: 'key' })}
          </PillButton>
          <PillButton size="sm" variant="ghost" fullWidth={false} onClick={() => (refused.add(asked), again())}>
            {t('Not now')}
          </PillButton>
        </span>
      }
    >
      {t('Sounds like {key}. Use it as the key?', { key: keyLabel(like) ?? like })}
    </EditorNote>
  );
  if (offer) return offer;
  if (!missing.length) return null;
  return <EditorNote icon={<AlertTriangle aria-hidden />}>{t('On the words but not in the chart: {chords}', { chords: missing.map(chordLabel).join(', ') })}</EditorNote>;
};
