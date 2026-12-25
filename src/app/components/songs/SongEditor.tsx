import React from 'react';
import {
  BookOpen,
  Check,
  FileMusic,
  Link as LinkIcon,
  Mic,
  Minus,
  Music2,
  Pencil,
  Plus,
  RotateCcw,
  StickyNote,
  Upload,
  X,
  Youtube,
} from '@/app/components/icons';
import { BwSheet, IconButton, ScreenHeader } from '@/app/components/bw/Screen';
import { PillButton, PillField, Selector } from '@/app/components/bw';
import { ActionError, SaveStatus } from '@/app/components/bw/SaveStatus';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { cn } from '@/app/components/ui/utils';
import { safeDecode } from '@/lib/safeDecode';
import { intlLocale, useT } from '@/lib/i18n';
import { useSystemBack } from '@/lib/backStack';
import { showAppToast } from '@/lib/appToast';
import { useSaveAction, NotSavedError } from '@/lib/saveAction';
import { showAboveFoot } from '@/lib/keyboardInsets';
import { UserError } from '@/lib/userError';
import { getBandGenres, type Song } from '@/lib/services/songs';
import { classifySongFile, prepareSongFile, removeSongFiles, safeHttpsUrl, songFileAccept, uploadSongFile } from '@/lib/services/songFiles';
import { linkFields } from '@/lib/services/quickAddSong';
import { genresOf, parseGenres } from '@/lib/songGenres';
import { lyricsTooLong, MAX_LYRICS_LENGTH, savedLyricsLength } from '@/lib/songPayload';
import { keyLabel, type SongChart } from '@/lib/ireal';
import { chartSummary } from '@/app/components/ui/ChordChart';
import { foldSemitones, parseKey, prefersFlats, semitoneLabel, transposeChart, transposeKey, transposeLyrics } from '@/lib/transpose';
import { applyVoiceSuggestions, songVoiceParts } from '@/lib/voiceParts';
import { normalizeLyrics } from '@/lib/songFormat';
import type { ImportedSong } from '@/lib/songImport';
import { timingSavedText, type SongStep } from '@/lib/songEdit';
import { retapLineNumbers } from '@/lib/lineTimingCarry';
import { saveSongDraft, type DraftSaveConflict } from '@/lib/songDraftSave';
import { keptOnPhoneText, saveSongEditOrQueue } from '@/lib/offline/repertoireQueue';
import {
  asEdited,
  changedFields,
  DRAFT_FIELDS,
  draftChanges,
  draftFieldLabel as labelOf,
  draftOf,
  keepBothNotes,
  slotValue,
  structureRows,
  wordsOf,
  type DraftField,
  type FileSlot,
  type SongDraft,
} from '@/lib/songDraft';
import { IrealImportField } from '@/app/components/rehearsal/IrealImportField';
import { AnalyzeAudioSheet } from './AnalyzeAudio';
import { chordAnalyzerOn } from '@/lib/chordAnalyzer/flag';
import { LiveTempoFields, type LiveTempoValues } from '@/app/components/rehearsal/LiveTempoFields';
import { TempoKeyTools } from '@/app/components/rehearsal/TempoKeyTools';
import { VoiceAssignmentScope } from '@/app/components/songs/WhoSingsWhat';
import { useMemberNames, VoiceLegend } from '@/app/components/ui/VoiceParts';
import { SongLiveSection, type LiveStep } from './SongLiveSection';
import { useChordPlacer } from './ChordEditor';
import { useVoiceSuggestions } from './useVoiceSuggestions';
import { useVoiceSafeText, VoicePartsKept } from './VoiceSafeText';
import { KeyField } from './KeyField';
import { BpmField } from './BpmField';
import { DurationField } from './DurationField';
import { RecordingSources } from './RecordingSources';
import type { RecordingSource } from '@/lib/recordingLinks';
import { LyricsTools, LyricsUndo } from './LyricsTools';
import type { TimesFor } from '@/app/components/rehearsal/LineTimesNotes';
import { validLineTiming } from '@/lib/lineTiming';
import { trackArrangementFor } from '@/lib/arrangement';
import { cleanBpm } from '@/lib/songFields';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useFormDraft } from '@/lib/formDraft';
import { keptEditOf, readKeptEdit, songEditorDraftKey } from '@/lib/songEditorDraft';

/*
 * The song editor (Dec 20 feedback, block 3: cases 34, 35, 36, 37, 41, 42,
 * 251). It opens IN the song page (the detail pane on tablets and the open
 * Duo, the whole page on phones), never as sheets stacked on it, and it has
 * one draft and one Save: X or Save brings you back to the song.
 *
 *   Easy     Title · Artist · Lyrics and chords (tap a word, add a chord) ·
 *            Recording
 *   Expert   Words · Chords · Structure · Voices · Timing, each datum in one
 *            tab (BPM, time signature and count-in only in Timing)
 *
 * Easy ⇄ Expert switches the view, never the draft: nothing typed is lost.
 * The Save writes every change in one update, only over the song as it was
 * loaded (saveSongDraft): a bandmate's save meanwhile is kept, and a field
 * both changed is shown side by side ("Marta changed these notes"). A save
 * that fails says so right above Save, with Try again; the editor stays.
 * Unsaved work is kept on the device too (songEditorDraft.ts): the trip to
 * the browser for the lyrics never loses it, even if the phone closes the app.
 */

export type EditorMode = 'easy' | 'expert';
export type EditorTab = 'words' | 'chords' | 'structure' | 'voices' | 'timing';
const TABS: EditorTab[] = ['words', 'chords', 'structure', 'voices', 'timing'];
const MODE_KEY = 'bw-song-editor-mode';

const storedMode = (): EditorMode => {
  try {
    return localStorage.getItem(MODE_KEY) === 'expert' ? 'expert' : 'easy';
  } catch {
    return 'easy';
  }
};

/** Where a step opens: the mode, the Expert tab, and what is brought into view. */
export function placeOfStep(step: SongStep | null | undefined): { mode?: EditorMode; tab?: EditorTab; focus?: string; live?: LiveStep } {
  switch (step) {
    case 'info':
    case 'lyrics':
      return { mode: 'easy', focus: step === 'lyrics' ? 'lyrics' : undefined };
    case 'recording':
      return { mode: 'easy', focus: 'recording' };
    case 'words':
      return { mode: 'expert', tab: 'words' };
    case 'files':
    case 'notes':
      return { mode: 'expert', tab: 'words', focus: step };
    case 'chords':
    case 'structure':
    case 'voices':
      return { mode: 'expert', tab: step };
    case 'tempo':
    case 'count':
      return { mode: 'expert', tab: 'timing', focus: 'tempo' };
    case 'changes':
    case 'parts':
    case 'timing':
      return { mode: 'expert', tab: 'timing', live: step };
    default:
      return {};
  }
}

/** False: not written. 'queued' / 'timedOut': kept on the phone, sent when the signal is back. */
export type SetStatusResult = boolean | 'queued' | 'timedOut' | void;

export interface SongEditorProps {
  song: Song;
  pane: boolean;
  /** Where to open (an Easy field, an Expert tab, a Timing step); `stepRev` re-applies the same one. */
  step?: SongStep | null;
  stepRev?: number;
  /** Back on the song (after X, Discard or Save). */
  onDone: () => void;
  onSaved: (song: Song) => void;
  /** The repertoire writes the status (its storage check and files); false when it wasn't written. */
  onSetStatus: (song: Song, status: Song['status'], how?: { quiet?: boolean }) => Promise<SetStatusResult> | SetStatusResult;
  liveV2: boolean;
}

