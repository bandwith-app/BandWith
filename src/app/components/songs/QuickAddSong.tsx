import { SongConflictSheet } from './SongConflictSheet';
import { asEdited, chosenDraft, type SongDraft } from '@/lib/songDraft';
import type { DraftSaveConflict } from '@/lib/songDraftSave';
import React from 'react';
import { useToastClear } from '@/app/hooks/useToastClear';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight, Edit3, FileMusic, Link as LinkIcon, Mic, Music2, Plus, RefreshCw, Upload, X } from '@/app/components/icons';
import { BwSheet } from '@/app/components/bw/Screen';
import { useKeptOnTheWayOut } from '@/lib/keptOnTheWayOut';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { FormError, IconButton, PillButton, PillField, Selector } from '@/app/components/bw';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { useAuth } from '@/lib/AuthContext';
import { userMessage } from '@/lib/userError';
import type { Song } from '@/lib/services/songs';
import { classifySongFile, prepareSongFile, songFileAccept } from '@/lib/services/songFiles';
import { quickAddSong, titleFromFileName } from '@/lib/services/quickAddSong';
import { asSongChart, keyLabel, type SongChart } from '@/lib/ireal';
import { WrittenForNote } from '@/app/components/ui/ChordChart';
import { readSongFile, SONG_FILE_ACCEPT, songFileTooLarge, otherChordReading, taken, type ImportedSong } from '@/lib/songImport';
import type { CatalogSong } from '@/lib/songCatalog';
import { ChordImportSheet } from '@/app/components/rehearsal/ChordImportSheet';
import { LyricsTools, LyricsUndo } from './LyricsTools';
import { otherLength, type LineTimes } from '@/lib/lrc';
import { otherLengthText } from '@/app/components/rehearsal/LineTimesNotes';
import { clearFormDraft, formDraftKey, listFormDraftKeys, readFormDraft, useFormDraft } from '@/lib/formDraft';
import { IrealForumImport } from '@/app/components/rehearsal/IrealForumImport';
import { CatalogSuggestions, useCatalogSearch } from './CatalogSuggestions';
import { KeyField } from './KeyField';
import { BPM_IN_ROW, BpmField } from './BpmField';
import { TimesBpm } from './TimesBpm';
import { TempoKeyTools } from '@/app/components/rehearsal/TempoKeyTools';
import { DurationField } from './DurationField';
import { songIdentity } from '@/lib/songPayload';
import { newUuid } from '@/lib/uuid';
import { useOnline } from '@/lib/offline/useOnline';
import { showAppToast } from '@/lib/appToast';
import { pickerAccept } from '@/lib/filePick';

/*
 * Adding a song takes ten seconds (song editor redesign, 12-15), and starts
 * with how (Dec 20 feedback, case 43):
 *   Write it        title (built-in list suggestions) · artist · lyrics
 *   From iReal Pro  the forum on its search, one or more songs of a playlist
 *                   added together with their chords, key and tempo (case 44)
 *   From a file     a recording, a PDF or a lyrics / chords file; the file
 *                   names the song
 *   More options    the rest: Key · BPM · Duration, lyrics & chords import,
 *                   a recording (a file or a link), Ready or Learning
 * The song is prepared calmly on its own page afterwards.
 * A member's "Suggest a song" asks only the title, the artist and a link.
 * The same form is the repertoire's Add song sheet and the song picker's
 * "New song" (useQuickAddSong + QuickAddSongFields), saved by quickAddSong.
 */

/** How a song left the sheet (317): kept on the phone, and/or after the sheet was closed. */
export type KeptHow = { late?: boolean; queued?: boolean };

/**
 * How an import of several songs went besides the ones added: already in the
 * library, kept on the phone (317), and whether the sheet was closed meanwhile.
 */
export type ManyInfo = { alreadyThere: number; kept: Song[]; late: boolean };

export interface QuickAddOptions {
  bandId: string;
  isAdmin: boolean;
  /** Called with the new song once it is saved. */
  onSaved: (song: Song) => void;
  /**
   * 317: the song is kept on the phone (no signal, or no answer in 4 s), or it
   * was saved after the sheet was closed: it goes in the list, its page isn't opened.
   */
  onKept?: (song: Song, how?: KeptHow) => void;
  /** A title to start from (the picker's search). */
  initialTitle?: string;
  /** Layers opened from the form (the import sheet) sit above this. */
  zIndex?: number;
  /** Several songs added at once (From iReal Pro): without it, onSaved / onKept run for each. */
  onSavedMany?: (songs: Song[], info: ManyInfo) => void;
  /** The form is on screen: what is typed is kept on the device (the phone may close the app while the lyrics are looked for). */
  active?: boolean;
  /** Only this way of adding, with no other to go back to (the new Add song has its own). */
  only?: 'ireal';
}

/** What is typed and not added yet, as kept on the device (files picked can't be). */
export interface KeptSong {
  title: string;
  artist: string;
  key: string;
  bpm: string;
  duration: number | null;
  genre: string | null;
  status: 'ready' | 'learning';
  lyrics: string;
  link: string;
  chart: SongChart | null;
  picked: CatalogSong | null;
  lineTimes?: LineTimes | null;
  fileLost?: boolean;
  /** The title the form opened with (the picker's search). */
  from?: string;
}

/**
 * Songs typed and not added yet, one draft each: another song never writes
 * over the one that waits. The picker's search finds its own song again, Add
 * song the last one typed; one that is being saved right now is left alone.
 */
const savingDrafts = new Set<string>();
const sameName = (a: string | undefined, b: string) => (a ?? '').trim().toLowerCase() === b.trim().toLowerCase();
function keptSong(form: string | null, from: string): { key: string; value: KeptSong } | null {
  if (!form) return null;
  const all = listFormDraftKeys(form).flatMap((key) => {
    const d = savingDrafts.has(key) ? null : readFormDraft<KeptSong>(key);
    return d ? [{ key, ...d }] : [];
  });
  const mine = from.trim() ? all.filter((d) => sameName(d.value.title, from) || sameName(d.value.from, from)) : all;
  return mine.sort((a, b) => b.savedAt.localeCompare(a.savedAt))[0] ?? null;
}

/** Text files with lyrics or chords (read here), as opposed to a recording or a PDF (uploaded). */
const LYRICS_FILE = /\.(musicxml|mxl|xml|cho|chordpro|chopro|pro|crd|txt|lrc)$/i;
type Step = 'choose' | 'write' | 'ireal';

