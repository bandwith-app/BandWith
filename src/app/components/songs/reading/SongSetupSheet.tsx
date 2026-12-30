import React from 'react';
import { Minus, Plus } from '@/app/components/icons';
import { BwSheet, IconButton } from '@/app/components/bw/Screen';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { Toggle } from '@/app/components/bw/Toggle';
import { useT } from '@/lib/i18n';
import { keepDarkPages, PAGE_SIZE, stepPageSize, useDarkPages, usePageSize } from '@/lib/songPage/pageLook';
import { setShift } from '@/lib/songPage/setKeys';
import { semitoneLabel } from '@/lib/transpose';
import { drawnKey } from './SetKey';
import { TransposeControl } from '@/app/components/ui/Transpose';
import { MyNotesBar, usePersonalScope } from '@/app/components/songs/PersonalLayer';
import { nearestTab, SONG_TABS } from '@/lib/songPage/opening';
import type { ReadingView } from './useReadingView';
import { useTabLabel } from './SongMenus';
import { ListenSettings } from './ListenSettings';
import type { SongPlay } from './useSongPlay';

/** One thing to set: its name, what it does, its control. */
export const Setting: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({ label, hint, children }) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-2 min-h-14 py-1">
    <div className="flex-1 min-w-[9rem] flex flex-col gap-0.5">
      <span className="bw-body-lg">{label}</span>
      {hint && <span className="bw-body-sm text-muted-foreground">{hint}</span>}
    </div>
    <div className="shrink-0">{children}</div>
  </div>
);

export const SizeControl: React.FC<{ value: React.ReactNode; onStep: (d: 1 | -1) => void; min: boolean; max: boolean; extra?: React.ReactNode }> = ({ value, onStep, min, max, extra }) => {
  const t = useT();
  return (
    <div role="group" aria-label={t('Text size')} className="flex items-center gap-1">
      {extra}
      <IconButton label={t('Smaller text')} icon={<Minus />} className="border-border" disabled={min} onClick={() => onStep(-1)} />
      <span data-size aria-live="polite" className="min-w-[2.5rem] text-center bw-label-sm normal-case">
        {value}
      </span>
      <IconButton label={t('Bigger text')} icon={<Plus />} className="border-border" disabled={max} onClick={() => onStep(1)} />
    </div>
  );
};

/** The pages of a PDF or photos: as wide as the screen, up to three times that. */
export const PageSizeControl: React.FC<{ score: string }> = ({ score }) => {
  const t = useT();
  const size = usePageSize(score);
  return (
    <div role="group" aria-label={t('Page size')} className="flex items-center gap-1">
      <IconButton label={t('Smaller page')} icon={<Minus />} className="border-border" disabled={size <= PAGE_SIZE.min} onClick={() => stepPageSize(score, -1)} />
      <span data-page-size aria-live="polite" className="min-w-[3rem] text-center bw-label-sm normal-case">
        {Math.round(size * 100)}%
      </span>
      <IconButton label={t('Bigger page')} icon={<Plus />} className="border-border" disabled={size >= PAGE_SIZE.max} onClick={() => stepPageSize(score, 1)} />
    </div>
  );
};

/** Adding a note asks for a line of the song: the sheet over it goes. */
const CloseWhilePicking: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const picking = !!usePersonalScope()?.picking;
  const close = React.useRef(onClose);
  close.current = onClose;
  React.useEffect(() => {
    if (picking) close.current();
  }, [picking]);
  return null;
};

