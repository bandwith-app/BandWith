import { getIsNetworkOnline } from '@/lib/offline/networkState';
import React from 'react';
import { createPortal } from 'react-dom';
import { BwSheet } from '@/app/components/bw/Screen';
import { FormError, PillButton, Selector, Toggle } from '@/app/components/bw';
import { Check, Copy, FileText, Info, Lock, Music2, Paperclip, Pencil, Play, Send, StickyNote, Trash2, Users, X } from '@/app/components/icons';
import { stripVoiceMarkers } from '@/lib/voiceParts';
import { haptic } from '@/lib/haptics';
import { cn } from '@/app/components/ui/utils';
import { useSheetTone } from '@/lib/onStage';
import { t, useT } from '@/lib/i18n';
import { useOptionalAuth } from '@/lib/AuthContext';
import { newLocalId } from '@/lib/sessionUser';
import { userMessage } from '@/lib/userError';
import { chordLabel } from '@/lib/ireal';
import { transposeChord } from '@/lib/transpose';
import { useTranspose, type TransposeValue } from '@/app/components/ui/Transpose';
import { ChordToken } from '@/app/components/ui/MusicSymbol';
import { anchorLabel, lineChords, lineKey, lineWords, lyricsLineText, placeNotes, songLineRefs, type LineRef, type NoteAnchor, type PersonalNote } from '@/lib/personalNotes';
import {
  addPersonalFile,
  deletePersonalFile,
  deletePersonalNote,
  markMyNotesInfoSeen,
  myNotesInfoSeen,
  savePersonalNote,
  usePersonalLayer,
  useShowMyNotes,
  type PersonalFile,
} from '@/lib/services/personalLayer';
import { openSongResource, prepareSongFile, songFileAccept } from '@/lib/services/songFiles';
import { openSuggestChange } from '@/lib/services/songSuggestions';
import { useConfirm } from '@/app/components/bw/Sheets';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { useSystemBack } from '@/lib/backStack';
import { isPinching } from '@/lib/songPage/usePinch';
import { usePedalsRest } from '@/app/components/dashboard/useSwipeNav';
import { scheduleDelete } from '@/lib/deferredDelete';
import { useLockOk } from '@/lib/liveLockLayer';
import { LiveLayerContext } from '@/lib/liveLockLayer';
import { lockGate } from '@/lib/liveLock';

/**
 * "My notes": a person's own layer over a band song (109). Notes on the song,
 * a line, a word or a chord, and their own files, seen by nobody else (not
 * even admins). The band's song stays the same for everyone; "Suggest to the
 * band" turns a note into a suggestion (108).
 *
 * <PersonalLayerScope song> wraps a song view: <MyNotesBar /> and the lyrics
 * (LyricsText reads the scope to draw notes under their lines and, while
 * adding a note, to make lines tappable). <PersonalLayerSheets /> is mounted
 * once (AuthenticatedApp).
 */

export interface PersonalSong {
  id: string;
  band_id: string;
  title: string;
  lyrics?: string | null;
  notes?: string | null;
  /** How far its chords are moved where the note was opened: the sheet names them as read there. */
  drawn?: TransposeValue;
}

/**
 * Open one of my files: the copy kept on this device for live mode when
 * there's no signal (or the link can't be reached), else the stored file.
 */
const openMyFile = async (f: PersonalFile) => {
  // Locked in Live: a file opens outside the app.
  if (lockGate(() => void openMyFile(f))) return;
  const offline = !getIsNetworkOnline();
  if (f.local && offline) {
    const { openPackFile } = await import('@/lib/livePackFiles');
    if (await openPackFile(f as never)) return;
  }
  const opened = await openSongResource(f.ref);
  if (!opened && f.local) {
    const { openPackFile } = await import('@/lib/livePackFiles');
    await openPackFile(f as never);
  }
};

// ── the sheets, opened from anywhere ──

/** "Play from here" for what is held: where it is ("Chorus · Bar 3"), and going there. */
export interface PlayFrom {
  place: string;
  go: () => void;
}
/** What can be held on a drawn song: a line ("section:line"), a bar ("section:bar"), a part of its structure. */
export interface HeldPlace {
  line?: string;
  cell?: string;
  section?: number;
}

/** Where a band note goes: the section and line held (rehearsal notes, 167). */
export type BandNoteAt = { section: string | null; line: string };

type SheetState =
  | { kind: 'note'; song: PersonalSong; anchor: NoteAnchor; line?: string; note?: PersonalNote; body?: string }
  | { kind: 'line'; song: PersonalSong; ref: LineRef; section: string | null; onBandNote?: (at: BandNoteAt) => void; play?: PlayFrom | null }
  | { kind: 'bar'; song: PersonalSong; play: PlayFrom }
  | { kind: 'info'; then?: () => void }
  | null;
