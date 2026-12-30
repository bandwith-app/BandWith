import React from 'react';
import { SetlistDisplay, SongWords } from '@/app/components/strong/SongRows';
import { KeyTag, useSetKeySpoken } from '@/app/components/songs/reading/SetKey';
import { SetBlocks } from '@/app/components/ui/SetBlocks';
import type { SortableSong } from '@/app/components/ui/SortableSongList';
import type { DisplaySong } from '@/app/components/strong/MusicDisplay';
import { canDraw } from '@/lib/songShape';
import { formatHoursMinutes } from '@/lib/songGenres';
import { formatDuration } from '@/lib/songFields';
import { setlistLine } from '@/lib/setlistSeconds';
import { playedKeyOf } from '@/lib/songPage/setKeys';
import { useT } from '@/lib/i18n';

/**
 * A setlist, the same wherever it is opened (Setlists and a gig, 2.0): how long it is,
 * its sets, and each song as title, artist, key with its semitones, and length.
 */

/** What a row says of its song. */
export interface SetlistRowFacts {
  title?: string;
  artist?: string | null;
  /** The song's own key. */
  own?: string | null;
  /** The key this setlist plays it in; empty: its own. */
  inSet?: string | null;
  seconds?: number | null;
  /** The setlist's row: its key can be changed for that night. */
  rowId?: string;
}

/** Over the songs: the large display, the total, the songs with no length. */
export const SetlistSummary: React.FC<{
  drawn: DisplaySong[];
  /** Shows the large display. */
  strong: boolean;
  rows: number;
  total: { seconds: number; missing: number };
  /** The page's own line already says how many songs and how long: said once. */
  said?: boolean;
  /** Who reads it can't edit: the missing lengths are only said. */
  canEdit?: boolean;
  /** A tap on a row opens the song's page, where its length is added. */
  opens?: boolean;
}> = ({ drawn, strong, rows, total, said, canEdit = true, opens = true }) => {
  const t = useT();
  return (
    <>
      {strong && <SetlistDisplay songs={drawn} />}
      <div className={strong || said ? 'sr-only' : 'flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1'}>
        <h2 className="bw-label-sm text-muted-foreground">{rows === 1 ? t('Setlist order ({count} song)', { count: 1 }) : t('Setlist order ({count} songs)', { count: rows })}</h2>
        {rows > 0 && (
          <span className="bw-label-md shrink-0 text-right" aria-label={t('Total running time {duration}', { duration: formatHoursMinutes(total.seconds) })}>
            {t('Total {duration}', { duration: formatHoursMinutes(total.seconds) })}
          </span>
        )}
      </div>
      {total.missing > 0 && !(strong && !canDraw(drawn)) && (
        <p className="bw-body-sm text-muted-foreground">
          {!canEdit
            ? total.missing === 1
              ? t('{count} song without a duration: the total is not exact.', { count: 1 })
              : t('{count} songs without a duration: the total is not exact.', { count: total.missing })
            : opens
              ? total.missing === 1
                ? t('{count} song without a duration: tap it, then Edit, for an exact total.', { count: 1 })
                : t('{count} songs without a duration: tap one, then Edit, for an exact total.', { count: total.missing })
              : total.missing === 1
              ? t('{count} song without a duration: add it with Edit for an exact total.', { count: 1 })
              : t('{count} songs without a duration: add it with Edit for an exact total.', { count: total.missing })}
        </p>
      )}
    </>
  );
};

type BlocksProps<S extends SortableSong> = Omit<React.ComponentProps<typeof SetBlocks<S>>, 'renderRow' | 'songEnd' | 'setMeta'>;

export function SetlistSongs<S extends SortableSong>({
  facts,
  onKey,
  marker,
  note,
  keyAtEnd,
  after,
  ...blocks
}: BlocksProps<S> & {
  facts: (item: S) => SetlistRowFacts;
  /** Reading: a tap on the key changes it for this setlist only. */
  onKey?: (item: S) => void;
  /** In place of the number, e.g. the song playing now. */
  marker?: (item: S) => React.ReactNode;
  note?: (item: S) => React.ReactNode;
  /** Reading: the key at the end of its row. Editing, it is with the artist. */
  keyAtEnd?: boolean;
  /** Reading: what comes after a song with a backing track, before its key. */
  after?: (item: S) => React.ReactNode;
}) {
  const t = useT();
  const spokenKey = useSetKeySpoken();
  const atEnd = !!keyAtEnd && !blocks.canEdit;
  const played = (f: SetlistRowFacts) => (f.own ? playedKeyOf(f.inSet ?? null, f.own) : null);
  return (
    <SetBlocks<S>
      {...blocks}
      setMeta={(set) => {
        const list = set.songs.map(facts);
        return setlistLine({ count: list.length, seconds: list.reduce((n, f) => n + (f.seconds || 0), 0) }, t);
      }}
      songEnd={atEnd ? (item) => {
        const f = facts(item);
        const can = !!onKey && !!f.rowId;
        const then = after?.(item);
        if (!f.own && !onKey) return then || null;
        const tag = f.own ? <KeyTag own={f.own} inSet={played(f)!} framed={can} /> : <span aria-hidden>–</span>;
        const its = can ? (
          <button
            type="button"
            data-set-key={f.rowId}
            aria-haspopup="dialog"
            onClick={() => onKey!(item)}
            className="min-w-11 min-h-11 px-1 shrink-0 flex items-center justify-end bw-label-md"
          >
            {/* The name is the button's own words, not a label over them: ♭ and ♯ are drawn, and a label can't
                hold "what is written" (axe label-content-name-mismatch on "E♭m"). */}
            <span className="sr-only">{t('Key in this setlist: {key}, {title}', { key: f.own ? spokenKey(f.own, played(f)!) : t('No key yet'), title: f.title ?? '' })}</span>
            <span aria-hidden className="inline-flex">{tag}</span>
          </button>
        ) : (
          <span className="min-w-11 px-1 shrink-0 flex items-center justify-end bw-label-md">{tag}</span>
        );
        return then ? (
          <span className="flex items-center shrink-0">
            {then}
            {its}
          </span>
        ) : its;
      } : undefined}
      renderRow={(item, { number }) => {
        const f = facts(item);
        return (
          <>
            {marker?.(item) || <span className="bw-label-sm text-muted-foreground min-w-5 shrink-0 tabular-nums">{number}</span>}
            <span data-setlist-row={f.rowId} className="flex-1 min-w-0 flex">
              <SongWords title={f.title || t('Untitled song')} artist={f.artist} {...(atEnd ? {} : { songKey: played(f), own: f.own })}>
                {note?.(item)}
              </SongWords>
            </span>
            <span className="bw-label-sm shrink-0 tabular-nums">{f.seconds ? formatDuration(f.seconds) : '—'}</span>
          </>
        );
      }}
    />
  );
}
