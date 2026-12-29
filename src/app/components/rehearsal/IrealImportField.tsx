import React from 'react';
import { LIST_TITLE } from '@/app/components/home/HomeLabel';
import { FileText, Music2, X } from '@/app/components/icons';
import { IconButton, PillButton } from '@/app/components/bw';
import { chartSource, chartSummary, WrittenForNote } from '@/app/components/ui/ChordChart';
import { chartBarCount, type SongChart } from '@/lib/ireal';
import { lyricsSummary, openLyrics } from '@/lib/lyrics';
import { normalizeLyrics } from '@/lib/songFormat';
import { useT } from '@/lib/i18n';
import type { ImportedSong } from '@/lib/songImport';
import type { TimesFor } from './LineTimesNotes';
import { ChordImportSheet } from './ChordImportSheet';

/** The import sheet's way out, and its focus back on the button that opened it. */
const SHEET_GONE_MS = 400;

/**
 * Song form: the song's chord chart, or "Import chords and lyrics", which
 * opens the import sheet (iReal Pro forum, a MusicXML / ChordPro / text file,
 * or pasted lyrics). The lyrics the song has show here too, so an import is
 * seen at once (partner, 12-11: the form looked the same after it).
 */
export const IrealImportField: React.FC<{
  chart: SongChart | null;
  onChange: (chart: SongChart | null) => void;
  /** Whatever the sheet brings: a chart, lyrics, or both. */
  onImport: (song: ImportedSong) => void;
  /** The song's title: preselects the matching songs of a playlist. */
  title: string;
  artist?: string;
  lyrics: string;
  onRemoveLyrics: () => void;
  /** Brought in just now: what saves them. */
  savedBy?: string | null;
  /** The song a .lrc's line times would land on. */
  timesFor?: TimesFor;
}> = ({ chart, onChange, onImport, title, artist, lyrics, onRemoveLyrics, savedBy, timesFor }) => {
  const t = useT();
  const [open, setOpen] = React.useState(false);
  const hasLyrics = !!lyrics.trim();

  // What came in is put in sight once the sheet has gone: on a short screen
  // (Duo in Laptop pose) the card was below the fold, as if nothing happened.
  const card = React.useRef<HTMLDivElement>(null);
  const [imports, setImports] = React.useState(0);
  React.useEffect(() => {
    if (!imports) return;
    const id = window.setTimeout(() => {
      const still = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      card.current?.scrollIntoView?.({ block: 'center', behavior: still ? 'auto' : 'smooth' });
    }, SHEET_GONE_MS);
    return () => window.clearTimeout(id);
  }, [imports]);
  const pick = (song: ImportedSong) => {
    onImport(song);
    setImports((n) => n + 1);
  };

  const sheet = <ChordImportSheet open={open} onClose={() => setOpen(false)} onPick={pick} title={title} artist={artist} hasLyrics={hasLyrics} timesFor={timesFor} />;

  const { first, lines } = lyricsSummary(normalizeLyrics(lyrics));
  const lyricsCard = hasLyrics ? (
    <div ref={card} role="group" aria-label={t('Lyrics')} className="flex flex-col gap-3 p-4 rounded-[24px] bg-card text-card-foreground">
      <div className="flex items-start gap-3">
        <FileText className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
        <span className="flex-1 min-w-0 flex flex-col gap-1" role="status">
          <span className="bw-label-sm text-muted-foreground">{t('Lyrics')}</span>
          <span className="bw-label-md truncate">{first}</span>
          <span className="bw-body-sm text-muted-foreground">
            {[lines === 0 ? null : lines === 1 ? t('1 line') : t('{count} lines', { count: lines }), savedBy].filter(Boolean).join(' · ')}
          </span>
        </span>
        <IconButton label={t('Remove lyrics')} size="sm" icon={<X />} onClick={onRemoveLyrics} />
      </div>
      <div className="flex flex-wrap gap-2">
        <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => openLyrics({ title: title.trim() || t('Lyrics'), artist, lyrics })}>
          {t('Preview lyrics')}
        </PillButton>
        {!chart && (
          <PillButton size="sm" variant="ghost" fullWidth={false} onClick={() => setOpen(true)}>
            {t('Replace')}
          </PillButton>
        )}
      </div>
    </div>
  ) : null;

  if (chart) {
    const sections = chart.sections.map((s) => s.label).filter(Boolean).join(' ');
    return (
      <>
      {lyricsCard}
      <div ref={hasLyrics ? undefined : card} className="flex flex-col gap-3 p-4 rounded-[24px] bg-card text-card-foreground">
        <div className="flex items-start gap-3">
          <Music2 className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
          <span className="flex-1 min-w-0 flex flex-col gap-1">
            <span className="bw-label-sm text-muted-foreground">{t('Chord chart')}</span>
            <span className={LIST_TITLE}>{chart.title}</span>
            <span className="bw-body-sm text-muted-foreground">
              {[chartSummary(chart), chartBarCount(chart) === 1 ? t('1 bar') : t('{count} bars', { count: chartBarCount(chart) }), sections].filter(Boolean).join(' · ')}
            </span>
            <span className="bw-body-sm text-muted-foreground truncate">{chartSource(chart, t)}</span>
            <WrittenForNote chart={chart} />
          </span>
          <IconButton label={t('Remove chord chart')} size="sm" icon={<X />} onClick={() => onChange(null)} />
        </div>
        <div className="flex flex-wrap gap-2">
          <PillButton
            size="sm"
            variant="outline"
            fullWidth={false}
            onClick={() => openLyrics({ title: chart.title, artist: chart.composer, lyrics: '', chart, view: 'structure' })}
          >
            {t('Preview chords')}
          </PillButton>
          <PillButton size="sm" variant="ghost" fullWidth={false} onClick={() => setOpen(true)}>
            {t('Replace')}
          </PillButton>
        </div>
      </div>
      {sheet}
      </>
    );
  }

  return (
    <>
      {lyricsCard}
      <PillButton size="md" variant="outline" fullWidth={false} className="self-start" icon={<Music2 className="w-4 h-4" />} onClick={() => setOpen(true)}>
        {t('Import chords and lyrics')}
      </PillButton>
      {sheet}
    </>
  );
};
