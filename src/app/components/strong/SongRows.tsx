import React from 'react';
import { ArrowUpRight } from '@/app/components/icons';
import { DotText } from '@/app/components/bw/DotText';
import { FitText } from '@/app/components/bw/FitText';
import { AccText } from '@/app/components/ui/Accidentals';
import { cn } from '@/app/components/ui/utils';
import { KeyTag } from '@/app/components/songs/reading/SetKey';
import { keyText } from '@/lib/ireal';
import { setShift } from '@/lib/songPage/setKeys';
import { formatDuration } from '@/lib/songFields';
import { durationLabel } from '@/lib/gigDuration';
import { sectionLabel } from '@/lib/songFormat';
import { useT } from '@/lib/i18n';
import { canDraw, type SongShape } from '@/lib/songShape';
import { DISPLAY, MUSIC, SetLines, SongCount, type DisplaySong } from './MusicDisplay';
import { Facts } from './Facts';
import { MusicDots } from './MusicDots';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';

/**
 * The song being learned, large, on the black display, with its parts in
 * order by the names the band gave them. `count`: how many are being learned.
 */
export const LearningCard: React.FC<{ title: string; artist?: string | null; songKey?: string | null; bpm?: number | null; seconds?: number | null; shape: SongShape | null; count: number; onOpen: () => void }> = ({ title, artist, songKey, bpm, seconds, shape, count, onOpen }) => {
  const t = useT();
  return (
    <button type="button" data-testid="learning-card" onClick={onOpen} className={cn(DISPLAY, 'w-full rounded-[24px] px-4 pt-3.5 pb-3.5 flex flex-col gap-3 text-left cursor-pointer active:opacity-90')}>
      <span className="w-full flex items-start gap-2 bw-label-xs">
        <span className="flex-1 min-w-0 pt-1">{t('Learning')}{count > 1 ? ` · ${count}` : ''}</span>
        <ArrowUpRight className="w-[18px] h-[18px] shrink-0" aria-hidden />
      </span>
      <span data-learning-line className="w-full flex items-center gap-3">
        <span className="flex-1 min-w-0 flex flex-col gap-1.5">
          <FitText as="span" text={title} sizes={[34, 30, 26, 22, 19]} maxLines={2} wholeWords className="bw-display !leading-[0.95]" />
          <SongFactsRow artist={artist} songKey={songKey} bpm={bpm} />
        </span>
        {!!seconds && <span className="shrink-0 bw-num !text-[18px]">{formatDuration(seconds)}</span>}
      </span>
      {shape && (
        <span className={cn('w-full', MUSIC)}>
          <MusicDots pieces={shape.map((s) => ({ size: s.size, label: s.name && sectionLabel(s.name, t) }))} cols={62} sweep />
          <span className="sr-only">{t('Sections: {list}', { list: shape.map((s) => s.name && sectionLabel(s.name, t)).filter(Boolean).join(', ') })}</span>
        </span>
      )}
    </button>
  );
};

/** `inText`: after other words on their line, not a box a line could break before. */
const keyAndTempo = (songKey?: string | null, bpm?: number | null, own?: string | null, inText?: boolean) => {
  const key = keyText(songKey ?? undefined);
  return key || bpm ? <span className="whitespace-nowrap">{key && (setShift(songKey, own) ? <KeyTag own={own!} inSet={songKey} className={inText ? 'inline' : undefined} /> : <span className="normal-case"><AccText text={key} /></span>)}{key && bpm ? ' · ' : ''}{!!bpm && `${bpm}\u00a0BPM`}</span> : null;
};

/**
 * Where a song is, with its key: "Velvet Static · G", "Only you · C". The key goes with the name's last
 * word and is never alone; a name longer than the line wraps, whole. `after`: what is said of it there.
 * `own`: the key it comes from (the band's, for my version), to say how far this one is.
 */
export const SongPlace: React.FC<{ name: string; icon?: React.ReactNode; songKey?: string | null; own?: string | null; after?: string | null; className?: string }> = ({ name, icon, songKey, own, after, className }) => {
  const key = keyText(songKey ?? undefined);
  const cut = name.lastIndexOf(' ') + 1;
  return (
    <span data-song-place className={cn('inline-flex items-center gap-1.5 min-h-4 max-w-full', className)}>
      {icon}
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {name.slice(0, cut)}
        <span className="inline-block max-w-full">
          {name.slice(cut)}
          {key && <> · {setShift(songKey, own) ? <KeyTag own={own!} inSet={songKey} /> : <span className="normal-case"><AccText text={key} /></span>}</>}
          {after && ` · ${after}`}
        </span>
      </span>
    </span>
  );
};

