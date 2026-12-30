import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Folder, X } from '@/app/components/icons';
import { ConfirmSheet } from '@/app/components/bw/Sheets';
import { FormError, PillButton } from '@/app/components/bw/Form';
import { SongPicker, type PickedSong } from '@/app/components/ui/SongPicker';
import { SetlistSongs } from '@/app/components/setlist/SetlistSongs';
import { SavedSetlistSheet } from '@/app/components/ui/SavedSetlistSheet';
import { cn } from '@/app/components/ui/utils';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { formatDuration } from '@/lib/songFields';
import { supabase } from '@/lib/supabase';
import { dropUnsavedPart } from '@/lib/unsavedEventParts';
import { createSetlist, getSetlist, getSetlists, replaceSetlistSongs, type Setlist, type SetlistState } from '@/lib/services/songs';
import { ownKeyOf, playedKeyOf, setShift } from '@/lib/songPage/setKeys';
import { diffSetlist, entriesFromRows, type SetlistEntry } from '@/lib/setlistChanges';
import { groupSets, hasMarks, headShown, marksFields, setLabel } from '@/lib/setMarks';
import { addBlock, addSongsToSet, dropUnfilled, NEW_SPARES, moveSet as moveSetIn, moveSongToSet, setNamesBySong } from '@/lib/setBlocks';
import { useSetUndo } from '@/app/components/ui/useSetUndo';
import { notifySetlistSaved } from '@/lib/services/setlistNotify';
import { userMessage } from '@/lib/userError';
import { showAppToast } from '@/lib/appToast';
import { deviceAccount } from '@/lib/deviceAccount';
import { dropLiveOrder } from '@/lib/liveOutbox';
import { versionsUnder, waitingLiveOrder } from '@/lib/offline/liveOrderKept';
import { beforeCutoff, SEND_CUTOFF_MS } from '@/lib/offline/cutoff';
import { keepNewGigSetlist, waitingGigSetlist } from '@/lib/offline/gigSetlistKept';
import { isKeepable } from '@/lib/offline/keptActions';
import { getIsNetworkOnline } from '@/lib/offline/networkState';
import { keptOnPhoneText, saveSetlistOrQueue } from '@/lib/offline/repertoireQueue';
import { generateClientId, isOfflineEventId } from '@/lib/offline/syncQueue';

/**
 * The gig's setlist, edited right in its overview by the band admin
 * (Figma "Event detail", setlists admin-only since 074): each set a block
 * with its own Add songs, New set below, long-press and drag to reorder,
 * ✕ to remove. A song is in the setlist once. Nothing is
 * written until Save; then the lineup gets one notification with what changed.
 */

/** A song of the gig's setlist as EventDetail loads it. */
export interface GigSetlistSong {
  id?: string;
  songId?: string;
  setNumber?: number;
  /** Its set's name, and whether it is one of the Spares (366). */
  setName?: string;
  spare?: boolean;
  title: string;
  artist?: string;
  /** The key this list plays it in, null for the song's own: written on Save. Missing: its row's stays. */
  setKey?: string | null;
  [extra: string]: unknown;
}

interface DraftSong {
  uid: string;
  songId: string;
  title: string;
  artist?: string;
  /** The key this setlist plays it in, and the song's own when it is another: said in the row. */
  songKey?: string | null;
  ownKey?: string | null;
  /** The loaded row (key, duration, lyrics…), kept for the optimistic list after Save. */
  source?: GigSetlistSong;
  /** Picked now, with no row yet: its length and tempo, as the loaded ones say them. */
  picked?: { duration?: string; bpm?: number };
}
interface DraftSet {
  uid: string;
  songs: DraftSong[];
  name?: string;
  spare?: boolean;
}

/** "3:41" as the gig's songs say their length. */
const secondsOf = (d: unknown): number => {
  const [m, sec] = String(d ?? '').split(':').map(Number);
  return Number.isFinite(m) && Number.isFinite(sec) ? m * 60 + sec : 0;
};

let seq = 0;
const newUid = (p: string) => `${p}-${Date.now().toString(36)}-${(seq += 1)}`;