export interface SongSetupProps {
  open: boolean;
  onClose: () => void;
  read: ReadingView;
  /** Null: the size does nothing here (an uploaded score). */
  size: { value: React.ReactNode; step: (d: 1 | -1) => void; min: boolean; max: boolean } | null;
  /** A PDF or photos on the page, by its file: their size and "Dark pages". */
  pages?: string | null;
  /** The pages have no part to follow by (no words, no chart). `add`: the way to write them, to who may; `ours`: a file of this song, not lent by a band. */
  stillPages?: { ours: boolean; add?: () => void } | null;
  fit: { on: boolean; tooLong: boolean; /** The lyrics, not a chart. */ words?: boolean; set: (on: boolean) => void } | null;
  /** The chart on the page has repeat signs. */
  repeats?: { on: boolean; set: (on: boolean) => void } | null;
  /** The chart has notes or figures written on its bars. */
  phrases?: { on: boolean; set: (on: boolean) => void } | null;
  /** The band wrote something on this song: signs, styles, colors. */
  band?: { on: boolean; hint: string; set: (on: boolean) => void } | null;
  /** "Guitar chords": the shapes of the chords, with the words. */
  guitar?: { on: boolean; set: (on: boolean) => void } | null;
  songKey: { key: string | null; semitones: number; set: (n: number) => void; /** The song's own key, when this setlist plays it in another. */ own?: string | null } | null;
  /** Null: nothing to play. */
  play: SongPlay | null;
  isAdmin: boolean;
  hasBpm: boolean;
  /** Opened from a setlist: whether the next song starts by itself. */
  goesOn?: { on: boolean; set: (on: boolean) => void; /** After this song only, not every one of the setlist. */ its?: boolean } | null;
}