let sheet: SheetState = null;
// The sheet lives outside React (opened from anywhere) and outlives the
// signed-in app: it belongs to the account signed in when it opened, and no
// other account ever sees it (audit 09 #1: after a sign-out and sign-in in
// another tab, the next account was shown the first one's private note).
let viewer: string | null = null;
let sheetOwner: string | null = null;
const sheetListeners = new Set<() => void>();
const setSheet = (s: SheetState) => {
  sheet = s;
  sheetOwner = s ? viewer : null;
  sheetListeners.forEach((l) => l());
};
const useSheet = () =>
  React.useSyncExternalStore(
    (l) => {
      sheetListeners.add(l);
      return () => sheetListeners.delete(l);
    },
    () => sheet,
    () => sheet,
  );

/**
 * Notes deleted with Undo still open (case 62): off the screen at once, the
 * real delete runs when the Undo time is up (deferredDelete.ts).
 */
const hiddenNotes = new Set<string>();
const hiddenListeners = new Set<() => void>();
let hiddenVersion = 0;
const setNoteHidden = (id: string, hidden: boolean) => {
  if (hidden) hiddenNotes.add(id);
  else hiddenNotes.delete(id);
  hiddenVersion++;
  hiddenListeners.forEach((l) => l());
};
const useHiddenVersion = () =>
  React.useSyncExternalStore(
    (l) => {
      hiddenListeners.add(l);
      return () => hiddenListeners.delete(l);
    },
    () => hiddenVersion,
    () => hiddenVersion,
  );

/** The first time: what "My notes" are, then the action. Later: the "i". */
const withInfo = (then: () => void) => {
  if (myNotesInfoSeen()) then();
  else setSheet({ kind: 'info', then });
};

/** It leaves at once with "Note deleted · Undo"; the real delete runs when the Undo time is up (or the app goes to the background). */
const deleteNote = (songId: string, note: PersonalNote, message: string) => {
  if (lockGate(() => deleteNote(songId, note, message))) return;
  setNoteHidden(note.id, true);
  haptic.delete();
  scheduleDelete({
    key: `personal-note:${note.id}`,
    label: note.body.length > 40 ? `${note.body.slice(0, 39)}…` : note.body,
    message,
    keep: { kind: 'tap', key: `personal-note:${note.id}`, type: 'myNoteDelete', payload: { id: note.id, songId } },
    run: async () => {
      const { error } = await deletePersonalNote(songId, note.id);
      return { error: (error as Error | null) ?? null };
    },
    restore: () => setNoteHidden(note.id, false),
  });
};
/** The pencil on one of my notes: Text opens it, the eraser takes it away. */
export const openMyNote = (scope: ScopeValue, id: string, drawn?: TransposeValue) => {
  const note = scope.notes.find((n) => n.id === id);
  if (!note || !scope.song) return;
  const at = [...scope.placed.byLine].find(([, all]) => all.includes(note))?.[0];
  openNoteFor({ ...scope.song, drawn }, songLineRefs(scope.song.lyrics).find((l) => `${l.section}:${l.index}` === at) ?? null, note);
};
export const rubMyNote = (scope: ScopeValue, id: string) => {
  const note = scope.notes.find((n) => n.id === id);
  if (note && scope.song) deleteNote(scope.song.id, note, t('Note deleted'));
};

// ── scope ──

export interface ScopeValue {
  song: PersonalSong | null;
  stage: boolean;
  /** At a rehearsal (Live mode): holding a line can also write a band note there. */
  onBandNote?: (at: BandNoteAt) => void;
  /** The song's own page: the held place can be played from. */
  playFrom?: (at: HeldPlace) => PlayFrom | null;
  show: boolean;
  setShow: (v: boolean) => void;
  picking: boolean;
  setPicking: (v: boolean) => void;
  notes: PersonalNote[];
  files: PersonalFile[];
  placed: ReturnType<typeof placeNotes>;
}
const Scope = React.createContext<ScopeValue | null>(null);
export const usePersonalScope = () => React.useContext(Scope);

export const PersonalLayerScope: React.FC<{
  song: PersonalSong | null;
  stage?: boolean;
  onBandNote?: (at: BandNoteAt) => void;
  playFrom?: (at: HeldPlace) => PlayFrom | null;
  children: React.ReactNode;
}> = ({ song, stage = false, onBandNote, playFrom, children }) => {
  const layer = usePersonalLayer(song?.id);
  const [show, setShow] = useShowMyNotes();
  const [picking, setPicking] = React.useState(false);
  React.useEffect(() => setPicking(false), [song?.id]);
  // The line is chosen with a finger: a pedal pressed meanwhile would take the song away.
  usePedalsRest(picking);
  // Case 63: while picking the line, Back (Android, the browser, Esc) ends the
  // picking only; the lyrics beneath stay open. Registered when the picking
  // starts, so it is asked before the page it sits on.
  useSystemBack(picking, () => {
    setPicking(false);
    return true;
  });
  const hiddenV = useHiddenVersion();
  const notes = React.useMemo(
    () => (hiddenNotes.size ? layer.notes.filter((n) => !hiddenNotes.has(n.id)) : layer.notes),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hiddenV: the hidden set changed
    [layer.notes, hiddenV],
  );
  const placed = React.useMemo(() => placeNotes(song?.lyrics, notes), [song?.lyrics, notes]);
  const value = React.useMemo<ScopeValue>(
    () => ({ song, stage, onBandNote, playFrom, show, setShow, picking, setPicking, notes, files: layer.files, placed }),
    [song, stage, onBandNote, playFrom, show, setShow, picking, notes, layer.files, placed],
  );
  return <Scope.Provider value={value}>{children}</Scope.Provider>;
};

