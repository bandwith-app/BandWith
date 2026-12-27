import React from 'react';
import { Eye, LayoutGrid, Music2, Pencil, Plus } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw';
import { IconButton } from '@/app/components/bw/Screen';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { ChordToken } from '@/app/components/ui/MusicSymbol';
import { cn } from '@/app/components/ui/utils';
import { useStyleNames, voiceClass, voicePartLabel } from '@/app/components/ui/VoiceParts';
import { useFlag } from '@/lib/appFlags';
import { useT } from '@/lib/i18n';
import { sectionLabel } from '@/lib/songFormat';
import { inkVar, type Ink } from '@/lib/songPage/inks';
import { signText } from '@/lib/songPage/signWords';
import { VOICE_TAGS } from '@/lib/voiceParts';
import { QUIET } from './FindPaste';
import { SideRow } from './parts';
import { Segments, SignPad } from './SignPad';
import { useSuggesting } from './suggesting';
import { Swatches } from './Swatches';
import type { WordsBox } from './useWordsBox';

const CHIP = 'min-h-11 py-1 px-4 rounded-full bw-label-sm shrink-0 border whitespace-nowrap flex items-center gap-2';
/** A tap on a tool leaves the caret, the selection and the keys where they are. */
const STAY = { 'data-keep-keyboard': '', onPointerDown: (e: React.PointerEvent) => e.preventDefault(), onMouseDown: (e: React.MouseEvent) => e.preventDefault() };

/** On a narrow phone the words and no picture: Chord, Signs and Done stay on one line, whole. */
const NARROW = '@max-[340px]:px-3 @max-[340px]:[&_svg]:hidden';

const ChordButton: React.FC<{ words: WordsBox }> = ({ words }) => {
  const t = useT();
  return (
    <button
      type="button"
      data-chord-button
      aria-pressed={words.placing && !words.signing}
      disabled={!words.hasWords}
      onClick={words.toggleChord}
      className={cn(CHIP, NARROW, 'border-foreground border-[1.5px] disabled:opacity-40', words.placing && !words.signing && 'bg-foreground text-background')}
    >
      <Music2 className="w-4 h-4" aria-hidden />
      {t('Chord')}
    </button>
  );
};

/** "Stop", "Soft", the band's own words: on the word at the caret, in one tap. */
const SignsButton: React.FC<{ words: WordsBox; onClick: () => void }> = ({ words, onClick }) => {
  const t = useT();
  return (
    <button
      type="button"
      data-signs-button
      aria-pressed={words.signing}
      disabled={!words.hasWords}
      onClick={onClick}
      className={cn(CHIP, NARROW, 'border-foreground border-[1.5px] disabled:opacity-40', words.signing && 'bg-foreground text-background')}
    >
      {t('Signs', { context: 'band' })}
    </button>
  );
};

const Voices: React.FC<{ words: WordsBox; className?: string; line?: boolean; onNames: () => void }> = ({ words, className, line, onNames }) => {
  const t = useT();
  const names = useStyleNames();
  const Box = line ? SideRow : 'div';
  return (
    <Box role="group" aria-label={t('Styles')} className={className}>
      {VOICE_TAGS.map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={words.voice === v}
          disabled={!words.hasWords || words.placing}
          onClick={() => words.setVoice(v)}
          className={cn('min-h-11 py-1 px-3.5 rounded-full shrink-0 border-[1.5px] border-border text-[15px] font-medium whitespace-nowrap disabled:opacity-40', words.voice === v && 'bg-foreground text-background border-foreground')}
        >
          <span className={words.voice === v ? undefined : voiceClass(v)}>{voicePartLabel(v, t, names)}</span>
        </button>
      ))}
      <IconButton label={t('Name the styles')} icon={<Pencil />} onClick={onNames} />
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

