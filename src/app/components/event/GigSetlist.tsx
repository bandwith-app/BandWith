import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, FileText, Pencil, Play } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { OptionsButton, OptionsSheet } from '@/app/components/bw/Sheets';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { SetKeySheet } from '@/app/components/songs/reading/SetKey';
import { useSetKeySaver } from '@/app/components/songs/reading/useSetKeySaver';
import { SetlistSongs, SetlistSummary } from '@/app/components/setlist/SetlistSongs';
import type { PreviewSong } from '@/app/components/event/SetlistPreview';
import { canDraw } from '@/lib/songShape';
import { keyLabel } from '@/lib/ireal';
import { ownKeyOf, playedKeyOf, setShift } from '@/lib/songPage/setKeys';
import { firstKeys } from '@/lib/services/rehearsalSubs';
import { exportSetlistPdf } from '@/lib/services/exportSetlist';
import { groupSets } from '@/lib/setMarks';
import { getSetlist } from '@/lib/services/songs';
import { supabase } from '@/lib/supabase';
import { isCancelledStatus } from '@/lib/eventStatus';
import { keptSetlist, readRepertoire } from '@/lib/offline/repertoire';
import { getIsNetworkOnline } from '@/lib/offline/networkState';
import { showAppToast } from '@/lib/appToast';
import { localToday } from '@/lib/audioPrefetch';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';

/**
 * The gig's setlist as Setlists shows one (2.0): the same rows and sets, Play setlist, and the
 * same Options. Delete setlist is not here: it is the gig's list, not the library's.
 */

const SET_KEY_DONE = 'bw-set-key-changed';

interface Row {
  uid: string;
  songId?: string;
  title: string;
  artist?: string;
  song: PreviewSong;
}

const seconds = (d?: string) => {
  const [m, s] = (d ?? '').split(':').map(Number);
  return Number.isFinite(m) && Number.isFinite(s) ? m * 60 + s : 0;
};

const ownOf = (s: PreviewSong) => ownKeyOf({ key: s.ownKey ?? s.key, chord_chart: s.chart });
const inSetOf = (s: PreviewSong) => (s.ownKey ? s.key ?? null : null);

/**
 * A row with the key the server answered for it. `setKey` (what a Save writes) follows too, on the rows that
 * send one: right after a Save, or with one queued, it still holds the old key and would put it back.
 */
export function rekeyRow<T extends Record<string, unknown>>(row: T, rowId: string, key: string | null): T {
  const s = row as unknown as { id?: string; key?: string; ownKey?: string; chart?: { key?: string }; setKey?: string | null };
  if (s.id !== rowId) return row;
  const own = s.ownKey ?? s.key ?? (s.chart ? keyLabel(s.chart.key as never) : undefined);
  const moved = !!own && !!key && setShift(key, own) !== 0;
  return { ...row, key: moved ? playedKeyOf(key, own!) : s.ownKey ?? s.key, ownKey: moved ? own : undefined, ...(s.setKey !== undefined ? { setKey: key } : {}) };
}

export interface GigSetlistView {
  songs: PreviewSong[];
  setlistId?: string | null;
  bandId?: string | null;
  bandName?: string | null;
  userId?: string | null;
  eventId?: string;
  /** The gig's name and date, under the setlist's name in the PDF. */
  gig: { title: string; date?: string };
  isAdmin?: boolean;
  /** Somebody else plays in this band. */
  others?: boolean;
  /** Changes wait for Save: nothing that reads the saved setlist is offered. */
  dirty: boolean;
  /** A song's page, in this setlist; `start`: it plays from there. */
  onOpenSong?: (songId: string, start?: boolean) => void;
  onNewRehearsal?: (bandId: string, songIds: string[], keys?: Record<string, string>) => void;
  layerZ?: number;
}

