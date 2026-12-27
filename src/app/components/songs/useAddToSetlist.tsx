import React from 'react';
import type { SheetAction } from '@/app/components/bw/Sheets';
import { ListMusic } from '@/app/components/icons';
import { SavedSetlistSheet } from '@/app/components/ui/SavedSetlistSheet';
import { showAppToast } from '@/lib/appToast';
import { useT } from '@/lib/i18n';
import { keptOnPhoneText, saveSetlistOrQueue } from '@/lib/offline/repertoireQueue';
import type { SavedSetlistRow, Setlist, SetlistWithSongs, Song } from '@/lib/services/songs';
import { notifySetlistSaved } from '@/lib/services/setlistNotify';
import { diffSetlist } from '@/lib/setlistChanges';
import { userMessage } from '@/lib/userError';

const OPTIONS_LAYER = 120;

/**
 * Song options › "Add to a setlist" (admins, who change the setlists today):
 * the band's setlists to pick from; the song goes at the end of the last set.
 * Saved as the setlist's own page saves (only over what was read, kept on the
 * phone with no signal). One that has it already is left as it is, and said.
 */
export function useAddToSetlist(opts: {
  setlists: Setlist[];
  bandId?: string | null;
  userId?: string | null;
  /** The setlist open on this screen: it is changed there. */
  openId?: string | null;
  /** A setlist with its songs, as this device knows it best (one waiting to be sent too). */
  read: (id: string) => Promise<{ data: SetlistWithSongs | null; error: Error | null }>;
  onAdded: (setlistId: string, song: Song, saved?: { rows?: SavedSetlistRow[]; at: number }) => void;
}): { actionFor: (song: Song) => SheetAction[]; sheet: React.ReactNode } {
  const t = useT();
  const { setlists, bandId, userId, openId, read, onAdded } = opts;
  const [song, setSong] = React.useState<Song | null>(null);
  const [open, setOpen] = React.useState(false);
  const busy = React.useRef(false);
  const some = setlists.some((s) => s.id !== openId);

  const add = async (to: Setlist, what: Song) => {
    if (busy.current) return;
    busy.current = true;
    setOpen(false);
    try {
      // Changed by someone else between the reading and the saving: read once more.
      for (let tries = 0; ; tries++) {
        const { data, error } = await read(to.id);
        if (!data) throw error ?? new Error('setlist not read');
        const rows = [...data.songs].sort((a, b) => (a.set_number ?? 1) - (b.set_number ?? 1) || a.position - b.position || String(a.id).localeCompare(String(b.id)));
        if (rows.some((r) => r.song_id === what.id)) return void showAppToast(t('{song} is already in {setlist}', { song: what.title, setlist: data.name }), 'info');
        const now = rows.map((r) => ({ ...(r.id ? { id: r.id } : {}), song_id: r.song_id, set_number: r.set_number ?? 1 }));
        const set_number = now[now.length - 1]?.set_number ?? 1;
        const at = Date.now();
        const res = await saveSetlistOrQueue({
          setlistId: to.id,
          bandId: what.band_id,
          name: data.name,
          songs: [...now.map((r, i) => ({ ...r, ...(rows[i].song?.title ? { title: rows[i].song!.title } : {}) })), { song_id: what.id, set_number, key: null, title: what.title }],
          expected: { name: data.name, songs: now.map((r, i) => ({ ...r, vocal_parts: (rows[i] as { vocal_parts?: unknown }).vocal_parts ?? null })) },
          previousName: data.name,
          owner: userId,
        });
        if (res.conflict && !tries) continue;
        if (res.conflict) throw new Error('setlist changed twice');
        if (res.error) throw res.error;
        const added = t('Added to {setlist}', { setlist: data.name });
        if (res.queued) return void showAppToast(`${added}. ${keptOnPhoneText(t, !!res.timedOut)}`, 'info');
        onAdded(to.id, what, { rows: res.saved?.rows, at });
        const entries = (list: { song_id: string; set_number: number }[]) => list.map((r) => ({ songId: r.song_id, setNumber: r.set_number }));
        void notifySetlistSaved({ setlistId: to.id, change: diffSetlist(entries(now), entries([...now, { song_id: what.id, set_number }])) });
        return void showAppToast(added, 'success');
      }
    } catch (e) {
      showAppToast(userMessage(e, t('Couldn’t add it to {setlist}. Try again.', { setlist: to.name })), 'error');
    } finally {
      busy.current = false;
    }
  };

  return {
    actionFor: (s) =>
      some && s.band_id === bandId
        ? [{ key: 'setlist', label: t('Add to a setlist'), icon: <ListMusic />, more: true, onSelect: () => (setSong(s), setOpen(true)) }]
        : [],
    sheet: (
      <SavedSetlistSheet
        open={open}
        setlists={setlists}
        bandId={bandId}
        excludeId={openId}
        adding={song?.title}
        onPick={(s) => song && void add(s, song)}
        onClose={() => setOpen(false)}
        zIndex={OPTIONS_LAYER}
      />
    ),
  };
}