const showLine = (el: HTMLDivElement | null) => el?.scrollIntoView?.({ block: 'nearest' });

export function useQuickAddSong({ bandId, isAdmin, onSaved, onKept, onSavedMany, initialTitle = '', zIndex = 120, active = false, only }: QuickAddOptions) {
  const t = useT();
  const { user } = useAuth();
  const online = useOnline();
  /**
   * 317: each opening of the sheet, counted. A save that ends in a later one (the
   * sheet closed while saving, maybe opened again) only tells: it never closes
   * the sheet now open nor opens a page.
   */
  const openingRef = React.useRef(0);
  // The screen itself going away counts as closed: what ends after it is said in a toast.
  React.useEffect(() => () => void (openingRef.current += 1), []);
  const [opened, setOpened] = React.useState(0);
  /** 317: a song waiting to be sent, opened to change it. */
  const [waitingId, setWaitingId] = React.useState<string | null>(null);
  const waitingSong = React.useRef<Song | null>(null);
  /** The waiting song was sent and a bandmate changed the same thing: asked before anything is written. */
  const [conflict, setConflict] = React.useState<DraftSaveConflict | null>(null);
  const resolved = React.useRef<{ base: Song; draft: SongDraft } | null>(null);
  /** Deleted by a bandmate after it was sent: closing no longer leaves "the song as it was". */
  const [gone, setGone] = React.useState(false);
  const [title, setTitle] = React.useState(initialTitle);
  const startTitle = React.useRef(initialTitle);
  const [artist, setArtist] = React.useState('');
  const [typedIn, setTypedIn] = React.useState<'title' | 'artist' | null>(null);
  const [picked, setPicked] = React.useState<CatalogSong | null>(null);
  const [key, setKey] = React.useState('');
  const [bpm, setBpm] = React.useState('');
  const [duration, setDuration] = React.useState<number | undefined>(undefined);
  const [genre, setGenre] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<'ready' | 'learning'>('ready');
  const [lyrics, setLyrics] = React.useState('');
  const [chart, setChart] = React.useState<SongChart | null>(null);
  const [importOpen, setImportOpen] = React.useState(false);
  const [recording, setRecording] = React.useState<File | null>(null);
  const [chartFile, setChartFile] = React.useState<File | null>(null);
  const [leftOut, setLeftOut] = React.useState('');
  const [link, setLink] = React.useState('');
  const [linkOpen, setLinkOpen] = React.useState(!isAdmin);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [duplicateOf, setDuplicateOf] = React.useState<string | null>(null);
  const savingRef = React.useRef(false);
  const fileInput = React.useRef<HTMLInputElement>(null);
  // Admins first choose how to start (case 43); a title given (the song
  // picker's search) starts writing it.
  const firstStep = (from: string): Step => only ?? (isAdmin && !from.trim() ? 'choose' : 'write');
  const [step, setStep] = React.useState<Step>(() => firstStep(initialTitle));
  const [more, setMore] = React.useState(false);
  const [search, setSearch] = React.useState(initialTitle);
  const [importing, setImporting] = React.useState(false);
  // Songs From iReal Pro added and not reported yet (an import that stopped
  // half way): Try again doesn't count them as "already there", and closing
  // the sheet reports them to the list.
  const importedRef = React.useRef<Array<{ song: Song; queued: boolean; from: string }>>([]);
  const lastCharts = React.useRef<SongChart[]>([]);
  /** A stopped import added songs the library couldn't be asked about. */
  const uncheckedRef = React.useRef(false);
  /** The band an import started in, with your role there: Try again goes on there, also if the band was changed. */
  const importBandRef = React.useRef({ bandId, isAdmin });
  const [importFailed, setImportFailed] = React.useState(false);
  const sectionNames = React.useMemo(() => ({ verse: t('Verse'), chorus: t('Chorus'), bridge: t('Bridge') }), [t]);

  // Another title or artist: check for a duplicate again.
  React.useEffect(() => setDuplicateOf(null), [title, artist]);

  const catalogQuery = typedIn === 'artist' ? artist : typedIn === 'title' ? title : '';
  const catalogMatches = useCatalogSearch(catalogQuery, !!typedIn);
  const shownMatches = picked && picked.title === title && picked.artist === artist ? [] : catalogMatches;
  const pickCatalogSong = (c: CatalogSong) => {
    setTitle(c.title);
    setArtist(c.artist);
    if (!duration && c.duration_seconds) setDuration(c.duration_seconds);
    if (!genre && c.genre) setGenre(c.genre);
    setPicked(c);
    setTypedIn(null);
  };

  /** The lyrics an import replaced, to put back (gone once the words change again). */
  const [beforeImport, setBeforeImport] = React.useState<{ lyrics: string; to: string; lineTimes: LineTimes | null; times?: 'too' | 'only'; filled: Partial<Record<'title' | 'artist' | 'key' | 'bpm', string>>; chart: SongChart | null; toChart: SongChart | null } | null>(null);
  /** Times read from a .lrc: the song starts with its lines timed, once it has a BPM. */
  const [lineTimes, setLineTimes] = React.useState<LineTimes | null>(null);
  /** …which is asked here when the file was picked without it. */
  const [askBpm, setAskBpm] = React.useState(false);

  // The BPM taken away again: asked here, not the times left out with nothing said. Once asked it stays while it's typed.
  if (lineTimes && !bpm.trim() && !askBpm) setAskBpm(true);

  // Imported chords and/or lyrics fill what the form doesn't have yet.
  const handleImport = (song: ImportedSong) => {
    // What the import fills, for Undo: a wrong file takes its title and artist away with it.
    const filled = {
      ...(!title.trim() && (song.chart?.title || song.title) ? { title: song.chart?.title || song.title } : {}),
      ...(!artist.trim() && (song.chart?.composer || song.artist) ? { artist: song.chart?.composer || song.artist } : {}),
      ...(!key.trim() && (song.key || keyLabel(song.chart?.key)) ? { key: song.chart?.key ? keyLabel(song.chart.key) || '' : (song.key ?? '').slice(0, 8) } : {}),
      ...(!bpm && (song.chart?.bpm || song.bpm) ? { bpm: String(song.chart?.bpm || song.bpm).slice(0, 3) } : {}),
    };
    setBeforeImport(song.lyrics || song.times ? { filled, chart, toChart: song.chart ?? chart, lyrics, to: song.lyrics ?? lyrics, lineTimes, ...(song.times ? { times: song.lyrics ? ('too' as const) : ('only' as const) } : {}) } : null);
    if (song.times || song.lyrics) {
      setLineTimes(song.times ?? null);
      setAskBpm(!!song.times && !bpm && !song.bpm);
    }
    if (song.chart) {
      setChart(song.chart);
      if (!key.trim() && song.chart.key) setKey(keyLabel(song.chart.key) || '');
      if (!bpm && song.chart.bpm) setBpm(String(song.chart.bpm).slice(0, 3));
      if (!title.trim() && song.chart.title) setTitle(song.chart.title);
      if (!artist.trim() && song.chart.composer) setArtist(song.chart.composer);
    }
    if (song.lyrics) setLyrics(song.lyrics);
    if (!title.trim() && song.title) setTitle(song.title);
    if (!artist.trim() && song.artist) setArtist(song.artist);
    if (!key.trim() && song.key) setKey(song.key.slice(0, 8));
    if (!bpm && song.bpm) setBpm(String(song.bpm).slice(0, 3));
  };

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = Array.from(e.target.files || []);
    e.target.value = '';
    // A song has one recording and one chart (audit D-22: a second chart in the
    // same pick replaced the first, silently): the first of each is kept, and
    // the sheet names the ones left out.
    const took = { audio: false, chart: false };
    const left: { audio: string[]; chart: string[] } = { audio: [], chart: [] };
    let attached = false;
    // A sheet's own header lines, read for what they say and kept out of the words.
    const headed: string[] = [];
    for (const f of raw) {
      // Lyrics or chords in a text file: read into the form, not uploaded.
      if (LYRICS_FILE.test(f.name)) {
        if (songFileTooLarge(f.name, f.size)) {
          setError(t('This file is too large.'));
          continue;
        }
        try {
          const read = await readSongFile(new Uint8Array(await f.arrayBuffer()), f.name, sectionNames);
          // No preview here: chords are never read another way without being shown.
          const song = read.asWritten != null ? taken(otherChordReading(read)) : taken(read);
          setError(null);
          handleImport(song);
          headed.push(...(read.leftOut ?? []));
          // Chords shown where they landed (the lyrics box shows lyrics either way).
          if (song.chart) attached = true;
          setTitle((prev) => (prev.trim() ? prev : song.title || titleFromFileName(f.name)));
        } catch {
          setError(t('This file has no chords or lyrics.'));
        }
        continue;
      }
      const p = await prepareSongFile(f);
      if (p.error !== null) {
        setError(p.error);
        continue;
      }
      setError(null);
      const kind = classifySongFile(p.file) === 'audio' ? 'audio' : 'chart';
      if (took[kind]) {
        left[kind].push(p.file.name);
        continue;
      }
      took[kind] = true;
      attached = true;
      if (kind === 'audio') setRecording(p.file);
      else setChartFile(p.file);
      // The Academy's promise: a file picked first names the song.
      setTitle((prev) => (prev.trim() ? prev : titleFromFileName(p.file.name)));
    }
    setLeftOut(
      [
        headed.length ? t('Left out, not part of the words: {lines}', { lines: [...headed.slice(0, 6), ...(headed.length > 6 ? [`+${headed.length - 6}`] : [])].join(' · ') }) : '',
        left.chart.length ? t('A song has one chart: {names} was not added.', { names: left.chart.join(', ') }) : '',
        left.audio.length ? t('A song has one recording: {names} was not added.', { names: left.audio.join(', ') }) : '',
      ]
        .filter(Boolean)
        .join(' '),
    );
    // Picked from "From a file": the form, with the file in sight.
    setStep('write');
    if (attached) setMore(true);
  };

  /** From iReal Pro: the ticked songs, one after the other; one already in the library is left out. */
  const importMany = async (charts: SongChart[], retry = false) => {
    if (savingRef.current || !charts.length) return;
    savingRef.current = true;
    const opening = openingRef.current;
    const late = () => openingRef.current !== opening;
    lastCharts.current = charts;
    setImporting(true);
    setImportFailed(false);
    setError(null);
    // Other songs, with the band changed since: the ones already added are handed over first.
    if (!retry && importedRef.current.length && importBandRef.current.bandId !== bandId) {
      report(importedRef.current, { alreadyThere: 0, unchecked: uncheckedRef.current, late: true });
      importedRef.current = [];
      uncheckedRef.current = false;
    }
    // What an import that stopped half way already added or kept.
    const before = importedRef.current;
    if (!retry && !before.length) importBandRef.current = { bandId, isAdmin };
    const into = importBandRef.current;
    const done = [...before];
    // Try again: only what isn't done yet is sent, never a second copy of the rest.
    const identity = (c: SongChart) => songIdentity(c.title, c.composer || '');
    const doneBefore = new Set(before.map((x) => x.from));
    const left = charts.filter((c) => !doneBefore.has(identity(c)));
    let alreadyThere = 0;
    // Said for the whole import, its first part included.
    let unchecked = uncheckedRef.current;
    let failed: unknown = null;
    let notAdded = 0;
    for (const [i, c] of left.entries()) {
      const res = await quickAddSong({
        ...into,
        userId: user?.id,
        title: c.title,
        artist: c.composer || '',
        key: keyLabel(c.key) || '',
        bpm: c.bpm ? String(c.bpm).slice(0, 3) : '',
        // Checked on the song's page before it's played: as the list import does.
        status: 'learning',
        chordChart: c,
      });
      const song = res.queued ?? res.song;
      if (res.duplicateOf) alreadyThere++;
      else if (res.error || !song) {
        failed = res.error ?? new Error('not saved');
        notAdded = left.length - i;
        break;
      } else {
        done.push({ song, queued: !!res.queued, from: identity(c) });
        unchecked ||= !!res.unchecked;
        if (!late()) importedRef.current = [...done];
      }
    }
    // Closed meanwhile (317): said in toasts and put in the list; a sheet opened since stays as it is.
    if (late()) {
      const failure = failed
        ? `${userMessage(failed, t('Could not add the songs.'))} ${notAdded === 1 ? t('1 song wasn’t added.') : t('{count} songs weren’t added.', { count: notAdded })}`
        : '';
      if (!failure && !done.length) showAppToast(alreadyThereText(alreadyThere), 'error');
      else report(done, { alreadyThere, unchecked, late: true, failure });
      return;
    }
    savingRef.current = false;
    setImporting(false);
    if (failed) {
      // The songs added so far stay (closing hands them to the list); Try again goes on from there.
      uncheckedRef.current ||= unchecked;
      setError(userMessage(failed, t('Could not add the songs.')));
      setImportFailed(true);
      return;
    }
    if (!done.length) {
      setError(alreadyThereText(alreadyThere));
      return;
    }
    reportImported(alreadyThere, unchecked);
  };
  const alreadyThereText = (n: number) => (n === 1 ? t('This song is already in your library.') : t('These songs are already in your library.'));
  /** Says what was kept on the phone and hands the songs to the list. */
  const report = (items: Array<{ song: Song; queued: boolean }>, info: { alreadyThere: number; unchecked: boolean; late: boolean; failure?: string }) => {
    if (!items.length && !info.failure) return;
    const added = items.filter((x) => !x.queued).map((x) => x.song);
    const kept = items.filter((x) => x.queued).map((x) => x.song);
    const { alreadyThere, late } = info;
    // One toast for everything: the app shows one at a time, a second would hide the first.
    const said = [
      info.failure ?? '',
      // Late, nothing else on screen says what was added.
      late && added.length ? (added.length === 1 ? t('Added 1 song.') : t('Added {count} songs.', { count: added.length })) : '',
      kept.length
        ? kept.length === 1
          ? t('1 song saved on this device, sent when you’re back online.')
          : t('{count} songs saved on this device, sent when you’re back online.', { count: kept.length })
        : '',
      // Where the list doesn't say it itself.
      alreadyThere && (late || !onSavedMany) ? (alreadyThere === 1 ? t('1 was already in your library.') : t('{count} were already in your library.', { count: alreadyThere })) : '',
      info.unchecked && items.length ? t('We couldn’t check whether these songs are already in your library.') : '',
    ].filter(Boolean);
    if (said.length) showAppToast(said.join(' '), info.failure ? 'error' : 'info');
    if (!items.length) return;
    if (onSavedMany) onSavedMany(added, { alreadyThere, kept, late });
    else {
      added.forEach((x) => (late ? onKept?.(x, { late }) : onSaved(x)));
      kept.forEach((x) => onKept?.(x, { late, queued: true }));
    }
  };
  /** Hands the imported songs to the list (true: there were some, the sheet closes with them). */
  const reportImported = (alreadyThere = 0, unchecked = false): boolean => {
    const items = importedRef.current;
    importedRef.current = [];
    report(items, { alreadyThere, unchecked: unchecked || uncheckedRef.current, late: false });
    uncheckedRef.current = false;
    return items.length > 0;
  };

  const canSave = title.trim().length > 0 && !saving;
  // 317: files need a connection; offline the song goes now and the file later.
  const withoutFiles = isAdmin && !online && !!(recording || chartFile);
  // A waiting song: only what was changed here (it stays waiting as it was).
  const formValues = JSON.stringify([title, artist, key, bpm, duration ?? null, genre, status, lyrics, link, !!recording, !!chartFile, chart]);
  const [waitingValues, setWaitingValues] = React.useState('');
  React.useEffect(() => {
    setWaitingValues(formValues);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the values each opening starts with
  }, [opened]);
  // Work that closing would lose (the title the picker's search started with doesn't count).
  const dirty = waitingId
    ? !!waitingValues && formValues !== waitingValues
    : !!((title.trim() && title.trim() !== startTitle.current.trim()) || artist.trim() || key || bpm || duration || lyrics || chart || recording || chartFile || link.trim());

  // Kept on the device while it is typed, and offered again at the next opening (a waiting song has its own copy).
  const keptForm = formDraftKey('song-add', user?.id, bandId);
  const [keptKey, setKeptKey] = React.useState<string | null>(null);
  const [keptBack, setKeptBack] = React.useState<{ fileLost: boolean } | null>(null);
  const toKeep: KeptSong = { title, artist, key, bpm, duration: duration ?? null, genre, status, lyrics, link, chart, picked, lineTimes, fileLost: !!recording || !!chartFile || !!keptBack?.fileLost, from: startTitle.current };
  const { clear: clearKept, store: storeKept } = useFormDraft(keptKey, toKeep, active && dirty && !waitingId && step === 'write');
  // The same, asked for on a way out: also in the draw where the sheet is already closed.
  const storeAll = React.useCallback(() => storeKept(true), [storeKept]);
  // Emptied by hand: nothing left to keep.
  const wasDirty = React.useRef(dirty);
  React.useEffect(() => {
    if (active && !waitingId && wasDirty.current && !dirty) {
      clearKept();
      setKeptBack(null);
    }
    wasDirty.current = dirty;
  }, [active, waitingId, dirty, clearKept]);

  const save = async () => {
    if (savingRef.current || !title.trim()) {
      if (!title.trim()) setError(t('Song title is required'));
      return;
    }
    savingRef.current = true;
    const opening = openingRef.current;
    const savedKey = waitingId ? null : keptKey;
    if (savedKey) savingDrafts.add(savedKey);
    setSaving(true);
    setError(null);
    const res = await quickAddSong({
      bandId,
      isAdmin,
      userId: user?.id,
      title,
      artist,
      ...(isAdmin
        ? { key, bpm, durationSeconds: duration, genre, status, lyrics, chordChart: chart, lineTimes, ...(withoutFiles ? {} : { recording, chart: chartFile }) }
        : {}),
      link,
      catalog: picked ? { title: picked.title, artist: picked.artist } : null,
      allowDuplicate: duplicateOf !== null,
      ...(waitingId ? { waitingId, waiting: waitingSong.current, ...(resolved.current ? { resolved: resolved.current } : {}) } : {}),
    });
    const late = openingRef.current !== opening;
    if (savedKey) savingDrafts.delete(savedKey);
    if (!late) {
      savingRef.current = false;
      setSaving(false);
    }
    // The library couldn't be asked for the same song: never let that read as "there is none".
    const notChecked = res.unchecked ? t('We couldn’t check whether it’s already in your library.') : '';
    // Added, or kept to be sent: its draft goes. Not added: it stays, also when the sheet was closed meanwhile.
    if (savedKey && (res.queued || res.song)) {
      if (late) clearFormDraft(savedKey);
      else clearKept();
    }
    if (res.queued) {
      showAppToast(
        [
          res.timedOut
            ? t('No answer from the server. Saved on this device, it will be sent when the signal is back.')
            : t('Saved on this device, sent when you’re back online.'),
          notChecked,
        ]
          .filter(Boolean)
          .join(' '),
        'info',
      );
      onKept?.(res.queued, { late, queued: true });
      return;
    }
    // Closed while it was saving: said in a toast, in the list, without opening its page.
    if (late) {
      if (res.song) {
        showAppToast([t('“{title}” added.', { title: res.song.title }), notChecked].filter(Boolean).join(' '), 'success');
        onKept?.(res.song, { late });
      } else if (res.duplicateOf) {
        showAppToast(t('“{title}” wasn’t added: it’s already in your library.', { title: res.duplicateOf }), 'error');
      } else {
        showAppToast(userMessage(res.error, isAdmin ? t('Could not add the song.') : t('Could not send the suggestion.')), 'error');
      }
      return;
    }
    resolved.current = null;
    if (res.gone) setGone(true);
    if (res.conflict) {
      setConflict(res.conflict);
      return;
    }
    if (res.duplicateOf) {
      setDuplicateOf(res.duplicateOf);
      return;
    }
    if (res.error || !res.song) {
      setError(userMessage(res.error, isAdmin ? t('Could not add the song.') : t('Could not send the suggestion.')));
      return;
    }
    if (notChecked) showAppToast(notChecked, 'info');
    onSaved(res.song);
  };

  const reset = (from = initialTitle, waiting?: Song | null, empty = false) => {
    // Left from last time: this song, or the last one when nothing says which.
    const found = waiting || empty || only ? null : keptSong(keptForm, from);
    const kept = found?.value ?? null;
    setKeptKey(found?.key ?? (keptForm && `${keptForm}:${newUuid()}`));
    setKeptBack(kept ? { fileLost: !!kept.fileLost } : null);
    setBeforeImport(null);
    // A new opening: a save still running from the last one no longer acts on this one.
    openingRef.current += 1;
    setOpened(openingRef.current);
    savingRef.current = false;
    setSaving(false);
    startTitle.current = waiting ? waiting.title : from;
    setWaitingId(waiting?.id ?? null);
    waitingSong.current = waiting ?? null;
    resolved.current = null;
    setConflict(null);
    setGone(false);
    // A waiting song opens on its form, with its values (317).
    importedRef.current = [];
    uncheckedRef.current = false;
    setImportFailed(false);
    setStep(waiting || kept ? 'write' : firstStep(from));
    setMore(!!waiting || !!(kept && (kept.key || kept.bpm || kept.duration || kept.chart || kept.link)));
    setSearch(from);
    setImporting(false);
    setTitle(waiting ? waiting.title : kept?.title ?? from);
    setArtist(waiting?.artist ?? kept?.artist ?? '');
    setTypedIn(null);
    setPicked(kept?.picked ?? null);
    setKey(waiting?.key ?? kept?.key ?? '');
    setBpm(waiting?.bpm ? String(waiting.bpm) : kept?.bpm ?? '');
    setDuration(waiting?.duration_seconds || kept?.duration || undefined);
    setGenre(waiting?.genre ?? kept?.genre ?? null);
    setStatus((waiting ? waiting.status : kept?.status) === 'learning' ? 'learning' : 'ready');
    setLyrics(waiting?.lyrics ?? kept?.lyrics ?? '');
    setChart(asSongChart(waiting?.chord_chart) ?? kept?.chart ?? null);
    setRecording(null);
    setChartFile(null);
    setLeftOut('');
    setLineTimes(kept?.lineTimes ?? null);
    setAskBpm(!!kept?.lineTimes && !kept.bpm);
    setLink(kept?.link ?? '');
    setLinkOpen(!isAdmin || !!kept?.link);
    setError(null);
    setDuplicateOf(null);
  };
  /** Throws away what was kept from last time and starts empty. */
  const startOver = () => {
    clearKept();
    reset(initialTitle, null, true);
  };

  const lyricsLines = lyrics.split('\n').filter((l) => l.trim()).length;
  const importSummary = [
    chart ? t('Chord chart') : null,
    lyricsLines ? (lyricsLines === 1 ? t('1 line of lyrics') : t('{count} lines of lyrics', { count: lyricsLines })) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  // The band's recording, picked here: its own length, before the one typed or known from the catalog.
  const [recordingSeconds, setRecordingSeconds] = React.useState<number | null>(null);
  React.useEffect(() => {
    setRecordingSeconds(null);
    if (!recording || !lineTimes) return;
    let gone = false;
    void import('@/lib/chordAnalyzer/load')
      .then((m) => m.probeDuration(recording))
      .then((s) => !gone && setRecordingSeconds(s))
      .catch(() => {});
    return () => void (gone = true);
  }, [recording, lineTimes]);
  const songSeconds = recordingSeconds ?? duration ?? null;
  const otherRecording = lineTimes && lyrics.trim() ? otherLength(lineTimes, songSeconds) : null;
  const timesFor = { bpm, lyrics, durationSeconds: songSeconds, recording, timed: !!lineTimes };
  const fileAccept = songFileAccept();
  const fileInputEl = (
    <input
      ref={fileInput}
      type="file"
      multiple
      // A phone that doesn't know a type would grey it out: no filter there (filePick.ts), each file is checked once read.
      accept={fileAccept === undefined ? undefined : pickerAccept(`${fileAccept},${SONG_FILE_ACCEPT}`)}
      onChange={handleFiles}
      className="hidden"
      aria-hidden
      tabIndex={-1}
      data-quick-add-file
    />
  );
  // At the foot of a long form: brought next to Save, where it is read (walk 5-Z1).
  const errorLine = error && (
    <div ref={showLine}>
      <FormError>{error}</FormError>
    </div>
  );
  const backToChoose = (
    <button
      type="button"
      // The sheet closes when an import ends: a song typed meanwhile would go with it.
      disabled={importing || saving}
      onClick={() => {
        setError(null);
        // Songs a stopped import already added go to the list now, and are said.
        if (importedRef.current.length) {
          const items = importedRef.current;
          const unchecked = uncheckedRef.current;
          importedRef.current = [];
          uncheckedRef.current = false;
          setImportFailed(false);
          report(items, { alreadyThere: 0, unchecked, late: true });
        }
        setStep('choose');
      }}
      className="disabled:opacity-50 self-start -ml-1 min-h-11 pr-3 flex items-center gap-1 bw-label-md rounded-full active:scale-[var(--press-scale,0.97)] transition-transform"
    >
      <ChevronLeft className="w-5 h-5" aria-hidden />
      {t('Other ways to start')}
    </button>
  );

  // Case 43: how to start; the rest is in More options.
  const chooseStep = (
    <div className="flex flex-col gap-2" data-quick-add data-quick-add-step="choose">
      <StartOption icon={<Edit3 className="w-5 h-5" />} label={t('Write it')} hint={t('Title, artist, lyrics')} onClick={() => setStep('write')} />
      <StartOption icon={<Music2 className="w-5 h-5" />} label={t('From iReal Pro')} hint={t('Chords, key and tempo')} onClick={() => setStep('ireal')} />
      <StartOption icon={<Upload className="w-5 h-5" />} label={t('From a file')} hint={t('Recording, PDF, lyrics')} onClick={() => fileInput.current?.click()} />
      <PillButton
        variant="ghost"
        size="md"
        fullWidth={false}
        className="self-start"
        onClick={() => {
          setStep('write');
          setMore(true);
        }}
      >
        {t('More options')}
      </PillButton>
      {fileInputEl}
      {errorLine}
    </div>
  );

  // Case 44: the forum on its search, one or more songs of a playlist together.
  const irealStep = (
    <div className="flex flex-col gap-4" data-quick-add data-quick-add-step="ireal">
      {!only && backToChoose}
      <IrealForumImport tone="light" query={search} onQuery={setSearch} editableQuery onPickMany={(charts) => void importMany(charts)} busy={importing} />
      {!online && (
        <p className="bw-body-sm text-muted-foreground" role="status">
          {t('No signal: we can’t check whether these songs are already in your library.')}
        </p>
      )}
      {errorLine}
      {importFailed && error && (
        <PillButton size="sm" variant="outline" fullWidth={false} className="self-start" icon={<RefreshCw className="w-4 h-4" />} onClick={() => void importMany(lastCharts.current, true)} loading={importing}>
          {t('Try again')}
        </PillButton>
      )}
    </div>
  );

  const fields = step === 'choose' ? chooseStep : step === 'ireal' ? irealStep : (
    <div className="flex flex-col gap-4" data-quick-add data-quick-add-step="write">
      {isAdmin && !startTitle.current.trim() && backToChoose}
      {keptBack && (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 rounded-[20px] bg-card text-card-foreground" data-kept-song>
          <span className="bw-body-md flex-1 min-w-[16ch]">
            {t('The song you were adding is back.')}
            {keptBack.fileLost && ` ${t('Choose the file again: it wasn’t uploaded yet.')}`}
          </span>
          <PillButton size="sm" variant="outline" fullWidth={false} onClick={startOver}>
            {t('Start over')}
          </PillButton>
        </div>
      )}
      <PillField
        label={t('Song title *')}
        value={title}
        onChange={(e) => {
          setTitle(e.target.value);
          setTypedIn('title');
        }}
        placeholder={t('e.g. Superstition')}
        enterKeyHint="next"
        autoComplete="off"
      />
      {typedIn === 'title' && <CatalogSuggestions songs={shownMatches} onPick={pickCatalogSong} />}
      <PillField
        label={t('Original artist')}
        value={artist}
        onChange={(e) => {
          setArtist(e.target.value);
          setTypedIn('artist');
        }}
        placeholder={t('e.g. Stevie Wonder')}
        autoComplete="off"
      />
      {typedIn === 'artist' && <CatalogSuggestions songs={shownMatches} onPick={pickCatalogSong} />}

      {isAdmin && beforeImport && lyrics === beforeImport.to && (
        <LyricsUndo
          times={beforeImport.times}
          onUndo={() => {
            setLyrics(beforeImport.lyrics);
            setLineTimes(beforeImport.lineTimes);
            // Only what it filled, and only if it wasn't changed since.
            const { filled } = beforeImport;
            setAskBpm(!!beforeImport.lineTimes && (!bpm || bpm === filled.bpm));
            if (filled.title && title === filled.title) setTitle('');
            if (filled.artist && artist === filled.artist) setArtist('');
            if (filled.key && key === filled.key) setKey('');
            if (filled.bpm && bpm === filled.bpm) setBpm('');
            if (chart === beforeImport.toChart) setChart(beforeImport.chart);
            setBeforeImport(null);
          }}
        />
      )}
      {isAdmin && <LyricsTools title={title} artist={artist} hasLyrics={!!lyrics.trim()} onImport={handleImport} timesFor={timesFor} zIndex={zIndex + 10} />}
      {isAdmin && otherRecording && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 rounded-[20px] bg-card text-card-foreground" data-times-other-length>
          <p className="bw-body-md flex-1 min-w-[16ch]">{otherLengthText(otherRecording, t)}</p>
          <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => setLineTimes(null)}>
            {t('Use only the words')}
          </PillButton>
        </div>
      )}
      {isAdmin && lineTimes && askBpm && lyrics.trim() && (
        <div className="flex flex-col gap-3 p-4 rounded-[24px] bg-card text-card-foreground" data-times-need-bpm>
          <p className="bw-body-md">{t('The file has a time for each line, counted in beats: write the song’s BPM to use them, or the song is added with the words only.')}</p>
          <TimesBpm value={bpm} onChange={setBpm} recording={recording} />
        </div>
      )}
      {isAdmin && (
        <label className="flex flex-col gap-2 p-4 rounded-[24px] bg-field border border-border focus-within:border-2 focus-within:border-foreground transition-[border-color]">
          <span className="bw-label-sm text-muted-foreground">{t('Lyrics')}</span>
          <textarea
            value={lyrics}
            onChange={(e) => setLyrics(e.target.value)}
            aria-label={t('Lyrics')}
            placeholder={[`${t('Verse')} 1`, t('First line…'), '', t('Chorus'), '…'].join('\n')}
            rows={5}
            className="w-full bg-transparent outline-none text-foreground placeholder:text-muted-foreground/60 min-h-[120px] resize-y text-[16px] leading-snug"
          />
          <span className="bw-body-sm text-muted-foreground">{t('Optional. Chords in [brackets] stay with their words.')}</span>
        </label>
      )}

      {/* Started from a title (a gig's or a setlist's search): no "how to start" step before it, so a PDF
          or a recording is picked here (Dec 25: a song made inside a gig had no way to take its PDF). */}
      {isAdmin && startTitle.current.trim() && !waitingId && !chartFile && !recording && (
        <BigOption icon={<Upload className="w-5 h-5" />} label={t('Add a file')} hint={t('Recording, PDF, lyrics')} onClick={() => fileInput.current?.click()} />
      )}

      {isAdmin && (
        <button
          type="button"
          onClick={() => setMore((v) => !v)}
          aria-expanded={more}
          className="self-start min-h-11 flex items-center gap-1 bw-label-md underline-offset-2 hover:underline"
        >
          {t('More options')}
          <ChevronDown className={cn('w-4 h-4 transition-transform', more && 'rotate-180')} aria-hidden />
        </button>
      )}

      {isAdmin && more && (
        <div className="grid grid-cols-3 gap-2 items-start">
          <KeyField label={t('Key')} value={key} onChange={setKey} />
          <BpmField className={BPM_IN_ROW} value={bpm} onChange={setBpm} />
          <DurationField seconds={duration} onChange={setDuration} />
        </div>
      )}
      {/* A recording picked for a song with no BPM: the one in it is proposed (live-ready songs §6). */}
      {isAdmin && more && recording && (
        <TempoKeyTools tapless bpm={bpm} onBpm={(v) => setBpm(v.slice(0, 3))} audioFile={recording} canTranspose={false} moved={0} onTranspose={() => {}} />
      )}

      {isAdmin && more && (
        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2">
          {/* Chords (and lyrics) from iReal Pro, a file or a paste */}
          {chart ? (
            <AttachedRow
              icon={<BookOpen className="w-5 h-5" />}
              title={t('Lyrics & chords added')}
              detail={importSummary}
              onOpen={() => setImportOpen(true)}
              removeLabel={t('Remove the lyrics & chords')}
              onRemove={() => {
                setLyrics('');
                setChart(null);
              }}
            />
          ) : (
            <BigOption icon={<BookOpen className="w-5 h-5" />} label={t('Add lyrics & chords')} hint={t('iReal Pro, a file or a paste')} onClick={() => setImportOpen(true)} />
          )}
          {/* Recording */}
          {recording ? (
            <AttachedRow
              icon={<Mic className="w-5 h-5" />}
              title={recording.name}
              detail={t('{size} MB · uploads when you save', { size: (recording.size / 1024 / 1024).toFixed(1) })}
              removeLabel={t('Remove the recording')}
              onRemove={() => setRecording(null)}
            />
          ) : (
            <BigOption icon={<Mic className="w-5 h-5" />} label={t('Add a recording')} hint={t('A file or a link')} onClick={() => setLinkOpen((v) => !v)} pressed={linkOpen} />
          )}
        </div>
      )}
      {isAdmin && <WrittenForNote chart={chart} />}
      {isAdmin && chartFile && (
        <AttachedRow
          icon={<FileMusic className="w-5 h-5" />}
          title={chartFile.name}
          detail={t('Chart · uploads when you save')}
          removeLabel={t('Remove the chart')}
          onRemove={() => setChartFile(null)}
        />
      )}
      {leftOut && (
        <p role="status" className="bw-body-sm text-muted-foreground">
          {leftOut}
        </p>
      )}
      {(isAdmin ? more : true) && (linkOpen || link.trim()) && !recording && (
        <div className="flex flex-col gap-2">
          {isAdmin && (
            <PillButton size="md" variant="outline" fullWidth={false} className="self-start" icon={<Upload className="w-4 h-4" />} onClick={() => fileInput.current?.click()}>
              {t('Choose a file')}
            </PillButton>
          )}
          <PillField
            type="url"
            label={isAdmin ? t('Or paste a link') : t('Link (YouTube, Spotify or a recording)')}
            icon={<LinkIcon className="w-5 h-5" />}
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://"
            autoComplete="off"
          />
        </div>
      )}
      {fileInputEl}

      {isAdmin ? (
        more && (
          <fieldset className="flex flex-col gap-2">
            <legend className="bw-label-sm text-muted-foreground mb-2">{t('Status')}</legend>
            <div className="flex flex-wrap gap-2">
              <Selector size="md" selected={status === 'ready'} onClick={() => setStatus('ready')}>
                {t('Ready')}
              </Selector>
              <Selector size="md" selected={status === 'learning'} onClick={() => setStatus('learning')}>
                {t('Learning')}
              </Selector>
            </div>
          </fieldset>
        )
      ) : (
        <p className="bw-body-sm text-muted-foreground">{t('The admins see your suggestion and add it to the band’s songs.')}</p>
      )}

      {duplicateOf && (
        <p className="bw-body-sm text-muted-foreground" role="status">
          {t('“{title}” is already in your library. Save again to add a second copy.', { title: duplicateOf })}
        </p>
      )}
      {!online && !waitingId && !duplicateOf && (
        <p className="bw-body-sm text-muted-foreground" role="status">
          {t('No signal: we can’t check whether this song is already in your library.')}
        </p>
      )}
      {withoutFiles && (
        <p className="bw-body-sm text-muted-foreground" role="status">
          {t('Files need a connection. Add the song now and the file later.')}
        </p>
      )}
      {errorLine}
      <ChordImportSheet open={importOpen} onClose={() => setImportOpen(false)} onPick={handleImport} title={title} artist={artist} hasLyrics={!!lyrics.trim()} timesFor={timesFor} zIndex={zIndex + 10} />
    </div>
  );

  /** Closed while saving: the add goes on, its result goes to the list (317). */
  const leave = () => {
    // Whole on the device until the answer: a save that fails after this has it to offer again.
    storeKept();
    openingRef.current += 1;
    savingRef.current = false;
    setSaving(false);
    setImporting(false);
  };
  const resolve = (how: 'mine' | 'theirs' | 'both') => {
    if (!conflict) return;
    const theirs = asEdited(conflict.theirs);
    resolved.current = { base: theirs, draft: chosenDraft(conflict.draft, conflict.conflicts, theirs, how) };
    setConflict(null);
    void save();
  };
  // Mounted only with a question to ask: it reads the band's names.
  const conflictSheet = conflict && <SongConflictSheet conflict={conflict} onClose={() => setConflict(null)} onResolve={resolve} zIndex={zIndex + 30} />;
  return { gone, conflictSheet, fields, save, canSave, saving, dirty, reset, duplicateOf, title, withoutFiles, leave, waitingId, step, importing, reportImported, clearKept, typed: toKeep, storeAll,
    keepable: !waitingId && step === 'write' && dirty && !!keptKey && !recording && !chartFile };
}