/**
 * What stands under a song's title, always in this order (owner, Dec 26): the artist on a line; then where
 * the song is with its key, its tempo and its state. What is missing leaves no space. Whole, never cut.
 * `where`: its SongPlaces, which say the key; without them (one band's own list, a gig's setlist) the key
 * opens the line; and with nothing else to say there it stays by the artist, "Dell Mercer · E♭m", kept
 * with their last word: a key is never alone on a line. `own`: the song's key, when it is played here in another: by how much, beside it.
 */
export const SongFactsRow: React.FC<{ artist?: string | null; songKey?: string | null; own?: string | null; bpm?: number | null; where?: React.ReactNode; state?: string | null; /** Not on the page's own color: the lit row, a sheet. */ on?: boolean }> = ({ artist, songKey, own, bpm, where, state, on }) => {
  const byArtist = !!artist && !where && !bpm && !state && !!keyText(songKey ?? undefined);
  const facts = byArtist ? null : keyAndTempo(where ? null : songKey, bpm, own);
  const quiet = on ? 'opacity-75' : 'text-muted-foreground';
  return (
    <>
      {artist && (
        <span data-song-artist className="bw-label-xs [overflow-wrap:anywhere]">
          <span className={quiet}>{artist}</span>
          {byArtist && <><span className={quiet}>{'\u00a0·\u00a0'}</span>{keyAndTempo(songKey, null, own, true)}</>}
        </span>
      )}
      {(where || facts || state) && (
        <Facts className="bw-label-xs">
          {where && <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1.5 max-w-full">{where}</span>}
          {facts}
          {state && <span className="max-w-full [overflow-wrap:anywhere]">{state}</span>}
        </Facts>
      )}
    </>
  );
};

/** A song's words in any list: its title, then SongFactsRow's lines. `children`: a line only some rows have. */
export const SongWords: React.FC<React.ComponentProps<typeof SongFactsRow> & { title: string; children?: React.ReactNode; className?: string }> = ({ title, children, className, ...facts }) => (
  <span data-song-lines className={cn('flex-1 min-w-0 flex flex-col gap-1.5', className)}>
    <span className={ROW_TITLE}>{title}</span>
    <SongFactsRow {...facts} />
    {children}
  </span>
);

/** A row of a list of songs: flat between two lines; the one that is open beside the list is lit, a little past the text's edges. */
export const songRow = (open: boolean) => cn(
  'w-[calc(100%+1.5rem)] -mx-3 px-3 min-h-16 flex items-center gap-4 py-2.5 rounded-[16px] text-left transition-colors',
  open ? 'bg-surface-inverse text-surface-inverse-foreground' : 'active:bg-foreground/[0.06]',
);

/** A song's name in a list, the same everywhere: the app's row title, whole however long it is. */
export const SONG_TITLE = ROW_TITLE;

/** A setlist, large: how long it is in dots and its sets as they will sound. */
export const SetlistDisplay: React.FC<{ songs: DisplaySong[]; className?: string }> = ({ songs, className }) => {
  const t = useT();
  const minutes = Math.round(songs.reduce((n, s) => n + s.seconds, 0) / 60);
  if (!songs.length) return null;
  const missing = songs.filter((s) => !(s.seconds > 0)).length;
  if (!canDraw(songs)) {
    return (
      <section data-testid="setlist-display" aria-label={t('Setlist')} className={cn(DISPLAY, 'rounded-[24px] p-4', className)}>
        <SongCount songs={songs} detail={[minutes > 0 ? durationLabel(minutes, t) : '', missing === 1 ? t('1 with no length') : t('{count} with no length', { count: missing })].filter(Boolean).join(' · ')} />
      </section>
    );
  }
  const long = minutes >= 60;
  const sets = new Set(songs.map((s) => s.setNumber ?? 1)).size;
  return (
    <section data-testid="setlist-display" aria-label={t('Setlist')} className={cn(DISPLAY, 'rounded-[24px] px-5 pt-5 pb-4 flex flex-col gap-3.5', className)}>
      <span className="flex items-end gap-2">
        <DotText text={long ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}` : String(minutes)} size={48} air={2} label={t('Total running time {duration}', { duration: durationLabel(minutes, t) })} />
        <span aria-hidden className="bw-display !text-[20px]">{long ? 'h' : 'min'}</span>
        {/* One set has no line of its own to say how many songs it has. */}
        <span className="flex-1 text-right bw-label-sm">{sets > 1 ? t('{count} sets', { count: sets }) : songs.length === 1 ? t('1 song') : t('{count} songs', { count: songs.length })}</span>
      </span>
      <SetLines songs={songs} sweep />
    </section>
  );
};