/** Lines of the drawn lyrics → their note refs ("section:index"). */
export const useLineRefs = (lyrics?: string | null) => {
  const scope = usePersonalScope();
  return React.useMemo(() => {
    if (!scope?.song) return null;
    const m = new Map<string, LineRef>();
    for (const r of songLineRefs(lyrics)) m.set(`${r.section}:${r.index}`, r);
    return m;
  }, [scope?.song, lyrics]);
};

export const openNoteFor = (song: PersonalSong, ref: LineRef | null, note?: PersonalNote, /** Already written, on the page: a new note goes on from there. */ body?: string) => {
  // Locked in Live my notes are read; writing one asks for the unlock.
  if (lockGate(() => openNoteFor(song, ref, note, body))) return;
  const anchor: NoteAnchor = note?.anchor ?? (ref ? { type: 'line', line: ref.key, occ: ref.occ } : { type: 'song' });
  setSheet({ kind: 'note', song, anchor, line: ref?.text, note, body });
};

/** Hold this long on a line for "Note on this line". */
export const HOLD_MS = 500;

/**
 * One press, one answer. Live's leader holds a line to move the band there
 * (StageFollow's FollowArea): asked first, and true when it took the hold, so
 * the note stays shut. Null (or false): the note, as everywhere else.
 */
export const LineHoldFirst = React.createContext<((target: EventTarget | null) => boolean) | null>(null);

/**
 * A drawn line of a song with My notes: hold it for "Note on this line" (for
 * me, or for the band at a rehearsal); while adding a note, tap it.
 */
export const PickableLine: React.FC<{ refLine: LineRef; sectionName?: string | null; children: React.ReactNode }> = ({ refLine, sectionName = null, children }) => {
  const t = useT();
  const scope = usePersonalScope();
  const takesHold = React.useContext(LineHoldFirst);
  // The hold fires half a second after the press: asked as things are then (the song may have ended).
  const takesHoldRef = React.useRef(takesHold);
  takesHoldRef.current = takesHold;
  const timer = React.useRef<number | null>(null);
  const start = React.useRef<{ x: number; y: number } | null>(null);
  const held = React.useRef(false);
  // Also when the song changes under the finger: the line held is another one now.
  const songId = scope?.song?.id;
  const drawn = useTranspose();
  React.useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  }, [songId]);
  if (!scope?.song) return <>{children}</>;
  const song = { ...scope.song, drawn };
  const cancel = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    start.current = null;
  };
  const openMenu = (target: EventTarget | null) => {
    held.current = true;
    if (takesHoldRef.current?.(target)) return;
    haptic.medium();
    scope.setPicking(false);
    setSheet({ kind: 'line', song, ref: refLine, section: sectionName, onBandNote: scope.onBandNote, play: scope.playFrom?.({ line: `${refLine.section}:${refLine.index}` }) });
  };
  const hold = {
    onPointerDown: (e: React.PointerEvent) => {
      held.current = false;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      start.current = { x: e.clientX, y: e.clientY };
      if (timer.current) window.clearTimeout(timer.current);
      const target = e.target;
      timer.current = window.setTimeout(() => {
        timer.current = null;
        if (!isPinching()) openMenu(target);
      }, HOLD_MS);
    },
    // Scrolling the lyrics is not a hold.
    onPointerMove: (e: React.PointerEvent) => {
      if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onContextMenu: (e: React.MouseEvent) => {
      // Right click / the system's long press: the same menu, not the browser's.
      e.preventDefault();
      cancel();
      if (!held.current) openMenu(e.target);
    },
  };
  const pick = () => {
    scope.setPicking(false);
    openNoteFor(song, refLine);
  };
  if (!scope.picking) {
    return (
      <div {...hold} data-line-hold="" className="select-none [-webkit-touch-callout:none]">
        {children}
      </div>
    );
  }
  return (
    <div
      {...hold}
      data-line-hold=""
      role="button"
      tabIndex={0}
      aria-label={t('Add a note on this line')}
      onClick={() => {
        if (held.current) {
          held.current = false;
          return;
        }
        pick();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          pick();
        }
      }}
      className={cn(
        'rounded-lg -mx-2 px-2 my-0.5 cursor-pointer outline-dashed outline-2 -outline-offset-1 select-none [-webkit-touch-callout:none]',
        scope.stage ? 'outline-white/60 bg-white/5 active:bg-white/20' : 'outline-foreground/45 bg-foreground/[0.03] active:bg-foreground/10 hover:bg-foreground/5',
      )}
    >
      {children}
    </div>
  );
};

