import React from 'react';
import { ChevronLeft } from '@/app/components/icons';
import { PillButton, Selector } from '@/app/components/bw/Form';
import { ShapesRow } from '@/app/components/ui/ChordShapes';
import { inkStyle } from '@/app/components/ui/SongOver';
import { SongBody } from '@/app/components/ui/SongViews';
import { TransposeProvider } from '@/app/components/ui/Transpose';
import { cn } from '@/app/components/ui/utils';
import { voiceClass, voicePartLabel } from '@/app/components/ui/VoiceParts';
import { useT } from '@/lib/i18n';
import { normalizeLyrics, resolveView, type SongContent } from '@/lib/songFormat';
import { chordStarts } from '@/lib/songPage/bandSigns';
import { ROLE_VIEW, type Role } from '@/lib/songPage/opening';
import { AsTheBand } from '@/lib/songPage/prefs';
import { chordsUsed } from '@/lib/songPage/shapes';
import { songVoiceParts, VOICE_TAGS } from '@/lib/voiceParts';

/** Words 19 px, a chart 20: a page read at arm's length, whatever this person's own size is. */
const WORDS = 19;
const CHART = 20;
const WHO: [Role, string][] = [
  ['sings', 'Singer'],
  ['plays', 'Guitar'],
  ['drums', 'Drums'],
];

export interface PreviewSong extends Pick<SongContent, 'lyrics' | 'chart' | 'marks'> {
  /** The band's note, read over the song. */
  note: string;
  /** It has a score or pages, not drawn here. */
  onPaper: boolean;
}

/**
 * "How it reads" (Repertoire 2.0, block 14): the song as each one in the band will
 * read it, drawn from the draft while it is written. Nothing of who edits is in it: not their
 * key, their notes, nor what they hid for themselves.
 */
export const Preview: React.FC<{
  song: PreviewSong;
  who: Role;
  onWho: (who: Role) => void;
  /** The written line being worked on (blank ones not counted), or the bar ("section:bar"): kept in view. */
  line?: number | null;
  bar?: string | null;
  /** The shapes are being chosen: they are in view. */
  atShapes?: boolean;
  /** On a phone it is a page of its own: the way back is on it. */
  back?: { label: string; onClick: () => void };
  className?: string;
}> = ({ song: now, who, onWho, line, bar, atShapes, back, className }) => {
  const t = useT();
  // The words being typed come first: this page follows a moment later.
  const song = React.useDeferredValue(now);
  const lyrics = React.useMemo(() => normalizeLyrics(song.lyrics), [song.lyrics]);
  const content = React.useMemo((): SongContent => ({ lyrics, chart: song.chart, marks: song.marks }), [lyrics, song.chart, song.marks]);
  const { tab, chords } = ROLE_VIEW[who];
  const view = resolveView(tab === 'lyrics' ? (chords ? 'chords' : 'lyrics') : tab, content);
  const words = view === 'lyrics' || view === 'chords';
  const styles = words ? VOICE_TAGS.filter((v) => songVoiceParts(lyrics).includes(v)) : [];
  const shapes = view === 'chords' && !!song.marks?.showShapes;
  const body = React.useRef<HTMLDivElement>(null);

  const at = words ? (line != null && line >= 0 ? chordStarts(lyrics).find((x) => x.l === line)?.at : undefined) : (bar ?? undefined);
  React.useEffect(() => {
    const page = body.current;
    const el = at && page?.querySelector(words ? `[data-line="${at}"]` : `[data-cell="${at}"]`);
    if (!page || !el) return;
    const a = el.getBoundingClientRect();
    const b = page.getBoundingClientRect();
    if (a.top < b.top || a.bottom > b.bottom) page.scrollTo?.({ top: a.top - b.top + page.scrollTop - page.clientHeight * 0.4 });
  }, [at, words, view]);
  React.useEffect(() => {
    if (atShapes && shapes) body.current?.querySelector('[data-shapes-row]')?.scrollIntoView?.({ block: 'end' });
  }, [atShapes, shapes]);

  return (
    <aside data-preview-page={view ?? 'empty'} aria-label={t('Preview')} className={cn('min-h-0 min-w-0 flex flex-col bg-background', className)}>
      {back && (
        <div className="shrink-0 px-4 pt-3">
          <PillButton size="md" variant="outline" fullWidth={false} className="max-w-full h-auto min-h-11 py-2 text-left whitespace-normal" icon={<ChevronLeft className="w-4 h-4 shrink-0" />} onClick={back.onClick}>
            {back.label}
          </PillButton>
        </div>
      )}
      <div className={cn('shrink-0 pt-4 pb-3 flex flex-wrap items-center gap-x-3 gap-y-2', back ? 'px-4' : 'px-5')}>
        <h2 className="bw-label-sm text-muted-foreground flex-1 whitespace-nowrap">{t('How it reads')}</h2>
        <div role="group" aria-label={t('Who reads it')} className="flex flex-wrap gap-x-1.5 gap-y-2">
          {WHO.map(([x, label]) => (
            <Selector key={x} size="md" selected={who === x} onClick={() => onWho(x)}>
              {t(label)}
            </Selector>
          ))}
        </div>
      </div>
      <div ref={body} data-preview-body className={cn('flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain pt-2', back ? 'px-4' : 'px-5')} style={{ paddingBottom: 'calc(var(--edit-clear, 12px) + 28px)' }}>
        {song.note.trim() && <p className="bw-body-sm text-muted-foreground pb-4 whitespace-pre-wrap [overflow-wrap:anywhere]">{song.note.trim()}</p>}
        {!view ? (
          <p className="bw-body-lg text-muted-foreground pt-2">{song.onPaper ? t('This song has only its score and pages.') : t('Lyrics and chords show here as you write them.')}</p>
        ) : (
          <AsTheBand.Provider value>
            <TransposeProvider semitones={0}>
              <div data-inked={!!song.marks?.inks?.chords || undefined} style={inkStyle(song.marks?.inks)}>
                <SongBody song={content} view={view} size={words ? WORDS : CHART} page showLegend={false} assign={false} className="w-full flex flex-col gap-6" chartClassName="w-full flex flex-col gap-5" />
                {styles.length > 0 && (
                  <p data-preview-styles className="pt-6 bw-body-sm text-muted-foreground">
                    {styles.map((v, i) => (
                      <React.Fragment key={v}>
                        {i > 0 && ' · '}
                        <span className={voiceClass(v)}>{voicePartLabel(v, t, song.marks?.names)}</span>
                      </React.Fragment>
                    ))}
                  </p>
                )}
                {shapes && <ShapesRow className="pt-8" chords={chordsUsed(content)} own={song.marks?.shapes} />}
              </div>
            </TransposeProvider>
          </AsTheBand.Provider>
        )}
      </div>
    </aside>
  );
};