const keysOf = (s: GigSetlistSong): Pick<DraftSong, 'songKey' | 'ownKey'> => ({
  ...(typeof s.key === 'string' ? { songKey: s.key } : {}),
  ...(typeof s.ownKey === 'string' ? { ownKey: s.ownKey } : {}),
});

/** Loaded songs grouped by set, in play order. */
export function setsFromGigSongs(songs: GigSetlistSong[]): DraftSet[] {
  const played = songs.map((s, i) => ({ s, i })).filter(({ s }) => s.songId);
  return groupSets(played, ({ s }) => ({ n: typeof s.setNumber === 'number' && s.setNumber >= 1 ? Math.floor(s.setNumber) : 1, name: s.setName, spare: s.spare }))
    .map(({ n, items, name, spare }) => ({
      uid: `set-${n}`,
      songs: items.map(({ s, i }): DraftSong => ({ uid: s.id ? `row-${s.id}` : `song-${s.songId}-${i}`, songId: s.songId!, title: s.title, artist: s.artist, ...keysOf(s), source: s })),
      ...(name ? { name } : {}),
      ...(spare ? { spare: true } : {}),
    }));
}

/** The key it is played in here, as the row says it; null: the song's own. */
const keyHere = (sg: DraftSong): string | null => (sg.ownKey && sg.songKey) || null;

const snapshot = (sets: DraftSet[]) =>
  JSON.stringify(sets.filter((s) => s.songs.length > 0).map((s) => [s.name ?? null, !!s.spare, s.songs.map((sg) => [sg.songId, keyHere(sg)])]));

/** The setlist as stored (its own set numbers), in play order: what a save expects to find (188). */
// With each row's id: saved only over exactly these rows (188, Codex r6 B6).
const loadedOrder = (songs: GigSetlistSong[]): { song_id: string; set_number: number; id?: string; set_name?: string | null; spare?: boolean | null }[] =>
  setsFromGigSongs(songs).flatMap((s) =>
    s.songs.map((sg) => ({
      ...(typeof sg.source?.id === 'string' && sg.source.id ? { id: sg.source.id } : {}),
      song_id: sg.songId,
      set_number: typeof sg.source?.setNumber === 'number' && sg.source.setNumber >= 1 ? Math.floor(sg.source.setNumber) : 1,
      ...(sg.source?.setName ? { set_name: sg.source.setName } : {}),
      ...(sg.source?.spare ? { spare: true } : {}),
    }))
  );

/**
 * Rows to save: empty sets drop out and the rest are numbered 1, 2, …
 * A song that was loaded names its row (188 keeps that row: the same song
 * twice with the first removed leaves the second its own singers and notes).
 */
const rowsOf = (sets: DraftSet[], marked: boolean): { id?: string; song_id: string; set_number: number; key?: string | null; set_name?: string | null; spare?: boolean }[] =>
  sets
    .filter((s) => s.songs.length > 0)
    .flatMap((s, i) =>
      s.songs.map((sg) => ({
        ...(typeof sg.source?.id === 'string' && sg.source.id ? { id: sg.source.id } : {}),
        song_id: sg.songId,
        set_number: i + 1,
        // From a saved setlist, or picked now: the key on screen (the server may give it the row of the one it
        // replaces, with that one's key). A song that was here keeps its row's, somebody else's change included.
        ...(!sg.source ? { key: null } : sg.source.setKey !== undefined ? { key: sg.source.setKey } : {}),
        ...marksFields(s, marked),
      }))
    );

export interface GigSetlistDraft {
  sets: DraftSet[];
  dirty: boolean;
  saving: boolean;
  error: string | null;
  reorder: (setUid: string, songs: DraftSong[]) => void;
  remove: (setUid: string, songUid: string) => void;
  /** Takes these songs out of a set (null: the first), e.g. unticked in the picker. */
  removeSongs: (setUid: string | null, songIds: string[]) => void;
  /** Adds songs to a set; a song in another set moves there (once per setlist). */
  add: (setUid: string | null, picked: PickedSong[]) => void;
  addSet: () => string;
  dropEmpty: (made: string | null) => void;
  nameSet: (setUid: string, name: string | undefined) => void;
  /** Moves a song (row uid) to the end of another set; null: a new set at the end. */
  moveSong: (songUid: string, toSetUid: string | null) => void;
  moveSet: (setUid: string, delta: -1 | 1) => void;
  removeSet: (setUid: string) => void;
  /** Replaces the whole list (a saved setlist loaded as a template). */
  load: (songs: GigSetlistSong[]) => void;
  discard: () => void;
  /** A row changed on the server (its key): the edit waiting keeps everything else. */
  rekey: (patch: (row: GigSetlistSong) => GigSetlistSong) => void;
  save: () => Promise<boolean>;
  /**
   * The setlist is in the library but the gig doesn't show it yet (the link
   * failed or touched no row, case 250): Save (Try again) links that same
   * setlist, never a new copy.
   */
  linkPending: boolean;
}

