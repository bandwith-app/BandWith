import React from 'react';
import { Music2, Plus } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { ChordToken } from '@/app/components/ui/MusicSymbol';
import { cn } from '@/app/components/ui/utils';
import { voiceClass, voicePartLabel } from '@/app/components/ui/VoiceParts';
import { useFlag } from '@/lib/appFlags';
import { useT } from '@/lib/i18n';
import { sectionLabel } from '@/lib/songFormat';
import { VOICE_TAGS } from '@/lib/voiceParts';
import { SideRow } from './parts';
import type { WordsBox } from './useWordsBox';

const CHIP = 'h-11 px-4 rounded-full bw-label-sm shrink-0 border whitespace-nowrap flex items-center gap-2';
/** A tap on a tool leaves the caret, the selection and the keys where they are. */
const STAY = { 'data-keep-keyboard': '', onPointerDown: (e: React.PointerEvent) => e.preventDefault(), onMouseDown: (e: React.MouseEvent) => e.preventDefault() };

const ChordButton: React.FC<{ words: WordsBox }> = ({ words }) => {
  const t = useT();
  return (
    <button
      type="button"
      data-chord-button
      aria-pressed={words.placing}
      disabled={!words.hasWords}
      onClick={words.toggleChord}
      className={cn(CHIP, 'border-foreground border-[1.5px] disabled:opacity-40', words.placing && 'bg-foreground text-background')}
    >
      <Music2 className="w-4 h-4" aria-hidden />
      {t('Chord')}
    </button>
  );
};

const Voices: React.FC<{ words: WordsBox; className?: string; line?: boolean }> = ({ words, className, line }) => {
  const t = useT();
  const Box = line ? SideRow : 'div';
  return (
    <Box role="group" aria-label={t('Voice')} className={className}>
      {VOICE_TAGS.map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={words.voice === v}
          disabled={!words.selected || words.placing}
          onClick={() => words.setVoice(v)}
          className={cn('h-11 px-3.5 rounded-full shrink-0 border-[1.5px] border-border text-[15px] font-medium whitespace-nowrap disabled:opacity-40', words.voice === v && 'bg-foreground text-background border-foreground')}
        >
          <span className={words.voice === v ? undefined : voiceClass(v)}>{voicePartLabel(v, t)}</span>
        </button>
      ))}
    </Box>
  );
};

const Sections: React.FC<{ words: WordsBox; onDone?: () => void; className?: string }> = ({ words, onDone, className }) => {
  const t = useT();
  return (
    <div role="group" aria-label={t('Add a section')} className={className}>
      {words.sectionNames.map((x) => (
        <button
          key={x}
          type="button"
          onClick={() => {
            words.addSection(x);
            onDone?.();
          }}
          className={cn(CHIP, 'border-border')}
        >
          {sectionLabel(x, t)}
        </button>
      ))}
    </div>
  );
};

/** What a chord that lost its word says: near the caret, wherever the page is. */
export const lostText = (t: ReturnType<typeof useT>, lost: string[]) =>
  lost.length === 1 ? t('{chord} went with its word. Undo brings it back.', { chord: lost[0] }) : t('{chords} went with their words. Undo brings them back.', { chords: lost.join(', ') });

export const LostChords: React.FC<{ lost: string[] }> = ({ lost }) => {
  const t = useT();
  if (!lost.length) return null;
  return (
    <p role="status" className="bw-body-sm" data-lost>
      {lostText(t, lost)}
    </p>
  );
};

/** Over the phone's keys, while the words are written. */
export const WordsBar: React.FC<{ words: WordsBox }> = ({ words }) => {
  const t = useT();
  const voicesOn = useFlag('voice_parts');
  return (
    <div className="flex flex-col gap-2" data-words-bar {...STAY}>
      <LostChords lost={words.lost} />
      <div className="flex items-center gap-2">
        <ChordButton words={words} />
        {words.selected ? (
          <Voices words={words} line className="flex-1 min-w-0" />
        ) : (
          <SideRow className="flex-1 min-w-0">
            {words.chords.list.length > 0 && (
              <span role="group" aria-label={t('Chords of the song')} data-bar-chords className="contents">
                {words.chords.list.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={words.chords.on === c}
                    aria-disabled={!words.chords.put || undefined}
                    onClick={() => words.chords.put?.(c)}
                    className={cn('h-11 min-w-11 px-3 rounded-full bw-label-md normal-case shrink-0 border-[1.5px] border-foreground aria-disabled:opacity-40', words.chords.on === c && 'bg-foreground text-background')}
                  >
                    <ChordToken token={c} />
                  </button>
                ))}
              </span>
            )}
            {voicesOn && words.hasWords && (
              <button type="button" onClick={words.selectHere} className={cn(CHIP, 'border-foreground border-[1.5px]')}>
                <span aria-hidden className="text-[16px] font-semibold underline decoration-2 underline-offset-2">
                  A
                </span>
                {t('Mark')}
              </button>
            )}
            <Sections words={words} className="contents" />
          </SideRow>
        )}
        <PillButton size="md" variant="outline" fullWidth={false} className="shrink-0" onClick={words.done}>
          {t('Done')}
        </PillButton>
      </div>
    </div>
  );
};

/** On a big screen the tools stay over the page. */
export const WordsTools: React.FC<{ words: WordsBox }> = ({ words }) => {
  const t = useT();
  const voicesOn = useFlag('voice_parts');
  const [adding, setAdding] = React.useState(false);
  return (
    <div className="flex flex-col gap-2" data-words-tools {...STAY}>
      <div className="flex flex-wrap items-center gap-2">
        <ChordButton words={words} />
        <button type="button" aria-expanded={adding} disabled={words.placing} onClick={() => setAdding(!adding)} className={cn(CHIP, 'border-border disabled:opacity-40', adding && 'border-foreground')}>
          <Plus className="w-4 h-4" aria-hidden />
          {t('Section')}
        </button>
        {/* Who sings, together: on a narrow pane they are the second row. */}
        {voicesOn && (
          <div className="flex flex-wrap items-center gap-2">
            <Voices words={words} className="flex flex-wrap gap-2" />
            <AcademyHelpButton article="mark-voice-parts" size="sm" />
          </div>
        )}
      </div>
      {adding && !words.placing && <Sections words={words} onDone={() => setAdding(false)} className="flex flex-wrap gap-2" />}
      <LostChords lost={words.lost} />
    </div>
  );
};

/** A section's chords, taken from the chart or from another section. */
export const SectionChords: React.FC<{ words: WordsBox }> = ({ words }) => {
  const t = useT();
  const { head } = words;
  if (!head) return null;
  return (
    <div className="flex flex-col gap-2" data-section-chords>
      <div className="flex items-center gap-3">
        <p className="flex-1 min-w-0 bw-label-sm text-muted-foreground">{head.sources.length ? t('Chords for {name}, from', { name: head.name }) : t('No other section has chords yet.')}</p>
        <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => words.stop()}>
          {t('Done')}
        </PillButton>
      </div>
      {head.sources.length > 0 && (
        <SideRow role="group" aria-label={t('Copy chords from…')} className="-mx-4 px-4">
          {head.sources.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => {
                s.use();
                words.stop();
              }}
              className={cn(CHIP, 'border-foreground border-[1.5px]')}
            >
              {s.name}
            </button>
          ))}
        </SideRow>
      )}
    </div>
  );
};