const NoteCard: React.FC<{ note: PersonalNote; line?: string; stage: boolean; onOpen: () => void }> = ({ note, line, stage, onOpen }) => {
  const t = useT();
  // Kept by the chord as written; named as it is read here (the setlist's key, mine).
  const { semitones, flats } = useTranspose();
  const label = anchorLabel(note.anchor, line);
  return (
    <button
      type="button"
      onClick={onOpen}
      data-my-note={note.id}
      aria-label={t('My note: {text}', { text: note.body })}
      // Mine, as everything I write on a song: pink, slanted, whole. Live is black in light mode too.
      className={cn('w-full min-h-11 text-left flex items-center py-1 text-[max(15px,0.62em)] leading-snug font-semibold italic', stage && 'dark')}
      style={{ color: 'var(--accent-personal-ink)' }}
    >
      <span className="min-w-0 [overflow-wrap:anywhere] whitespace-pre-wrap">
        {label && <span className="not-italic font-bold mr-1.5">{note.anchor.type === 'chord' ? chordLabel(transposeChord(label, semitones, flats)) : `“${label}”`}</span>}
        {note.body}
      </span>
    </button>
  );
};

/** My notes under one drawn line (nothing when "My notes" is off). */
export const LineNotes: React.FC<{ id: string; line: string }> = ({ id, line }) => {
  const scope = usePersonalScope();
  const drawn = useTranspose();
  if (!scope?.show || !scope.song) return null;
  const notes = scope.placed.byLine.get(id);
  if (!notes?.length) return null;
  const song = { ...scope.song, drawn };
  return (
    <>
      {notes.map((n) => (
        <NoteCard key={n.id} note={n} line={line} stage={scope.stage} onOpen={() => openNoteFor(song, refFor(song, n, line), n)} />
      ))}
    </>
  );
};

const refFor = (_song: PersonalSong, n: PersonalNote, line?: string): LineRef | null =>
  n.anchor.type === 'song' || !line ? null : { section: 0, index: 0, key: lineKey(line), occ: 'occ' in n.anchor ? n.anchor.occ : 0, text: line };

// ── the bar: on/off, i, add note, add file, my files, notes on the song ──

/**
 * `parts`: live v2 puts the switch and buttons ('controls') in its Options
 * sheet and keeps what they show ('content': picking, files, song notes) on screen.
 */
