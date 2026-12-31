import { lockGate } from '@/lib/liveLock';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useHiddenNotesVersion, withoutHidden } from './hiddenNotes';
import { supabase } from '@/lib/supabase';
import { deleteNote, fetchOccurrenceNotes, saveNote, setNoteHidden, setNoteOk, setPractised } from '@/lib/services/rehearsalNotes';
import { canMarkOk, type RehearsalNote } from '@/lib/rehearsalNotes';
import { occurrenceNotesFromPack } from '@/lib/livePackStore';
import { showAppToast } from '@/lib/appToast';
import { notKeptText } from '@/lib/notKept';
import {
  applyOps,
  dismissRejected as dismissRejectedNote,
  flushOutbox,
  NOTE_SENT, OUTBOX_EVENT,
  queueNoteOp,
  readOutbox,
  readRejected,
  sendUnkept,
  type NoteOp,
  type RejectedNote,
  sentMark, takeSent, takeSentAfter, type OutboxApi, type NoteSent } from '@/lib/rehearsalNotesOutbox';

const api: OutboxApi = { save: saveNote, remove: deleteNote, practised: setPractised, ok: setNoteOk, hide: setNoteHidden };

/** Changes arriving together cause one reload. */
const SETTLE_MS = 300;
/** Waiting changes are tried again this often (and when back online). */
const RETRY_MS = 20_000;

export const newNoteId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => ((Math.random() * 16) | 0).toString(16));

/** A tap that could be neither kept nor sent: said, as nothing else on screen would. */
export const tellIfLost = (kept: Kept) => {
  if (kept !== true) void kept.then((ok) => ok || showAppToast(notKeptText(), 'error', undefined, { inLive: true }));
};

interface Options {
  /** Band rehearsal with the `rehearsal_notes` flag on. */
  enabled: boolean;
  bandId?: string;
  eventId?: string;
  /** The occurrence ("YYYY-MM-DD"); null = no date yet (nothing to note). */
  date: string | null;
  userId?: string;
  isAdmin: boolean;
  /** A night on its own: every note of the event is of it, whatever day it had when written. */
  wholeEvent?: boolean;
  /** Another event's date that is this rehearsal too: the series' date a moved night took the place of. */
  also?: { eventId: string; date: string };
}

export interface MarkInput {
  songId: string | null;
  songTitle: string | null;
  markedAtS: number | null;
}

/**
 * True: kept on this device (and on its way). A promise: the device had no
 * room, so it is being sent now; false when that failed too: nothing is
 * saved, and the screen keeps the words (final audit M7).
 */
export type Marked = RehearsalNote | null | Promise<RehearsalNote | null>;
export type Kept = true | Promise<boolean>;

export interface RehearsalNotesControls {
  enabled: boolean;
  /** The occurrence's notes, with this device's waiting changes applied. */
  notes: RehearsalNote[];
  loaded: boolean;
  /**
   * The notes could not be read and no copy is on this device (Dec 20
   * feedback 249): "Couldn't load the notes", never "No notes yet".
   */
  loadFailed?: boolean;
  /** Reads the notes again (Try again). */
  retry?: () => void;
  /** Changes not sent yet (no signal). */
  waiting: number;
  /** This rehearsal's notes the server refused for good, with their text (audit 06 #5). */
  rejected?: RejectedNote[];
  /** The person has seen a refused note: it goes from the list. */
  dismissRejected?: (id: string) => void;
  userId?: string;
  isAdmin: boolean;
  /** "Mark now, write later": one tap, the song and the minute. Null: the device couldn't keep it (it is tried at once, or said). */
  /** null: not kept, and it said so. A promise: the device is full, it is being sent now. */
  mark: (m: MarkInput) => Marked;
  /** A new note (no id yet) or an edited one. `opened`: the note as the editor opened it (only what changed since is sent). */
  save: (note: RehearsalNote, opened?: RehearsalNote | null) => Kept;
  remove: (id: string, was?: RehearsalNote[]) => Kept;
  /** A note as it is here now, for its delete: on screen, and as last read. */
  noteSeen?: (id: string) => RehearsalNote[];
  practised: (id: string, value: boolean) => void;
  ok: (id: string, value: boolean) => void;
  /** A blank note for this rehearsal (the composer fills it). */
  draft: (m: Partial<RehearsalNote>) => RehearsalNote | null;
}