/** My setup: how this person reads, on this device. Nothing here changes the band's song. */
export const SongSetupSheet: React.FC<SongSetupProps> = ({ open, onClose, read, size, pages, stillPages, fit, repeats, band, guitar, phrases, songKey, play, isAdmin, hasBpm, goesOn }) => {
  const t = useT();
  const label = useTabLabel();
  const dark = useDarkPages();
  const opensOn = nearestTab(read.tabs, read.usual);
  const why = !read.tabs.length
    ? null
    : opensOn !== read.usual && opensOn
      ? read.usual === 'score'
        ? t('No score for this song: it opens on {view}.', { view: label(opensOn) })
        : read.usual === 'structure'
          ? t('No chart for this song: it opens on {view}.', { view: label(opensOn) })
          : t('No lyrics for this song: it opens on {view}.', { view: label(opensOn) })
      : read.because === 'part'
        ? t('The score, because the band gave you a part.')
        : read.because === 'habit'
          ? t('Because you read your songs this way.')
          : read.because === 'choice'
            ? t('Your choice, on every song.')
            : read.because === 'sings'
              ? t('The lyrics, because you sing.')
              : read.because === 'drums'
                ? t('The chart, because you play drums or percussion.')
                : t('The lyrics, until you choose another.');
  return (
    <BwSheet open={open} onClose={onClose} overline={t('Only for you')} title={t('My setup')} tone="light" zIndex={110}>
      <CloseWhilePicking onClose={onClose} />
      <div className="flex flex-col pb-2">
        {fit && (
          <Setting label={t('Fit the screen')} hint={fit.words ? (fit.on && fit.tooLong ? t('This song is too long: it scrolls, at your size') : t('Bigger words, when the whole song fits')) : fit.on && fit.tooLong ? t('This chart is too long: it scrolls') : t('The whole chart at once, when it fits')}>
            <Toggle aria-label={t('Fit the screen')} checked={fit.on} onCheckedChange={fit.set} />
          </Setting>
        )}
        {size && (
          <Setting label={t('Text size')}>
            <SizeControl value={size.value} onStep={size.step} min={size.min} max={size.max} />
          </Setting>
        )}
        {pages && (
          <>
            <Setting label={t('Page size')} hint={t('Or two fingers on the page')}>
              <PageSizeControl score={pages} />
            </Setting>
            <Setting label={t('Dark pages')} hint={t('White on black, for the stage')}>
              <Toggle aria-label={t('Dark pages')} checked={dark} onCheckedChange={keepDarkPages} />
            </Setting>
            {stillPages && (
              <div className="flex flex-col items-start pb-1 bw-body-sm">
                <p className="text-muted-foreground">
                  {t('These pages stay still while it plays.')}
                  {stillPages.ours && <> {t('They can follow the music once the song has its words or a chart.')}</>}
                </p>
                {stillPages.add && (
                  <button type="button" onClick={stillPages.add} className="min-h-11 text-left bw-label-md normal-case underline underline-offset-4">
                    {t('Add lyrics & chords')}
                  </button>
                )}
              </div>
            )}
          </>
        )}
        {songKey && (
          <Setting label={t('My key')} hint={songKey.own && songKey.key ? t('The setlist plays it in {key}. Yours, only on this device', { key: `${drawnKey(songKey.key)} ${semitoneLabel(setShift(songKey.key, songKey.own))}` }) : t('This song, only on this device')}>
            <TransposeControl semitones={songKey.semitones} songKey={songKey.key} own={songKey.own} onChange={songKey.set} />
          </Setting>
        )}
        {repeats && (
          <Setting label={t('Repeat signs')} hint={repeats.on ? t('Off: every bar, in the order you play it') : t('Every bar, in the order you play it')}>
            <Toggle aria-label={t('Repeat signs')} checked={repeats.on} onCheckedChange={repeats.set} />
          </Setting>
        )}
        {band && (
          <Setting label={t('Band marks')} hint={band.hint}>
            <Toggle aria-label={t('Band marks')} checked={band.on} onCheckedChange={band.set} />
          </Setting>
        )}
        {phrases && (
          <Setting label={t('Phrases and rhythm')} hint={t('Notes and figures written on the bars')}>
            <Toggle aria-label={t('Phrases and rhythm')} checked={phrases.on} onCheckedChange={phrases.set} />
          </Setting>
        )}
        {read.chordsHere && (
          <Setting label={t('Chords')} hint={t('Over the words, on every song')}>
            <Toggle aria-label={t('Chords')} checked={read.chords} onCheckedChange={read.setChords} />
          </Setting>
        )}
        {guitar && (
          <Setting label={t('Guitar chords')} hint={t('Where the fingers go, with the words. Or tap one chord')}>
            <Toggle aria-label={t('Guitar chords')} checked={guitar.on} onCheckedChange={guitar.set} />
          </Setting>
        )}
        <div className="flex flex-col gap-2 pt-3">
          <span className="bw-label-sm text-muted-foreground">{t('Songs open on')}</span>
          {/* Each name has the room it needs: in thirds "Songtext" was cut on the smallest phones. */}
          <SegmentedTabs className="[&>button]:flex-auto [&>button]:px-2" label={t('Songs open on')} value={read.usual} onChange={read.setUsual} tabs={SONG_TABS.map((value) => ({ value, label: label(value) }))} />
          {why && <p className="bw-body-sm text-muted-foreground">{why}</p>}
        </div>
        {goesOn && (
          <div className="mt-5 pt-3 border-t border-border">
            <Setting label={t('Next song starts by itself')} hint={goesOn.its ? t('In this setlist, when this song ends') : t('In this setlist, when a song ends')}>
              <Toggle aria-label={t('Next song starts by itself')} checked={goesOn.on} onCheckedChange={goesOn.set} />
            </Setting>
          </div>
        )}
        {play && <ListenSettings play={play} isAdmin={isAdmin} hasBpm={hasBpm} />}
        <div className="mt-5 pt-4 border-t border-border">
          <MyNotesBar parts="controls" className="[&_button:not([role=switch])]:min-h-11 [&_button[aria-label]]:min-w-11" />
        </div>
        <p className="bw-body-sm text-muted-foreground pt-2">{play?.timeline ? t('Hold a line or a bar to play from there or write a note. Only you see your notes.') : t('Hold a line of the song to write a note on it. Only you see your notes.')}</p>
      </div>
    </BwSheet>
  );
};