const BigOption: React.FC<{ icon: React.ReactNode; label: string; hint: string; onClick: () => void; pressed?: boolean }> = ({ icon, label, hint, onClick, pressed }) => (
  <button
    type="button"
    onClick={onClick}
    aria-expanded={pressed}
    className={cn(
      'min-h-16 w-full flex items-center gap-3 px-4 py-3 rounded-[20px] border-[1.5px] border-dashed text-left active:scale-[0.98] transition-transform',
      pressed ? 'border-foreground bg-card' : 'border-foreground/30',
    )}
  >
    <span className="shrink-0 flex">{icon}</span>
    <span className="flex flex-col min-w-0">
      <span className="bw-label-md flex items-center gap-1">
        <Plus className="w-3.5 h-3.5" aria-hidden />
        {label}
      </span>
      <span className="bw-body-sm text-muted-foreground">{hint}</span>
    </span>
  </button>
);

/** One way to start a song (case 43): icon, label, what it brings, a chevron. */
const StartOption: React.FC<{ icon: React.ReactNode; label: string; hint: string; onClick: () => void }> = ({ icon, label, hint, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="min-h-16 w-full flex items-center gap-3 px-4 py-3 rounded-[20px] bg-card text-card-foreground text-left active:scale-[0.98] transition-transform"
  >
    <span className="shrink-0 flex">{icon}</span>
    <span className="flex-1 min-w-0 flex flex-col">
      <span className="bw-body-lg font-medium">{label}</span>{' '}
      <span className="bw-body-sm text-muted-foreground">{hint}</span>
    </span>
    <ChevronRight className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
  </button>
);

const AttachedRow: React.FC<{ icon: React.ReactNode; title: string; detail: string; onRemove: () => void; removeLabel: string; onOpen?: () => void }> = ({
  icon,
  title,
  detail,
  onRemove,
  removeLabel,
  onOpen,
}) => (
  <div className="min-h-16 flex items-center gap-3 pl-4 pr-1 py-2 rounded-[20px] bg-card text-card-foreground">
    <span className="shrink-0 flex">{icon}</span>
    <button type="button" onClick={onOpen} disabled={!onOpen} className="flex flex-col min-w-0 flex-1 text-left disabled:cursor-default">
      <span className="bw-label-md truncate">{title}</span>
      <span className="bw-body-sm text-muted-foreground truncate">{detail}</span>
    </button>
    <IconButton label={removeLabel} icon={<X />} variant="ghost" size="sm" onClick={onRemove} />
  </div>
);

/** The repertoire's "Add song" (admins) / "Suggest a song" (members) sheet. */
export const AddSongSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  bandId: string;
  isAdmin: boolean;
  /** The new song, saved: the caller opens its page. */
  onSaved: (song: Song) => void;
  zIndex?: number;
  /** A title to start from (the song picker's search). */
  initialTitle?: string;
  /** 317: kept on the phone (or saved after closing): into the list, its page isn't opened. */
  onKept?: (song: Song, how?: KeptHow) => void;
  /** 317: a song waiting to be sent, to change before it goes. */
  waiting?: Song | null;
  /** Several songs added at once (From iReal Pro). */
  onSavedMany?: (songs: Song[], info: ManyInfo) => void;
  only?: 'ireal';
  /** The button that opened it, as written on it (default: the sheet's own name). */
  backBy?: string;
}> = ({ open, onClose, bandId, isAdmin, onSaved, onKept, onSavedMany, waiting = null, zIndex = 110, initialTitle = '', only, backBy }) => {
  const t = useT();
  const form = useQuickAddSong({
    bandId,
    isAdmin,
    zIndex,
    active: open,
    onSaved: (song) => {
      kept.done();
      onSaved(song);
    },
    onKept: (song, how) => {
      kept.done();
      onKept?.(song, how);
      if (!how?.late) onClose();
    },
    onSavedMany,
    only,
  });
  // Each opening starts afresh, from the title given (or the waiting song).
  React.useEffect(() => {
    if (open) form.reset(initialTitle, waiting);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening
  }, [open]);
  // The backdrop, a swipe, the X, Android Back or a notification tapped, with work in the sheet: ask first.
  const toastClear = useToastClear(true);
  // A new song typed here has the same rule as the page's (A12): kept on every way out, and said.
  const button = backBy || (isAdmin ? t('Add song', { context: 'title' }) : t('Suggest a song'));
  const kept = useKeptOnTheWayOut({
    open,
    waits: open && form.keepable && !form.saving && !form.importing,
    value: form.typed,
    store: form.storeAll,
    close: onClose,
    message: () =>
      isAdmin
        ? t('Not added yet. What you typed is kept on this device: {button} brings it back.', { button })
        : t('Not sent yet. What you typed is kept on this device: {button} brings it back.', { button }),
  });
  const guard = useLeaveGuard({
    dirty: open && form.dirty && !form.saving && !form.importing && !kept.keeps,
    title: form.waitingId && !form.gone ? t('Discard your changes?') : t('Discard this song?'),
    body: form.waitingId && !form.gone ? t('The song stays as it was.') : t('It isn’t added yet: what you typed and attached here goes away.'),
    onLeave: onClose,
    onDiscard: () => {
      kept.done();
      if (!form.waitingId) form.clearKept();
    },
  });
  const close = () => {
    // 317: Add was tapped: closing never traps you (weak signal) and doesn't drop it.
    if (form.saving || form.importing) {
      form.leave();
      onClose();
      return;
    }
    if (form.reportImported()) return;
    guard.leave(onClose);
  };
  return (
    <>
    <BwSheet
      open={open}
      onClose={close}
      tone="light"
      zIndex={zIndex}
      title={only ? t('Several songs from iReal Pro') : form.waitingId ? t('Edit song') : isAdmin ? t('Add song', { context: 'title' }) : t('Suggest a song')}
      footer={
        // Choosing how to start, or ticking songs of a playlist: their own buttons.
        form.step === 'write' ? (
          // Messages keep off the sheet's button (walk D8).
          <div ref={toastClear}>
          <BottomAction
            words={form.waitingId ? t('Save') : form.duplicateOf || form.withoutFiles || isAdmin ? t('Add song') : t('Suggest')}
            about={form.waitingId ? null : form.duplicateOf ? t('A second copy') : form.withoutFiles ? t('Without the file') : null}
            spoken={form.waitingId ? t('Save changes') : form.duplicateOf ? t('Add a second copy') : form.withoutFiles ? t('Add without the file') : isAdmin ? undefined : t('Suggest a song')}
            onClick={() => void form.save()}
            disabled={!form.canSave}
            loading={form.saving}
            icon={<Check />}
          />
          </div>
        ) : undefined
      }
    >
      <div data-testid="add-song-sheet">{form.fields}</div>
    </BwSheet>
    {form.conflictSheet}
    {guard.sheet}
    </>
  );
};