/**
 * Rehearsal notes for one occurrence (plan A2): read, kept live (Realtime on
 * rehearsal_notes while the rehearsal is open), and written through the
 * offline outbox so a mark in a basement is never lost.
 */
export function useRehearsalNotes({ enabled, bandId, eventId, date, userId, isAdmin, wholeEvent, also }: Options): RehearsalNotesControls {
  const alsoId = also?.eventId;
  const alsoDate = also?.date;
  const on = enabled && !!bandId && !!eventId && !!userId && !!date;
  const [saved, setSaved] = useState<RehearsalNote[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [ops, setOps] = useState<NoteOp[]>(() => readOutbox(userId));
  const [refused, setRefused] = useState<RejectedNote[]>(() => readRejected(userId));

  // A first good read happened: a later failed reload keeps that list.
  const hadList = useRef(false);

  const reload = useCallback(async () => {
    if (!on) return;
    const mark = sentMark();
    const [own, other] = await Promise.all([
      fetchOccurrenceNotes(eventId!, wholeEvent ? null : date!),
      alsoId && alsoDate ? fetchOccurrenceNotes(alsoId, alsoDate) : [],
    ]);
    const rows = own && other ? [...other, ...own] : null;
    if (rows) {
      hadList.current = true;
      // A change that went while this was being read is in it too.
      setSaved(takeSent(rows, userId, bandId, mark));
      setLoadFailed(false);
    } else if (hadList.current) {
      // A background reload failed after a good load: the list on screen stays.
    } else {
      // No signal: the notes kept in this rehearsal's live pack (plan §3.1).
      const kept = await occurrenceNotesFromPack(userId, eventId!, date!, takeSentAfter(userId, bandId));
      if (kept) setSaved(kept);
      setLoadFailed(!kept);
    }
    setLoaded(true);
  }, [on, bandId, eventId, date, userId, wholeEvent, alsoId, alsoDate]);

  const flush = useCallback(async () => {
    if (!on || readOutbox(userId).length === 0) return;
    const res = await flushOutbox(userId!, api);
    if (res.sent + res.dropped > 0) void reload();
  }, [on, userId, reload]);

  // Load, and send whatever waited on this device.
  useEffect(() => {
    setSaved([]);
    setLoaded(false);
    setLoadFailed(false);
    hadList.current = false;
    if (!on) return;
    void reload();
    void flush();
  }, [on, reload, flush]);

  // The outbox changes (here or in another screen): show it, and retry while it waits.
  useEffect(() => {
    if (!on) return;
    const sync = () => {
      setOps(readOutbox(userId));
      setRefused(readRejected(userId));
    };
    sync();
    const onOnline = () => void flush();
    // Part of the list the moment it went: the next read is a moment away.
    const sent = (e: Event) => {
      const { detail } = e as CustomEvent<NoteSent>;
      if (detail.userId === userId && (detail.op.kind !== 'save' || detail.op.note.bandId === bandId)) setSaved((rows) => applyOps(rows, [detail.op], userId));
    };
    window.addEventListener(NOTE_SENT, sent);
    window.addEventListener(OUTBOX_EVENT, sync);
    window.addEventListener('online', onOnline);
    const id = window.setInterval(() => {
      if (readOutbox(userId).length) void flush();
    }, RETRY_MS);
    return () => {
      window.removeEventListener(NOTE_SENT, sent);
      window.removeEventListener(OUTBOX_EVENT, sync);
      window.removeEventListener('online', onOnline);
      window.clearInterval(id);
    };
  }, [on, userId, bandId, flush]);

  // Live: another member's note shows up while the rehearsal is open.
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  useEffect(() => {
    if (!on) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void reloadRef.current(), SETTLE_MS);
    };
    const channel = supabase
      .channel(`rehearsal-notes-${eventId}-${Math.random().toString(36).slice(2, 8)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'rehearsal_notes', filter: `event_id=eq.${eventId}` }, later)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rehearsal_notes', filter: `event_id=eq.${eventId}` }, later)
      // Deletes can't be filtered: any delete reloads.
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'rehearsal_notes' }, later)
      .subscribe();
    return () => {
      clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [on, eventId]);

  // A note deleted with Undo still open (case 62) is off the list already.
  const hiddenV = useHiddenNotesVersion();
  const notes = useMemo(
    () => (on ? withoutHidden(applyOps(saved, ops, userId).filter((n) => (n.eventId === eventId && (wholeEvent || n.date === date)) || (n.eventId === alsoId && n.date === alsoDate))) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hiddenV: the hidden notes changed
    [on, saved, ops, userId, eventId, date, hiddenV, wholeEvent, alsoId, alsoDate],
  );
  const rejected = useMemo(
    () => (on ? refused.filter((n) => n.eventId === eventId && n.date === date) : []),
    [on, refused, eventId, date],
  );
  const dismissRejected = useCallback((id: string) => userId && dismissRejectedNote(userId, id), [userId]);
  const notesRef = useRef(notes);
  notesRef.current = notes;

  const queue = useCallback(
    (op: NoteOp): Kept => {
      if (!on) return Promise.resolve(false);
      if (queueNoteOp(userId!, op)) {
        void flush();
        return true;
      }
      return sendUnkept(userId!, op, api).then((sent) => {
        if (sent) void reload();
        return sent;
      });
    },
    [on, userId, flush, reload],
  );

  const draft = useCallback(
    (m: Partial<RehearsalNote>): RehearsalNote | null =>
      // Locked in Live, notes are read: they reach the whole band in the signed-in person's name.
      on && !lockGate()
        ? {
            id: '',
            bandId: bandId!,
            eventId: eventId!,
            date: date!,
            sessionId: null,
            songId: null,
            songTitle: null,
            preset: null,
            section: null,
            line: null,
            body: null,
            scope: 'band',
            status: 'open',
            markedAtS: null,
            createdBy: userId!,
            okBy: null,
            okAt: null,
            createdAt: new Date().toISOString(),
            assignees: [],
            ...m,
          }
        : null,
    [on, bandId, eventId, date, userId],
  );

  const save = useCallback(
    (note: RehearsalNote, opened?: RehearsalNote | null) => {
      const prev = notesRef.current.find((n) => n.id === note.id);
      const was = note.id ? (opened?.id === note.id ? opened : saved.find((n) => n.id === note.id)) : undefined;
      const before = was?.assignees.map((a) => a.userId) ?? [];
      const next: RehearsalNote = {
        ...note,
        id: note.id || newNoteId(),
        // Writing a mark makes it a note.
        status: note.status === 'marked' && (note.preset || note.body?.trim()) ? 'open' : note.status,
        createdAt: prev?.createdAt ?? note.createdAt,
      };
      return queue({ kind: 'save', note: next, before, ...(was ? { was } : prev ? {} : { isNew: true as const }) });
    },
    [queue, saved],
  );

  const mark: (m: MarkInput) => Marked = useCallback(
    (m: MarkInput): Marked => {
      // Marked after the unlock, at the minute it was asked.
      if (lockGate(() => void mark(m))) return null;
      const n = draft({ ...m, status: 'marked' });
      if (!n) return null;
      const note = { ...n, id: newNoteId() };
      const kept = queue({ kind: 'save', note, before: [], isNew: true });
      tellIfLost(kept);
      return kept === true ? note : kept.then((sent) => (sent ? note : null));
    },
    [draft, queue],
  );

  const noteSeen = useCallback((id: string) => [notesRef.current, saved].flatMap((list) => list.filter((n) => n.id === id)), [saved]);
  const remove = useCallback((id: string, was?: RehearsalNote[]) => queue({ kind: 'delete', id, ...(was?.length ? { was } : {}) }), [queue]);
  const practised: (id: string, value: boolean) => void = useCallback(
    (id: string, value: boolean) => {
      if (lockGate(() => practised(id, value))) return;
      if (userId) tellIfLost(queue({ kind: 'practised', id, userId, value }));
    },
    [queue, userId],
  );
  const ok: (id: string, value: boolean) => void = useCallback(
    (id: string, value: boolean) => {
      if (lockGate(() => ok(id, value))) return;
      const n = notesRef.current.find((x) => x.id === id);
      if (n && canMarkOk(n, userId, isAdmin)) tellIfLost(queue({ kind: 'ok', id, value }));
    },
    [queue, userId, isAdmin],
  );

  return {
    enabled: on,
    notes,
    loaded,
    loadFailed,
    retry: () => void reloadRef.current(),
    waiting: on ? ops.length : 0,
    rejected,
    dismissRejected,
    userId,
    isAdmin,
    mark,
    save,
    remove,
    noteSeen,
    practised,
    ok,
    draft,
  };
}
