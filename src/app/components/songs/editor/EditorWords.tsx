import React from 'react';
import { Copy, MessageSquare, Upload } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw';
import { VoiceLegend } from '@/app/components/ui/VoiceParts';
import { useFlag } from '@/lib/appFlags';
import { useT } from '@/lib/i18n';
import { normalizeLyrics } from '@/lib/songFormat';
import { applyVoiceSuggestions, songVoiceParts } from '@/lib/voiceParts';
import type { ImportedSong } from '@/lib/songImport';
import { useOnlyMine } from '@/lib/songBand';
import { tidy, type BandMarks } from '@/lib/songPage/bandMarks';
import type { SongEdit } from '../useSongEdit';
import { useVoiceSuggestions } from '../useVoiceSuggestions';
import { VoiceAssignmentScope } from '../WhoSingsWhat';
import { ChordsCheck } from './ChordsCheck';
import { FindPaste, QUIET } from './FindPaste';
import { EditorNote, OpenRow } from './parts';
import { StylesSheet } from './StylesSheet';
import { useSuggesting } from './suggesting';
import type { WordsBox } from './useWordsBox';

const letters = (s: string) => s.replace(/\s+/g, '');

/** The words and the chords on them, written on one page. */
export const EditorWords: React.FC<{
  edit: SongEdit;
  words: WordsBox;
  /** The tools are over the page, not over the keys. */
  wide: boolean;
  onChange: (lyrics: string) => void;
  /** The words, or the chart, moved to the song's key. */
  onFix: (to: Partial<SongEdit['draft']>) => void;
  onPaste: (song: ImportedSong) => void;
  onImport: () => void;
  /** The song has no chart: one can be added from here. */
  onChart?: () => void;
  /** The sheet with the names of the styles is open. */
  naming: boolean;
  onNaming: (open: boolean) => void;
  onMarks: (marks: BandMarks | null) => void;
  /** On a phone: how it reads, and the shapes. */
  look?: React.ReactNode;
}> = ({ edit, words, wide, onChange, onFix, onPaste, onImport, onChart, naming, onNaming, onMarks, look }) => {
  const t = useT();
  const mine = useOnlyMine();
  const suggest = useSuggesting();
  const suggesting = !!suggest;
  const { toMessage } = suggest?.details ?? {};
  // Who sings, and what is written on the words, stay the band's: a suggestion doesn't carry them.
  const voicesOn = useFlag('voice_parts') && !suggesting;
  const { draft, loaded } = edit;
  const [hintOff, setHintOff] = React.useState(false);
  const has = !!draft.lyrics.trim();
  // What is said over the words waits while they are written: nothing moves under the caret.
  const still = React.useRef(draft.lyrics);
  if (!words.focused && !words.placing) still.current = draft.lyrics;
  const text = still.current;
  const hints = useVoiceSuggestions(text, hintOff || suggesting);
  const parts = React.useMemo(() => songVoiceParts(normalizeLyrics(text)), [text]);
  const untidy = React.useMemo(() => letters(normalizeLyrics(text)) !== letters(text), [text]);
  const strays = suggesting ? 0 : words.strays.length;
  const help = !has
    ? [t('Chords in the text go on their words.')]
    : words.placing
      ? [words.head || words.returning ? null : words.signing ? t('Tap another word to put a sign there. Done goes back to writing.') : t('Tap another word to put a chord there. Done goes back to writing.')]
      : wide
        ? [words.hasChords ? t('Tap a chord to change it.') : t('Chord puts one on a word.'), voicesOn && (mine ? t('Select words to mark or color them.') : t('Select words to mark who sings them.'))]
        : // On a phone Chord comes with the keys: how to get there is said, marking has its button there.
          [words.hasChords ? t('Tap a chord to change it. To add one, tap a word, then the chord.') : t('To add a chord, tap a word, then Chord.')];
  return (
    <VoiceAssignmentScope songId={loaded.id || undefined} songTitle={draft.title} lyrics={draft.lyrics} savedLyrics={loaded.lyrics}>
      <div data-editor-step="words" className="flex flex-col gap-4 max-w-3xl">
        <div className="flex flex-col gap-2">
          <FindPaste title={draft.title} artist={draft.artist} has={has} onPaste={onPaste} timesFor={suggesting ? undefined : edit.timesFor} onImport={onImport}>
            {has && look}
            {has && toMessage && (
              <PillButton size="sm" variant="outline" fullWidth={false} data-to-message className={QUIET} icon={<MessageSquare className="w-4 h-4" />} onClick={toMessage}>
                {t('Message')}
              </PillButton>
            )}
          </FindPaste>
          <p role="status" className="bw-body-sm text-muted-foreground min-h-10">
            {help.filter(Boolean).join(' ')}
          </p>
        </div>
        {parts.length > 0 && <VoiceLegend parts={parts} mine={null} highlight={false} onHighlight={() => {}} />}
        {/* The legend is there to read: how to have it changed is said under it. */}
        {parts.length > 0 && toMessage && <p className="bw-body-sm text-muted-foreground">{t('To change who sings a line, write it in the message for the admins.')}</p>}
        {untidy && (
          <EditorNote
            action={
              <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => onChange(normalizeLyrics(draft.lyrics))}>
                {t('Tidy the format')}
              </PillButton>
            }
          >
            {suggesting ? t('Section names and chords can be tidied up. Sending does it too.') : t('Section names and chords can be tidied up. Saving does it too.')}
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
        <ChordsCheck draft={draft} text={text} onChange={onFix} />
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
        {strays > 0 && !words.returning && (
          <EditorNote
            action={
              <span className="flex flex-wrap gap-2">
                <PillButton size="sm" variant="dark" fullWidth={false} onClick={words.putBack}>
                  {t('Put back')}
                </PillButton>
                <PillButton size="sm" variant="outline" fullWidth={false} onClick={words.dropStrays}>
                  {t('Remove')}
                </PillButton>
              </span>
            }
          >
            {strays === 1 ? t('1 mark lost its word: the lyrics changed.') : t('{n} marks lost their word: the lyrics changed.', { n: strays })}
          </EditorNote>
        )}
        {words.box}
        {edit.tooLong && (
          <p role="alert" className="bw-body-sm text-destructive">
            {edit.tooLongText}
          </p>
        )}
        {has && onChart && <OpenRow icon={<Upload />} label={t('Add a chart', { context: 'song' })} hint={t('To read by bars: iReal Pro or MusicXML')} onClick={onChart} />}
        {naming && <StylesSheet names={draft.marks?.names ?? null} inks={draft.marks?.inks} onSet={(to) => onMarks(tidy({ ...draft.marks, ...to }))} onClose={() => onNaming(false)} />}
      </div>
    </VoiceAssignmentScope>
  );
};