export const SongEditor: React.FC<SongEditorProps> = ({ song, pane, step, stepRev = 0, onDone, onSaved, onSetStatus, liveV2 }) => {
  const t = useT();
  const names = useMemberNames();
  /** The song as stored, the draft's base (moved on after a save or a bandmate's). */
  const userId = useOptionalAuth()?.user?.id;
  const keptKey = songEditorDraftKey(userId, song.id);
  const [atOpen] = React.useState(() => readKeptEdit(keptKey, asEdited(song)));
  const [loaded, setLoaded] = React.useState<Song>(() => atOpen?.loaded ?? asEdited(song));
  const [draft, setDraft] = React.useState<SongDraft>(() => atOpen?.draft ?? draftOf(asEdited(song)));
  /** Work found on the device from last time: said, until it is saved or thrown away. */
  const [keptBack, setKeptBack] = React.useState<{ fileLost: boolean } | null>(() => (atOpen ? { fileLost: atOpen.fileLost } : null));
  /** What an import changed, to put back (gone once the words change again). */
  const [beforeImport, setBeforeImport] = React.useState<{ from: Partial<SongDraft>; to: Partial<SongDraft>; lyrics: string; times?: 'too' | 'only' } | null>(null);
  const [mode, setModeState] = React.useState<EditorMode>(() => placeOfStep(step).mode ?? storedMode());
  const [tab, setTab] = React.useState<EditorTab>(() => placeOfStep(step).tab ?? 'words');
  const [liveFocus, setLiveFocus] = React.useState<LiveStep | null>(() => placeOfStep(step).live ?? null);
  const [conflict, setConflict] = React.useState<DraftSaveConflict | null>(null);
  const [saveAgain, setSaveAgain] = React.useState(0);
  const conflictRef = React.useRef<DraftSaveConflict | null>(null);
  conflictRef.current = conflict;
  const [bandGenres, setBandGenres] = React.useState<string[]>([]);
  const [genresFailed, setGenresFailed] = React.useState(false);
  const [genresTry, setGenresTry] = React.useState(0);
  const [newGenre, setNewGenre] = React.useState('');
  // Add a recording (case 50): the YouTube and Spotify fields opened from its list.
  const [linkWays, setLinkWays] = React.useState<{ youtube?: boolean; spotify?: boolean }>({});
  const youtubeRef = React.useRef<HTMLInputElement>(null);
  const spotifyRef = React.useRef<HTMLInputElement>(null);
  const [moved, setMoved] = React.useState(0);
  const [wordsText, setWordsText] = React.useState(false);
  const [voiceHintOff, setVoiceHintOff] = React.useState(false);
  const [fileError, setFileError] = React.useState<string | null>(null);
  // Chord analyzer prototype (local dev flag): a chart found in the recording, into the draft.
  const [analyzeOpen, setAnalyzeOpen] = React.useState(false);
  const [beforeAnalysis, setBeforeAnalysis] = React.useState<{ chart: SongChart | null } | null>(null);
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const set = React.useCallback(<K extends keyof SongDraft>(k: K, v: SongDraft[K]) => setDraft((d) => ({ ...d, [k]: v })), []);

  // Another song in the same page: start over from it (or from what was left unsaved on it).
  const songShown = React.useRef(song.id);
  React.useEffect(() => {
    if (songShown.current === song.id) return;
    songShown.current = song.id;
    const kept = readKeptEdit(keptKey, asEdited(song));
    setLoaded(kept?.loaded ?? asEdited(song));
    setDraft(kept?.draft ?? draftOf(asEdited(song)));
    setKeptBack(kept ? { fileLost: kept.fileLost } : null);
    setBeforeImport(null);
    setConflict(null);
    setMoved(0);
    setBeforeAnalysis(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new song only
  }, [song.id]);
  React.useEffect(() => {
    let live = true;
    setGenresFailed(false);
    void getBandGenres(song.band_id)
      .then((rows) => live && setBandGenres(genresOf(rows)))
      .catch(() => live && setGenresFailed(true));
    return () => {
      live = false;
    };
  }, [song.band_id, genresTry]);

  const setMode = (m: EditorMode) => {
    placer.unpick();
    setModeState(m);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {
      /* per device */
    }
  };

  /** The bar at the foot: the chord picker over Save. */
  const footRef = React.useRef<HTMLDivElement>(null);
  // Asked to open at a step (openSongAt, a readiness warning, "Add a file").
  React.useEffect(() => {
    const at = placeOfStep(step);
    if (at.mode) setModeState(at.mode);
    if (at.tab) setTab(at.tab);
    setLiveFocus(at.live ?? null);
    if (!at.focus) return;
    const id = window.setTimeout(() => {
      const el = bodyRef.current?.querySelector(`[data-editor-step="${at.focus}"]`) as HTMLElement | null;
      const field = el?.querySelector('textarea, input, button') as HTMLElement | null;
      // The tempo is the first thing in its section: scrolled to the top, it took the title and the tabs off a phone's screen.
      if (at.focus === 'tempo' && field && footRef.current) showAboveFoot(field, footRef.current, true);
      else el?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
      field?.focus?.({ preventScroll: true });
    }, 50);
    return () => window.clearTimeout(id);
  }, [step, stepRev]);

  const changed = changedFields(loaded, draft);
  const dirty = changed.length > 0;
  const toKeep = React.useMemo(() => keptEditOf(loaded, draft, keptBack?.fileLost), [loaded, draft, keptBack]);
  const kept = useFormDraft(keptKey, toKeep, dirty);
  const { clear: clearKept } = kept;
  // Only a picked file was lost: said this once, nothing else is left to keep.
  React.useEffect(() => {
    if (keptBack && !dirty) clearKept();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when it is brought back
  }, [keptBack]);
  // Changed back by hand to what the song has: nothing left to keep.
  const wasDirty = React.useRef(dirty);
  React.useEffect(() => {
    if (wasDirty.current && !dirty) {
      clearKept();
      setKeptBack(null);
    }
    wasDirty.current = dirty;
  }, [dirty, clearKept]);

  // The placer's Undo steps hold whole texts: once the words change another way (typed, transposed,
  // imported, discarded, a bandmate's taken), they are dropped, never put back over that change.
  const placedText = React.useRef(draft.lyrics);
  const placer = useChordPlacer({
    text: draft.lyrics,
    onChange: (next) => {
      placedText.current = next;
      set('lyrics', next);
    },
    songKey: draft.key || null,
    chart: draft.chart,
    hint: false,
  });
  const { reset: resetPlacer } = placer;
  React.useEffect(() => {
    if (draft.lyrics === placedText.current) return;
    placedText.current = draft.lyrics;
    resetPlacer();
  }, [draft.lyrics, resetPlacer]);

  // ── Save ──
  const lyricsChanged = changed.includes('lyrics');
  const tooLong = lyricsChanged && lyricsTooLong(draft.lyrics);
  const tooLongText = t('The lyrics are too long to save: {count} characters, the limit is {max}. Shorten them, the full text stays here.', {
    count: savedLyricsLength(draft.lyrics).toLocaleString(intlLocale()),
    max: MAX_LYRICS_LENGTH.toLocaleString(intlLocale()),
  });

  /** Lines to tap again after a save whose status then failed: said by the save that ends well. */
  const retapOwed = React.useRef<number[] | undefined>(undefined);
  const persist = useSaveAction(
    async (): Promise<{ saved: Song; chordsOnly: boolean; retap?: number[]; waits?: 'queued' | 'timedOut' } | null> => {
      if (!draft.title.trim()) throw new UserError(t('Song title is required'));
      if (tooLong) throw new UserError(tooLongText);
      // Only links changed here are checked: an old link stored on the song never blocks another change.
      const bad = (k: DraftField, v: string) => changed.includes(k) && !!v.trim() && !safeHttpsUrl(v);
      const badLink = (['audio', 'score', 'youtubeUrl', 'chordsUrl'] as const).find((k) => bad(k, k === 'audio' || k === 'score' ? draft[k].link : draft[k]));
      if (badLink) throw new UserError(t('{field}: the link must start with https://', { field: labelOf(badLink, t) }));
      if (changed.includes('spotify') && draft.spotify.trim() && !linkFields(draft.spotify).spotify_id) throw new UserError(t('Paste a Spotify track link, like https://open.spotify.com/track/…'));
      const chordsOnly = changed.length === 1 && changed[0] === 'lyrics' && wordsOf(loaded.lyrics || '') === wordsOf(draft.lyrics);

      // Everything else waits on the phone with no signal; a file has to go up now.
      if ((draft.audio.file || draft.score.file) && navigator.onLine === false) {
        throw new UserError(t('You’re offline. A new file needs a connection: nothing is lost, save again when you’re back online.'));
      }
      // Picked files go up first; the song then points at them (removed again if the save fails).
      const uploaded: string[] = [];
      const up = async (slot: FileSlot): Promise<FileSlot> => {
        if (!slot.file) return slot;
        const r = await uploadSongFile(loaded.band_id, slot.file);
        if (r.error) throw r.error;
        uploaded.push(r.ref);
        return { ref: r.ref, file: null, link: '' };
      };
      let result: Awaited<ReturnType<typeof saveSongDraft>>;
      try {
        const toWrite: SongDraft = { ...draft, audio: await up(draft.audio), score: await up(draft.score), lyrics: changed.includes('lyrics') ? normalizeLyrics(draft.lyrics) : draft.lyrics };
        const chordsLabel = t('Chords');
        const sent = await saveSongEditOrQueue({
          loaded,
          draft: toWrite,
          owner: userId,
          chordsLabel,
          send: () => saveSongDraft(loaded, toWrite, chordsLabel, asEdited),
        });
        if ('queued' in sent) {
          return { saved: { ...loaded, ...(draftChanges(loaded, toWrite, chordsLabel) as Partial<Song>) } as Song, chordsOnly, waits: sent.timedOut ? 'timedOut' : 'queued' };
        }
        result = sent.sent;
        if (result.conflict) {
          if (uploaded.length) await removeSongFiles(uploaded);
          // Those uploads are gone again: the draft kept for the choice holds the picked files, uploaded on the next save.
          const back = (slot: FileSlot, picked: FileSlot) => (slot.ref && uploaded.includes(slot.ref) ? picked : slot);
          const kept = result.conflict.draft;
          const open = { ...result.conflict, draft: { ...kept, audio: back(kept.audio, draft.audio), score: back(kept.score, draft.score) } };
          conflictRef.current = open;
          setConflict(open);
          return null;
        }
      } catch (e) {
        if (uploaded.length) await removeSongFiles(uploaded);
        throw e;
      }
      let saved = result.saved!;
      let waits: 'queued' | 'timedOut' | undefined;
      // The status only when I changed it (a bandmate's status, taken in the merge, is never put back).
      if (draft.status !== loaded.status && draft.status !== saved.status) {
        const ok = await onSetStatus(saved, draft.status, { quiet: true });
        if (ok === false) {
          // The rest is saved; the status stays in the draft, for Try again (which still names the lines to tap).
          if (result.timing) retapOwed.current = result.timing.retap;
          setLoaded(saved);
          // Everything else as saved: a bandmate's change that came in with it is not mine to undo. What I typed meanwhile stays.
          setDraft((d) => {
            const now = draftOf(saved);
            const typed = Object.fromEntries(DRAFT_FIELDS.filter((k) => d[k] !== draft[k]).map((k) => [k, d[k]]));
            return { ...now, ...typed, status: d.status };
          });
          onSaved(saved);
          throw new NotSavedError(t('Not saved. Nothing is lost.'));
        }
        if (ok === 'queued' || ok === 'timedOut') waits = ok;
        saved = { ...saved, status: draft.status };
      }
      return { saved, chordsOnly, waits, retap: result.timing?.retap ?? retapOwed.current };
    },
    {
      fallback: t('Not saved. Nothing is lost.'),
      saved: false,
      onSaved: (r) => {
        if (!r) return;
        clearKept();
        setLoaded(r.saved);
        setDraft(draftOf(r.saved));
        onSaved(r.saved);
        retapOwed.current = undefined;
        if (r.waits) showAppToast(keptOnPhoneText(t, r.waits === 'timedOut'), 'info');
        else showAppToast(r.chordsOnly && !retapLineNumbers(r.saved.lyrics, r.retap).length ? t('Chords saved') : r.retap ? timingSavedText(r.saved.lyrics, r.retap) : t('Saved'), 'success');
        onDone();
      },
    },
  );

  // The error stays until the user tries again or changes something.
  const errorDraft = React.useRef<SongDraft | null>(null);
  React.useEffect(() => {
    errorDraft.current = persist.state.status === 'error' ? (errorDraft.current ?? draft) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the state changes
  }, [persist.state.status]);
  React.useEffect(() => {
    if (persist.state.status === 'error' && errorDraft.current && errorDraft.current !== draft) persist.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on a change of the draft
  }, [draft]);

  const discard = () => {
    clearKept();
    // Work brought back may sit on the song as it was then: what is thrown away leaves the song as it is now.
    const from = keptBack ? asEdited(song) : loaded;
    setLoaded(from);
    setDraft(draftOf(from));
    setMoved(0);
    setKeptBack(null);
    setBeforeImport(null);
  };
  const guard = useLeaveGuard({
    dirty,
    busy: persist.saving,
    // A bandmate's save to choose about is not "saved": the question waits under the choice.
    onSave: async () => (await persist.run()) && !conflictRef.current,
    saveError: persist.error,
    onDiscard: () => discard(),
  });
  const back = () => guard.leave(onDone);
  useSystemBack(true, () => {
    if (placer.picking) {
      placer.unpick();
      return true;
    }
    back();
    return true;
  });

  // ── A bandmate saved meanwhile: mine or theirs, field by field ──
  const by = conflict?.by ? names.get(conflict.by) ?? null : null;
  const onlyNotes = !!conflict && conflict.conflicts.every((c) => c.field === 'bandNotes');
  const resolve = (how: 'mine' | 'theirs' | 'both') => {
    if (!conflict) return;
    const theirsSong = asEdited(conflict.theirs);
    const theirs = draftOf(theirsSong);
    const next = { ...conflict.draft } as SongDraft;
    for (const c of conflict.conflicts) {
      const k = c.field;
      if (how === 'theirs') (next as unknown as Record<string, unknown>)[k] = theirs[k];
      else if (how === 'both' && k === 'bandNotes') next.bandNotes = keepBothNotes(conflict.draft.bandNotes, theirs.bandNotes);
    }
    // The new base is theirs: the save goes over what they saved, with what I chose
    // (run once the new base is on screen, so the save reads it).
    setLoaded(theirsSong);
    setDraft(next);
    setConflict(null);
    setSaveAgain((n) => n + 1);
  };
  React.useEffect(() => {
    if (saveAgain) void persist.run();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per choice
  }, [saveAgain]);
  const shown = (k: DraftField, v: unknown): string => {
    if (k === 'audio' || k === 'score') {
      const s = v as FileSlot;
      return s.file?.name ?? (s.link.trim() || (s.ref ? fileNameOf(s.ref) : '')) ?? '';
    }
    if (k === 'chart') {
      const c = v as SongChart | null;
      return c ? [t('Chord chart'), chartSummary(c), t('{n} sections', { n: c.sections.length })].filter(Boolean).join(' · ') : t('None');
    }
    if (k === 'status') return v === 'ready' ? t('Ready') : v === 'learning' ? t('Learning') : t('Suggested');
    if (k === 'genres') return (v as string[]).join(', ');
    if (k === 'backingTrack') return v ? t('Yes') : t('No');
    if (k === 'lineTimes') return v ? t('Times from a .lrc file') : t('Lines timed in the app');
    return String(v ?? '');
  };

  // ── Files ──
  const fileInput = React.useRef<HTMLInputElement>(null);
  const pickFor = React.useRef<'audio' | 'score'>('audio');
  const pick = (which: 'audio' | 'score') => {
    pickFor.current = which;
    fileInput.current?.click();
  };
  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const p = await prepareSongFile(f);
    if (p.error !== null) {
      setFileError(p.error);
      return;
    }
    setFileError(null);
    // The file goes where it belongs, whichever slot was tapped.
    const kind = classifySongFile(p.file) ?? (pickFor.current === 'audio' ? 'audio' : 'chart');
    if (kind === 'audio') setDraft((d) => ({ ...d, audio: { ...d.audio, file: p.file } }));
    else setDraft((d) => ({ ...d, score: { ...d.score, file: p.file } }));
  };

  // ── Chords: transpose for the band ──
  const transpose = (by: number) => {
    setDraft((d) => {
      const flats = prefersFlats(d.key || keyLabel(d.chart?.key), by);
      return {
        ...d,
        key: parseKey(d.key) ? transposeKey(d.key, by) : d.key,
        chart: d.chart ? transposeChart(d.chart, by) : d.chart,
        lyrics: d.lyrics ? transposeLyrics(d.lyrics, by, flats) : d.lyrics,
      };
    });
    setMoved((n) => foldSemitones(n + by));
  };
  const canTranspose = !!parseKey(draft.key) || !!draft.chart || /\[[A-G][^\]\s]{0,15}\]/.test(draft.lyrics);

  const handleImport = (imp: ImportedSong) => {
    const d = draft;
    const to: Partial<SongDraft> = {
      // What the song has stays; what it lacks is filled.
      ...(!d.title.trim() && imp.title ? { title: imp.title } : {}),
      ...(!d.artist.trim() && imp.artist ? { artist: imp.artist } : {}),
      ...(!d.bpm.trim() && imp.bpm ? { bpm: cleanBpm(String(Math.round(imp.bpm))) } : {}),
      ...(!d.key.trim() && (imp.key || imp.chart?.key) ? { key: (imp.key ?? keyLabel(imp.chart?.key) ?? '').slice(0, 8) } : {}),
      ...(imp.chart ? { chart: imp.chart } : {}),
      ...(imp.lyrics ? { lyrics: imp.lyrics } : {}),
      // Other words without times: a file's times read before are not theirs.
      ...(imp.times || imp.lyrics ? { lineTimes: imp.times ?? null } : {}),
    };
    const from = Object.fromEntries((Object.keys(to) as DraftField[]).map((k) => [k, d[k]])) as Partial<SongDraft>;
    setBeforeImport(imp.lyrics || imp.times ? { from, to, lyrics: imp.lyrics ?? d.lyrics, ...(imp.times ? { times: imp.lyrics ? 'too' : 'only' } : {}) } : null);
    setDraft((now) => ({ ...now, ...to }));
  };
  /** Back to before the import: what was typed since then in another field stays. */
  const undoOf = (d: SongDraft, { from, to }: { from: Partial<SongDraft>; to: Partial<SongDraft> }): SongDraft => ({
    ...d,
    ...Object.fromEntries(Object.entries(from).filter(([k]) => JSON.stringify(d[k as DraftField]) === JSON.stringify(to[k as DraftField]))),
  });
  const undoImport =
    beforeImport && draft.lyrics === beforeImport.lyrics ? (
      <LyricsUndo
        times={beforeImport.times}
        onUndo={() => {
          setDraft((d) => undoOf(d, beforeImport));
          setBeforeImport(null);
        }}
      />
    ) : null;
  const timesFor: TimesFor = {
    bpm: draft.bpm,
    lyrics: draft.lyrics,
    // The recording's length: none known while another file is picked.
    durationSeconds: slotValue(draft.audio) && !draft.audio.file ? draft.durationSeconds : null,
    recording: draft.audio.file ?? slotValue(draft.audio),
    // Against the words as stored too: the old format counts its lines otherwise.
    timed: !!draft.lineTimes || !!validLineTiming(loaded.line_timing, loaded.lyrics) || !!validLineTiming(song.line_timing, song.lyrics),
    cut: !!trackArrangementFor((loaded as { track_arrangement?: unknown }).track_arrangement, loaded.audio_url),
  };
  const lyricsTools = <LyricsTools title={draft.title} artist={draft.artist} hasLyrics={!!draft.lyrics.trim()} onImport={handleImport} timesFor={timesFor} />;
  const handleChart = (c: SongChart | null) =>
    setDraft((d) => ({ ...d, chart: c, key: c?.key && !d.key.trim() ? keyLabel(c.key) || '' : d.key }));

  // ── Pieces ──
  const lyricsField = useVoiceSafeText(draft.lyrics, (v) => {
    // Typing keeps the box: with the words no longer empty, Easy would show the chord placer under the first letter.
    if (mode === 'easy') setWordsText(true);
    set('lyrics', v);
  });
  const voiceHints = useVoiceSuggestions(draft.lyrics, voiceHintOff);
  const lyricsBox = (
    <label className="flex flex-col gap-2 p-4 rounded-[24px] bg-field border border-border focus-within:border-2 focus-within:border-foreground transition-[border-color]">
      <span className="flex items-center gap-2 bw-label-sm text-muted-foreground">
        <BookOpen className="w-4 h-4" />
        {t('Lyrics')}
      </span>
      <textarea
        {...lyricsField}
        aria-label={t('Lyrics')}
        placeholder={[`[${t('Verse 1')}]`, t('First line…'), '', `[${t('Chorus')}]`, '…'].join('\n')}
        rows={10}
        className="w-full bg-transparent outline-none bw-body-lg text-foreground placeholder:text-muted-foreground/60 min-h-[200px] resize-y font-mono text-[15px]"
      />
      <span className="bw-body-sm text-muted-foreground">{t('Chords go in square brackets right before the word, like [Am]Hello.')}</span>
      <VoicePartsKept lyrics={draft.lyrics} />
    </label>
  );
  const tooLongNote = tooLong ? <p className="bw-body-sm text-destructive px-4 -mt-2">{tooLongText}</p> : null;
  const titleFields = (
    <>
      <PillField label={t('Title')} value={draft.title} onChange={(e) => set('title', e.target.value)} autoComplete="off" />
      <PillField label={t('Artist')} value={draft.artist} onChange={(e) => set('artist', e.target.value)} autoComplete="off" />
    </>
  );
  // A recording four ways (case 50). YouTube and Spotify are the song's own links: their fields open under the list in
  // Easy; in Expert they are always there, under Files.
  const youtubeField = (
    <PillField ref={youtubeRef} type="url" label={t('YouTube video')} icon={<Youtube className="w-5 h-5" />} value={draft.youtubeUrl} onFocus={() => setLinkWays((w) => ({ ...w, youtube: true }))} onChange={(e) => set('youtubeUrl', e.target.value)} placeholder="https://youtube.com/watch?v=…" />
  );
  const spotifyField = (
    <PillField ref={spotifyRef} type="url" label={t('Spotify')} icon={<Music2 className="w-5 h-5" />} value={draft.spotify} onFocus={() => setLinkWays((w) => ({ ...w, spotify: true }))} onChange={(e) => set('spotify', e.target.value)} placeholder="https://open.spotify.com/track/…" />
  );
  const addRecording = (way: RecordingSource, openLink: () => void) => {
    if (way === 'file') pick('audio');
    else if (way === 'link') openLink();
    else {
      setLinkWays((w) => ({ ...w, [way]: true }));
      window.setTimeout(() => {
        const field = (way === 'youtube' ? youtubeRef : spotifyRef).current;
        field?.focus({ preventScroll: true });
        // The browser's own scroll stops at the screen's edge: the field opened under Save.
        if (field && footRef.current) showAboveFoot(field.parentElement ?? field, footRef.current, true);
      }, 50);
    }
  };
  const recordingSlot = (
    <div data-editor-step="recording" className="flex flex-col gap-3">
      <FileOrLinkSlot
        testId="slot-recording"
        label={t('Recording')}
        hint={t('MP3, M4A, WAV · max 50 MB')}
        icon={<Mic className="w-6 h-6" />}
        value={draft.audio}
        onChange={(v) => set('audio', v)}
        onPickFile={() => pick('audio')}
        linkLabel={t('Recording link')}
        storedLabel={draft.audio.ref ? fileNameOf(draft.audio.ref) : t('Recording uploaded')}
        whenEmpty={(openLink) => (
          <>
            <RecordingSources onPick={(way) => addRecording(way, openLink)} />
            <p className="bw-body-sm text-muted-foreground">{t('MP3, M4A, WAV · max 50 MB')}</p>
          </>
        )}
      />
      {mode === 'easy' && (linkWays.youtube || !!draft.youtubeUrl) && youtubeField}
      {mode === 'easy' && (linkWays.spotify || !!draft.spotify) && spotifyField}
    </div>
  );

  const easy = (
    <div className="flex flex-col gap-5">
      {titleFields}
      <div role="group" aria-label={t('Lyrics and chords')} data-editor-step="lyrics" className="flex flex-col gap-3">
        <div className="flex items-center gap-2 min-h-9">
          <span className="bw-label-sm text-muted-foreground flex-1 min-w-0">{t('Lyrics and chords')}</span>
          {!!draft.lyrics.trim() && (
            <PillButton size="sm" variant="outline" fullWidth={false} icon={wordsText ? <Music2 className="w-4 h-4" /> : <Pencil className="w-4 h-4" />} onClick={() => {
              placer.unpick();
              setWordsText((w) => !w);
            }}>
              {wordsText ? t('Place chords') : t('Edit the words')}
            </PillButton>
          )}
        </div>
        {undoImport}
        {lyricsTools}
        {!draft.lyrics.trim() || wordsText ? (
          <>
            {lyricsBox}
            {tooLongNote}
          </>
        ) : (
          <>
            <p className="bw-body-sm text-muted-foreground">{t('Tap a word to add a chord')}</p>
            {placer.body}
          </>
        )}
      </div>
      {recordingSlot}
      {draft.audio.file && !loaded.bpm && <TempoKeyTools tapless bpm={draft.bpm} onBpm={(v) => set('bpm', v.slice(0, 3))} audioFile={draft.audio.file} canTranspose={false} moved={0} onTranspose={() => {}} />}
      <p className="bw-body-sm text-muted-foreground">{t('Key, tempo, count-in, voices, files and notes are in Expert.')}</p>
    </div>
  );

  const typedGenres = parseGenres(newGenre);
  const toggleGenre = (g: string) =>
    set('genres', draft.genres.some((x) => x.toLowerCase() === g.toLowerCase()) ? draft.genres.filter((x) => x.toLowerCase() !== g.toLowerCase()) : [...draft.genres, g]);

  const words = (
    <div className="flex flex-col gap-5">
      {titleFields}
      <div className="flex flex-col gap-3">
        {undoImport}
        {lyricsTools}
      </div>
      {lyricsBox}
      {tooLongNote}
      {voiceHints.length > 0 && (
        <div className="flex flex-col gap-2 p-4 rounded-[24px] bg-card -mt-2" role="status">
          <p className="bw-body-md">
            {voiceHints.length === 1 ? t('1 line looks like backing vocals or all together.') : t('{n} lines look like backing vocals or all together.', { n: voiceHints.length })}
          </p>
          <div className="flex flex-wrap gap-2">
            <PillButton size="sm" variant="dark" fullWidth={false} onClick={() => set('lyrics', applyVoiceSuggestions(draft.lyrics, voiceHints))}>
              {t('Mark the voice parts')}
            </PillButton>
            <PillButton size="sm" variant="ghost" fullWidth={false} onClick={() => setVoiceHintOff(true)}>
              {t('Not now')}
            </PillButton>
          </div>
        </div>
      )}
      <fieldset className="flex flex-col gap-2">
        <legend className="bw-label-sm text-muted-foreground mb-2">{t('Status')}</legend>
        <div className="flex flex-wrap gap-2">
          {(['ready', 'learning', ...(loaded.status === 'suggested' ? (['suggested'] as const) : [])] as Song['status'][]).map((s) => (
            <Selector key={s} size="md" selected={draft.status === s} onClick={() => set('status', s)}>
              {s === 'ready' ? t('Ready') : s === 'learning' ? t('Learning') : t('Suggested')}
            </Selector>
          ))}
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="bw-label-sm text-muted-foreground mb-2">{t('Genre')}</legend>
        {genresFailed && <ActionError message={t('Couldn’t load the band’s genres.')} onRetry={() => setGenresTry((n) => n + 1)} className="mb-2" />}
        <div className="flex flex-wrap items-center gap-2">
          {genresOf([{ genre: [...bandGenres, ...draft.genres].join(',') }]).map((g) => (
            <Selector key={g} size="md" selected={draft.genres.some((x) => x.toLowerCase() === g.toLowerCase())} onClick={() => toggleGenre(g)}>
              {g}
            </Selector>
          ))}
        </div>
        <PillField
          label={t('New genre')}
          hideLabel
          value={newGenre}
          onChange={(e) => setNewGenre(e.target.value)}
          onBlur={() => {
            if (!typedGenres.length) return;
            set('genres', parseGenres([...draft.genres, ...typedGenres].join(',')));
            setNewGenre('');
          }}
          placeholder={t('e.g. Funk, Soul')}
        />
      </fieldset>
      <label data-editor-step="notes" className="flex flex-col gap-2 p-4 rounded-[24px] bg-field border border-border focus-within:border-2 focus-within:border-foreground transition-[border-color]">
        <span className="flex items-center gap-2 bw-label-sm text-muted-foreground">
          <StickyNote className="w-4 h-4" />
          {t('Band notes')}
        </span>
        <textarea
          value={draft.bandNotes}
          onChange={(e) => set('bandNotes', e.target.value)}
          aria-label={t('Band notes')}
          placeholder={t('Arrangement ideas, key changes…')}
          rows={4}
          className="w-full bg-transparent outline-none bw-body-lg text-foreground placeholder:text-muted-foreground/60 min-h-[100px] resize-y"
        />
        <span className="bw-body-sm text-muted-foreground">{t('Everyone in the band reads these.')}</span>
      </label>
      <section data-editor-step="files" className="flex flex-col gap-4" aria-label={t('Files')}>
        <h3 className="bw-label-md">{t('Files')}</h3>
        {recordingSlot}
        <FileOrLinkSlot
          testId="slot-score"
          label={t('Score')}
          hint={t('PDF or photo · max 20 MB')}
          icon={<FileMusic className="w-6 h-6" />}
          value={draft.score}
          onChange={(v) => set('score', v)}
          onPickFile={() => pick('score')}
          linkLabel={t('Sheet music link')}
          storedLabel={draft.score.ref ? fileNameOf(draft.score.ref) : t('Chart uploaded')}
        />
        {youtubeField}
        {spotifyField}
      </section>
    </div>
  );

  const chords = (
    <div className="flex flex-col gap-5">
      <div className="max-w-[220px]">
        <KeyField label={t('Key')} value={draft.key} onChange={(v) => set('key', v)} />
      </div>
      {canTranspose && <TransposeForBand moved={moved} onMove={transpose} />}
      {draft.lyrics.trim() ? (
        <div className="flex flex-col gap-2">
          <p className="bw-body-sm text-muted-foreground">{t('Tap a word to add a chord or mark who sings it. Drag a chord to move it to another word.')}</p>
          {placer.body}
        </div>
      ) : (
        <p className="bw-body-md text-muted-foreground">{t('Add the words in Words, then place the chords here.')}</p>
      )}
      <PillField type="url" label={t('Chords link')} icon={<LinkIcon className="w-5 h-5" />} value={draft.chordsUrl} onChange={(e) => set('chordsUrl', e.target.value)} placeholder={t('Link to chords (Ultimate Guitar, etc.)')} />
    </div>
  );

  const rows = React.useMemo(() => structureRows(draft.lyrics, draft.chart), [draft.lyrics, draft.chart]);
  const structure = (
    <div className="flex flex-col gap-5">
      <IrealImportField
        chart={draft.chart}
        onChange={handleChart}
        onImport={handleImport}
        title={draft.title}
        artist={draft.artist}
        lyrics={draft.lyrics}
        onRemoveLyrics={() => set('lyrics', '')}
        timesFor={timesFor}
      />
      {undoImport}
      {draft.chart?.source === 'audio-analysis' && beforeAnalysis && (
        <div className="flex flex-col gap-2 p-4 rounded-[24px] bg-card" role="status" data-analysis-preview>
          <p className="bw-body-md">{t('New chords from your recording. Save to keep them.')}</p>
          <PillButton
            size="sm"
            variant="outline"
            fullWidth={false}
            className="self-start"
            icon={<RotateCcw className="w-4 h-4" />}
            onClick={() => {
              set('chart', beforeAnalysis.chart);
              setBeforeAnalysis(null);
            }}
          >
            {beforeAnalysis.chart ? t('Undo: put the previous chart back') : t('Undo')}
          </PillButton>
        </div>
      )}
      {chordAnalyzerOn() && (
        <>
          <PillButton size="md" variant="outline" fullWidth={false} className="self-start" icon={<Mic className="w-4 h-4" />} onClick={() => setAnalyzeOpen(true)} data-analyze-audio>
            {t('Analyze audio')}
          </PillButton>
          <AnalyzeAudioSheet
            open={analyzeOpen}
            onClose={() => setAnalyzeOpen(false)}
            title={draft.title}
            bpm={Number(draft.bpm) > 0 ? Number(draft.bpm) : null}
            timeSignature={draft.timeSignature || null}
            hasChart={!!draft.chart}
            onApply={(c) => {
              setBeforeAnalysis((b) => b ?? { chart: draft.chart });
              set('chart', c);
            }}
          />
        </>
      )}
      {rows.length ? (
        <ol aria-label={t('Structure')} className="flex flex-col gap-2">
          {rows.map((r, i) => (
            <li key={i} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 rounded-[16px] bg-card text-card-foreground px-4 py-3">
              <span className="bw-label-md">{r.name || t('Untitled section')}</span>
              {r.bars !== null && <span className="bw-body-sm text-muted-foreground">· {r.bars === 1 ? t('1 bar') : t('{n} bars', { n: r.bars })}</span>}
              {r.bars === null && r.lines > 0 && (
                <span className="bw-body-sm text-muted-foreground">· {r.lines === 1 ? t('1 line') : t('{n} lines', { n: r.lines })}</span>
              )}
              {r.chords.length > 0 && <span className="bw-body-sm font-mono normal-case">· {r.chords.join(' ')}</span>}
            </li>
          ))}
        </ol>
      ) : (
        <p className="bw-body-md text-muted-foreground">{t('No sections yet: add the words with [Verse], [Chorus]… or import a chart.')}</p>
      )}
    </div>
  );

  const usedParts = React.useMemo(() => songVoiceParts(normalizeLyrics(draft.lyrics)), [draft.lyrics]);
  const voices = (
    <VoiceAssignmentScope songId={loaded.id} songTitle={draft.title} lyrics={draft.lyrics} savedLyrics={loaded.lyrics}>
      <div className="flex flex-col gap-4">
        <p className="bw-body-sm text-muted-foreground">{t('Tap a word, then pick its voice: 2nd voice, backing, all, spoken. Who sings each part is set from the legend.')}</p>
        {usedParts.length > 0 && <VoiceLegend parts={usedParts} mine={null} highlight={false} onHighlight={() => {}} />}
        {draft.lyrics.trim() ? placer.body : <p className="bw-body-md text-muted-foreground">{t('Add the words in Words first.')}</p>}
      </div>
    </VoiceAssignmentScope>
  );

  const liveValues: LiveTempoValues = { timeSignature: draft.timeSignature, countInBars: draft.countInBars, pickupBeats: draft.pickupBeats, backingTrack: draft.backingTrack };
  // The steps on the recording read the draft's tempo and meter (saved with the rest).
  const liveSong = React.useMemo(
    () => ({ ...loaded, bpm: Number(draft.bpm) > 0 ? Number(draft.bpm) : null, time_signature: draft.timeSignature || null }) as Song,
    [loaded, draft.bpm, draft.timeSignature],
  );
  const timing = (
    <div className="flex flex-col gap-5">
      <div data-editor-step="tempo" className="flex flex-col gap-2">
        <div className="max-w-[220px]">
          <BpmField value={draft.bpm} onChange={(v) => set('bpm', v)} />
        </div>
        <TempoKeyTools tapless bpm={draft.bpm} onBpm={(v) => set('bpm', v.slice(0, 3))} audioFile={draft.audio.file} storedAudio={loaded.audio_url || undefined} canTranspose={false} moved={0} onTranspose={() => {}} />
      </div>
      <LiveTempoFields value={liveValues} onChange={(v) => setDraft((d) => ({ ...d, ...v }))} chartTime={draft.chart?.time} />
      <div className="max-w-[220px]">
        <DurationField label={t('Length')} seconds={draft.durationSeconds || undefined} onChange={(s) => set('durationSeconds', s ?? 0)} />
      </div>
      {liveV2 && <p className="bw-body-sm text-muted-foreground">{t('Tempo changes, song parts and lyrics timing are saved in their own window, right away.')}</p>}
      {liveV2 && (
        <SongLiveSection
          song={liveSong}
          isAdmin
          onOpenFiles={() => {
            setTab('words');
            window.setTimeout(() => (bodyRef.current?.querySelector('[data-editor-step="files"]') as HTMLElement | null)?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }), 50);
          }}
          pendingTimes={!!draft.lineTimes}
          onSaved={(s) => {
            // A step on the recording (tempo map, parts, lines) saves itself: the base follows it.
            setLoaded((l) => asEdited({ ...l, ...s, bpm: l.bpm, time_signature: l.time_signature } as Song));
            onSaved({ ...s, bpm: loaded.bpm, time_signature: loaded.time_signature } as Song);
          }}
          focus={liveFocus}
          onTellAdmin={() => {}}
          v2
          steps={['changes', 'parts', 'timing']}
          onBpm={(v) => set('bpm', v)}
        />
      )}
    </div>
  );

  const tabLabel: Record<EditorTab, string> = { words: t('Words'), chords: t('Chords'), structure: t('Structure'), voices: t('Voices'), timing: t('Timing') };
  const picking = placer.picking && (mode === 'easy' ? !wordsText : tab === 'chords' || tab === 'voices');
  // Opened on a later section (Open in the Live check), its tab shows whole. Only the strip moves, never the page.
  const tabsRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const strip = tabsRef.current;
    const on = strip?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!strip || !on) return;
    const s = strip.getBoundingClientRect();
    const r = on.getBoundingClientRect();
    if (r.right > s.right) strip.scrollLeft += r.right - s.right + 16;
    else if (r.left < s.left) strip.scrollLeft += r.left - s.left - 16;
  }, [mode, tab]);
  // The picker opens at the foot, over what was just tapped on a short screen: bring that word above it.
  const at = picking ? placer.picked : null;
  const atLine = at?.line;
  const atWord = at?.word;
  const shownAt = React.useRef('');
  React.useEffect(() => {
    // The same word again: a chord was put on it, maybe while the first glide was still going.
    const place = atLine === undefined ? '' : `${atLine}:${atWord}`;
    const again = !!place && shownAt.current === place;
    shownAt.current = place;
    if (atLine === undefined || atWord === undefined) return;
    const frame = requestAnimationFrame(() => {
      const foot = footRef.current;
      const word = foot?.closest('[data-testid="song-editor"]')?.querySelector<HTMLElement>(`[data-line="${atLine}"][data-word="${atWord}"]`);
      if (foot && word) showAboveFoot(word, foot, again);
    });
    return () => cancelAnimationFrame(frame);
    // Again after each chord put: a tap right after the pick cuts the scroll short.
  }, [atLine, atWord, draft.lyrics]);

  return (
    <div className="bw-song-editor contents" data-testid="song-editor">
      <div className="bw-song-head shrink-0">
        <ScreenHeader pane={pane} onBack={back} backLabel={t('Back to the song')} overline={t('Editor')} title={draft.title || loaded.title} titleSize="h1" />
        <div className="bw-song-head-tabs px-4 pt-3 flex flex-col gap-3 w-full">
          <div role="group" aria-label={t('Editor mode')} className="self-start flex items-center gap-1 rounded-full bg-card p-1">
            {(['easy', 'expert'] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
                className={cn('min-h-9 px-4 rounded-full bw-label-sm', mode === m ? 'bg-surface-inverse text-surface-inverse-foreground' : 'text-muted-foreground')}
              >
                {m === 'easy' ? t('Easy') : t('Expert')}
              </button>
            ))}
          </div>
          {mode === 'expert' && (
            <div ref={tabsRef} role="tablist" aria-label={t('Editor sections')} className="flex gap-1 overflow-x-auto scrollbar-hide -mx-4 px-4 border-b border-border">
              {TABS.map((x) => (
                <button
                  key={x}
                  type="button"
                  role="tab"
                  aria-selected={tab === x}
                  onClick={() => {
                    placer.unpick();
                    setTab(x);
                  }}
                  className={cn(
                    'shrink-0 min-h-11 px-3 flex items-center gap-1.5 border-b-2 font-mono uppercase text-[12px] tracking-[0.06em] whitespace-nowrap',
                    tab === x ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground',
                  )}
                >
                  {tab === x && <Check className="w-3.5 h-3.5" aria-hidden />}
                  {tabLabel[x]}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div ref={bodyRef} className="flex-1 px-4 pt-4 pb-6 w-full" role={mode === 'expert' ? 'tabpanel' : undefined} aria-label={mode === 'expert' ? tabLabel[tab] : t('Easy')}>
        {keptBack && (
          <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 mb-4 rounded-[20px] bg-card text-card-foreground" data-kept-edit>
            <span className="bw-body-md flex-1 min-w-[16ch]">
              {t('Your unsaved changes are back.')}
              {keptBack.fileLost && ` ${t('Choose the file again: it wasn’t uploaded yet.')}`}
            </span>
            <PillButton size="sm" variant="outline" fullWidth={false} onClick={discard}>
              {t('Discard')}
            </PillButton>
          </div>
        )}
        {/* Locked while saving: nothing typed meanwhile is dropped when the editor closes. */}
        <fieldset disabled={persist.saving} className="contents">
          {mode === 'easy' ? easy : tab === 'words' ? words : tab === 'chords' ? chords : tab === 'structure' ? structure : tab === 'voices' ? voices : timing}
        </fieldset>
        {fileError && <p role="alert" className="bw-body-sm text-destructive mt-3">{fileError}</p>}
        <input ref={fileInput} type="file" accept={songFileAccept()} onChange={(e) => void handleFile(e)} className="hidden" aria-hidden tabIndex={-1} data-files-input />
      </div>

      {/* One Save, always here (also while a word is picked: case 37); its error right above it (case 42). */}
      <div ref={footRef} className="bw-sticky-cta sticky bottom-0 px-4 pt-3 bg-background flex flex-col gap-3 border-t border-border" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
        {picking && placer.picker}
        <SaveStatus save={persist} />
        <div className="flex items-center gap-3">
          {(mode === 'easy' ? !wordsText : tab === 'chords' || tab === 'voices') && (
            <IconButton label={t('Undo')} icon={<RotateCcw />} variant="outline" onClick={placer.undo} disabled={!placer.canUndo} />
          )}
          <PillButton className="flex-1" icon={<Check className="w-[18px] h-[18px]" />} onClick={() => void persist.run()} loading={persist.saving} disabled={!dirty && persist.state.status !== 'error'}>
            {t('Save')}
          </PillButton>
        </div>
      </div>
      {placer.ghost}
      {guard.sheet}

      <BwSheet
        open={!!conflict}
        onClose={() => setConflict(null)}
        title={by ? (onlyNotes ? t('{name} changed these notes', { name: by }) : t('{name} changed this song', { name: by })) : onlyNotes ? t('Someone changed these notes') : t('Someone changed this song')}
        zIndex={175}
      >
        {conflict && (
          <div className="flex flex-col gap-4">
            <p className="bw-body-md">{t('They saved while you were editing. Nothing is lost: choose what to keep.')}</p>
            {conflict.conflicts.map((c) => (
              <div key={c.field} className="flex flex-col gap-2">
                <span className="bw-label-sm opacity-70">{labelOf(c.field, t)}</span>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-[16px] bg-white/10 px-3 py-2 flex flex-col gap-1 min-w-0">
                    <span className="bw-label-xs opacity-70">{t('Yours')}</span>
                    <span className="bw-body-md whitespace-pre-wrap [overflow-wrap:anywhere] line-clamp-6">{shown(c.field, c.mine)}</span>
                  </div>
                  <div className="rounded-[16px] bg-white/10 px-3 py-2 flex flex-col gap-1 min-w-0">
                    <span className="bw-label-xs opacity-70">{by ? t('{name}’s', { name: by }) : t('Theirs')}</span>
                    <span className="bw-body-md whitespace-pre-wrap [overflow-wrap:anywhere] line-clamp-6">{shown(c.field, c.theirs)}</span>
                  </div>
                </div>
              </div>
            ))}
            {/* Mine and theirs side by side where there is room: all three fit the Duo's lower half. */}
            <div className="@container"><div className="grid grid-cols-1 @min-[460px]:grid-cols-2 gap-2">
              {conflict.conflicts.some((c) => c.field === 'bandNotes') && (
                <PillButton className="col-span-full" onClick={() => resolve('both')}>
                  {t('Keep both')}
                </PillButton>
              )}
              <PillButton
                {...(conflict.conflicts.some((c) => c.field === 'bandNotes') ? { variant: 'outline' as const, className: 'border-current text-current' } : {})}
                onClick={() => resolve('mine')}
              >
                {t('Use mine', { context: 'version' })}
              </PillButton>
              {/* A long name is cut with …, never past the button. */}
              <PillButton variant="outline" className="border-current text-current min-w-0 [&>span]:min-w-0" onClick={() => resolve('theirs')}>
                <span className="truncate leading-normal">{by ? t('Use {name}’s', { name: by }) : t('Use theirs')}</span>
              </PillButton>
            </div></div>
          </div>
        )}
      </BwSheet>
    </div>
  );
};

/** A stored file's name: its last path part, without the upload's id. */
export const fileNameOf = (ref: string): string => {
  const last = safeDecode(ref.split('?')[0].split('/').pop() || '');
  return last.replace(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-/i, '') || last;
};

/** Transpose for the band: the key, the chord chart and the lyrics' chords move together. */
const TransposeForBand: React.FC<{ moved: number; onMove: (by: number) => void }> = ({ moved, onMove }) => {
  const t = useT();
  const small = 'h-9 min-w-9 px-2 rounded-full border border-border bw-label-xs flex items-center justify-center';
  return (
    <div className="flex flex-wrap items-center gap-2" data-transpose-band>
      <span className="bw-label-sm text-muted-foreground">{t('Transpose for the band')}</span>
      <span className="flex items-center gap-1">
        <button type="button" className={small} onClick={() => onMove(-1)} aria-label={t('Transpose down a semitone')}>
          <Minus className="w-4 h-4" />
        </button>
        <span className="bw-label-sm min-w-8 text-center" aria-live="polite">
          {semitoneLabel(moved)}
        </span>
        <button type="button" className={small} onClick={() => onMove(1)} aria-label={t('Transpose up a semitone')}>
          <Plus className="w-4 h-4" />
        </button>
      </span>
      <span className="basis-full bw-body-sm text-muted-foreground">{t('Moves the key, the chord chart and the chords in the lyrics, for everyone.')}</span>
    </div>
  );
};

/** A recording or a score: an uploaded file, a link, or empty; tappable to add or replace. */
const FileOrLinkSlot: React.FC<{
  label: string;
  hint: string;
  icon: React.ReactNode;
  value: FileSlot;
  onChange: (v: FileSlot) => void;
  onPickFile: () => void;
  linkLabel: string;
  storedLabel: string;
  testId: string;
  /** Shown with no file and no link, in place of the file box and "Or paste a link". */
  whenEmpty?: (openLink: () => void) => React.ReactNode;
}> = ({ label, hint, icon, value, onChange, onPickFile, linkLabel, storedLabel, testId, whenEmpty }) => {
  const t = useT();
  const [linkOpen, setLinkOpen] = React.useState(!!value.link);
  const linkRef = React.useRef<HTMLInputElement>(null);
  const openLink = () => {
    setLinkOpen(true);
    window.setTimeout(() => linkRef.current?.focus(), 50);
  };
  React.useEffect(() => setLinkOpen((o) => o || !!value.link), [value.link]);
  const hasFile = !!value.file || !!value.ref;
  // Never one silently replacing the other: said before the save.
  const empty = !!whenEmpty && !hasFile && !linkOpen;
  const replacing = (value.file && (value.link.trim() || value.ref)) || (value.link.trim() && value.ref);
  return (
    <div className="flex flex-col gap-2" data-testid={testId}>
      <span className="bw-label-sm text-muted-foreground">{label}</span>
      {hasFile ? (
        <div className="flex items-center gap-3 pl-4 pr-1 py-2 rounded-[16px] bg-card">
          <span className="shrink-0 flex">{icon}</span>
          <button type="button" onClick={onPickFile} className="flex-1 min-w-0 flex flex-col gap-0.5 text-left" aria-label={t('Replace {label}', { label: label.toLowerCase() })}>
            <span className="bw-body-lg truncate">{value.file ? value.file.name : storedLabel}</span>
            <span className="bw-body-sm text-muted-foreground">
              {value.file ? t('{size} MB · uploads when you save', { size: (value.file.size / 1024 / 1024).toFixed(1) }) : t('Stored for your band · tap to replace')}
            </span>
          </button>
          <IconButton label={t('Remove {label}', { label: label.toLowerCase() })} icon={<X />} variant="ghost" size="sm" onClick={() => onChange({ ...value, file: null, ref: null })} />
        </div>
      ) : empty ? (
        whenEmpty(openLink)
      ) : (
        <button
          type="button"
          onClick={onPickFile}
          className="flex items-center gap-3 px-4 py-4 rounded-[16px] border-[1.5px] border-dashed border-foreground/25 text-left active:scale-[0.99] transition-transform"
        >
          <span className="shrink-0 flex text-muted-foreground">{icon}</span>
          <span className="flex flex-col min-w-0">
            <span className="bw-label-md flex items-center gap-1">
              <Upload className="w-4 h-4" aria-hidden />
              {t('Choose a file')}
            </span>
            <span className="bw-body-sm text-muted-foreground">{hint}</span>
          </span>
        </button>
      )}
      {linkOpen ? (
        <PillField
          ref={linkRef}
          type="url"
          label={linkLabel}
          icon={<LinkIcon className="w-5 h-5" />}
          value={value.link}
          onChange={(e) => onChange({ ...value, link: e.target.value })}
          placeholder="https://"
          autoComplete="off"
          trailing={
            value.link ? (
              <button type="button" onClick={() => onChange({ ...value, link: '' })} aria-label={t('Remove the link')} className="-m-2 p-2 text-muted-foreground">
                <X className="w-4 h-4" />
              </button>
            ) : undefined
          }
        />
      ) : empty ? null : (
        <button type="button" onClick={openLink} className="self-start min-h-9 bw-button-sm text-accent">
          {t('Or paste a link')}
        </button>
      )}
      {replacing && <p className="bw-body-sm text-muted-foreground" role="status">{value.file ? t('The new file replaces what is there now when you save.') : t('The link replaces the uploaded file when you save.')}</p>}
    </div>
  );
};
