import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useHiddenNotesVersion, withoutHidden } from './hiddenNotes';
import { fetchMyHiddenNotes, fetchOpenBandNotes } from '@/lib/services/rehearsalNotes';
import { applyHidden, applyOps, OUTBOX_EVENT, NOTE_SENT, queueNoteOp, readOutbox, flushOutbox, sendUnkept, sentMark, takeHidden, takeSentAfter, type NoteOp, type NoteSent } from '@/lib/rehearsalNotesOutbox';
import { deleteNote, saveNote, setNoteHidden, setNoteOk, setPractised } from '@/lib/services/rehearsalNotes';
import { oneAskEach, type RehearsalNote } from '@/lib/rehearsalNotes';
import { tellIfLost, type Kept } from './useRehearsalNotes';
import { accountEpoch, isDeviceAccount, onDeviceAccountChange } from '@/lib/deviceAccount';
import { openBandNotesFromPacks } from '@/lib/livePackStore';

const api = { save: saveNote, remove: deleteNote, practised: setPractised, ok: setNoteOk, hide: setNoteHidden };

/** Kept per band for this visit, so Home, the song page and the next rehearsal share one read. */
const cache = new Map<string, { at: number; notes: RehearsalNote[] }>();
const FRESH_MS = 60_000;
// Another account on the device reads its own.
onDeviceAccountChange(() => {
  cache.clear();
  reading.clear();
});
/** The read under way for a band: the screens open share it, and one overtaken by something new writes nothing. */
const reading = new Map<string, Promise<RehearsalNote[] | null>>();
function readBand(bandId: string): Promise<RehearsalNote[] | null> {
  const now = reading.get(bandId);
  if (now) return now;
  const epoch = accountEpoch();
  const mine: Promise<RehearsalNote[] | null> = fetchOpenBandNotes(bandId)
    .catch(() => null)
    .then((rows) => {
      if (reading.get(bandId) !== mine) return rows;
      reading.delete(bandId);
      if (rows && epoch === accountEpoch()) cache.set(bandId, { at: Date.now(), notes: rows });
      return rows;
    });
  reading.set(bandId, mine);
  return mine;
}

/** A change that just went, whoever sent it (the app itself when the signal is back): part of what was read before it. */
const withSent = (notes: RehearsalNote[], { op, userId }: NoteSent, bandId: string) =>
  op.kind === 'save' && op.note.bandId !== bandId ? notes : applyOps(notes, [op], userId);
if (typeof window !== 'undefined')
  window.addEventListener(NOTE_SENT, (e) => {
    const sent = (e as CustomEvent<NoteSent>).detail;
    // Another account's, as it signed out: not in what this one reads.
    if (!isDeviceAccount(sent.userId)) return;
    // A read on its way may be older than it. What is kept is read again when asked for.
    reading.clear();
    for (const [bandId, hit] of cache) cache.set(bandId, { at: 0, notes: withSent(hit.notes, sent, bandId) });
  });

/**
 * The notes I hid from Home (200), as last read, kept on this device: shown
 * offline, and the only copy while 200 isn't applied (the write then counts
 * as sent). Replaced by the server's list on each read that works.
 */
