import React from 'react';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { Check, ChevronRight, ListMusic, Loader2, Lock, Users } from '@/app/components/icons';
import { LIST_TITLE } from '@/app/components/home/HomeLabel';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { BandDot } from '@/app/components/bw/BandDot';
import type { BandMark } from '@/lib/bandColor';
import { SongPlace, SongWords, songRow } from '@/app/components/strong/SongRows';
import { useBandMarks } from '@/lib/useBandMarks';
import { formatDuration } from '@/lib/songFields';
import { listOf, withoutSongs } from '@/lib/mySongs/lists';
import { setlistLine, setlistShown } from '@/lib/setlistSeconds';
import { setlistsWithSaves, useWaitingSaves } from '@/lib/offline/repertoireQueue';
import type { Song } from '@/lib/services/songs';
import { keysSaid, opens, versionsOf, type OneSong } from '@/lib/mySongs/oneList';
import { allSetlists, type PlaceTarget, type RepertoirePlace } from './RepertoirePlaces';
import { EmptyState, NoMatch } from '@/app/components/ui/EmptyState';

/** Whose song it is, on a song's page, when the band isn't the one open in the app. */
export const SongOwnerRow: React.FC<{ name: string }> = ({ name }) => (
  <div className="w-full min-h-11 px-4 py-1 rounded-[20px] bg-card text-card-foreground flex items-center gap-3" data-testid="song-owner">
    <Users className="w-5 h-5 shrink-0" aria-hidden />
    <span className="flex-1 min-w-0 bw-body-md">{name}</span>
  </div>
);
const row = 'w-full min-h-16 flex items-center gap-3 px-4 py-3 rounded-[24px] text-left active:scale-[0.99] transition-transform';
const look = (on: boolean) => cn(row, on ? 'bw-row-open' : 'bg-card text-card-foreground');

const RowEnd: React.FC<{ song: Song; open: boolean }> = ({ song, open }) => (
  <>
    {!!song.duration_seconds && <span className="bw-label-md shrink-0">{formatDuration(song.duration_seconds)}</span>}
    {open ? <Check className="w-5 h-5 shrink-0" aria-hidden /> : <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />}
  </>
);

/** A song listed under a place that isn't the one on screen: with its band's mark and name, or `where` it stands. */
export const PlaceSongRow: React.FC<{ song: Song; band?: string; mark?: BandMark; where?: React.ReactNode; open?: boolean; onOpen: () => void }> = ({ song, band, mark, where, open = false, onOpen }) => (
  <button type="button" data-testid="rep-other-row" data-hub-row aria-current={open ? 'true' : undefined} onClick={onOpen} className={songRow(open)}>
    <SongWords title={song.title} artist={song.artist} songKey={song.key} on={open} where={where ?? (band && <SongPlace name={band} icon={mark && <BandDot color={mark.color} />} songKey={song.key} />)} />
    <RowEnd song={song} open={open} />
  </button>
);

/** One song in "All": the artist, then my version and each band that has it, with their keys (keysSaid). Only mine is only mine. */
const OneSongRow: React.FC<{ row: OneSong; song: Song; nameOf: (id: string) => string; marks: Record<string, BandMark | undefined>; open: boolean; under?: true; onOpen: () => void }> = ({ row, song, nameOf, marks, open, under, onOpen }) => {
  const t = useT();
  const where = keysSaid(row).map(({ song: s, key, own }) => {
    if (s !== row.mine) return <SongPlace key={s.id} name={nameOf(s.band_id)} icon={marks[s.band_id] && <BandDot color={marks[s.band_id]!.color} />} songKey={key} after={s.status === 'suggested' ? t('Suggested') : null} />;
    return row.bands.length
      ? <SongPlace key={s.id} name={t('My version')} songKey={key} own={own} className={cn('px-1.5 rounded-[6px]', open ? 'bg-white/20 dark:bg-black/15' : 'bg-foreground/[0.1]')} />
      : <SongPlace key={s.id} name={t('Only you')} icon={<Lock className="w-3.5 h-3.5 shrink-0" aria-hidden />} songKey={key} />;
  });
  return (
    <button type="button" data-testid="rep-other-row" data-hub-row data-lit-under={under} aria-current={open ? 'true' : undefined} onClick={onOpen} className={songRow(open)}>
      <SongWords title={song.title} artist={song.artist} on={open} where={where} />
      <RowEnd song={song} open={open} />
    </button>
  );
};
const OnlyYou: React.FC = () => {
  const t = useT();
  return (
    <span className="inline-flex items-center gap-1.5">
      <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden />
      {t('Only you')}
    </span>
  );
};

/** What "All" holds: for the list, and for what is said beside it (SetlistManagerView). */
export function useAllBandsRows(places: RepertoirePlace | null | undefined, view: string, query = '') {
  const bands = places?.bands;
  const lists = places?.lists;
  const mineId = places?.mineId;
  const placeIds = React.useMemo(() => [...(bands ?? []).map((b) => b.id), ...(mineId ? [mineId] : [])], [bands, mineId]);
  const saves = useWaitingSaves(placeIds);
  const songs = view === 'songs' ? places?.one ?? [] : [];
  const setlists = view === 'setlists' && places ? withoutSongs(setlistsWithSaves(allSetlists(places.lists, places.bands, mineId ?? null), saves), places.gone) : [];
  const failed = (bands ?? []).filter((b) => lists?.[b.id] === 'failed');
  /** Every place was read: only then nothing is in none of them. */
  const read = !(bands ?? []).some((b) => !lists?.[b.id]) && !failed.length && places?.mineState === 'read';
  const q = query.trim().toLowerCase();
  const has = (...texts: (string | null | undefined)[]) => !q || texts.some((x) => x?.toLowerCase().includes(q));
  const found = songs.filter((r) => versionsOf(r).some((x) => has(x.title, x.artist)));
  const foundSets = setlists.filter((x) => has(x.name));
  return { found, foundSets, placeIds, length: songs.length + setlists.length, failed: failed.length > 0 || places?.mineState === 'failed', failedBands: failed, read };
}