/** Opens the colors on a phone: the one in use is seen on it. */
export const ColorButton: React.FC<{ label: string; now?: Ink; open?: boolean; /** Beside a chord's shape on a narrow phone: the color alone. */ tight?: boolean; onClick: () => void }> = ({ label, now, open, tight, onClick }) => {
  const t = useT();
  return (
    <button type="button" data-color-button aria-label={label} aria-expanded={!!open} onClick={onClick} className={cn(CHIP, 'border-foreground border-[1.5px]', tight && '@max-[340px]:px-3', open && 'bg-foreground text-background')}>
      <span
        aria-hidden
        className={cn('w-5 h-5 rounded-full flex items-center justify-center', now ? open && 'outline-[1.5px] outline-offset-1 outline-background' : 'border-[1.5px] border-current text-[11px] font-semibold')}
        style={now ? { background: inkVar(now) } : undefined}
      >
        {!now && 'A'}
      </span>
      <span className={tight ? '@max-[340px]:hidden' : undefined}>{t('Color')}</span>
    </button>
  );
};

/** The colors on one line: it goes on at the side when they don't all fit. */
const InkRow: React.FC<{ label: string; value?: Ink; onPick: (ink?: Ink) => void }> = (p) => (
  <SideRow className="-mx-2 flex-1 min-w-0">
    <Swatches {...p} className="flex-nowrap" />
  </SideRow>
);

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
export const WordsBar: React.FC<{ words: WordsBox; onSigns?: () => void; onNames: () => void }> = ({ words, onSigns, onNames }) => {
  const t = useT();
  const suggesting = !!useSuggesting();
  const voicesOn = useFlag('voice_parts') && !suggesting;
  // Open until Done: the next words can take one too.
  const [coloring, setColoring] = React.useState(false);
  const { ink } = words;
  const marks = !words.selected || suggesting ? null : ink && (coloring || !voicesOn) ? (
    <InkRow label={t('Color of the words')} value={ink.now} onPick={ink.set} />
  ) : (
    <Voices words={words} line className="flex-1 min-w-0" onNames={onNames} />
  );
  const color = marks && ink && voicesOn && <ColorButton label={t('Color of the words')} now={ink.now} open={coloring} tight onClick={() => setColoring(!coloring)} />;
  return (
    <div className="@container flex flex-col gap-2" data-words-bar {...STAY}>
      <LostChords lost={words.lost} />
      <div className="flex flex-wrap items-center gap-2">
        <ChordButton words={words} />
        {onSigns && <SignsButton words={words} onClick={onSigns} />}
        {color}
        {/* The song's chords, or for the words selected who sings them, and Done: on a phone upright a line of their own, that stays where it is. */}
        <div className="flex items-center gap-2 grow basis-56 min-w-0">
          {marks || (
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
          <PillButton size="md" variant="outline" fullWidth={false} className="shrink-0 ml-auto" onClick={words.done}>
            {t('Done')}
          </PillButton>
        </div>
      </div>
    </div>
  );
};

/** On a big screen the tools stay over the page. */
export const WordsTools: React.FC<{ words: WordsBox; onSigns?: () => void; onNames: () => void; onShapes: () => void }> = ({ words, onSigns, onNames, onShapes }) => {
  const t = useT();
  const suggesting = !!useSuggesting();
  const voicesOn = useFlag('voice_parts') && !suggesting;
  const [adding, setAdding] = React.useState(false);
  return (
    <div className="flex flex-col gap-2" data-words-tools {...STAY}>
      <div className="flex flex-wrap items-center gap-2">
        <ChordButton words={words} />
        {onSigns && <SignsButton words={words} onClick={onSigns} />}
        <button type="button" aria-expanded={adding} disabled={words.placing} onClick={() => setAdding(!adding)} className={cn(CHIP, 'border-border disabled:opacity-40', adding && 'border-foreground')}>
          <Plus className="w-4 h-4" aria-hidden />
          {t('Section')}
        </button>
        {!suggesting && <ShapesButton onClick={onShapes} />}
        {/* Who sings, together: on a narrow pane they are the second row. */}
        {voicesOn && (
          <div className="flex flex-wrap items-center gap-2">
            <Voices words={words} className="contents" onNames={onNames} />
            <AcademyHelpButton article="mark-voice-parts" size="sm" />
          </div>
        )}
        {/* One place for the colors: the words selected, or the chord picked. */}
        {suggesting ? null : words.chordInk && !words.signing ? (
          <ChordInks chordInk={words.chordInk} />
        ) : (
          <div className="flex flex-wrap items-center gap-x-1" data-word-inks>
            <span className="bw-label-sm text-muted-foreground mr-1">{t('Color of the words')}</span>
            <Swatches label={t('Color of the words')} value={words.ink?.now} off={!words.ink || words.placing} onPick={(ink) => words.ink?.set(ink)} />
          </div>
        )}
      </div>
      {adding && !words.placing && <Sections words={words} onDone={() => setAdding(false)} className="flex flex-wrap gap-2" />}
      <LostChords lost={words.lost} />
    </div>
  );
};

/** Opens the chord shapes in the place of the words, or of the chart. */
export const ShapesButton: React.FC<{ onClick: () => void }> = ({ onClick }) => {
  const t = useT();
  return (
    <button type="button" data-shapes-button onClick={onClick} className={cn(CHIP, 'border-border')}>
      <LayoutGrid className="w-4 h-4" aria-hidden />
      {t('Shapes', { context: 'chords' })}
    </button>
  );
};

/** On a phone, over the words and over the chart: how the song reads for the others, and the shapes of its chords. */
export const LookRow: React.FC<{ onPreview: () => void; onShapes?: () => void }> = ({ onPreview, onShapes }) => {
  const t = useT();
  return (
    <>
      <PillButton size="sm" variant="outline" fullWidth={false} data-peek className={QUIET} icon={<Eye className="w-4 h-4" />} onClick={onPreview}>
        {t('Preview')}
      </PillButton>
      {onShapes && (
        <PillButton size="sm" variant="outline" fullWidth={false} data-shapes-open className={QUIET} icon={<LayoutGrid className="w-4 h-4" />} onClick={onShapes}>
          {t('Shapes')}
        </PillButton>
      )}
    </>
  );
};

/** On a phone, what the chord picked can take: its shape and its color. */
export const OfChord: React.FC<{ shape: React.ReactNode; color: React.ReactNode; beside?: boolean }> = ({ shape, color, beside }) => (
  <div className={beside ? 'shrink-0' : '@container'}>
    <div className={cn('flex items-center gap-2', !beside && 'flex-wrap')}>
      {shape}
      {color}
    </div>
  </div>
);

/** The color of the chord picked, or of all of them. */
export const ChordInks: React.FC<{ chordInk: NonNullable<WordsBox['chordInk']>; /** On a phone it takes the place of the chords, until this. */ onDone?: () => void }> = ({ chordInk, onDone }) => {
  const t = useT();
  const [every, setEvery] = React.useState(false);
  const all = every || !chordInk.setOne;
  const colors = { label: all ? t('Color of all the chords') : t('Color of this chord'), value: all ? chordInk.all : chordInk.one, onPick: all ? chordInk.setAll : chordInk.setOne! };
  const whose = chordInk.setOne ? (
    <Segments value={all ? 'all' : 'one'} onChange={(v) => setEvery(v === 'all')} tabs={[['one', t('This chord')], ['all', t('All the chords')]]} />
  ) : (
    <span className="bw-label-sm">{t('All the chords')}</span>
  );
  if (onDone)
    return (
      <div className="flex flex-col gap-3" data-chord-inks>
        <div className="flex">
          <InkRow {...colors} />
        </div>
        <div data-done-row className="flex flex-wrap items-center justify-between gap-2">
          {whose}
          <PillButton size="md" variant="outline" fullWidth={false} className="ml-auto" onClick={onDone}>
            {t('Done')}
          </PillButton>
        </div>
      </div>
    );
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-chord-inks>
      <span className="bw-label-sm text-muted-foreground">{t('Color')}</span>
      {whose}
      <Swatches {...colors} />
    </div>
  );
};

/** Chords or signs, for the word or the section picked. */
export const ChordsOrSigns: React.FC<{ signs: boolean; onChange: (signs: boolean) => void }> = ({ signs, onChange }) => {
  const t = useT();
  return <Segments value={signs ? 'signs' : 'chords'} onChange={(v) => onChange(v === 'signs')} tabs={[['chords', t('Chords')], ['signs', t('Signs', { context: 'band' })]]} />;
};

/** What the band reads on a word, or on a whole section. */
export const WordSigns: React.FC<{ words: WordsBox }> = ({ words }) => {
  const t = useT();
  const { sign } = words;
  if (!sign) return null;
  const whole = sign.word < 0;
  return (
    <div className="flex flex-col gap-3" data-sign-pad>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="flex-1 min-w-[88px] line-clamp-2 [overflow-wrap:anywhere] bw-label-sm text-muted-foreground">{whole ? t('Signs on {name}', { name: sign.name }) : t('Sign on “{word}”', { word: sign.name })}</p>
        <ChordsOrSigns signs onChange={words.setSigning} />
      </div>
      <SignPad
        key={`${sign.line}:${sign.word}`}
        whole={whole}
        t={sign.t}
        hold={sign.hold}
        road={t('Repeats change the order played. Write the part out in the lyrics.')}
        onSet={(x) => sign.set({ t: x })}
        onHold={() => sign.set({ hold: !sign.hold })}
        onDone={() => words.stop()}
      />
    </div>
  );
};

/** A sign that lost its word, going back on the one picked. */
export const PutBack: React.FC<{ words: WordsBox }> = ({ words }) => {
  const t = useT();
  const { returning, sign } = words;
  if (!returning) return null;
  const text = signText([returning.t, returning.hold ? 'Hold' : ''].filter(Boolean).join(' · '), t);
  return (
    <div className="flex flex-col gap-3" data-put-back>
      <p className="bw-body-md [overflow-wrap:anywhere]">{returning.w ? t('“{sign}” was on “{word}”. Tap the word it goes on now.', { sign: text, word: returning.w }) : t('Tap the word “{sign}” goes on.', { sign: text })}</p>
      <div data-done-row className="flex items-center gap-2">
        <PillButton size="md" variant="dark" className="flex-1 min-w-0" disabled={!sign} onClick={words.putHere}>
          {sign ? t('Put it on “{word}”', { word: sign.name }) : t('Put back')}
        </PillButton>
        <PillButton size="md" variant="outline" fullWidth={false} onClick={() => words.stop()}>
          {t('Done')}
        </PillButton>
      </div>
    </div>
  );
};

/** A section's chords, taken from the chart or from another section; and the way to its signs. */
export const SectionChords: React.FC<{ words: WordsBox; onSigns?: () => void; /** The signs are on the bars of its chart. */ chart?: boolean }> = ({ words, onSigns, chart }) => {
  const t = useT();
  const { head } = words;
  if (!head) return null;
  const done = (
    <PillButton size="sm" variant="outline" fullWidth={false} className="shrink-0" onClick={() => words.stop()}>
      {t('Done')}
    </PillButton>
  );
  const signs = onSigns && head.section.heading >= 0;
  return (
    <div className="flex flex-col gap-2" data-section-chords>
      <div data-done-row={!head.sources.length || undefined} className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="flex-1 min-w-[88px] line-clamp-2 bw-label-sm text-muted-foreground">{head.sources.length ? t('Chords for {name}, from', { name: head.name }) : t('No other section has chords yet.')}</p>
        {signs && !chart && <ChordsOrSigns signs={false} onChange={onSigns} />}
        {signs && chart && (
          <PillButton size="sm" variant="outline" fullWidth={false} onClick={onSigns}>
            {t('Signs, on the chart')}
          </PillButton>
        )}
        {!head.sources.length && done}
      </div>
      {head.sources.length > 0 && (
        <div data-done-row className="flex items-center gap-2">
          <SideRow role="group" aria-label={t('Copy chords from…')} className="flex-1 min-w-0">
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
          {done}
        </div>
      )}
    </div>
  );
};