export const MyNotesBar: React.FC<{ className?: string; parts?: 'all' | 'controls' | 'content' }> = ({ className, parts = 'all' }) => {
  const t = useT();
  const scope = usePersonalScope();
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // Part U: a sheet in place of the browser confirm, which is blocked in some WebViews and unstyled.
  const [confirmSheet, confirm] = useConfirm();
  if (!scope?.song) return null;
  const { song, stage, show, setShow, picking, setPicking, files, placed } = scope;
  const muted = stage ? 'text-white/60' : 'text-muted-foreground';
  const inOptions = stage && parts === 'controls';
  // Stage: compact buttons, so the bar stays one row above the lyrics.
  const btn = cn(
    'min-h-9 rounded-full bw-label-sm flex items-center justify-center gap-1.5 border whitespace-nowrap',
    stage ? (parts === 'controls' ? 'h-14' : 'h-11') : 'px-3',
    stage ? 'border-white/30 text-white' : 'border-border text-foreground',
  );

  const pickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError(null);
    // Read now: a Drive / iCloud file is fetched while the phone can still get it.
    const ready = await prepareSongFile(file);
    if (ready.error !== null) {
      setBusy(false);
      setError(ready.error);
      return;
    }
    const { error: err } = await addPersonalFile(song.id, ready.file);
    setBusy(false);
    if (err) setError(userMessage(err, t('Couldn’t add the file. Try again.')));
  };

  const hasContent = picking || (show && (files.length > 0 || placed.song.length > 0)) || !!error;
  if (parts === 'content' && !hasContent) return null;
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {parts !== 'content' && (
        <div className="flex flex-wrap items-center gap-2">
          {/* Live is black in light mode too: the switch takes the dark look there. */}
          {/* In Live's Options it is a row like the others: the name, then the switch at the end; its two buttons under it. */}
          <label className={cn('flex items-center gap-2 cursor-pointer', stage && 'dark', inOptions ? 'order-2 ml-auto min-h-11' : 'min-h-9')}>
            <Toggle checked={show} onCheckedChange={(v) => withInfo(() => setShow(v))} aria-label={t('My notes')} className={cn(inOptions && 'data-[state=checked]:bg-accent')} />
            {!inOptions && <span className={cn('bw-label-sm', stage ? 'text-white' : 'text-foreground')}>{t('My notes')}</span>}
          </label>
          {inOptions && <span className="bw-body text-white" aria-hidden>{t('My notes')}</span>}
          <button
            type="button"
            onClick={() => setSheet({ kind: 'info' })}
            aria-label={t('About my notes')}
            className={cn('w-9 h-9 rounded-full flex items-center justify-center', muted)}
          >
            <Info className="w-5 h-5" />
          </button>
          <div className={cn('flex items-center gap-2', inOptions ? 'order-3 w-full [&>button:first-child]:flex-1' : 'flex-wrap ml-auto')}>
            {/* Always here: adding a note turns My notes on (no need to switch them on first). */}
            <button
              type="button"
              aria-label={t('Add note')}
              aria-pressed={picking}
              onClick={() =>
                withInfo(() => {
                  if (!picking) setShow(true);
                  setPicking(!picking);
                })
              }
              className={cn(btn, stage && 'px-3', picking && (stage ? 'bg-white text-black border-white' : 'bg-foreground text-background border-foreground'))}
            >
              <Pencil className="w-4 h-4" aria-hidden />
              {stage && parts !== 'controls' ? t('Note') : t('Add note')}
            </button>
            {show && (
              <>
                <button type="button" title={t('Add file')} disabled={busy} onClick={() => withInfo(() => fileRef.current?.click())} className={cn(btn, stage && (parts === 'controls' ? 'w-14' : 'w-11'), busy && 'opacity-60')}>
                  <Paperclip className="w-4 h-4" />
                  {stage ? <span className="sr-only">{busy ? t('Uploading…') : t('Add file')}</span> : busy ? t('Uploading…') : t('Add file')}
                </button>
                <input ref={fileRef} type="file" accept={songFileAccept()} className="hidden" onChange={pickFile} />
              </>
            )}
          </div>
        </div>
      )}
      {parts !== 'controls' && (
        <>
          {picking && (
            <PickingBar
              stage={stage}
              onWholeSong={() => {
                setPicking(false);
                openNoteFor(song, null);
              }}
              onCancel={() => setPicking(false)}
            />
          )}
          {show && files.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label={t('My files')}>
              {files.map((f) => (
                <li key={f.id} className={cn('flex items-center rounded-full border max-w-full', stage ? 'border-accent text-white' : 'border-accent bg-accent/15')}>
                  <button type="button" onClick={() => void openMyFile(f)} className="flex items-center gap-1.5 min-h-9 pl-3 pr-1 min-w-0 bw-label-sm">
                    {f.kind === 'audio' ? <Music2 className="w-4 h-4 shrink-0" /> : <FileText className="w-4 h-4 shrink-0" />}
                    <span className="truncate normal-case">{f.name}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={t('Remove {name}', { name: f.name })}
                    onClick={async () => {
                      // Gone for good: not while BandWith is locked.
                      if (lockGate()) return;
                      const ok = await confirm({
                        title: t('Remove this file? Only you had it.'),
                        confirmLabel: t('Remove'),
                        destructive: true,
                      });
                      if (!ok) return;
                      const { error: err } = await deletePersonalFile(f);
                      if (err) setError(userMessage(err, t('Couldn’t remove the file. Try again.')));
                    }}
                    className="w-9 h-9 flex items-center justify-center shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {show && placed.song.length > 0 && (
            <div className="flex flex-col" style={{ fontSize: 24 }}>
              {placed.song.map((n) => (
                <NoteCard key={n.id} note={n} stage={stage} onOpen={() => openNoteFor(song, null, n)} />
              ))}
            </div>
          )}
        </>
      )}
      {error && <p className={cn('bw-body-sm', stage ? 'text-white' : 'text-destructive')} role="alert">{error}</p>}
      {confirmSheet}
    </div>
  );
};

/**
 * While adding a note: a bar fixed at the bottom of the screen (it doesn't
 * scroll away with the lyrics). Portaled to body, so it sits over Stage and
 * the Duo's hubs alike.
 */
const PickingBar: React.FC<{ stage: boolean; onWholeSong: () => void; onCancel: () => void }> = ({ stage, onWholeSong, onCancel }) => {
  const lockOk = useLockOk();
  const t = useT();
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);
  const bar = (
    <div {...lockOk}
      role="status"
      aria-label={t('Adding a note')}
      className="fixed inset-x-0 bottom-0 z-[160] flex justify-center px-4 pointer-events-none"
      style={{ paddingBottom: 'calc(var(--safe-bottom, 0px) + 16px)' }}
    >
      <div
        className={cn(
          'pointer-events-auto w-full max-w-xl flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[24px] pl-5 pr-2 py-2 shadow-lg',
          stage ? 'bg-white text-black' : 'bg-foreground text-background',
        )}
      >
        <Pencil className="w-5 h-5 shrink-0" aria-hidden />
        <span className="bw-label-md flex-1 min-w-[10rem]">{t('Tap the line for your note')}</span>
        <span className="flex items-center gap-1 ml-auto">
          <button type="button" onClick={onWholeSong} className="min-h-11 px-3 rounded-full bw-label-sm underline underline-offset-2">
            {t('Whole song')}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className={cn('min-h-11 px-4 rounded-full bw-label-sm border', stage ? 'border-black/25' : 'border-background/40')}
          >
            {t('Cancel')}
          </button>
        </span>
      </div>
    </div>
  );
  return typeof document === 'undefined' ? bar : createPortal(bar, document.body);
};