export function useGigSetlistDraft(opts: {
  songs: GigSetlistSong[];
  setlistId?: string | null;
  eventId?: string;
  bandId?: string | null;
  eventTitle?: string;
  /** After Save: the new list (shown at once) and a reload from the server. */
  onSaved: (songs: GigSetlistSong[], setlistId: string) => void;
}): GigSetlistDraft {
  const { songs, setlistId, eventId, bandId, eventTitle, onSaved } = opts;
  const t = useT();
  const saved = useMemo(() => setsFromGigSongs(songs), [songs]);
  const [draft, setDraft] = useState<DraftSet[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sets = draft ?? saved;
  const dirty = draft !== null && snapshot(draft) !== snapshot(saved);
  // The setlist as it was when this draft started: the save is written only
  // while the setlist is still that, never over someone else's newer one.
  const draftRef = useRef<DraftSet[] | null>(null);
  draftRef.current = draft;
  const baseRef = useRef<{ song_id: string; set_number: number; id?: string; set_name?: string | null; spare?: boolean | null }[] | null>(null);
  /** The order made in Live and not sent yet that the page showed when this draft started: this save has it. */
  const liveOrderRef = useRef<ReturnType<typeof waitingLiveOrder>>(null);
  // Case 250: the setlist made for this gig and not linked yet, with the rows
  // it holds. Every Save after that reuses it: one copy in the library.
  const unlinkedRef = useRef<{ id: string; rows: { song_id: string; set_number: number; key?: string | null; set_name?: string | null; spare?: boolean }[] } | null>(null);
  const [linkPending, setLinkPending] = useState(false);
  /** The id of the setlist this gig gets when it has none: the same for every try, so there is one. */
  const newIdRef = useRef<string | null>(null);

  const update = useCallback(
    (fn: (prev: DraftSet[]) => DraftSet[]) => {
      setError(null);
      if (draftRef.current === null) {
        baseRef.current = loadedOrder(songs);
        liveOrderRef.current = waitingLiveOrder(deviceAccount(), setlistId);
      }
      setDraft((prev) => fn(prev ?? saved));
    },
    [saved, songs, setlistId]
  );

  const { removeSong, removeSet, asBefore, forget, close: closeUndo } = useSetUndo<DraftSong, DraftSet>(sets, update, draft === null);
  // Saved or dropped: there is nothing left to put a song back into.
  useEffect(() => {
    if (draft === null) closeUndo();
  }, [draft, closeUndo]);

  const reorder = useCallback(
    (setUid: string, list: DraftSong[]) => update((prev) => prev.map((s) => (s.uid === setUid ? { ...s, songs: list } : s))),
    [update]
  );
  const remove = useCallback(
    (setUid: string, songUid: string) =>
      removeSong(setUid, songUid, sets.flatMap((s) => s.songs).find((sg) => sg.uid === songUid)?.title ?? ''),
    [removeSong, sets]
  );
  const removeSongs = useCallback(
    (setUid: string | null, songIds: string[]) => {
      if (songIds.length === 0) return;
      const gone = new Set(songIds);
      update((prev) => {
        const target = setUid === NEW_SPARES ? prev.find((s) => s.spare) : (setUid && prev.find((s) => s.uid === setUid)) || prev[0];
        if (!target) return prev;
        return prev.map((s) => (s.uid === target.uid ? { ...s, songs: s.songs.filter((sg) => !gone.has(sg.songId)) } : s));
      });
    },
    [update]
  );
  const add = useCallback(
    (setUid: string | null, picked: PickedSong[]) =>
      update((prev) =>
        addSongsToSet<DraftSong, DraftSet>(
          prev,
          setUid,
          asBefore(
            prev,
            picked
              .filter((p) => p.id)
              .map((p): DraftSong => ({ uid: newUid('song'), songId: p.id, title: p.title, artist: p.artist || undefined, songKey: p.key, picked: { duration: formatDuration(p.duration_seconds) || undefined, bpm: p.bpm ?? undefined } })),
          ),
          () => ({ uid: newUid('set'), songs: [] }),
        )
      ),
    [update, asBefore]
  );
  const addSet = useCallback(() => {
    const uid = newUid('set');
    update((prev) => addBlock<DraftSet>(prev, { uid, songs: [] }));
    return uid;
  }, [update]);
  /** The picker closed with nothing put in the set made for it, or in the Spares (366). */
  const dropEmpty = useCallback((made: string | null) => setDraft((prev) => prev && dropUnfilled(prev, made)), []);
  const nameSet = useCallback((setUid: string, name: string | undefined) => update((prev) => prev.map((s) => (s.uid === setUid ? { ...s, name } : s))), [update]);
  const moveSong = useCallback(
    (songUid: string, toSetUid: string | null) =>
      update((prev) => moveSongToSet<DraftSong, DraftSet>(prev, songUid, toSetUid, () => ({ uid: newUid('set'), songs: [] }))),
    [update]
  );
  const moveSet = useCallback((setUid: string, delta: -1 | 1) => update((prev) => moveSetIn(prev, setUid, delta)), [update]);
  const load = useCallback(
    (list: GigSetlistSong[]) => {
      forget();
      update(() => setsFromGigSongs(list));
    },
    [update, forget]
  );
  const discard = useCallback(() => {
    setDraft(null);
    setError(null);
  }, []);

  const rekey = useCallback((patch: (row: GigSetlistSong) => GigSetlistSong) => {
    setDraft((prev) => prev && prev.map((set) => ({
      ...set,
      songs: set.songs.map((sg) => {
        const source = sg.source && patch(sg.source);
        return source === sg.source ? sg : { ...sg, songKey: undefined, ownKey: undefined, ...keysOf(source!), source };
      }),
    })));
  }, []);

  const save = useCallback(async (): Promise<boolean> => {
    if (!draft || saving) return !dirty;
    if (!dirty) {
      setDraft(null);
      return true;
    }
    setSaving(true);
    setError(null);
    closeUndo();
    // Names and spares are sent when there is one, or there was (366).
    const marked = hasMarks(draft.filter((s) => s.songs.length > 0)) || songs.some((s) => s.setName || s.spare);
    const rows = rowsOf(draft, marked);
    const after: SetlistEntry[] = rows.map((r) => ({ songId: r.song_id, setNumber: r.set_number }));
    const name = eventTitle?.trim() ? t('{title} setlist', { title: eventTitle.trim() }) : t('Event setlist');
    // Shown at once in the new order; the reload fills in keys and lengths.
    const next: GigSetlistSong[] = draft
      .filter((s) => s.songs.length > 0)
      .flatMap((s, i) =>
        s.songs.map((sg) => ({ ...(sg.source ?? { ...sg.picked, ...(sg.songKey ? { key: sg.songKey } : {}) }), id: undefined, setKey: sg.source?.setKey !== undefined ? sg.source.setKey : keyHere(sg), songId: sg.songId, setNumber: i + 1, setName: s.name, spare: s.spare, title: sg.title, artist: sg.artist }))
      );
    /** Kept on this device, to be sent: the page shows it, and says so. */
    const kept = (id: string, timedOut: boolean): true => {
      setDraft(null);
      baseRef.current = null;
      unlinkedRef.current = null;
      setLinkPending(false);
      if (eventId) dropUnsavedPart(eventId, 'setlist');
      haptic.confirm();
      onSaved(next, id);
      showAppToast(keptOnPhoneText(t, timedOut), 'info');
      return true;
    };
    const titled = rows.map((r, i) => ({ ...r, title: next[i]?.title, artist: next[i]?.artist }));
    try {
      let id = setlistId || null;
      let before: SetlistEntry[] = [];
      if (id) {
        const asLoaded = baseRef.current ?? loadedOrder(songs);
        const expected = marked ? asLoaded.map((s) => ({ ...s, set_name: s.set_name ?? null, spare: !!s.spare })) : asLoaded;
        const live = liveOrderRef.current;
        const me = deviceAccount();
        const { error: err, saved: done, conflict, queued, timedOut } = await saveSetlistOrQueue({
          setlistId: id,
          bandId: bandId ?? '',
          name,
          keepName: true,
          eventId: eventId || undefined,
          songs: titled.map(({ artist: _artist, ...r }) => r),
          expected: { songs: expected } as SetlistState,
          ...(live ? { mine: versionsUnder(live) } : {}),
          owner: deviceAccount() ?? undefined,
        });
        if (err) throw err;
        // The order made in Live went with it: alone it has nothing left to say.
        if (live && me && !conflict) dropLiveOrder(me, live);
        if (queued) return kept(id, !!timedOut);
        if (conflict) {
          // Nothing written: the draft stays for the admin to look at again.
          setError(t('Someone else changed this setlist while you were editing. Your changes are still here, not saved yet.'));
          return false;
        }
        before = entriesFromRows(done?.previous ?? []);
      } else {
        // A gig without a setlist yet: create it (once) and link it to the gig.
        if (!bandId || !eventId) throw new Error(t('Could not save the setlist'));
        const plain = rows.map(({ id: _id, ...r }) => r);
        const unlinked = unlinkedRef.current;
        const newId = unlinked?.id ?? (newIdRef.current ??= generateClientId());
        const keep = async (timedOut: boolean) => {
          await keepNewGigSetlist(eventId, { bandId, name, clientId: newId, songs: titled, ...(unlinked ? { made: unlinked.rows } : {}) }, deviceAccount() ?? undefined);
          return kept(newId, timedOut);
        };
        if (!getIsNetworkOnline() || isOfflineEventId(eventId) || (await waitingGigSetlist(eventId))) return await keep(false);
        const cutoffAt = Date.now() + SEND_CUTOFF_MS;
        if (unlinked) {
          // Made by an earlier Save whose link didn't go through: the same setlist, with the songs as they are now.
          if (JSON.stringify(unlinked.rows) !== JSON.stringify(plain)) {
            const answer = await beforeCutoff(replaceSetlistSongs(unlinked.id, plain, { expected: { songs: unlinked.rows.map(({ song_id, set_number }) => ({ song_id, set_number })) } }), cutoffAt);
            if (!answer.done || (answer.value.error && isKeepable(answer.value.error))) return await keep(!answer.done);
            const { error: err, conflict } = answer.value;
            if (err) throw err;
            if (conflict) {
              setError(t('Someone else changed this setlist while you were editing. Your changes are still here, not saved yet.'));
              return false;
            }
            unlinkedRef.current = { id: unlinked.id, rows: plain };
          }
          id = unlinked.id;
        } else {
          const answer = await beforeCutoff(
            createSetlist(
              { id: newId, band_id: bandId, name, song_count: rows.length },
              // A new setlist: new rows, no ids from another one.
              plain.map((r, i) => ({ ...r, position: i + 1 }))
            ),
            cutoffAt,
          );
          if (!answer.done || (answer.value.error && isKeepable(answer.value.error))) return await keep(!answer.done);
          const { data, error: err } = answer.value;
          if (err || !data?.id) throw err || new Error(t('Could not save the setlist'));
          id = data.id;
          unlinkedRef.current = { id, rows: plain };
        }
        // Linked only when the gig's row came back: a link that touched nothing isn't saved.
        const link = await beforeCutoff(Promise.resolve(supabase.from('events').update({ setlist_id: id }).eq('id', eventId).select('id')), cutoffAt);
        if (!link.done || (link.value.error && isKeepable(link.value.error))) return await keep(!link.done);
        const { data: linked, error: linkErr } = link.value;
        if (linkErr || !Array.isArray(linked) || linked.length === 0) {
          setLinkPending(true);
          setError(t('Saved, but not linked to the gig yet'));
          return false;
        }
        unlinkedRef.current = null;
        setLinkPending(false);
        // Saved by hand: a Try again kept from the wizard must not replace it.
        dropUnsavedPart(eventId, 'setlist');
      }
      newIdRef.current = null;
      setDraft(null);
      baseRef.current = null;
      haptic.confirm();
      onSaved(next, id);
      void notifySetlistSaved({ setlistId: id, eventId, change: diffSetlist(before, after) });
      return true;
    } catch (err) {
      setError(userMessage(err, t('Could not save the setlist')));
      return false;
    } finally {
      setSaving(false);
    }
  }, [draft, saving, dirty, setlistId, bandId, eventId, eventTitle, onSaved, t, songs, closeUndo]);

  return { sets, dirty, saving, error, reorder, remove, removeSongs, add, addSet, dropEmpty, nameSet, moveSong, moveSet, removeSet, load, discard, rekey, save, linkPending };
}

/** The editable list: each set a block with its own Add songs (SetBlocks), New set, a saved setlist to start from. */
export const GigSetlistEditor: React.FC<{
  draft: GigSetlistDraft;
  className?: string;
  /** Stacking of the set menu, saved setlists and song picker (above the sheet that holds the list). */
  layerZ?: number;
  /** The band's saved setlists, offered to start from (as the Edit page did). */
  templatesBandId?: string | null;
  /** The gig's own setlist: not offered as a saved one. */
  ownSetlistId?: string | null;
  /** Opens a song's own page, in this setlist. */
  onOpenSong?: (songId: string) => void;
  /** Takes the setlist off the gig (it stays in Setlists): asked first. */
  onTakeOff?: () => void;
}> = ({ draft, className, layerZ = 120, templatesBandId, ownSetlistId, onOpenSong, onTakeOff }) => {
  const [takingOff, setTakingOff] = useState(false);
  const t = useT();
  const { sets } = draft;
  const [saved, setSaved] = useState<Setlist[]>([]);
  const [savedOpen, setSavedOpen] = useState(false);
  const [templateError, setTemplateError] = useState<string | null>(null);
  useEffect(() => {
    if (!templatesBandId) return;
    let cancelled = false;
    getSetlists(templatesBandId).then(({ data }) => {
      if (!cancelled && data) setSaved(data);
    });
    return () => {
      cancelled = true;
    };
  }, [templatesBandId]);
  const loadSaved = async (sl: Setlist) => {
    setSavedOpen(false);
    const { data, error } = await getSetlist(sl.id);
    if (error) {
      setTemplateError(userMessage(error, t('Couldn’t load “{name}”. {error}', { name: sl.name, error: '' }).trim()));
      return;
    }
    // Read, and it really has no songs: said, the list stays as it was.
    if (!data?.songs?.length) {
      setTemplateError(t('“{name}” has no songs yet.', { name: sl.name }));
      return;
    }
    setTemplateError(null);
    haptic.tap();
    draft.load(
      [...data.songs]
        .sort((a, b) => (a.set_number || 1) - (b.set_number || 1) || (a.position ?? 0) - (b.position ?? 0))
        .map((row) => {
          const own = (row.song && ownKeyOf(row.song)) || undefined;
          const moved = !!own && setShift(row.key, own) !== 0;
          return {
            songId: row.song_id, setNumber: row.set_number || 1, title: row.song?.title || t('Untitled'), artist: row.song?.artist || undefined,
            duration: formatDuration(row.song?.duration_seconds) || undefined, bpm: row.song?.bpm || undefined,
            key: moved ? playedKeyOf(row.key, own!) : own, ...(moved ? { ownKey: own } : {}), setKey: row.key || null,
            ...(row.set_name ? { setName: row.set_name } : {}), ...(row.spare ? { spare: true } : {}),
          };
        }),
    );
  };
  const [pickerSet, setPickerSet] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const total = sets.reduce((n, s) => n + s.songs.length, 0);
  const hasSaved = saved.some((s) => s.id !== ownSetlistId);
  /** The set songs are picked for: none yet for new Spares. */
  const pickedSet = pickerSet === NEW_SPARES ? sets.find((s) => s.spare) : sets.find((s) => s.uid === pickerSet) ?? sets[0];
  const pickedName = pickerSet === NEW_SPARES ? t('Spares') : headShown(sets) && pickedSet ? setLabel(sets, sets.indexOf(pickedSet), t) : t('Setlist');

  /** The set "New set" made for the picker now open. */
  const madeSetRef = useRef<string | null>(null);
  const openPicker = (setUid: string | null) => {
    haptic.tap();
    madeSetRef.current = null;
    setPickerSet(setUid);
    setPickerOpen(true);
  };

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      {/* The same rows and sets as in Setlists. */}
      <SetlistSongs<DraftSong>
        sets={sets}
        canEdit
        facts={(sg) => ({ title: sg.title, artist: sg.artist, own: sg.ownKey || sg.songKey, inSet: sg.ownKey ? sg.songKey : null, seconds: secondsOf(sg.source?.duration ?? sg.picked?.duration) })}
        layerZ={layerZ}
        onReorder={draft.reorder}
        onRemoveSong={draft.remove}
        onMoveSong={draft.moveSong}
        onAddSongs={openPicker}
        onNewSet={() => {
          const uid = draft.addSet();
          openPicker(uid);
          madeSetRef.current = uid;
        }}
        onNameSet={draft.nameSet}
        onMoveSet={draft.moveSet}
        onRemoveSet={draft.removeSet}
        onOpenSong={onOpenSong ? (song) => onOpenSong(song.songId) : undefined}
        openWhileEditing
      />
      {hasSaved && (
        <PillButton
          variant={total === 0 ? 'outline' : 'ghost'}
          size="sm"
          fullWidth={false}
          className={total === 0 ? undefined : 'px-0 self-start'}
          icon={<Folder className="w-4 h-4" />}
          onClick={() => setSavedOpen(true)}
        >
          {total === 0 ? t('Start from a saved setlist') : t('Replace with a saved setlist')}
        </PillButton>
      )}
      {onTakeOff && !draft.dirty && total > 0 && (
        <PillButton variant="ghost" size="sm" fullWidth={false} className="px-0 self-start" icon={<X className="w-4 h-4" />} onClick={() => setTakingOff(true)}>
          {t('Remove setlist')}
        </PillButton>
      )}
      <ConfirmSheet
        open={takingOff}
        title={t('Remove the setlist from this gig?')}
        body={t('It stays in Setlists, with its songs. The gig has no setlist until you add one.')}
        confirmLabel={t('Remove setlist')}
        zIndex={layerZ + 4}
        onConfirm={() => { setTakingOff(false); onTakeOff?.(); }}
        onCancel={() => setTakingOff(false)}
      />
      {templateError && <FormError>{templateError}</FormError>}
      {/* Case 250: in the library, not on the gig yet. Try again links the same setlist. */}
      {draft.linkPending && draft.error && (
        <div role="alert" className="flex items-center gap-3 rounded-2xl border border-destructive/40 px-4 py-3">
          <span className="flex-1 min-w-0 bw-body-md text-destructive">{draft.error}</span>
          <PillButton variant="outline" size="sm" fullWidth={false} loading={draft.saving} onClick={() => void draft.save()}>
            {t('Try again')}
          </PillButton>
        </div>
      )}

      <SavedSetlistSheet
        open={savedOpen}
        setlists={saved}
        bandId={templatesBandId}
        excludeId={ownSetlistId}
        replacing={total > 0}
        zIndex={layerZ}
        onPick={(sl) => void loadSaved(sl)}
        onClose={() => setSavedOpen(false)}
      />
      {typeof document !== 'undefined' &&
        createPortal(
          pickerOpen ? (
            <SongPicker
              isOpen
              multiSelect
              zIndex={layerZ + 2}
              overline={pickedName}
              selectedIds={pickedSet?.songs.map((sg) => sg.songId) ?? []}
              elsewhere={setNamesBySong(sets, pickedSet?.uid ?? null, (_, i) => setLabel(sets, i, t))}
              onClose={() => {
                const made = madeSetRef.current;
                madeSetRef.current = null;
                setPickerOpen(false);
                draft.dropEmpty(made);
              }}
              onSelect={(song) => draft.add(pickerSet, [song])}
              // Unticking an "In set" song takes it out (Update setlist).
              onRemoveSelected={(ids) => draft.removeSongs(pickedSet?.uid ?? null, ids)}
              onSelectMultiple={(picked) => {
                draft.add(pickerSet, picked);
                setPickerOpen(false);
              }}
            />
          ) : null,
          document.body
        )}
    </div>
  );
};