/** What the page says beside "All" when it was not read: the one band it is about by name; when only some failed, the list still says which. */
export function failedWords(failed: { name: string }[], places: Pick<RepertoirePlace, 'mineState' | 'bands'>, t: ReturnType<typeof useT>): { message: string; noSignal: string; quiet: string[] } {
  const named = failed.map((b) => t('Could not load {band}’s songs and setlists', { band: b.name }));
  const mineToo = places.mineState === 'failed';
  if (named.length === 1 && !mineToo) return { message: named[0], noSignal: t('No signal. Open {band}’s repertoire once with signal and it stays on this device.', { band: failed[0].name }), quiet: [] };
  return { message: t('Could not load your songs and setlists'), noSignal: t('No signal. Open Repertoire once with signal and it stays on this device.'), quiet: mineToo && named.length === places.bands.length ? named : [] };
}

/** "All": every song once, mine and the bands' (oneList.ts); every setlist by itself, with whose it is. A–Z. */
export const AllBandsList: React.FC<{ places: RepertoirePlace; view: 'songs' | 'setlists'; query: string; onClear: () => void; openId: string | null; /** Another page stands in front of the open one: its row is not marked. */ covered?: boolean; onOpen: (what: PlaceTarget, placeId: string) => void }> = ({ places, view, query, onClear, openId, covered = false, onOpen }) => {
  const marks = useBandMarks();
  const t = useT();
  const { bands, lists, one, mineId, openBand, nameOf, refresh, retry, mineState, gone } = places;
  const q = query.trim().toLowerCase();
  const rows = useAllBandsRows(places, view, query);
  const { placeIds, read, failedBands: failed } = rows;
  const { found: songs, foundSets: setlists } = rows;
  /** The songs beside them, as they are now: a setlist is counted from them (setlistSeconds.ts). */
  const songsById = React.useMemo(() => new Map(placeIds.flatMap((id) => listOf(lists, id)?.songs ?? []).map((s) => [s.id, s])), [lists, placeIds]);
  const none = !songs.length && !setlists.length;
  return (
    <>
      {failed.map((b) => (
        <LoadFailed key={b.id} message={t('Could not load {band}’s songs and setlists', { band: b.name })} noSignal={t('No signal. Open {band}’s repertoire once with signal and it stays on this device.', { band: b.name })} onRetry={refresh} />
      ))}
      {mineState === 'failed' && <LoadFailed message={t('Could not load your songs and setlists')} noSignal={t('No signal. Open Repertoire once with signal and it stays on this device.')} onRetry={retry} />}
      <NoMatch read={read} when={none && !!q} query={query} onClear={onClear} />
      {read && none && !q && <EmptyState title={view === 'songs' ? t('No songs yet') : t('No setlists yet')} />}
      {(songs.length > 0 || setlists.length > 0) && (
        <ul className={cn('flex flex-col', view === 'songs' ? '-mt-2 divide-y divide-border' : 'gap-4')} aria-label={t('All')} data-testid="all-bands-list">
          {songs.map((r) => {
            const s = opens(r, openBand?.id);
            return (
              <li key={s.id}>
                <OneSongRow row={r} song={s} nameOf={nameOf} marks={marks} open={!covered && versionsOf(r).some((x) => x.id === openId)} under={(covered && versionsOf(r).some((x) => x.id === openId)) || undefined} onOpen={() => onOpen({ kind: 'song', id: s.id }, s.band_id)} />
              </li>
            );
          })}
          {setlists.map((s) => (
            <li key={s.id}>
              <button type="button" data-hub-row data-lit-under={(covered && s.id === openId) || undefined} aria-current={!covered && s.id === openId ? 'true' : undefined} onClick={() => onOpen({ kind: 'setlist', id: s.id }, s.band_id!)} className={look(!covered && s.id === openId)}>
                <span className="w-11 h-11 rounded-full bg-foreground/[0.08] flex items-center justify-center shrink-0">
                  <ListMusic className="w-5 h-5" aria-hidden />
                </span>
                <span className="flex-1 min-w-0 flex flex-col gap-1">
                  <span className={LIST_TITLE}>{s.name}</span>
                  <span className="bw-label-sm text-muted-foreground">{setlistLine(setlistShown(s, songsById), t)}</span>
                  <span className="flex items-center gap-1.5 bw-label-xs">
                    {s.band_id === mineId ? <OnlyYou /> : (
                      <>
                        {marks[s.band_id!] && <BandDot color={marks[s.band_id!].color} />}
                        {nameOf(s.band_id!)}
                      </>
                    )}
                  </span>
                </span>
                <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {(bands.some((b) => !lists[b.id]) || mineState === 'loading') && (
        <div className="flex items-center justify-center py-10" role="status" aria-label={t('Loading…')}>
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      )}
    </>
  );
};
