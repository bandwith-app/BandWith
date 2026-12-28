import React from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { chartSummary } from '@/app/components/ui/ChordChart';
import { useMemberNames } from '@/app/components/ui/VoiceParts';
import type { TimesFor } from '@/app/components/rehearsal/LineTimesNotes';
import { trackArrangementFor } from '@/lib/arrangement';
import { dismissAppToast, showAppToast } from '@/lib/appToast';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useFormDraft } from '@/lib/formDraft';
import { useOnlyMine } from '@/lib/songBand';
import { intlLocale, useT } from '@/lib/i18n';
import { keyLabel, type SongChart } from '@/lib/ireal';
import { validLineTiming } from '@/lib/lineTiming';
import { retapLineNumbers } from '@/lib/lineTimingCarry';
import { keptOnPhoneText, saveSongEditOrQueue } from '@/lib/offline/repertoireQueue';
import { saveDigital } from '@/lib/score/draft';
import { heldScore } from '@/lib/score/store';
import { scoreProblemText } from '@/lib/score/problem';
import { safeDecode } from '@/lib/safeDecode';
import { pagesOf, withoutFiles } from '@/lib/pages/draft';
import { NotSavedError, useSaveAction } from '@/lib/saveAction';
import { linkFields } from '@/lib/services/quickAddSong';
import { classifySongFile, isMovedCopy, prepareSongFile, removeSongFiles, safeHttpsUrl, songFileAccept, uploadSongFile } from '@/lib/services/songFiles';
import { savePages, sendPageFiles, takeBack, type Sent } from '@/lib/services/songPages';
import { getBandGenres, type Song } from '@/lib/services/songs';
import {
  asEdited,
  changedFields,
  DRAFT_FIELDS,
  draftChanges,
  draftFieldLabel as labelOf,
  transposeDraft,
  resolvedShift,
  draftOf,
  hasPickedFile,
  keepBothNotes,
  slotValue,
  timesWithFiles,
  wordsOf,
  type DraftField,
  type FileSlot,
  type SongDraft,
} from '@/lib/songDraft';
import { clockText, type DraftClock } from '@/lib/songClock';
import { saveSongDraft, type DraftSaveConflict } from '@/lib/songDraftSave';
import { keepTapsWith, recordingKey } from '@/lib/syncLinesDraft';
import { timingSavedText } from '@/lib/songEdit';
import { keptEditOf, readKeptEdit, songEditorDraftKey } from '@/lib/songEditorDraft';
import { cleanBpm } from '@/lib/songFields';
import { normalizeLyrics } from '@/lib/songFormat';
import { genresOf } from '@/lib/songGenres';
import type { BandMarks } from '@/lib/songPage/bandMarks';
import { withoutEmptyNames } from '@/lib/songPage/shownWords';
import { marksText } from '@/lib/songPage/signWords';
import type { ImportedSong } from '@/lib/songImport';
import { lyricsTooLong, MAX_LYRICS_LENGTH, savedLyricsLength } from '@/lib/songPayload';
import { secondsOf } from '@/lib/audioLength';
import { foldSemitones, parseKey } from '@/lib/transpose';
import { UserError } from '@/lib/userError';

/** "Your changes are kept on this device": it goes when the editor is open again. */
let leftToast: string | undefined;

/** False: not written. 'queued' / 'timedOut': kept on the phone, sent when the signal is back. */
export type SetStatusResult = boolean | 'queued' | 'timedOut' | void;

/** A stored file's name: its last path part, without the upload's id. */
export const fileNameOf = (ref: string): string => {
  const last = safeDecode(ref.split('?')[0].split('/').pop() || '');
  return last.replace(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-/i, '') || last;
};

/** What is wrong with a link typed here, in words. Only links changed here are checked: an old one stored on the song never blocks another change. */
export function linkProblem(draft: SongDraft, changed: DraftField[], t: ReturnType<typeof useT>): string | null {
  const bad = (k: DraftField, v: string) => changed.includes(k) && !!v.trim() && !safeHttpsUrl(v);
  const badLink = (['audio', 'track', 'score', 'youtubeUrl', 'chordsUrl'] as const).find((k) => bad(k, k === 'audio' || k === 'track' || k === 'score' ? draft[k].link : draft[k]));
  if (badLink) return t('{field}: the link must start with https://', { field: labelOf(badLink, t) });
  if (changed.includes('spotify') && draft.spotify.trim() && !linkFields(draft.spotify).spotify_id) return t('Paste a Spotify track link, like https://open.spotify.com/track/…');
  return null;
}