/** "Note saved on “…”": where the note went, for a moment. */
let savedMsg: string | null = null;
let savedOwner: string | null = null;
const savedListeners = new Set<() => void>();
// `owner`: the account that saved the note, taken when Save was tapped (the
// save may finish after another account signed in: it never sees the line).
const setSaved = (m: string | null, owner: string | null = viewer) => {
  savedMsg = m;
  savedOwner = m ? owner : null;
  savedListeners.forEach((l) => l());
};
const SavedToast: React.FC = () => {
  const lockOk = useLockOk();
  const uid = useOptionalAuth()?.user?.id ?? null;
  const shown = React.useSyncExternalStore(
    (l) => {
      savedListeners.add(l);
      return () => savedListeners.delete(l);
    },
    () => savedMsg,
    () => savedMsg,
  );
  // It quotes a line of the song: only for the account that saved the note.
  const msg = shown && savedOwner === uid ? shown : null;
  React.useEffect(() => {
    if (!msg) return;
    const id = window.setTimeout(() => setSaved(null), 3500);
    return () => window.clearTimeout(id);
  }, [msg]);
  const node = (
    <div {...lockOk} role="status" aria-live="polite" className="fixed inset-x-0 bottom-0 z-[170] flex justify-center px-4 pointer-events-none" style={{ paddingBottom: 'calc(var(--safe-bottom, 0px) + 16px)' }}>
      {msg && (
        <p className="pointer-events-auto max-w-xl flex items-center gap-2 rounded-full bg-foreground text-background px-5 py-3 bw-label-md shadow-lg">
          <StickyNote className="w-5 h-5 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">{msg}</span>
        </p>
      )}
    </div>
  );
  return typeof document === 'undefined' ? node : createPortal(node, document.body);
};

// ── sheets ──

export const PersonalLayerSheets: React.FC = () => {
  // Mounted outside Live: with Live on, what opens here is Live's own and stays usable while BandWith is locked.
  const onStage = useSheetTone() === 'dark';
  return (
    <LiveLayerContext.Provider value={onStage}>
      <Sheets />
      <SavedToast />
    </LiveLayerContext.Provider>
  );
};

const HOLD_CHOICE = 'w-full min-h-14 px-4 py-3 rounded-[20px] border border-border flex items-center gap-3 text-left';

/** The first thing to do with a place held on the song's page. */
const PlayFromChoice: React.FC<{ play: PlayFrom; /** The sheet's title says where already. */ named?: boolean; onDone: () => void }> = ({ play, named, onDone }) => {
  const t = useT();
  return (
    <button
      type="button"
      data-play-from
      className={HOLD_CHOICE}
      onClick={() => {
        // In this tap: a phone lets the sound start only from one.
        play.go();
        onDone();
      }}
    >
      <Play className="w-5 h-5 shrink-0" aria-hidden />
      <span className="flex flex-col">
        <span className="bw-label-md">{t('Play from here')}</span>
        {!named && <span className="bw-body-sm text-muted-foreground">{play.place}</span>}
      </span>
    </button>
  );
};

/** A bar held on the chart, the score or the parts of a song: play from it, or a note. */
export const openBarSheet = (song: PersonalSong, play: PlayFrom) => setSheet({ kind: 'bar', song, play });

