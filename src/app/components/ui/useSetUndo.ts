import { useCallback, useEffect, useRef } from 'react';
import { dismissAppToast, showAppToast } from '@/lib/appToast';
import { putSetBack, putSongBack, removeSet as removeSetFrom, type BlockSong, type SetBlock } from '@/lib/setBlocks';
import { useT } from '@/lib/i18n';
import { setLabel } from '@/lib/setMarks';

/** "“Hudson Line” removed", with Undo, as everywhere in the app; closed with the page, or by `close` once there is nothing to put back into. */
export function useRemovedToast() {
  const t = useT();
  const open = useRef<string[]>([]);
  const close = useCallback(() => {
    open.current.forEach(dismissAppToast);
    open.current = [];
  }, []);
  useEffect(() => close, [close]);
  const say = useCallback(
    (message: string, undo: () => void) => {
      open.current.push(showAppToast(message, 'info', { label: t('Undo'), onClick: undo }));
    },
    [t],
  );
  const song = useCallback((title: string, undo: () => void) => say(t('“{title}” removed', { title }), undo), [say, t]);
  return { say, song, close };
}

/**
 * Remove song and Remove set in a setlist not saved yet (gig, gig form, Repertoire): both with Undo, and a song
 * picked again before saving is the one that was there: its key here, its row, and so its notes and singers.
 * `fresh`: nothing changed yet, so nothing was taken out of `sets`.
 */
export function useSetUndo<S extends BlockSong, B extends SetBlock<S>>(sets: B[], change: (fn: (prev: B[]) => B[]) => void, fresh = false) {
  const t = useT();
  const { say, song: saySong, close } = useRemovedToast();
  const now = useRef(sets);
  now.current = sets;
  /** Every song that was in the setlist since it was opened, as it was last. */
  const known = useRef(new Map<string, S>());
  useEffect(() => {
    if (fresh) known.current.clear();
    for (const set of sets) for (const sg of set.songs || []) known.current.set(sg.uid, sg);
  }, [sets, fresh]);

  const removeSong = useCallback(
    (setUid: string, songUid: string, title: string) => {
      const was = now.current;
      if (!was.some((s) => s.uid === setUid && (s.songs || []).some((sg) => sg.uid === songUid))) return;
      change((prev) => prev.map((s) => (s.uid === setUid ? { ...s, songs: (s.songs || []).filter((sg) => sg.uid !== songUid) } : s)));
      saySong(title, () => change((prev) => putSongBack<S, B>(prev, songUid, was)));
    },
    [change, saySong],
  );
  const removeSet = useCallback(
    (setUid: string) => {
      const was = now.current;
      const at = was.findIndex((s) => s.uid === setUid);
      if (at < 0) return;
      change((prev) => removeSetFrom(prev, setUid));
      say(t('{set} removed', { set: setLabel(was, at, t) }), () => change((prev) => putSetBack<S, B>(prev, setUid, was)));
    },
    [change, say, t],
  );
  /** Songs just picked: each one that was taken out of here is itself again. */
  const asBefore = useCallback((prev: B[], picked: S[]): S[] => {
    const here = new Set(prev.flatMap((s) => (s.songs || []).map((sg) => sg.uid)));
    const out = [...known.current.values()].filter((sg) => !here.has(sg.uid));
    return picked.map((p) => out.find((sg) => sg.songId && sg.songId === p.songId) ?? p);
  }, []);
  /** Another list in its place, or saved: what was taken out of the one before is not of this one. */
  const forget = useCallback(() => {
    known.current.clear();
    close();
  }, [close]);
  return { removeSong, removeSet, asBefore, forget, close };
}