const HIDDEN_KEY = (userId: string) => `bw:rehearsal_notes_hidden:${userId}`;
const hiddenCache = new Map<string, { at: number; ids: Set<string> }>();
export function readHiddenCopy(userId: string | null | undefined): Set<string> {
  if (!userId) return new Set();
  const hit = hiddenCache.get(userId);
  if (hit) return new Set(hit.ids);
  try {
    const v = JSON.parse(localStorage.getItem(HIDDEN_KEY(userId)) || '[]');
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}
function writeHiddenCopy(userId: string, ids: Set<string>, at = 0) {
  hiddenCache.set(userId, { at, ids: new Set(ids) });
  try {
    if (ids.size) localStorage.setItem(HIDDEN_KEY(userId), JSON.stringify([...ids].slice(0, 1000)));
    else localStorage.removeItem(HIDDEN_KEY(userId));
  } catch {
    /* storage full or blocked: this visit only */
  }
}

/** Window event after notes changed here (Practised, OK): band-wide lists read again. */
export const BAND_NOTES_CHANGED = 'bw:band-notes-changed';
/** Something new for this band (an ask that just arrived): every screen reads its notes again, one opened right after too. */
export const bandNotesChanged = (bandId: string | null | undefined) => {
  if (bandId) {
    cache.delete(bandId);
    reading.delete(bandId);
  }
  window.dispatchEvent(new CustomEvent(BAND_NOTES_CHANGED, { detail: { bandId } }));
};

export interface BandNotes {
  /** The band's notes that weren't OK when read, with this device's waiting changes (an OK just given stays, to take back). */
  notes: RehearsalNote[];
  loaded: boolean;
  /** Could not be read, now or before (no signal, no pack on this device): not "nothing to practice". */
  unread?: boolean;
  /** Notes I hid from Home (200, plan live v2 Q4), with this device's waiting changes. */
  hidden: ReadonlySet<string>;
  /** A new note, kept on this device until it can be sent. */
  add: (note: RehearsalNote) => Kept;
  practised: (id: string, value: boolean) => void;
  ok: (id: string, value: boolean) => void;
  /** Hide notes from my Home (a song's open notes), or show them there again. */
  hide: (ids: string[], value: boolean) => void;
}

/**
 * The band's open rehearsal notes (plan A3): To practice on Home, the song
 * page strip, "From last time" and the Live mode badges. One read per band
 * per minute; Practised / OK go through the A2 outbox.
 */
export function useBandNotes(bandId: string | null | undefined, userId: string | null | undefined, enabled = true): BandNotes {
  const on = enabled && !!bandId && !!userId;
  const [saved, setSaved] = useState<RehearsalNote[]>(() => (bandId ? cache.get(bandId)?.notes ?? [] : []));
  const [loaded, setLoaded] = useState(() => !!bandId && cache.has(bandId));
  const [unread, setUnread] = useState(false);
  const [ops, setOps] = useState<NoteOp[]>(() => readOutbox(userId));
  const [savedHidden, setSavedHidden] = useState<Set<string>>(() => readHiddenCopy(userId));
  // OK given here: kept on screen after the next read (which leaves OK notes out), to take it back.
  const okHere = useRef(new Map<string, RehearsalNote>());
  const withOkHere = useCallback((rows: RehearsalNote[]) => {
    const ids = new Set(rows.map((r) => r.id));
    return [...rows, ...[...okHere.current.values()].filter((n) => !ids.has(n.id))];
  }, []);

  // The effect run this screen is on; 0 once it is gone (A7: no state, no live packs after that).
  const run = useRef(0);
  const runs = useRef(0);
  const asks = useRef(0);

  const load = useCallback(
    async (force = false, withHidden = force) => {
      if (!on) return;
      const mine = run.current;
      const here = () => mine !== 0 && run.current === mine;
      const hit = cache.get(bandId!);
      const hiddenHit = hiddenCache.get(userId!);
      if (withHidden || !hiddenHit || Date.now() - hiddenHit.at >= FRESH_MS) {
        // A read that fails (throws) is no signal, like one that answers null.
        const mark = sentMark();
        void fetchMyHiddenNotes(userId!)
          .catch(() => null)
          .then((ids) => {
            if (ids && isDeviceAccount(userId)) writeHiddenCopy(userId!, takeHidden(ids, userId!, mark), Date.now());
            if (here()) setSavedHidden(readHiddenCopy(userId));
          });
      } else setSavedHidden(new Set(hiddenHit.ids));
      if (hit && !force && Date.now() - hit.at < FRESH_MS) {
        setSaved(withOkHere(hit.notes));
        setUnread(false);
        setLoaded(true);
        return;
      }
      const asked = ++asks.current;
      const rows = await readBand(bandId!);
      // Overtaken by a later read: that one says it.
      if (!here() || asked !== asks.current) return;
      if (rows) {
        setSaved(withOkHere(rows));
      } else if (!hit) {
        // No signal: the band's notes kept in its live packs (plan §3.1).
        const kept = await openBandNotesFromPacks(userId, bandId!, takeSentAfter(userId, bandId)).catch(() => null);
        if (!here()) return;
        if (kept) setSaved(withOkHere(kept));
        setUnread(!kept);
        setLoaded(true);
        return;
      }
      setUnread(false);
      setLoaded(true);
    },
    [on, bandId, userId, withOkHere],
  );

  useEffect(() => {
    if (!on) {
      setSaved([]);
      setLoaded(false);
      return;
    }
    run.current = ++runs.current;
    void load();
    const reread = () => void load(true);
    // Another screen's change (Hide on the To practice page, Q4): its waiting
    // ops and the shared hidden copy, which stays once the ops are sent.
    const sync = () => {
      setOps(readOutbox(userId));
      setSavedHidden(readHiddenCopy(userId));
    };
    sync();
    // Back to the app: what came meanwhile (read at most once a minute).
    const back = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', back);
    window.addEventListener(BAND_NOTES_CHANGED, reread);
    const sent = (e: Event) => {
      const { detail } = e as CustomEvent<NoteSent>;
      if (detail.userId !== userId) return;
      setSaved((rows) => withSent(rows, detail, bandId!));
      // (What I hid is this device's own copy already.)
      if (detail.op.kind !== 'hide') void load(true, false);
    };
    window.addEventListener(OUTBOX_EVENT, sync);
    window.addEventListener(NOTE_SENT, sent);
    return () => {
      run.current = 0;
      window.removeEventListener(NOTE_SENT, sent);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener(BAND_NOTES_CHANGED, reread);
      window.removeEventListener(OUTBOX_EVENT, sync);
    };
  }, [on, load, userId, bandId]);

  // A note deleted with Undo still open (case 62) is off the list already.
  const hiddenV = useHiddenNotesVersion();
  const notes = useMemo(
    () => (on ? oneAskEach(withoutHidden(applyOps(saved, ops, userId).filter((n) => n.bandId === bandId))) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hiddenV: the hidden notes changed
    [on, saved, ops, userId, bandId, hiddenV],
  );
  const hidden = useMemo(() => (on ? applyHidden(savedHidden, ops, userId) : new Set<string>()), [on, savedHidden, ops, userId]);

  const queue = useCallback(
    (op: NoteOp): Kept => {
      if (!on) return Promise.resolve(false);
      const again = () => bandNotesChanged(bandId);
      if (!queueNoteOp(userId!, op)) {
        // The device had no room: sent now, or said as not saved (final audit M7).
        return sendUnkept(userId!, op, api).then((sent) => {
          if (sent) again();
          return sent;
        });
      }
      void flushOutbox(userId!, api).then((r) => {
        if (r.sent + r.dropped > 0) again();
      });
      return true;
    },
    [on, userId, bandId],
  );

  return {
    notes,
    add: (note) => queue({ kind: 'save', note, before: [], isNew: true }),
    loaded,
    unread,
    hidden,
    hide: (ids, value) => {
      if (!on || !ids.length) return;
      // This device's copy first (offline, or 200 not applied yet).
      const copy = readHiddenCopy(userId);
      for (const id of ids) {
        if (value) copy.add(id);
        else copy.delete(id);
      }
      writeHiddenCopy(userId!, copy, hiddenCache.get(userId!)?.at ?? 0);
      setSavedHidden(copy);
      const hideOp = (id: string): NoteOp => ({ kind: 'hide', id, userId: userId!, value });
      const unkept = ids.filter((id) => !queueNoteOp(userId!, hideOp(id)));
      void flushOutbox(userId!, api);
      if (!unkept.length) return;
      // The device had no room: sent now; what isn't goes back as it was, and it says so (final audit M7).
      const lost = Promise.all(unkept.map(async (id) => ((await sendUnkept(userId!, hideOp(id), api)) ? null : id)));
      tellIfLost(
        lost.then((all) => {
          const failed = all.filter((id): id is string => !!id);
          if (!failed.length) return true;
          const back = readHiddenCopy(userId);
          for (const id of failed) {
            if (value) back.delete(id);
            else back.add(id);
          }
          writeHiddenCopy(userId!, back, hiddenCache.get(userId!)?.at ?? 0);
          window.dispatchEvent(new CustomEvent(OUTBOX_EVENT, { detail: { userId } }));
          return false;
        }),
      );
    },
    practised: (id, value) => {
      if (userId) tellIfLost(queue({ kind: 'practised', id, userId, value }));
    },
    ok: (id, value) => {
      const n = notes.find((x) => x.id === id);
      if (n && value) okHere.current.set(id, { ...n, status: 'ok' });
      else okHere.current.delete(id);
      const kept = queue({ kind: 'ok', id, value });
      if (kept !== true) void kept.then((sent) => sent || okHere.current.delete(id));
      tellIfLost(kept);
    },
  };
}

/** Forget what was read (tests; sign-out). */
export const clearBandNotesCache = () => {
  cache.clear();
  hiddenCache.clear();
};
