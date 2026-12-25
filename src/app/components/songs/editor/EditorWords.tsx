import React from 'react';
import { Music2, Pencil } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw';
import { VoiceLegend } from '@/app/components/ui/VoiceParts';
import { useT } from '@/lib/i18n';
import { normalizeLyrics } from '@/lib/songFormat';
import { applyVoiceSuggestions, songVoiceParts } from '@/lib/voiceParts';
import type { ChordPlacer } from '../ChordEditor';
import type { SongEdit } from '../useSongEdit';
import { useVoiceSuggestions } from '../useVoiceSuggestions';
import { useVoiceSafeText, VoicePartsKept } from '../VoiceSafeText';
import { VoiceAssignmentScope } from '../WhoSingsWhat';
import { FindPaste } from './FindPaste';
import { EditorNote } from './parts';
import type { ImportedSong } from '@/lib/songImport';

/** The words, and the chords on them: written, or placed by tapping a word. */
export const EditorWords: React.FC<{
  edit: SongEdit;
  placer: ChordPlacer;
  /** Writing the words (else the chords are placed). */
  writing: boolean;
  onWriting: (on: boolean) => void;
  onChange: (lyrics: string, typing?: boolean) => void;
  onPaste: (song: ImportedSong) => void;
  onImport: () => void;
}> = ({ edit, placer, writing, onWriting, onChange, onPaste, onImport }) => {
  const t = useT();
  const { draft, loaded } = edit;
  const [hintOff, setHintOff] = React.useState(false);
  const field = useVoiceSafeText(draft.lyrics, (v) => {
    onWriting(true);
    onChange(v, true);
  });
  const hints = useVoiceSuggestions(draft.lyrics, hintOff);
  const parts = React.useMemo(() => songVoiceParts(normalizeLyrics(draft.lyrics)), [draft.lyrics]);
  const has = !!draft.lyrics.trim();
  const text = writing || !has;
  return (
    <VoiceAssignmentScope songId={loaded.id || undefined} songTitle={draft.title} lyrics={draft.lyrics} savedLyrics={loaded.lyrics}>
      <div data-editor-step="words" className="flex flex-col gap-4 max-w-3xl">
        <div className="flex flex-wrap items-center gap-2">
          <FindPaste title={draft.title} artist={draft.artist} has={has} onPaste={onPaste} timesFor={edit.timesFor} onImport={onImport} />
          {has && (
            <PillButton
              size="sm"
              variant="outline"
              fullWidth={false}
              icon={text ? <Music2 className="w-4 h-4" /> : <Pencil className="w-4 h-4" />}
              onClick={() => {
                placer.unpick();
                onWriting(!writing);
              }}
            >
              {text ? t('Place chords') : t('Edit the words')}
            </PillButton>
          )}
        </div>
        {parts.length > 0 && <VoiceLegend parts={parts} mine={null} highlight={false} onHighlight={() => {}} />}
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
        {text ? (
          <label className="flex flex-col gap-2">
            <span className="sr-only">{t('Lyrics')}</span>
            <textarea
              {...field}
              aria-label={t('Lyrics')}
              placeholder={[`[${t('Verse 1')}]`, t('First line…'), '', `[${t('Chorus')}]`, '…'].join('\n')}
              rows={Math.max(12, draft.lyrics.split('\n').length + 2)}
              className="w-full bg-transparent outline-none text-foreground placeholder:text-muted-foreground/60 text-[18px] leading-[30px] resize-none"
            />
            <span className="bw-body-sm text-muted-foreground">{t('Chords go in square brackets right before the word, like [Am]Hello.')}</span>
            <VoicePartsKept lyrics={draft.lyrics} />
          </label>
        ) : (
          <>
            <p className="bw-body-sm text-muted-foreground">{t('Tap a word to add a chord or mark who sings it. Drag a chord to move it to another word.')}</p>
            {placer.body}
          </>
        )}
        {edit.tooLong && (
          <p role="alert" className="bw-body-sm text-destructive">
            {edit.tooLongText}
          </p>
        )}
      </div>
    </VoiceAssignmentScope>
  );
};