/** One change to the draft: the fields it touched, before and after. */
export interface DraftStep {
  from: Partial<SongDraft>;
  to: Partial<SongDraft>;
}
/** Back to before a step: a field changed again since then stays as it is now. */
export const withoutStep = (d: SongDraft, { from, to }: DraftStep): SongDraft => ({
  ...d,
  ...Object.fromEntries(Object.entries(from).filter(([k]) => JSON.stringify(d[k as DraftField]) === JSON.stringify(to[k as DraftField]))),
});

/**
 * What changes a song's draft besides typing: the files picked, the band's
 * transpose, an import and its Undo, the genres to choose from. The same for a
 * song being edited and for a new one (editor/useSongAdd).
 */
export function useDraftTools(draft: SongDraft, setDraft: React.Dispatch<React.SetStateAction<SongDraft>>, bandId: string) {
  /** What an import changed, to put back (gone once the words change again). */
  const [beforeImport, setBeforeImport] = React.useState<{ from: Partial<SongDraft>; to: Partial<SongDraft>; lyrics: string; times?: 'too' | 'only' } | null>(null);
  const [bandGenres, setBandGenres] = React.useState<string[]>([]);
  const [genresFailed, setGenresFailed] = React.useState(false);
  const [genresTry, setGenresTry] = React.useState(0);
  const [moved, setMoved] = React.useState(0);
  const [fileError, setFileError] = React.useState<string | null>(null);
  const set = React.useCallback(<K extends keyof SongDraft>(k: K, v: SongDraft[K]) => setDraft((d) => ({ ...d, [k]: v })), [setDraft]);
  React.useEffect(() => {
    let live = true;
    setGenresFailed(false);
    void getBandGenres(bandId)
      .then((rows) => live && setBandGenres(genresOf(rows)))
      .catch(() => live && setGenresFailed(true));
    return () => {
      live = false;
    };
  }, [bandId, genresTry]);

  // ── Files ──
  const fileInput = React.useRef<HTMLInputElement>(null);
  const pickFor = React.useRef<'audio' | 'track' | 'score'>('audio');
  const pick = (which: 'audio' | 'track' | 'score') => {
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
    const kind = classifySongFile(p.file) ?? (pickFor.current === 'score' ? 'chart' : 'audio');
    const slot = pickFor.current === 'track' ? 'track' : 'audio';
    if (kind === 'audio') setDraft((d) => ({ ...d, [slot]: { ...d[slot], file: p.file } }));
    else setDraft((d) => ({ ...d, score: { ...d.score, file: p.file }, pages: null }));
  };

  // A song with a recording and no length counts as nothing in a setlist's minutes: it takes the recording's.
  const lengthRead = React.useRef<number | null>(null);
  const { file: recording, ref: stored, link } = draft.audio;
  const noRecording = !recording && !stored && !link.trim();
  React.useEffect(() => {
    // One written by hand stays.
    const put = (n: number) => {
      const was = lengthRead.current;
      lengthRead.current = n || null;
      setDraft((d) => (d.durationSeconds !== n && (!d.durationSeconds || d.durationSeconds === was) ? { ...d, durationSeconds: n } : d));
    };
    // Another recording, or none: the length of the one before isn't its own, also when this one's can't be read.
    if (lengthRead.current && (recording || noRecording)) put(0);
    if (!recording || typeof recording.arrayBuffer !== 'function') return;
    let live = true;
    void recording
      .arrayBuffer()
      .then(secondsOf)
      .then((n) => live && n && put(Math.round(n)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [recording, noRecording, setDraft]);

  const fileInputEl = <input ref={fileInput} type="file" accept={songFileAccept()} onChange={(e) => void handleFile(e)} className="hidden" aria-hidden tabIndex={-1} data-files-input />;

  // ── Chords: transpose for the band ──
  const transpose = (by: number) => {
    setDraft((d) => transposeDraft(d, by));
    setMoved((n) => foldSemitones(n + by));
  };
  const canTranspose = !!parseKey(draft.key) || !!draft.chart || /\[[A-G][^\]\s]{0,15}\]/.test(draft.lyrics);

  /** What an import would change, with what was there before it. */
  const importPatch = (imp: ImportedSong): DraftStep => {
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
      ...(imp.times ? { lines: null } : {}),
    };
    const from = Object.fromEntries((Object.keys(to) as DraftField[]).map((k) => [k, d[k]])) as Partial<SongDraft>;
    return { from, to };
  };
  const handleImport = (imp: ImportedSong) => {
    const { from, to } = importPatch(imp);
    setBeforeImport(imp.lyrics || imp.times ? { from, to, lyrics: imp.lyrics ?? draft.lyrics, ...(imp.times ? { times: imp.lyrics ? 'too' : 'only' } : {}) } : null);
    setDraft((now) => ({ ...now, ...to }));
  };
  /** The words as the import left them: it can still be undone. */
  const importUndo =
    beforeImport && draft.lyrics === beforeImport.lyrics
      ? {
          times: beforeImport.times,
          undo: () => {
            setDraft((d) => withoutStep(d, beforeImport));
            setBeforeImport(null);
          },
        }
      : null;
  const handleChart = (c: SongChart | null) =>
    setDraft((d) => ({ ...d, chart: c, key: c?.key && !d.key.trim() ? keyLabel(c.key) || '' : d.key }));

  return {
    set,
    bandGenres,
    genresFailed,
    retryGenres: () => setGenresTry((n) => n + 1),
    pick,
    fileInputEl,
    fileError,
    moved,
    setMoved,
    transpose,
    canTranspose,
    importPatch,
    handleImport,
    handleChart,
    importUndo,
    setBeforeImport,
  };
}

/**
 * The song editor without its screen: the song as loaded, the one draft, the
 * device's copy of unsaved work, the one Save, a bandmate's save meanwhile,
 * the files picked, an import, the band's transpose. Two screens sit on it:
 * SongEditor (Easy / Expert) and, with the flag `song_page_v2`,
 * editor/SongEditorPage. What is stored is decided here only.
 */
export function useSongEdit({
  song,
  onDone,
  onSaved,
  onSetStatus,
  savedText,
  keeps = false,
}: {
  song: Song;
  /** Back on the song (after X, Discard or Save). */
  onDone: () => void;
  onSaved: (song: Song) => void;
  /** The repertoire writes the status (its storage check and files); false when it wasn't written. */
  onSetStatus: (song: Song, status: Song['status'], how?: { quiet?: boolean }) => Promise<SetStatusResult> | SetStatusResult;
  /** Said once saved (default: "Saved", or "Chords saved"). */
  savedText?: string;
  /** Closed with changes: they stay on the device and it says so, with no question (the new editor). */
  keeps?: boolean;
}) {
  const t = useT();
  const names = useMemberNames();
  const mine = useOnlyMine();
  /** The song as stored, the draft's base (moved on after a save or a bandmate's). */
  const userId = useOptionalAuth()?.user?.id;
  const keptKey = songEditorDraftKey(userId, song.id);
  const [atOpen] = React.useState(() => readKeptEdit(keptKey, asEdited(song)));
  const [loaded, setLoaded] = React.useState<Song>(() => atOpen?.loaded ?? asEdited(song));
  const [draft, setDraft] = React.useState<SongDraft>(() => atOpen?.draft ?? draftOf(asEdited(song)));
  /** Work found on the device from last time: said, until it is saved or thrown away. */
  const [keptBack, setKeptBack] = React.useState<{ fileLost: boolean } | null>(() => (atOpen ? { fileLost: atOpen.fileLost } : null));
  const [conflict, setConflict] = React.useState<DraftSaveConflict | null>(null);
  const [saveAgain, setSaveAgain] = React.useState(0);
  const conflictRef = React.useRef<DraftSaveConflict | null>(null);
  conflictRef.current = conflict;
  // Chord analyzer prototype (local dev flag): a chart found in the recording, into the draft.
  const [beforeAnalysis, setBeforeAnalysis] = React.useState<{ chart: SongChart | null } | null>(null);
  const tools = useDraftTools(draft, setDraft, song.band_id);
  const { setBeforeImport, setMoved } = tools;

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
  const changed = changedFields(loaded, draft);
  const dirty = changed.length > 0;
  React.useEffect(() => {
    if (keeps) dismissAppToast(leftToast);
  }, [keeps]);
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

  // ── Save ──
  /** Words nobody touched are handed on as the band keeps them, not in the editor's form: beside the band's they are the same. */
  const asKept = (s: Song): Song => (s.lyrics !== song.lyrics && s.lyrics === asEdited(song).lyrics ? { ...s, lyrics: song.lyrics } : s);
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
      const badLink = linkProblem(draft, changed, t);
      if (badLink) throw new UserError(badLink);
      const words = changed.filter((k) => k !== 'scoreShift');
      const chordsOnly = words.length === 1 && words[0] === 'lyrics' && wordsOf(loaded.lyrics || '') === wordsOf(draft.lyrics);

      // Everything else waits on the phone with no signal; a file has to go up now.
      if (hasPickedFile(draft) && navigator.onLine === false) {
        throw new UserError(t('You’re offline. A new file needs a connection: nothing is lost, save again when you’re back online.'));
      }
      // The score's pages are written beside the song, on the server (336): they don't wait on the phone.
      const pages = changed.includes('pages') ? pagesOf(draft) : null;
      if (pages && navigator.onLine === false) {
        throw new UserError(t('You’re offline. The pages need a connection: nothing is lost, save again when you’re back online.'));
      }
      const digital = changed.includes('digital') ? (draft.digital ?? null) : null;
      if (digital && navigator.onLine === false) {
        throw new UserError(t('You’re offline. The digital score needs a connection: nothing is lost, save again when you’re back online.'));
      }
      let pageFiles: Sent = new Map();
      // Picked files go up first; the song then points at them (removed again if the save fails).
      const uploaded: string[] = [];
      const up = async (slot: FileSlot, track?: boolean): Promise<FileSlot> => {
        if (!slot.file) return slot;
        const r = await uploadSongFile(loaded.band_id, slot.file, { track });
        if (r.error) throw r.error;
        uploaded.push(r.ref);
        return { ref: r.ref, file: null, link: '' };
      };
      let result: Awaited<ReturnType<typeof saveSongDraft>>;
      try {
        const toWrite: SongDraft = timesWithFiles(draft, { ...draft, audio: await up(draft.audio), track: await up(draft.track, true), score: await up(draft.score), pages: null, lyrics: changed.includes('lyrics') ? normalizeLyrics(keeps ? withoutEmptyNames(draft.lyrics) : draft.lyrics) : draft.lyrics });
        if (pages) pageFiles = await sendPageFiles(loaded.band_id, loaded.id, pages);
        const chordsLabel = t('Chords');
        const send = () => saveSongDraft(loaded, toWrite, chordsLabel, asEdited);
        const sent = pages || digital ? { sent: await send() } : await saveSongEditOrQueue({ loaded, draft: toWrite, owner: userId, chordsLabel, send });
        // Lines tapped on a file just picked and left for later stay with it, now that it has its place.
        const tapsStay = () => (['audio', 'track'] as const).forEach((k) => draft[k].file && keepTapsWith(loaded.id, recordingKey(draft[k].file), recordingKey(toWrite[k].ref)));
        if ('queued' in sent) {
          tapsStay();
          return { saved: { ...loaded, ...(draftChanges(loaded, toWrite, chordsLabel) as Partial<Song>) } as Song, chordsOnly, waits: sent.timedOut ? 'timedOut' : 'queued' };
        }
        result = sent.sent;
        if (result.conflict) {
          if (uploaded.length) await removeSongFiles(uploaded);
          await takeBack(pageFiles);
          // Those uploads are gone again: the draft kept for the choice holds the picked files, uploaded on the next save.
          const back = (slot: FileSlot, picked: FileSlot) => (slot.ref && uploaded.includes(slot.ref) ? picked : slot);
          const kept = result.conflict.draft;
          const sameFile = <T extends { on: string | null }>(now: T | null | undefined, was: T | null | undefined): T | null => (now && was ? { ...now, on: was.on } : (now ?? null));
          const open = { ...result.conflict, draft: { ...kept, audio: back(kept.audio, draft.audio), track: back(kept.track, draft.track), score: back(kept.score, draft.score), pages: draft.pages, clock: sameFile(kept.clock, draft.clock), lines: sameFile(kept.lines, draft.lines), parts: sameFile(kept.parts, draft.parts) } };
          conflictRef.current = open;
          setConflict(open);
          return null;
        }
        tapsStay();
      } catch (e) {
        if (uploaded.length) await removeSongFiles(uploaded);
        await takeBack(pageFiles);
        throw e;
      }
      let saved = result.saved!;
      if (result.clockLost) showAppToast(t('The song is saved, the tempo of its recording isn’t. Open it and set it again.'), 'error');
      /** The song is saved, a part of it isn't: that part stays in the draft for Try again, with what was typed meanwhile. */
      let digitalSent = !digital;
      const allBut = (left: (d: SongDraft) => Partial<SongDraft>) => {
        // Which lines to tap again is said by the save that ends well.
        if (result.timing) retapOwed.current = result.timing.retap;
        setLoaded(saved);
        // Everything else as saved: a bandmate's change that came in with it is not mine to undo.
        setDraft((d) => {
          const now = draftOf(saved);
          const typed = Object.fromEntries(DRAFT_FIELDS.filter((k) => d[k] !== draft[k]).map((k) => [k, d[k]]));
          return { ...now, ...typed, ...(digitalSent ? {} : { digital: d.digital }), ...left(d) };
        });
        onSaved(asKept(saved));
      };
      if (pages) {
        // A bandmate put another score there meanwhile: these are not its pages.
        if (!saved.chart_url || (pages.chart !== null && pages.chart !== saved.chart_url && !isMovedCopy(pages.chart, saved.chart_url, saved.id))) {
          await takeBack(pageFiles);
          allBut((d) => ({ status: d.status, pages: null }));
          throw new UserError(t('Someone changed the score of this song meanwhile: its pages are the new ones. The rest is saved.'));
        }
        const chart = saved.chart_url;
        const wrote = await savePages(userId, { id: saved.id, band_id: saved.band_id, chart_url: chart }, pages, pageFiles).catch((e: unknown) => {
          allBut((d) => ({ status: d.status, pages: { ...pages, chart } }));
          throw e;
        });
        if (wrote.conflict) {
          const { pages: left, were } = withoutFiles(pages, wrote.gone);
          if (left.pages && !left.pages.length) {
            allBut((d) => ({ status: d.status, pages: null }));
            throw new UserError(t('Someone changed the pages of this song meanwhile and deleted yours: its pages are the new ones. The rest is saved.'));
          }
          allBut((d) => ({ status: d.status, pages: { ...left, chart, seen: wrote.theirs?.updatedAt ?? null } }));
          if (were.length === 1) throw new UserError(t('Someone changed the pages of this song meanwhile and deleted your page {page}. Save again to keep the rest of yours, or discard to keep theirs.', { page: were[0] }));
          if (were.length) throw new UserError(t('Someone changed the pages of this song meanwhile and deleted your pages {pages}. Save again to keep the rest of yours, or discard to keep theirs.', { pages: were.join(', ') }));
          throw new UserError(t('Someone changed the pages of this song meanwhile. Save again to keep yours, or discard to keep theirs.'));
        }
      }
      if (digital) {
        const problem = await saveDigital(userId, saved, digital);
        if (problem === 'changed') {
          // A file of mine can still take its place, asked again; players or a removal were of the other one.
          const on = heldScore(userId, saved.id)?.path ?? null;
          allBut((d) => ({ status: d.status, digital: digital.file ? { ...digital, on } : null }));
          throw new UserError(digital.file ? t('The digital score of this song changed meanwhile. Save again to put yours in its place, or discard to keep it.') : t('The digital score of this song changed meanwhile: look at who plays what again. The rest is saved.'));
        }
        if (problem === 'shift') {
          // The new file stands at 0 (346): the number is left in the draft, and the next Save writes it.
          digitalSent = true;
          saved = { ...saved, score_shift: 0 };
          allBut((d) => ({ status: d.status, scoreShift: digital.shift }));
          throw new UserError(t('The digital score is saved, its transposition isn’t. Save again to finish.'));
        }
        if (problem) {
          allBut((d) => ({ status: d.status }));
          throw new UserError(`${t('The digital score isn’t saved, the rest is.')} ${scoreProblemText(problem, t)}`);
        }
        digitalSent = true;
        // A new file starts at 0 (346), but for what was transposed after it was picked (saveDigital).
        if ((digital.file || digital.gone) && saved.score_shift !== undefined) saved = { ...saved, score_shift: (digital.file && digital.shift) || 0 };
      }
      let waits: 'queued' | 'timedOut' | undefined;
      // The status only when I changed it (a bandmate's status, taken in the merge, is never put back).
      if (draft.status !== loaded.status && draft.status !== saved.status) {
        const ok = await onSetStatus(saved, draft.status, { quiet: true });
        if (ok === false) {
          // The rest is saved; the status stays in the draft, for Try again.
          allBut((d) => ({ status: d.status }));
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
        onSaved(asKept(r.saved));
        retapOwed.current = undefined;
        if (r.waits) showAppToast(keptOnPhoneText(t, r.waits === 'timedOut'), 'info');
        else showAppToast(r.chordsOnly && !retapLineNumbers(r.saved.lyrics, r.retap).length ? (savedText ?? t('Chords saved')) : r.retap ? timingSavedText(r.saved.lyrics, r.retap) : (savedText ?? t('Saved')), 'success');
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

  /** The editor's own way out. A picked file, or a device that can't keep the draft, still asks: that would be lost. */
  const leave = (close: () => void) => {
    if (persist.saving) return;
    if (!keeps || !dirty || hasPickedFile(draft) || !keptKey || !kept.store()) return guard.leave(close);
    leftToast = showAppToast(
      mine ? t('Draft kept. Not saved yet.') : t('Draft kept. Not saved for the band yet.'),
      'info',
    );
    close();
  };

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
    next.scoreShift = resolvedShift(how, next, theirs, conflict.conflicts.map((c) => c.field));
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
    if (k === 'audio' || k === 'track' || k === 'score') {
      const s = v as FileSlot;
      return s.file?.name ?? (s.link.trim() || (s.ref ? fileNameOf(s.ref) : '')) ?? '';
    }
    if (k === 'chart') {
      const c = v as SongChart | null;
      return c ? [t('Chord chart'), chartSummary(c), t('{n} sections', { n: c.sections.length })].filter(Boolean).join(' · ') : t('None', { context: 'chart' });
    }
    if (k === 'marks') return marksText(v as BandMarks | null, t) || t('None');
    if (k === 'status') return v === 'ready' ? t('Ready') : v === 'learning' ? t('Learning') : t('Suggested');
    if (k === 'genres') return (v as string[]).join(', ');
    if (k === 'backingTrack') return v ? t('Yes') : t('No');
    if (k === 'pages' || k === 'digital') return '';
    if (k === 'clock') return v ? clockText(v as DraftClock, t) : t('Set in the app');
    if (k === 'lines') return v ? t('Set here') : t('Set in the app');
    if (k === 'parts') return v ? t('Set here') : t('Set in the app');
    if (k === 'lineTimes') return v ? t('Times from a .lrc file') : t('Lines timed in the app');
    return String(v ?? '');
  };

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
  const conflictSheet = (
    <BwSheet
      open={!!conflict}
      onClose={() => setConflict(null)}
      title={mine ? t('You changed this song on another device') : by ? (onlyNotes ? t('{name} changed these notes', { name: by }) : t('{name} changed this song', { name: by })) : onlyNotes ? t('Someone changed these notes') : t('Someone changed this song')}
      tone="light"
      zIndex={175}
    >
      {conflict && (
        <div className="flex flex-col gap-4">
          <p className="bw-body-md">{mine ? t('It was saved there while you were editing here. Nothing is lost: choose what to keep.') : t('They saved while you were editing. Nothing is lost: choose what to keep.')}</p>
          {conflict.conflicts.map((c) => (
            <div key={c.field} className="flex flex-col gap-2">
              <span className="bw-label-sm opacity-70">{mine && c.field === 'bandNotes' ? t('Song note') : labelOf(c.field, t)}</span>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-[16px] bg-card px-3 py-2 flex flex-col gap-1 min-w-0">
                  <span className="bw-label-xs opacity-70">{mine ? t('This device') : t('Yours')}</span>
                  <span className="bw-body-md whitespace-pre-wrap [overflow-wrap:anywhere] line-clamp-6">{shown(c.field, c.mine)}</span>
                </div>
                <div className="rounded-[16px] bg-card px-3 py-2 flex flex-col gap-1 min-w-0">
                  <span className="bw-label-xs opacity-70">{mine ? t('The other device') : by ? t('{name}’s', { name: by }) : t('Theirs')}</span>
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
              {mine ? t('Use this one') : t('Use mine', { context: 'version' })}
            </PillButton>
            {/* A long name is cut with …, never past the button. */}
            <PillButton variant="outline" className="border-current text-current min-w-0 [&>span]:min-w-0" onClick={() => resolve('theirs')}>
              <span className="truncate leading-normal">{mine ? t('Use the other one') : by ? t('Use {name}’s', { name: by }) : t('Use theirs')}</span>
            </PillButton>
          </div></div>
        </div>
      )}
    </BwSheet>
  );

  return {
    userId,
    loaded,
    /** The lyrics as the database has them (loaded.lyrics is the text edited from them). */
    storedLyrics: song.lyrics ?? null,
    setLoaded,
    draft,
    setDraft,
    ...tools,
    changed,
    dirty,
    keptBack,
    discard,
    persist,
    guard,
    leave,
    conflictSheet,
    tooLong,
    tooLongText,
    timesFor,
    beforeAnalysis,
    setBeforeAnalysis,
  };
}

export type SongEdit = ReturnType<typeof useSongEdit>;