const Sheets: React.FC = () => {
  const t = useT();
  const uid = useOptionalAuth()?.user?.id ?? null;
  viewer = uid;
  const open = useSheet();
  const tone = useSheetTone();
  const ground = tone === 'dark' && 'dark';
  // Opened under another account: never shown, and dropped.
  const s = open && sheetOwner === uid ? open : null;
  React.useEffect(() => {
    if (open && sheetOwner !== uid) setSheet(null);
  }, [open, uid]);
  const [, setShow] = useShowMyNotes();
  // The hold menu replaces the phone's text selection on the lyrics, so it copies them.
  const [copied, setCopied] = React.useState<'line' | 'all' | 'failed' | null>(null);
  React.useEffect(() => setCopied(null), [open]);
  const copy = async (what: 'line' | 'all', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      haptic.confirm();
      setCopied(what);
    } catch {
      setCopied('failed');
    }
  };
  const [body, setBody] = React.useState('');
  const [anchor, setAnchor] = React.useState<NoteAnchor>({ type: 'song' });
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // A new note's id, one per opening: Save tried again never makes a second note.
  const newIdRef = React.useRef<string | undefined>(undefined);
  React.useEffect(() => {
    if (s?.kind !== 'note') return;
    newIdRef.current = newLocalId();
    setBody(s.note?.body ?? s.body ?? '');
    setAnchor(s.anchor);
    setError(null);
  }, [s]);

  const changed = s?.kind === 'note' && body.trim() !== (s.note?.body ?? '').trim();
  const saveRef = React.useRef<() => Promise<boolean>>(async () => false);
  // Changed words (case 62): X, a tap outside, a swipe, Back or a notification tapped ask first.
  const guard = useLeaveGuard({
    dirty: changed,
    busy,
    // An emptied note has no Save: the shared words say so.
    title: body.trim() ? t('Save your changes?') : undefined,
    body: body.trim() ? t('Save to keep your changes, or discard them.') : undefined,
    onSave: body.trim() ? () => saveRef.current() : undefined,
    saveError: error,
    onLeave: () => setSheet(null),
  });
  const close = () => guard.leave(() => setSheet(null));

  if (s?.kind === 'bar') {
    const { song, play } = s;
    return (
      <BwSheet open onClose={() => setSheet(null)} overline={song.title} title={play.place} tone={tone} zIndex={165}>
        <div className={cn(ground, 'flex flex-col gap-3')}>
          <PlayFromChoice named play={play} onDone={() => setSheet(null)} />
          <button
            type="button"
            className={HOLD_CHOICE}
            onClick={() =>
              withInfo(() => {
                setShow(true);
                openNoteFor(song, null);
              })
            }
          >
            <Lock className="w-5 h-5 shrink-0" aria-hidden />
            <span className="flex flex-col">
              <span className="bw-label-md">{t('Note for me')}</span>
              <span className="bw-body-sm text-muted-foreground">{t('On the whole song, only you see it')}</span>
            </span>
          </button>
        </div>
      </BwSheet>
    );
  }

  if (s?.kind === 'line') {
    const { song, ref, section, onBandNote, play } = s;
    const text = lyricsLineText(ref.text);
    const choice = HOLD_CHOICE;
    return (
      <BwSheet open onClose={() => setSheet(null)} overline={song.title} title={play ? t('This line') : t('Note on this line')} tone={tone} zIndex={165}>
        <div className={cn(ground, 'flex flex-col gap-3')}>
          <p className="bw-body-lg text-foreground">“{text}”</p>
          {play && <PlayFromChoice play={play} onDone={() => setSheet(null)} />}
          <button
            type="button"
            className={choice}
            onClick={() =>
              withInfo(() => {
                setShow(true);
                openNoteFor(song, ref);
              })
            }
          >
            <Lock className="w-5 h-5 shrink-0" aria-hidden />
            <span className="flex flex-col">
              <span className="bw-label-md">{t('Note for me')}</span>
              <span className="bw-body-sm text-muted-foreground">{t('Only you see it, on this line.')}</span>
            </span>
          </button>
          {onBandNote && (
            <button
              type="button"
              className={choice}
              onClick={() => {
                setSheet(null);
                onBandNote({ section, line: text });
              }}
            >
              <Users className="w-5 h-5 shrink-0" aria-hidden />
              <span className="flex flex-col">
                <span className="bw-label-md">{t('Note for the band')}</span>
                <span className="bw-body-sm text-muted-foreground">{t('A rehearsal note on this point: the whole band sees it.')}</span>
              </span>
            </button>
          )}
          <div className="flex flex-wrap gap-2">
            <PillButton
              size="md"
              variant="outline"
              fullWidth={false}
              icon={copied === 'line' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              onClick={() => void copy('line', text)}
            >
              {copied === 'line' ? t('Copied') : t('Copy line')}
            </PillButton>
            {!!song.lyrics?.trim() && (
              <PillButton
                size="md"
                variant="outline"
                fullWidth={false}
                icon={copied === 'all' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                onClick={() => void copy('all', stripVoiceMarkers(song.lyrics))}
              >
                {copied === 'all' ? t('Copied') : t('Copy all lyrics')}
              </PillButton>
            )}
          </div>
          <p role="status" className={copied === 'failed' ? 'bw-body-sm text-destructive' : 'sr-only'}>
            {copied === 'failed' ? t('Could not copy. Turn off My notes, then select the text.') : copied ? t('Copied') : ''}
          </p>
        </div>
      </BwSheet>
    );
  }

  if (s?.kind === 'info' || !s) {
    const then = s?.kind === 'info' ? s.then : undefined;
    return (
      <BwSheet
        open={s?.kind === 'info'}
        onClose={() => {
          markMyNotesInfoSeen();
          setSheet(null);
        }}
        overline={t('My notes')}
        title={t('Only you see them')}
        tone={tone}
        zIndex={165}
        footer={
          <PillButton
            onClick={() => {
              markMyNotesInfoSeen();
              setSheet(null);
              then?.();
            }}
          >
            {/* What was asked goes on after it; opened from its question mark, there is nothing after. */}
            {then ? t('Continue') : t('Close')}
          </PillButton>
        }
      >
        <div className="flex flex-col gap-3 bw-body-md">
          <p className="flex gap-3 items-start">
            <Lock className="w-5 h-5 shrink-0 mt-0.5" />
            {t('Your notes and files are yours only: nobody else in the band sees them, admins included.')}
          </p>
          <p className="flex gap-3 items-start">
            <StickyNote className="w-5 h-5 shrink-0 mt-0.5" />
            {t('Put a note on the whole song, a line, a word or a chord. While you play they show over the band’s version; turn My notes off to hide them.')}
          </p>
          <p className="flex gap-3 items-start">
            <Send className="w-5 h-5 shrink-0 mt-0.5" />
            {t('The band’s song doesn’t change for the others. To change it for everyone, use Suggest to the band.')}
          </p>
        </div>
      </BwSheet>
    );
  }

  const { song, line, note } = s;
  const words = line ? lineWords(line) : [];
  const chords = line ? lineChords(line) : [];
  const base = anchor.type === 'song' ? null : { line: anchor.line, occ: anchor.occ };
  const canSave = body.trim().length > 0 && !busy;

  const save = async (): Promise<boolean> => {
    if (lockGate(() => void saveRef.current())) return false;
    if (!canSave) return false;
    const owner = sheetOwner;
    setBusy(true);
    setError(null);
    // Written only for the account that opened the sheet (checked again
    // against the session right before the request).
    const { error: err, queued } = note
      ? await savePersonalNote(song.id, anchor, body, note.id, owner)
      : await savePersonalNote(song.id, anchor, body, undefined, owner, newIdRef.current);
    setBusy(false);
    // Another account signed in meanwhile: nothing of this note reaches it.
    if (viewer !== owner) return false;
    if (err) {
      setError(userMessage(err, t('Couldn’t save the note. Try again.')));
      return false;
    } else {
      setSheet(null);
      haptic.confirm();
      setSaved(
        queued
          ? t('Note saved on this device. It reaches your account when you’re back online.')
          : anchor.type !== 'song' && line
          ? t('Note saved on “{line}”', { line: lyricsLineText(line) })
          : t('Note saved on the whole song'),
        owner,
      );
      return true;
    }
  };
  saveRef.current = save;
  // Case 62: with Undo.
  const remove = () => {
    if (!note || busy) return;
    setSheet(null);
    deleteNote(song.id, note, t('Note deleted'));
  };
  const suggest = () => {
    // It reaches the band: locked in Live it waits for the unlock, the words still here.
    if (lockGate(() => suggest())) return;
    setSheet(null);
    // "“Lanterns in the rain” · Am: let it ring", so the admin knows where.
    const label = anchorLabel(anchor, line);
    const at = anchor.type === 'chord' && label ? chordLabel(label) : label;
    const where = line ? [`“${lyricsLineText(line)}”`, at].filter(Boolean).join(' · ') : null;
    openSuggestChange({
      id: song.id,
      band_id: song.band_id,
      title: song.title,
      lyrics: song.lyrics,
      notes: song.notes,
      start: 'note',
      note: where ? `${where}: ${body.trim()}` : body.trim(),
    });
  };

  return (
    <BwSheet
      open
      onClose={close}
      overline={note ? t('My note') : t('New note')}
      title={song.title}
      tone={tone}
      zIndex={165}
      footer={
        <div className="flex flex-col gap-2">
          <PillButton onClick={() => void save()} disabled={!canSave} loading={busy}>
            {t('Save note')}
          </PillButton>
          <div className="flex items-center justify-center gap-2 flex-wrap">
            <button type="button" onClick={suggest} disabled={!body.trim()} className="min-h-11 px-4 rounded-full bw-label-sm flex items-center gap-2 disabled:opacity-40">
              <Send className="w-4 h-4" />
              {t('Suggest to the band')}
            </button>
            {note && (
              <button type="button" onClick={remove} disabled={busy} className="min-h-11 px-4 rounded-full bw-label-sm flex items-center gap-2 text-destructive">
                <Trash2 className="w-4 h-4" />
                {t('Delete note')}
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className={cn(ground, 'flex flex-col gap-4')}>
        <p className="flex items-center gap-2 bw-body-sm text-muted-foreground">
          <Lock className="w-4 h-4 shrink-0" />
          {t('Only you see this note. The band’s song doesn’t change.')}
        </p>
        {line && base && (
          <div className="flex flex-col gap-2">
            <p className="bw-body-md text-foreground">“{lyricsLineText(line)}”</p>
            <div className="flex flex-wrap gap-x-2 gap-y-4" role="group" aria-label={t('Note on')}>
              <Selector selected={anchor.type === 'line'} onClick={() => setAnchor({ type: 'line', ...base })}>
                {t('Whole line')}
              </Selector>
              {words.map((w, i) => (
                <Selector key={`w${i}`} selected={anchor.type === 'word' && anchor.word === i} onClick={() => setAnchor({ type: 'word', ...base, word: i })}>
                  <span className="normal-case">{w}</span>
                </Selector>
              ))}
              {chords.map((c) => (
                <Selector key={`c${c}`} selected={anchor.type === 'chord' && anchor.chord === c} onClick={() => setAnchor({ type: 'chord', ...base, chord: c })}>
                  <span className="normal-case font-bold"><ChordToken token={song.drawn ? transposeChord(c, song.drawn.semitones, song.drawn.flats) : c} /></span>
                </Selector>
              ))}
            </div>
          </div>
        )}
        <label className="flex flex-col gap-2 p-4 rounded-[24px] bg-field border border-border focus-within:border-2 focus-within:border-foreground transition-[border-color]">
          <span className="flex items-center gap-2 bw-label-sm text-muted-foreground">
            <StickyNote className="w-4 h-4" />
            {t('My note')}
          </span>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={line ? t('e.g. Breathe before this line') : t('e.g. Watch the tempo in the bridge')}
            rows={4}
            maxLength={2000}
            className="w-full bg-transparent outline-none bw-body-lg text-foreground placeholder:text-muted-foreground/60 min-h-[96px] resize-none"
          />
        </label>
        {error && <FormError>{error}</FormError>}
      </div>
      {guard.sheet}
    </BwSheet>
  );
};
