import React from 'react';
import { Card } from '@/app/components/bw/Screen';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { Check, ChevronRight, ListMusic, Loader2, Users } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { BandChip } from '@/app/components/strong/BandChip';
import { SongLine } from '@/app/components/strong/SongRows';
import { songShape } from '@/lib/songShape';
import { useBandLook } from '@/lib/strongLook';
import { formatDuration } from '@/lib/songFields';
import { listOf } from '@/lib/mySongs/lists';
import type { Song } from '@/lib/services/songs';
import { allSetlists, allSongs, type PlaceTarget, type RepertoirePlace } from './RepertoirePlaces';

/** Whose song a row is. */
export const BandLine: React.FC<{ name: string }> = ({ name }) => (
  <span className="flex items-center gap-1.5 bw-label-xs text-muted-foreground min-w-0">
    <Users className="w-3.5 h-3.5 shrink-0" aria-hidden />
    <span className="truncate">{name}</span>
  </span>
);
/** The same on a song's page, when the band isn't the one open in the app. */
export const SongOwnerRow: React.FC<{ name: string }> = ({ name }) => (
  <div className="w-full min-h-11 px-4 py-1 rounded-[20px] bg-card text-card-foreground flex items-center gap-3" data-testid="song-owner">
    <Users className="w-5 h-5 shrink-0" aria-hidden />
    <span className="flex-1 min-w-0 bw-body-md truncate">{name}</span>
  </div>
);
const row = 'w-full min-h-16 flex items-center gap-3 px-4 py-3 rounded-[24px] text-left active:scale-[0.99] transition-transform';
const look = (on: boolean) => cn(row, on ? 'bg-surface-inverse text-surface-inverse-foreground' : 'bg-card text-card-foreground');

/** A song listed under a place that isn't the one on screen, or in "All my bands". */
export const PlaceSongRow: React.FC<{ song: Song; band?: string; state?: React.ReactNode; open?: boolean; onOpen: () => void }> = ({ song, band, state, open = false, onOpen }) => {
  const t = useT();
  return (
    <button type="button" data-testid="rep-other-row" aria-current={open ? 'true' : undefined} onClick={onOpen} className={look(open)}>
      <span className="flex-1 min-w-0 flex flex-col gap-1">
        <span className="bw-label-md truncate">{song.title}</span>
        <span className="bw-body-sm text-muted-foreground truncate">{[song.artist, song.key].filter(Boolean).join(' · ') || t('Unknown artist')}</span>
        {band && <BandLine name={band} />}
        {state}
      </span>
      {open ? <Check className="w-5 h-5 shrink-0" aria-hidden /> : <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />}
    </button>
  );
};

/** strong_look: the same row, flat, with the band's name on its color and the song drawn in it. */
const StrongSongRow: React.FC<{ song: Song; longest: number; open: boolean; onOpen: () => void }> = ({ song, longest, open, onOpen }) => {
  const t = useT();
  const look = useBandLook()(song.band_id);
  const shape = React.useMemo(() => songShape(song), [song]);
  return (
    <button type="button" data-testid="rep-other-row" aria-current={open ? 'true' : undefined} onClick={onOpen} className={cn('w-full min-h-16 flex flex-col gap-1 py-2 text-left active:opacity-70', open && 'opacity-70')}>
      <span className="w-full flex items-baseline gap-3">
        <span className="flex-1 min-w-0 truncate [font-family:var(--font-display)] font-bold text-[19px] leading-[1.15] tracking-[-0.02em]">{song.title}</span>
        <span className="bw-label-md shrink-0">{song.duration_seconds ? formatDuration(song.duration_seconds) : '—'}</span>
      </span>
      <span className="w-full flex items-center gap-2">
        <BandChip look={look} size="sm" className="shrink-0 !max-w-[45%]" />
        <span className="flex-1 min-w-0 bw-body-sm text-muted-foreground truncate">{[song.artist, song.key].filter(Boolean).join(' · ') || t('Unknown artist')}</span>
      </span>
      <SongLine seconds={song.duration_seconds} shape={shape} longest={longest} look={look} cols={104} />
    </button>
  );
};

/** "All my bands": their songs or setlists together, A–Z. The same song in two bands is two rows, each with its band. */
export const AllBandsList: React.FC<{ places: RepertoirePlace; view: 'songs' | 'setlists'; query: string; openId: string | null; found: boolean; strong?: boolean; onOpen: (what: PlaceTarget, bandId: string) => void }> = ({ places, view, query, openId, found, strong, onOpen }) => {
  const lookOf = useBandLook();
  const t = useT();
  const { bands, lists, nameOf, refresh } = places;
  const has = (...texts: (string | null | undefined)[]) => !query || texts.some((x) => x?.toLowerCase().includes(query));
  const songs = view === 'songs' ? allSongs(lists, bands).filter((s) => has(s.title, s.artist)) : [];
  const setlists = view === 'setlists' ? allSetlists(lists, bands).filter((s) => has(s.name)) : [];
  const longest = strong ? Math.max(0, ...songs.map((s) => s.duration_seconds || 0)) : 0;
  const waiting = bands.some((b) => !lists[b.id]);
  const failed = bands.filter((b) => lists[b.id] === 'failed');
  const none = !songs.length && !setlists.length && !waiting && failed.length < bands.length;
  return (
    <>
      {failed.map((b) => (
        <LoadFailed key={b.id} message={t('Could not load {band}’s songs and setlists', { band: b.name })} onRetry={refresh} />
      ))}
      {none && !found && (
        <Card className="items-center text-center py-10 gap-1">
          <h2 className="bw-h3">{query ? t('No matches') : view === 'songs' ? t('No songs yet') : t('No setlists yet')}</h2>
        </Card>
      )}
      {(songs.length > 0 || setlists.length > 0) && (
        <ul className={cn('flex flex-col', strong && view === 'songs' ? 'divide-y divide-border' : 'gap-4')} aria-label={t('All my bands')} data-testid="all-bands-list">
          {songs.map((s) => (
            <li key={s.id}>
              {strong ? <StrongSongRow song={s} longest={longest} open={s.id === openId} onOpen={() => onOpen({ kind: 'song', id: s.id }, s.band_id)} /> : <PlaceSongRow song={s} band={nameOf(s.band_id)} open={s.id === openId} onOpen={() => onOpen({ kind: 'song', id: s.id }, s.band_id)} />}
            </li>
          ))}
          {setlists.map((s) => (
            <li key={s.id}>
              <button type="button" aria-current={s.id === openId ? 'true' : undefined} onClick={() => onOpen({ kind: 'setlist', id: s.id }, s.band_id!)} className={look(s.id === openId)}>
                <span className="w-11 h-11 rounded-full bg-foreground/[0.08] flex items-center justify-center shrink-0">
                  <ListMusic className="w-5 h-5" aria-hidden />
                </span>
                <span className="flex-1 min-w-0 flex flex-col gap-1">
                  <span className="bw-h3 truncate">{s.name}</span>
                  <span className="bw-body-sm text-muted-foreground">{(s.song_count || 0) === 1 ? t('{count} song', { count: 1 }) : t('{count} songs', { count: s.song_count || 0 })}</span>
                  {strong ? <BandChip look={lookOf(s.band_id)} name={nameOf(s.band_id!)} size="sm" className="self-start" /> : <BandLine name={nameOf(s.band_id!)} />}
                </span>
                <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {waiting && !bands.every((b) => listOf(lists, b.id)) && (
        <div className="flex items-center justify-center py-10" role="status" aria-label={t('Loading…')}>
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      )}
    </>
  );
};