/** Returns what draws one (called where the page knows its songs: no hooks in it). */
export function useGigSetlist(onKeyChanged: (rowId: string, key: string | null) => void) {
  const t = useT();
  // Laptop pose: the sheet is the lower half, and the big display would fill it.
  const laptop = useLaptopPose();
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [keyRow, setKeyRow] = useState<PreviewSong | null>(null);
  const [keyChanged, setKeyChanged] = useState(() => {
    try {
      return localStorage.getItem(SET_KEY_DONE) === '1';
    } catch {
      return false;
    }
  });
  const { change, sendNow } = useSetKeySaver(onKeyChanged);
  // Said with the key: the setlist's own name, and who else gets the change.
  // `others` null: not known yet, or not read.
  const [keyPlace, setKeyPlace] = useState<{ name?: string; others: number | null }>({ others: null });
  const readKeyPlace = async (setlistId: string, eventId?: string) => {
    setKeyPlace({ others: null });
    try {
      const [list, gigs] = await Promise.all([getSetlist(setlistId), supabase.from('events').select('id, event_date, status, is_recurring').eq('setlist_id', setlistId)]);
      // Only what is still to come and not called off.
      const today = localToday();
      const others = gigs.error ? null : ((gigs.data ?? []) as { id: string; event_date?: string | null; status?: string | null; is_recurring?: boolean | null }[])
        .filter((e) => e.id !== eventId && !isCancelledStatus(e.status) && (e.is_recurring || !e.event_date || e.event_date >= today)).length;
      setKeyPlace({ name: list.data?.name ?? undefined, others });
    } catch {
      // No signal: a key can't be changed then either (the sheet says so).
    }
  };

  return ({ songs, setlistId, bandId, bandName, userId, eventId, gig, isAdmin, others, dirty, onOpenSong, onNewRehearsal, layerZ = 120 }: GigSetlistView) => {
    const rows: Row[] = songs.map((s, i) => ({ uid: s.id || `${s.songId}-${i}`, songId: s.songId, title: s.title, artist: s.artist, song: s }));
    const sets = groupSets(rows, (r) => ({ n: r.song.setNumber || 1, name: r.song.setName, spare: r.song.spare }))
      .map((g) => ({ uid: `set-${g.n}`, songs: g.items, ...(g.name ? { name: g.name } : {}), ...(g.spare ? { spare: true } : {}) }));
    const ordered = sets.flatMap((s) => s.songs);
    // The Spares are in the list, not in the total (366).
    const drawn = sets.flatMap((s, i) => (s.spare ? [] : s.songs.map((r) => ({ title: r.title, seconds: seconds(r.song.duration), setNumber: i + 1, setName: s.name }))));
    const total = { seconds: drawn.reduce((n, d) => n + d.seconds, 0), missing: drawn.filter((d) => !d.seconds).length };
    const canKey = !!isAdmin && !!setlistId && !dirty;

    const exportPdf = async () => {
      if (exporting) return;
      setExporting(true);
      try {
        // Its own name, as Setlists writes it; with no signal, the copy kept here.
        let name: string | undefined;
        if (setlistId && getIsNetworkOnline()) name = (await getSetlist(setlistId)).data?.name;
        if (!name && setlistId && bandId) name = keptSetlist(await readRepertoire(userId, bandId), setlistId)?.name;
        await exportSetlistPdf({
          name: name?.trim() || t('{title} setlist', { title: gig.title }),
          bandId,
          bandName,
          subtitle: [gig.title, gig.date].filter(Boolean).join(' · '),
          songs: sets.flatMap((s, i) => s.songs.map((r) => ({
            title: r.title,
            artist: r.artist,
            own: ownOf(r.song),
            inSet: inSetOf(r.song),
            bpm: r.song.bpm,
            durationSeconds: seconds(r.song.duration) || null,
            setNumber: i + 1,
            setName: s.name,
            spare: s.spare,
          }))),
        });
      } catch {
        showAppToast(t('Could not export the setlist PDF. Try again.'), 'error');
      } finally {
        setExporting(false);
      }
    };

    const options = rows.length === 0 ? null : <OptionsButton label={t('Setlist options')} disabled={exporting} onClick={() => setOptionsOpen(true)} />;

    const body = (
      <section className="flex flex-col gap-3" aria-label={drawn.length === 1 ? t('Setlist order ({count} song)', { count: 1 }) : t('Setlist order ({count} songs)', { count: drawn.length })}>
        <SetlistSummary drawn={drawn} strong={!laptop && canDraw(drawn) && rows.length > 0} rows={drawn.length} total={total} canEdit={!!isAdmin} />
        {canKey && !keyChanged && <p className="bw-body-sm text-muted-foreground">{t('Tap a key to change it only here.')}</p>}
        <SetlistSongs<Row>
          sets={sets}
          canEdit={false}
          layerZ={layerZ}
          facts={({ song }) => ({ title: song.title, artist: song.artist, own: ownOf(song), inSet: inSetOf(song), seconds: seconds(song.duration), rowId: song.id })}
          keyAtEnd
          onKey={canKey ? (r) => { setKeyRow(r.song); void readKeyPlace(setlistId!, eventId); } : undefined}
          
          onOpenSong={onOpenSong ? (r) => { if (r.songId) onOpenSong(r.songId); } : undefined}
        />
      </section>
    );

    /**
     * Play setlist, and Edit apart for who may (Done, back from editing). `head`: on the line of
     * the title (an open page on a wide screen), outlined: there the page's one lime is Live.
     */
    const actions = ({ onEdit, editName, onDone, head }: { onEdit?: () => void; editName?: string; onDone?: () => void; head?: boolean }) => {
      const play = !!onOpenSong && !!setlistId && !dirty && !onDone && !!ordered[0]?.songId;
      if (!play && !onEdit && !onDone) return undefined;
      const buttons = (
        <>
          {play && (
            <PillButton className={head ? 'flex-auto min-w-fit' : 'flex-1 min-w-0 whitespace-nowrap'} size={head ? 'md' : 'lg'} fullWidth={false} variant={head ? 'outline' : 'primary'} spoken={t('Play setlist')} icon={<Play className="w-[18px] h-[18px]" />} onClick={() => { haptic.tap(); onOpenSong!(ordered[0].songId!, true); }}>
              {head ? t('Play setlist') : (
                // One row at the foot: where it is narrow (a small phone, larger text), the short word.
                <>
                  <span className="@max-[21.8rem]:hidden">{t('Play setlist')}</span>
                  <span className="hidden @max-[21.8rem]:inline" aria-hidden>{t('Play', { context: 'setlist' })}</span>
                </>
              )}
            </PillButton>
          )}
          {onEdit && (
            <PillButton className={head ? 'flex-auto min-w-fit' : play ? 'shrink-0' : 'flex-1'} size={head ? 'md' : 'lg'} fullWidth={false} variant="outline" spoken={editName} icon={<Pencil className="w-[18px] h-[18px]" />} onClick={onEdit}>
              {t('Edit')}
            </PillButton>
          )}
          {onDone && (
            <PillButton className="flex-1" size="md" fullWidth={false} variant="outline" onClick={onDone}>
              {t('Done')}
            </PillButton>
          )}
        </>
      );
      return head ? buttons : <div className="@container w-full max-w-[40rem]"><div className="flex items-center gap-3">{buttons}</div></div>;
    };

    const overlays = typeof document === 'undefined' ? null : createPortal(
      <>
        <OptionsSheet
          open={optionsOpen}
          onClose={() => setOptionsOpen(false)}
          overline={gig.title}
          zIndex={layerZ}
          actions={[
            ...(onNewRehearsal && isAdmin && bandId && !dirty && rows.length > 0
              ? [{ key: 'rehearsal', label: t('New rehearsal'), icon: <Calendar />, onSelect: () => { const picked = ordered.filter((r) => r.songId); onNewRehearsal(bandId, picked.map((r) => r.songId!), firstKeys(picked.map((r) => ({ song_id: r.songId!, key: inSetOf(r.song) })))); } }]
              : []),
            { key: 'export', label: t('Export setlist as PDF'), icon: <FileText />, disabled: exporting || rows.length === 0, onSelect: () => void exportPdf() },
          ]}
        />
        <SetKeySheet
          song={keyRow ? { title: keyRow.title, key: ownOf(keyRow), chart_url: keyRow.score as string | undefined, audio_url: keyRow.audio as string | undefined, backing_track: keyRow.backingTrack as boolean | undefined } : null}
          inSet={keyRow ? inSetOf(songs.find((s) => s.id === keyRow.id) ?? keyRow) : null}
          others={others}
          set={keyPlace.name ?? t('this setlist')}
          note={keyPlace.others === 0 ? undefined : keyPlace.others === null ? t('Every gig or rehearsal that uses this setlist gets this key.') : keyPlace.others === 1 ? t('1 other gig or rehearsal uses this setlist: it gets this key too.') : t('{count} other gigs or rehearsals use this setlist: they get this key too.', { count: keyPlace.others })}
          onChange={(key) => {
            if (!keyRow?.id) return;
            setKeyChanged(true);
            try {
              localStorage.setItem(SET_KEY_DONE, '1');
            } catch {
              // Private mode: only for this visit.
            }
            change({ rowId: keyRow.id, bandId: bandId ?? undefined, title: keyRow.title, set: keyPlace.name ?? gig.title, own: ownOf(keyRow) }, inSetOf(songs.find((s) => s.id === keyRow.id) ?? keyRow), key);
          }}
          onClose={() => {
            sendNow();
            setKeyRow(null);
          }}
        />
      </>,
      document.body,
    );

    return { body, options, actions, overlays };
  };
}
