import React from 'react';
import { AlertTriangle, Copy, Music2, Upload } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw';
import { VoiceLegend } from '@/app/components/ui/VoiceParts';
import { useFlag } from '@/lib/appFlags';
import { useT } from '@/lib/i18n';
import { chordLabel, keyLabel } from '@/lib/ireal';
import { applyKeyFix, checkKey, chordsMissingFromChart, normalizeLyrics } from '@/lib/songFormat';
import { applyVoiceSuggestions, songVoiceParts } from '@/lib/voiceParts';
import type { ImportedSong } from '@/lib/songImport';
import { useOnlyMine } from '@/lib/songBand';
import type { SongEdit } from '../useSongEdit';
import { useVoiceSuggestions } from '../useVoiceSuggestions';
import { VoiceAssignmentScope } from '../WhoSingsWhat';
import { FindPaste } from './FindPaste';
import { EditorNote, OpenRow } from './parts';
import type { WordsBox } from './useWordsBox';

const letters = (s: string) => s.replace(/\s+/g, '');

/** The words and the chords on them, written on one page. */
export const EditorWords: React.FC<{
  edit: SongEdit;
  words: WordsBox;
  onChange: (lyrics: string) => void;
  onPaste: (song: ImportedSong) => void;
  onImport: () => void;
  /** The song has no chart: one can be added from here. */
  onChart?: () => void;
}> = ({ edit, words, onChange, onPaste, onImport, onChart }) => {
  const t = useT();
  const mine = useOnlyMine();
  const voicesOn = useFlag('voice_parts');
  const { draft, loaded } = edit;
  const [hintOff, setHintOff] = React.useState(false);
  const has = !!draft.lyrics.trim();
  // What is said over the words waits while they are written: nothing moves under the caret.
  const still = React.useRef(draft.lyrics);
  if (!words.focused && !words.placing) still.current = draft.lyrics;
  const text = still.current;
  const hints = useVoiceSuggestions(text, hintOff);
  const parts = React.useMemo(() => songVoiceParts(normalizeLyrics(text)), [text]);
  const missing = React.useMemo(() => chordsMissingFromChart(text, draft.chart), [text, draft.chart]);
  const keyFix = React.useMemo(() => checkKey(text, draft.key || null, draft.chart?.key), [text, draft.key, draft.chart?.key]);
  const untidy = React.useMemo(() => letters(normalizeLyrics(text)) !== letters(text), [text]);
  const help = !has
    ? [t('Chords in the text go on their words.')]
    : words.placing
      ? [words.head ? null : t('Tap another word to put a chord there. Done goes back to writing.')]
      : [voicesOn && (mine ? t('Select words to mark who sings them.') : t('Select words to mark them for the band.')), words.hasChords ? t('Tap a chord to change it.') : t('Chord puts one on a word.')];
  return (
    <VoiceAssignmentScope songId={loaded.id || undefined} songTitle={draft.title} lyrics={draft.lyrics} savedLyrics={loaded.lyrics}>
      <div data-editor-step="words" className="flex flex-col gap-4 max-w-3xl">
        <div className="flex flex-col gap-2">
          <FindPaste title={draft.title} artist={draft.artist} has={has} onPaste={onPaste} timesFor={edit.timesFor} onImport={onImport} />
          <p role="status" className="bw-body-sm text-muted-foreground min-h-10">
            {help.filter(Boolean).join(' ')}
          </p>
        </div>
        {parts.length > 0 && <VoiceLegend parts={parts} mine={null} highlight={false} onHighlight={() => {}} />}
        {untidy && (
          <EditorNote
            action={
              <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => onChange(normalizeLyrics(draft.lyrics))}>
                {t('Tidy the format')}
              </PillButton>
            }
          >
            {t('Section names and chords can be tidied up. Saving does it too.')}
          </EditorNote>
        )}
        {hints.length > 0 && (
          <EditorNote
            action={
              <span className="flex flex-wrap gap-2">
                <PillButton size="sm" variant="dark" fullWidth={false} onClick={() => onChange(applyVoiceSuggestions(draft.lyrics, hints))}>
                  {t('Mark the voice parts')}
                </PillButton>
                <PillButton size="sm" variant="ghost" fullWidth={false} onClick={() => setHintOff(true)}>
                  {t('Not now')}
                </PillButton>
              </span>
            }
          >
            {hints.length === 1 ? t('1 line looks like backing vocals or all together.') : t('{n} lines look like backing vocals or all together.', { n: hints.length })}
          </EditorNote>
        )}
        {keyFix && (
          <EditorNote
            icon={<Music2 aria-hidden />}
            action={
              <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => onChange(applyKeyFix(draft.lyrics, keyFix))}>
                {t('Transpose {n}', { n: `${keyFix.semitones > 0 ? '+' : '−'}${Math.abs(keyFix.semitones)}` })}
              </PillButton>
            }
          >
            {t('The chords sound in {found}, the song is in {expected}.', { found: keyFix.found, expected: draft.key || keyLabel(draft.chart?.key) || keyFix.expected })}
          </EditorNote>
        )}
        {missing.length > 0 && !keyFix && (
          <EditorNote icon={<AlertTriangle aria-hidden />}>{t('On the words but not in the chart: {chords}', { chords: missing.map(chordLabel).join(', ') })}</EditorNote>
        )}
        {words.bareStart && !words.placing && (
          <EditorNote
            action={
              <PillButton size="sm" variant="outline" fullWidth={false} icon={<Copy className="w-4 h-4" />} onClick={words.bareStart}>
                {t('Copy chords')}
              </PillButton>
            }
          >
            {t('The first lines have no chords.')}
          </EditorNote>
        )}
        {words.box}
        {edit.tooLong && (
          <p role="alert" className="bw-body-sm text-destructive">
            {edit.tooLongText}
          </p>
        )}
        {has && onChart && <OpenRow icon={<Upload />} label={t('Add a chart', { context: 'song' })} hint={t('To read by bars: iReal Pro or MusicXML')} onClick={onChart} />}
      </div>
    </VoiceAssignmentScope>
  );
};
