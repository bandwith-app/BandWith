import { DurationField } from '@/app/components/songs/DurationField';
import { KeyField } from '@/app/components/songs/KeyField';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { UnsavedChangesSheet } from '@/app/components/bw/UnsavedChanges';
import { useSystemBack } from '@/lib/backStack';
import { motion } from 'motion/react';
import {
  X,
  Cloud,
  FileText,
  Plus,
  Check,
  ArrowLeft,
  ArrowUpRight,
  Youtube,
  FileMusic,
  StickyNote,
  BookOpen,
  Link as LinkIcon,
  Disc3,
  AlertTriangle,
  ChevronDown,
} from '@/app/components/icons';
import { IconButton, NavBackButton, PillButton, PillField, Selector, FormError } from '@/app/components/bw';
import { useRailAction } from '@/lib/railActions';
import { cn } from '@/app/components/ui/utils';
import { createSong, getBandGenres, getSong, NOT_ARCHIVED, saveSongLyricsIfUnchanged, updateSong, type Song } from '@/lib/services/songs';
import { lyricsTooLong, MAX_LYRICS_LENGTH, replacedFiles, savedLyricsLength, songCreatePayload, songIdentity, songUpdatePayload, type SongFormValues } from '@/lib/songPayload';
import { UserError, userMessage } from '@/lib/userError';
import {
  songFileAccept,
  classifySongFile,
  isStoredSongFile,
  prepareSongFile,
  removeSongFiles,
  safeHttpsUrl,
  uploadSongFile,
} from '@/lib/services/songFiles';
import { supabase } from '@/lib/supabase';
import { useBand } from '@/lib/BandContext';
import { useAuth } from '@/lib/AuthContext';
import { personName } from '@/lib/personName';
import { notifySongAdded } from '@/lib/services/notifications';
import { notifySongUpdated } from '@/lib/services/setlistNotify';
import { normalizeLyrics } from '@/lib/songFormat';
import { applyVoiceSuggestions } from '@/lib/voiceParts';
import { useVoiceSuggestions } from '@/app/components/songs/useVoiceSuggestions';
import { songFieldsChanged } from '@/lib/setlistChanges';
import { genresOf, joinGenres, parseGenres } from '@/lib/songGenres';
import { intlLocale, useT } from '@/lib/i18n';
import { asSongChart, keyLabel, type SongChart } from '@/lib/ireal';
import { IrealImportField } from './IrealImportField';
import { ChordImportSheet } from './ChordImportSheet';
import type { ImportedSong } from '@/lib/songImport';
import { foldSemitones, parseKey, prefersFlats, transposeChart, transposeKey, transposeLyrics } from '@/lib/transpose';
import { TempoKeyTools } from './TempoKeyTools';
import { useVoiceSafeText, VoicePartsKept } from '@/app/components/songs/VoiceSafeText';
import { LIVE_TEMPO_DEFAULTS, LiveTempoFields, type LiveTempoValues } from './LiveTempoFields';
import { TempoMapField } from '@/app/components/songs/TempoMapField';
import { SyncLinesField } from '@/app/components/songs/SyncLinesField';
import { TrackSectionsField } from '@/app/components/songs/TrackSectionsField';
import { songMeter } from '@/lib/meter';
import { CatalogSuggestions, useCatalogSearch } from '@/app/components/songs/CatalogSuggestions';
import type { CatalogSong } from '@/lib/songCatalog';

interface AddSongModalProps {
  isOpen: boolean;
  onClose: () => void;
  bandId: string;
  onSongAdded?: () => void;
  /** Edit this song instead of creating a new one. */
  song?: Song | null;
}

// 1. Song (title + artist, the only required part) → 2. Details → 3. Files & links.
type StepType = 'details' | 'more' | 'extras';

/** "245" seconds → { min: '4', sec: '05' }. */
/** The song's live-mode fields as the form shows them (defaults before 171). */
const liveTempoOf = (song: Song): LiveTempoValues => ({
  timeSignature: song.time_signature || '',
  countInBars: song.count_in_bars === 2 ? 2 : 1,
  pickupBeats: song.pickup_beats && song.pickup_beats > 0 ? song.pickup_beats : 0,
  backingTrack: !!song.backing_track,
});

const splitDuration = (seconds?: number | null) =>
  seconds && seconds > 0
    ? { min: String(Math.floor(seconds / 60)), sec: String(Math.round(seconds % 60)).padStart(2, '0') }
    : { min: '', sec: '' };

export const AddSongModal: React.FC<AddSongModalProps> = ({
  isOpen,
  onClose,
  bandId,
  onSongAdded,
  song,
}) => {
  const t = useT();
  const isEdit = !!song;
  const { isAdmin } = useBand();
  const { profile, user } = useAuth();
  const [step, setStep] = useState<StepType>('details');
  /** Goes up when the track's sections are saved here: Sync lines reads the song again (D4). */
  const [trackSectionsRev, setTrackSectionsRev] = useState(0);
  
  // Basic info
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  // The built-in list suggests songs while the title or artist is typed (P5);
  // a pick fills them (and genre, duration) and the song is saved as 'catalog'.
  const [typedIn, setTypedIn] = useState<'title' | 'artist' | null>(null);
  const [picked, setPicked] = useState<CatalogSong | null>(null);
  // Genre tags (songs.genre, comma-separated): the band's genres to pick
  // from, plus any new one typed here.
  const [genres, setGenres] = useState<string[]>([]);
  const [bandGenres, setBandGenres] = useState<string[]>([]);
  const [showNewGenre, setShowNewGenre] = useState(false);
  const [newGenre, setNewGenre] = useState('');
  
  // Files (uploaded to the band's private storage on save)
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [chartFile, setChartFile] = useState<File | null>(null);
  const [existingAudio, setExistingAudio] = useState<string | undefined>();
  const [existingChart, setExistingChart] = useState<string | undefined>();
  
  // Extra fields
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [chartUrl, setChartUrl] = useState('');
  const [chordsUrl, setChordsUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [lyrics, setLyrics] = useState('');
  /** Brought in by the import since the form opened: step 1 says when they are saved. */
  const [lyricsImported, setLyricsImported] = useState(false);
  const [lyricsImportOpen, setLyricsImportOpen] = useState(false);
  // Voice parts proposed from a paste or an import: applied only on a tap ("Not now" hides it).
  const [voiceHintOff, setVoiceHintOff] = useState(false);
  // None while voice_parts is switched off (docs/flags.md).
  const voiceHints = useVoiceSuggestions(lyrics, voiceHintOff);
  // The box shows the words without the part markers; the parts stay with their lines.
  const lyricsField = useVoiceSafeText(lyrics, setLyrics);
  // Chord chart pasted from iReal Pro (songs.chord_chart); saved only when changed here.
  const [chordChart, setChordChart] = useState<SongChart | null>(null);
  const [chordChartTouched, setChordChartTouched] = useState(false);
  const [bpm, setBpm] = useState('');
  const [key, setKey] = useState('');
  // Live mode (171): time signature, count-in, pickup, backing track.
  const [liveTempo, setLiveTempo] = useState<LiveTempoValues>(LIVE_TEMPO_DEFAULTS);
  // Live and sync settings fold away (first-time clarity, owner 12-15); a song that already has them opens it.
  const [advancedOpen, setAdvancedOpen] = useState<boolean | null>(null);
  const liveCustomized =
    liveTempo.timeSignature !== LIVE_TEMPO_DEFAULTS.timeSignature ||
    liveTempo.countInBars !== LIVE_TEMPO_DEFAULTS.countInBars ||
    liveTempo.pickupBeats !== LIVE_TEMPO_DEFAULTS.pickupBeats ||
    liveTempo.backingTrack !== LIVE_TEMPO_DEFAULTS.backingTrack;
  const showAdvanced = advancedOpen ?? liveCustomized;
  /** Semitones moved with Transpose in this edit. */
  const [transposed, setTransposed] = useState(0);
  // Duration as minutes + seconds (number pads have no ":").
  const [durMin, setDurMin] = useState('');
  const [durSec, setDurSec] = useState('');
  
  // Status
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Save in progress (a ref too: closing is refused while it runs). */
  const savingRef = useRef(false);
  const successTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Unmounted during "Saved!" (CI 11-29: "window is not defined" from
  // handleClose after the run): the timer dies with the form. The saved song
  // still refreshes the list, once; nothing closes or sets state afterwards.
  const onSongAddedRef = useRef(onSongAdded);
  onSongAddedRef.current = onSongAdded;
  useEffect(
    () => () => {
      if (!successTimer.current) return;
      clearTimeout(successTimer.current);
      successTimer.current = undefined;
      onSongAddedRef.current?.();
    },
    [],
  );
  /** The song as the form was filled from it (edit): only changes are saved. */
  const openedRef = useRef<SongFormValues | null>(null);
  /** songs.lyrics exactly as stored when the form opened: lyrics are written only over it (189). */
  const storedLyricsRef = useRef<string | null>(null);
  /** A bandmate saved these lyrics meanwhile: what is stored now (the form keeps the draft). */
  const [lyricsConflict, setLyricsConflict] = useState<{ stored: string | null } | null>(null);
  const lyricsWarnId = React.useId();
  // Over the limit: said once when the text crosses it, not on every keystroke.
  const [lyricsAnnounce, setLyricsAnnounce] = useState('');
  /** Title of the same song already in the library (asked once before adding a copy). */
  const [duplicateOf, setDuplicateOf] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    // An answer that comes after the form closed (or the band changed) is
    // dropped: setting state then threw out of the promise in tests (12-02).
    let live = true;
    void (async () => {
      try {
        // Archived songs' genres are not suggested (hub review D).
        const rows = await getBandGenres(bandId);
        if (live) setBandGenres(genresOf(rows));
      } catch {
        if (live) setBandGenres([]);
      }
    })();
    return () => {
      live = false;
    };
  }, [isOpen, bandId]);

  // Edit: start from the song's current values (also after "Load the latest version").
  const fillFrom = (song: Song) => {
    setTitle(song.title || '');
    setArtist(song.artist || '');
    setBpm(song.bpm ? String(song.bpm) : '');
    setKey(song.key || '');
    const live = liveTempoOf(song);
    setLiveTempo(live);
    const d = splitDuration(song.duration_seconds);
    setDurMin(d.min);
    setDurSec(d.sec);
    setYoutubeUrl(song.youtube_url || '');
    setNotes(song.notes || '');
    setLyrics(song.lyrics || '');
    setLyricsImported(false);
    setChordChart(asSongChart(song.chord_chart));
    setChordChartTouched(false);
    setGenres(parseGenres(song.genre));
    setExistingAudio(song.audio_url || undefined);
    setExistingChart(song.chart_url || undefined);
    setChartUrl(song.chart_url && !isStoredSongFile(song.chart_url) ? song.chart_url : '');
    storedLyricsRef.current = song.lyrics ?? null;
    setLyricsConflict(null);
    openedRef.current = {
      title: song.title || '',
      artist: song.artist || '',
      genres: parseGenres(song.genre),
      audioUrl: song.audio_url || null,
      chartUrl: song.chart_url || null,
      youtubeUrl: song.youtube_url || null,
      notes: song.notes || '',
      lyrics: song.lyrics || '',
      bpm: song.bpm ? String(song.bpm) : '',
      key: song.key || '',
      durationSeconds: song.duration_seconds && song.duration_seconds > 0 ? song.duration_seconds : 0,
      ...live,
    };
  };
  useEffect(() => {
    if (!isOpen || !song) return;
    fillFrom(song);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per song opened
  }, [isOpen, song?.id]);

  // Another title or artist: check for a duplicate again.
  useEffect(() => setDuplicateOf(null), [title, artist]);

  // Unsaved changes: the form as it opened (empty, or the song's values)
  // against now. Closing with something typed asks first, like every wizard.
  const formSig = JSON.stringify([
    title, artist, genres, audioFile?.name, chartFile?.name, existingAudio, existingChart,
    youtubeUrl, chartUrl, chordsUrl, notes, lyrics, chordChartTouched, bpm, key, durMin, durSec, liveTempo,
  ]);
  const baselineRef = useRef<string | null>(null);
  const [baselineTick, setBaselineTick] = useState(0);
  // After the edit fill above (same commit), so the baseline has the song's values.
  useEffect(() => {
    if (isOpen) setBaselineTick((n) => n + 1);
    else baselineRef.current = null;
  }, [isOpen, song?.id]);
  useEffect(() => {
    if (isOpen && baselineTick) baselineRef.current = formSig;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when (re)opened
  }, [baselineTick]);
  const dirty = isOpen && !success && baselineRef.current !== null && formSig !== baselineRef.current;
  const [leaveOpen, setLeaveOpen] = useState(false);

  const toggleGenre = (g: string) =>
    setGenres((prev) => (prev.some((x) => x.toLowerCase() === g.toLowerCase()) ? prev.filter((x) => x.toLowerCase() !== g.toLowerCase()) : [...prev, g]));

  const handleAddGenre = () => {
    const added = parseGenres(newGenre);
    if (added.length) {
      setGenres((prev) => parseGenres([...prev, ...added].join(',')));
      setBandGenres((prev) => genresOf([{ genre: [...prev, ...added].join(',') }]));
    }
    setNewGenre('');
    setShowNewGenre(false);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = Array.from(e.target.files || []);
    e.target.value = '';
    // Read now (Drive & co.: named and typed from the content, and fetched
    // from the provider while it can still be), so Save never meets a file
    // the phone can no longer read.
    const picked = await Promise.all(raw.map(prepareSongFile));
    for (const p of picked) {
      if (p.error !== null) {
        setError(p.error);
        continue;
      }
      const f = p.file;
      setError(null);
      if (classifySongFile(f) === 'audio') setAudioFile(f);
      else setChartFile(f);
      if (!title) setTitle(f.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim());
    }
  };

  /** A song with the same title and artist already in the band's library, if any. */
  const findDuplicate = async (): Promise<string | null> => {
    try {
      const wanted = songIdentity(title, artist);
      const { data } = await supabase
        .from('songs')
        .select('title, artist')
        .eq('band_id', bandId)
        // An archived song (catalogue clean-up) is not in the library any more.
        .or(NOT_ARCHIVED)
        .ilike('title', title.trim().replace(/[\\%_]/g, (c) => `\\${c}`));
      const hit = (data || []).find((s: { title: string; artist?: string | null }) => songIdentity(s.title, s.artist) === wanted);
      return hit ? hit.title : null;
    } catch {
      return null; // offline: the save says so
    }
  };

  const lyricsTooLongText = (count: number) =>
    t('The lyrics are too long to save: {count} characters, the limit is {max}. Shorten them, the full text stays here.', {
      count: count.toLocaleString(intlLocale()),
      max: MAX_LYRICS_LENGTH.toLocaleString(intlLocale()),
    });

  const handleSubmit = async () => {
    if (savingRef.current) return;
    if (!title.trim()) {
      setError(t('Song title is required'));
      return;
    }
    // Edit: lyrics the user didn't touch are not written at all (no tidy-up
    // over a bandmate's newer version, no limit for a title change).
    const openedValues = isEdit && song ? openedRef.current : null;
    const finalLyrics = openedValues && lyrics === openedValues.lyrics ? openedValues.lyrics : normalizeLyrics(lyrics);
    const writesLyrics = openedValues ? 'lyrics' in songUpdatePayload(openedValues, { ...openedValues, lyrics: finalLyrics }) : true;
    // Never cut on save (audit 09 #7): too long is said here, the whole text stays in the field.
    if (writesLyrics && lyricsTooLong(finalLyrics)) {
      setStep('extras');
      setError(lyricsTooLongText(savedLyricsLength(finalLyrics)));
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setError(null);

    // Files uploaded in this attempt: removed again if the song isn't saved.
    const uploaded: string[] = [];
    try {
      // Links: https only.
      const youtube = youtubeUrl.trim() ? safeHttpsUrl(youtubeUrl) : undefined;
      const chartLink = chartUrl.trim() ? safeHttpsUrl(chartUrl) : undefined;
      const chords = chordsUrl.trim() ? safeHttpsUrl(chordsUrl) : undefined;
      if ((youtubeUrl.trim() && !youtube) || (chartUrl.trim() && !chartLink) || (chordsUrl.trim() && !chords)) {
        throw new UserError(t('Links must start with https://'));
      }

      // Same title and artist already in the library: say so once; saving again adds a second copy.
      if (!isEdit && duplicateOf === null) {
        const dup = await findDuplicate();
        if (dup) {
          setDuplicateOf(dup);
          return;
        }
      }

      // Recording / chart as saved: a new upload, the stored one, or none
      // (removed with X). A chart link lives in the Sheet music field.
      let audioRef: string | null = existingAudio ?? null;
      let chartRef: string | null = chartLink ?? (isStoredSongFile(existingChart) ? existingChart : null);
      // A member's files for a song they suggest go in their own folder (108).
      const uploadOpts = isAdmin ? undefined : { suggestedBy: user?.id };
      if (audioFile) {
        const up = await uploadSongFile(bandId, audioFile, uploadOpts);
        if (up.error) throw up.error;
        uploaded.push(up.ref);
        audioRef = up.ref;
      }
      if (chartFile) {
        const up = await uploadSongFile(bandId, chartFile, uploadOpts);
        if (up.error) throw up.error;
        uploaded.push(up.ref);
        chartRef = up.ref;
      }

      const noteText = [notes.trim(), chords && !notes.includes(chords) ? `${t('Chords')}: ${chords}` : '']
        .filter(Boolean)
        .join('\n');

      const mins = parseInt(durMin || '0', 10) || 0;
      const secs = Math.min(59, parseInt(durSec || '0', 10) || 0);

      const values: SongFormValues = {
        title,
        artist,
        genres,
        audioUrl: audioRef,
        chartUrl: chartRef,
        youtubeUrl: youtube ?? null,
        notes: noteText,
        // One format for the band: section names and chords tidied on save.
        lyrics: finalLyrics,
        bpm,
        key,
        durationSeconds: mins * 60 + secs,
        ...liveTempo,
        ...(chordChartTouched ? { chordChart: { value: chordChart } } : {}),
      };

      // Members suggest songs; an admin moves them to Learning / Ready.
      const suggested = !isEdit && !isAdmin;
      let replaced: string[] = [];
      if (isEdit && song) {
        // Only what changed (emptied fields cleared), so a bandmate's edit to another field stays.
        const opened = openedRef.current ?? values;
        const changes = songUpdatePayload(opened, values);
        if (Object.keys(changes).length > 0) {
          const { lyrics: newLyrics, ...rest } = changes;
          if ('lyrics' in changes) {
            // Written only over the lyrics this form opened (189): a
            // bandmate's chords or verse saved meanwhile are never erased.
            // The other changes go in the same request (Transpose: never
            // the new chords with the old key).
            const saved = await saveSongLyricsIfUnchanged(song.id, newLyrics ?? null, storedLyricsRef.current, rest);
            if (saved.error) throw saved.error;
            if (saved.conflict !== undefined) {
              // Nothing saved: this attempt's uploads go (the form keeps the files).
              if (uploaded.length > 0) await removeSongFiles(uploaded);
              uploaded.length = 0;
              setLyricsConflict({ stored: saved.conflict });
              setStep('extras');
              return;
            }
            storedLyricsRef.current = newLyrics ?? null;
            setLyricsConflict(null);
          } else {
            const { error: songError } = await updateSong(song.id, rest);
            if (songError) throw songError;
          }
          replaced = replacedFiles(opened, changes);
          // One push to the band: "Ana changed: key, tempo" (107).
          void notifySongUpdated(song.id, songFieldsChanged(changes as Record<string, unknown>));
        }
      } else {
        const payload = songCreatePayload(values) as Partial<Song>;
        // Picked from the built-in list and kept as picked: 'catalog' (199).
        const fromCatalog = !!picked && picked.title === title.trim() && picked.artist === artist.trim();
        const { data: savedSong, error: songError } = await createSong({
          ...payload,
          band_id: bandId,
          status: suggested ? 'suggested' : 'ready',
          priority: 'medium',
          source: fromCatalog ? 'catalog' : 'manual',
        });
        if (songError) throw songError;
        // Inbox note to the rest of the band (no push). A suggested song
        // reaches the admins from the server instead (108: push + review).
        if (!suggested) void notifySongAdded(
          bandId,
          { id: savedSong?.id, title: payload.title || title.trim(), artist: payload.artist },
          { suggested, byName: personName(profile ? { ...profile, email: profile.email ?? user?.email } : { email: user?.email }, '') },
        );
      }
      uploaded.length = 0; // saved: the new files now belong to the song
      // Files the song no longer uses (replaced or removed with X).
      await removeSongFiles(replaced);

      setSuccess(true);
      successTimer.current = setTimeout(() => {
        successTimer.current = undefined;
        onSongAdded?.();
        handleClose();
      }, 1000);
    } catch (err: unknown) {
      // Don't leave orphaned uploads in storage when the song wasn't saved.
      if (uploaded.length > 0) await removeSongFiles(uploaded);
      setError(userMessage(err, isEdit ? t('Could not save the song.') : t('Could not add the song.')));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  // After a conflict: the whole latest song replaces the draft (key, chart,
  // transpose and files of mine dropped, never their lyrics with my key), or
  // the draft is saved over theirs. Not loaded: the conflict stays.
  const loadLatestLyrics = async () => {
    if (!lyricsConflict || !song || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    const { data: latest, error: loadError } = await getSong(song.id);
    savingRef.current = false;
    setSaving(false);
    if (loadError || !latest) {
      setError(userMessage(loadError, t("Couldn't load this")));
      return;
    }
    fillFrom(latest);
    setTransposed(0);
    setAudioFile(null);
    setChartFile(null);
    setChordsUrl('');
    setError(null);
    setBaselineTick((n) => n + 1);
  };
  const saveMyLyricsInstead = () => {
    if (!lyricsConflict) return;
    storedLyricsRef.current = lyricsConflict.stored;
    setLyricsConflict(null);
    void handleSubmit();
  };

  // The limit only matters when the lyrics would be written: an edit that
  // leaves long stored lyrics untouched saves fine, so it says nothing.
  const lyricsUntouched = isEdit && !!song && openedRef.current !== null && lyrics === openedRef.current.lyrics;
  const tooLongNow = !lyricsUntouched && lyricsTooLong(lyrics);
  useEffect(() => {
    setLyricsAnnounce(tooLongNow ? lyricsTooLongText(savedLyricsLength(lyrics)) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when it crosses the limit
  }, [tooLongNow]);

  const handleClose = () => {
    // An upload or save is running: it can't be cancelled halfway.
    if (savingRef.current) return;
    // Closed during "Saved!": the list still refreshes.
    if (successTimer.current) {
      clearTimeout(successTimer.current);
      successTimer.current = undefined;
      onSongAdded?.();
    }
    openedRef.current = null;
    storedLyricsRef.current = null;
    setLyricsConflict(null);
    setDuplicateOf(null);
    setStep('details');
    setTitle('');
    setArtist('');
    setTypedIn(null);
    setPicked(null);
    setAudioFile(null);
    setChartFile(null);
    setExistingAudio(undefined);
    setExistingChart(undefined);
    setGenres([]);
    setNewGenre('');
    setShowNewGenre(false);
    setYoutubeUrl('');
    setChartUrl('');
    setChordsUrl('');
    setNotes('');
    setLyrics('');
    setLyricsImported(false);
    setChordChart(null);
    setChordChartTouched(false);
    setBpm('');
    setKey('');
    setLiveTempo(LIVE_TEMPO_DEFAULTS);
    setAdvancedOpen(null);
    setDurMin('');
    setDurSec('');
    setTransposed(0);
    setError(null);
    setSuccess(false);
    onClose();
  };

  const canProceed = () => title.trim().length > 0;

  /** Cancel, X, the rail's close, Back on the first step. */
  const requestClose = () => {
    if (savingRef.current) return;
    if (dirty) setLeaveOpen(true);
    else handleClose();
  };

  // A chart fills what the form doesn't have yet (title, artist, key, tempo).
  const handleChordChart = (c: SongChart | null) => {
    setChordChart(c);
    setChordChartTouched(true);
    if (!c) return;
    if (!title.trim()) setTitle(c.title);
    if (!artist.trim() && c.composer) setArtist(c.composer);
    if (!key.trim() && c.key) setKey(keyLabel(c.key) || '');
    if (!bpm && c.bpm) setBpm(String(c.bpm).slice(0, 3));
  };

  // Imported chords and/or lyrics (the sheet shows lyrics in a preview first).
  const handleImport = (song: ImportedSong) => {
    if (song.chart) handleChordChart(song.chart);
    if (song.lyrics) {
      setLyrics(song.lyrics);
      setLyricsImported(true);
    }
    if (!title.trim() && song.title) setTitle(song.title);
    if (!artist.trim() && song.artist) setArtist(song.artist);
    if (!key.trim() && song.key) setKey(song.key.slice(0, 8));
    if (!bpm && song.bpm) setBpm(String(song.bpm).slice(0, 3));
  };

  // Transpose for the band: key, chart and the lyrics' inline chords move together (saved with the song).
  const transposeSong = (by: number) => {
    const flats = prefersFlats(key || keyLabel(chordChart?.key), by);
    if (parseKey(key)) setKey(transposeKey(key, by));
    if (chordChart) {
      setChordChart(transposeChart(chordChart, by));
      setChordChartTouched(true);
    }
    if (lyrics) setLyrics(transposeLyrics(lyrics, by, flats));
    setTransposed((n) => foldSemitones(n + by));
  };

  const catalogQuery = typedIn === 'artist' ? artist : typedIn === 'title' ? title : '';
  const catalogMatches = useCatalogSearch(catalogQuery, !isEdit && !!typedIn);
  // Hidden once the fields hold the song picked.
  const shownMatches = picked && picked.title === title && picked.artist === artist ? [] : catalogMatches;
  const pickCatalogSong = (c: CatalogSong) => {
    setTitle(c.title);
    setArtist(c.artist);
    if (genres.length === 0 && c.genre) setGenres(parseGenres(c.genre));
    if (!durMin && !durSec && c.duration_seconds) {
      const d = splitDuration(c.duration_seconds);
      setDurMin(d.min);
      setDurSec(d.sec);
    }
    setPicked(c);
    setTypedIn(null);
  };

  const nextStep = () => {
    if (step === 'details') setStep('more');
    else if (step === 'more') setStep('extras');
    else handleSubmit();
  };

  const prevStep = () => {
    if (savingRef.current) return;
    if (step === 'extras') setStep('more');
    else if (step === 'more') setStep('details');
    else requestClose();
  };
  // Android Back / Escape: a step back, then close (asking first).
  useSystemBack(isOpen && !leaveOpen, prevStep);

  const getStepInfo = () => {
    switch (step) {
      case 'details': return { num: '01', title: t('Song'), subtitle: t('Title and artist are all you need. The rest is optional.') };
      case 'more': return { num: '02', title: t('Details · optional'), subtitle: t('Duration, tempo, key and folder.') };
      case 'extras': return { num: '03', title: t('Files & links · optional'), subtitle: t('A recording, a chart, links and notes.') };
    }
  };

  // iPhone Duo: close sits in the system column under the clock
  // (Figma "Closed · Songs / Add song – details").
  const closeInRail = useRailAction(isOpen ? requestClose : undefined, { label: t('Close'), icon: <X />, pane: true });

  if (!isOpen) return null;

  const stepInfo = getStepInfo();
  const STEP_ORDER: StepType[] = ['details', 'more', 'extras'];
  const stepIndex = STEP_ORDER.indexOf(step);
  const [suggestedBefore, suggestedAfter] = t('Your song is added as {status}: an admin moves it to Learning or Ready.').split('{status}');
  const cloudParts = t('Files on iCloud Drive, Google Drive or Dropbox: tap {choose}, then {browse} and pick the app under Locations. Files are stored privately for your band.').split(/\{choose\}|\{browse\}/);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-song-title"
      // Laptop pose: the full-screen form layout (`.bw-fold-form`, as the gig
      // wizard): the header holds the Display, the fields scroll and the
      // actions sit on the Deck, so a scrolled field never rests on the fold.
      className="bw-pane-detail bw-fold-form fixed inset-0 z-[100] flex flex-col overflow-hidden bg-background text-foreground"
    >
      {/* Header: Top Bar + wizard steps */}
      <header className="shrink-0 px-4 pb-3 flex flex-col gap-3" style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}>
        <div className="flex items-center gap-3 min-h-11">
          <NavBackButton pane label={step === 'details' ? t('Cancel') : t('Back')} onClick={prevStep} disabled={saving} />
          <h2 id="add-song-title" className="flex-1 min-w-0 bw-h1 truncate">
            {isEdit ? t('Edit song') : !isAdmin ? t('Suggest a song') : t('Add song', { context: 'title' })}
          </h2>
          {!closeInRail && <IconButton label={t('Close')} icon={<X />} variant="ghost" onClick={requestClose} disabled={saving} />}
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex gap-2">
            {STEP_ORDER.map((s, i) => (
              <span
                key={s}
                className={cn('h-1.5 flex-1 rounded-full transition-colors', i <= stepIndex ? 'bg-foreground' : 'bg-foreground/15')}
              />
            ))}
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="bw-label-sm text-muted-foreground">
              {t('Step {step} of {total}', { step: stepIndex + 1, total: STEP_ORDER.length })}
            </span>
            <span className="bw-label-sm">{stepInfo.title}</span>
          </div>
        </div>
      </header>
      {/* After the header: `.bw-fold-form` lays out its first child (the
          header) and its last (the actions); an open sheet leaves a marker here. */}
      <UnsavedChangesSheet
        open={leaveOpen}
        title={t('Save your changes?')}
        onSave={() => {
          setLeaveOpen(false);
          // No title yet: back to it (the form says what's missing).
          if (canProceed()) void handleSubmit();
          else setStep('details');
        }}
        onDiscard={() => {
          setLeaveOpen(false);
          handleClose();
        }}
        onKeepEditing={() => setLeaveOpen(false)}
        saving={saving}
      />

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-4 pt-3 pb-8 max-w-2xl mx-auto w-full">
        {/* A1: no exit-then-enter transition here. With AnimatePresence
            mode="wait" the old step stayed on screen while leaving, and a
            second quick Next raced its exit, leaving step 2's fields under
            "Step 3 of 3" for good. Each step only fades in now. */}
        <>
          {step === 'details' && (
            <motion.div
              key="details"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              className="flex flex-col gap-4"
            >
              <p className="bw-body-md text-muted-foreground">{stepInfo.subtitle}</p>
              <PillField
                label={t('Song title *')}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setTypedIn('title');
                }}
                onKeyDown={(e) => e.key === 'Enter' && canProceed() && nextStep()}
                placeholder={t('e.g. Superstition')}
                autoFocus={!isEdit}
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
              <IrealImportField chart={chordChart} onChange={handleChordChart} onImport={handleImport} title={title} artist={artist} lyrics={lyrics}
                onRemoveLyrics={() => { setLyrics(''); setLyricsImported(false); }}
                savedBy={lyricsImported ? (isEdit ? t('Saved when you tap Save') : !isAdmin ? t('Sent when you suggest the song') : t('Saved when you add the song')) : null} />
              {!isEdit && !isAdmin && (
                <p className="bw-body-sm text-muted-foreground">
                  {suggestedBefore}<span className="text-foreground">{t('Suggested')}</span>{suggestedAfter}
                </p>
              )}
              {error && <FormError>{error}</FormError>}
            </motion.div>
          )}

          {step === 'more' && (
            <motion.div
              key="more"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              className="flex flex-col gap-4"
            >
              <p className="bw-body-md text-muted-foreground">{stepInfo.subtitle}</p>

              {/* Duration: minutes : seconds (numeric pads have no colon key) */}
              <DurationField min={durMin} sec={durSec} onMin={setDurMin} onSec={setDurSec} />

              <div className="grid grid-cols-2 gap-3">
                <PillField label="BPM" type="text" inputMode="numeric" pattern="[0-9]*" maxLength={3} value={bpm} onChange={(e) => setBpm(e.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="120" />
                <KeyField label={t('Key')} value={key} onChange={setKey} />
              </div>
              <TempoKeyTools
                bpm={bpm}
                onBpm={(v) => setBpm(v.slice(0, 3))}
                audioFile={audioFile}
                storedAudio={existingAudio}
                canTranspose={!!parseKey(key) || !!chordChart || /\[[A-G][^\]\s]{0,15}\]/.test(lyrics)}
                moved={transposed}
                onTranspose={transposeSong}
              />
              {/* Live mode and sync: folded away until wanted. */}
              <div className="flex flex-col gap-4 rounded-[20px] border border-border px-4 py-3">
                <button
                  type="button"
                  aria-expanded={showAdvanced}
                  aria-controls="add-song-advanced"
                  onClick={() => setAdvancedOpen(!showAdvanced)}
                  className="flex items-center justify-between gap-3 text-left min-h-11"
                >
                  <span className="flex flex-col gap-0.5 min-w-0">
                    <span className="bw-label-md">{t('Advanced')}</span>
                    <span className="bw-body-sm text-muted-foreground">{t('For Live: time signature, count-in, backing track, tempo map and line sync')}</span>
                  </span>
                  <ChevronDown className={cn('w-5 h-5 shrink-0 transition-transform', showAdvanced && 'rotate-180')} aria-hidden />
                </button>
                {showAdvanced && (
                  <div id="add-song-advanced" className="flex flex-col gap-4">
                <LiveTempoFields value={liveTempo} onChange={setLiveTempo} chartTime={chordChart?.time} />
                {/* Live v2 (part T): the track's tempo map, for an admin, on a stored track. */}
                <TempoMapField
                  bandId={bandId}
                  isAdmin={isAdmin}
                  songId={song?.id}
                  songTitle={title || song?.title}
                  audio={existingAudio}
                  pendingAudio={!!audioFile}
                  bpm={Number(bpm) > 0 ? Number(bpm) : null}
                  meter={songMeter({ timeSignature: liveTempo.timeSignature || null, chart: chordChart })}
                  onBpm={(v) => setBpm(String(v).slice(0, 3))}
                />
                {/* Live-ready songs (part 4, D4): the sections a cut track plays, in its order. */}
                <TrackSectionsField
                  bandId={bandId}
                  isAdmin={isAdmin}
                  songId={song?.id}
                  songTitle={title || song?.title}
                  audio={existingAudio}
                  pendingAudio={!!audioFile}
                  lyrics={lyrics}
                  chart={chordChart}
                  timeSignature={liveTempo.timeSignature || null}
                  onSaved={() => setTrackSectionsRev((n) => n + 1)}
                />
                {/* Live-ready songs (part 3): where each line starts, tapped along with the track or in bars per line. */}
                <SyncLinesField
                  bandId={bandId}
                  isAdmin={isAdmin}
                  songId={song?.id}
                  songTitle={title || song?.title}
                  lyrics={lyrics}
                  bpm={Number(bpm) > 0 ? Number(bpm) : null}
                  timeSignature={liveTempo.timeSignature || null}
                  meter={songMeter({ timeSignature: liveTempo.timeSignature || null, chart: chordChart })}
                  audio={existingAudio}
                  pendingAudio={!!audioFile}
                  trackSectionsRev={trackSectionsRev}
                />
                  </div>
                )}
              </div>

              {/* Genre tags: used to filter the library when building a setlist */}
              <fieldset className="flex flex-col gap-2 pt-2">
                <legend className="bw-label-sm text-muted-foreground mb-2">{t('Genre')}</legend>
                <div className="flex flex-wrap items-center gap-2">
                  {genresOf([{ genre: [...bandGenres, ...genres].join(',') }]).map((g) => (
                    <Selector
                      key={g}
                      size="md"
                      selected={genres.some((x) => x.toLowerCase() === g.toLowerCase())}
                      onClick={() => toggleGenre(g)}
                    >
                      {g}
                    </Selector>
                  ))}
                  {!showNewGenre && (
                    <Selector size="md" selected={false} onClick={() => setShowNewGenre(true)} className="border-dashed" icon={<Plus className="w-3.5 h-3.5" />}>
                      {t('Genre')}
                    </Selector>
                  )}
                </div>
                {showNewGenre && (
                  <div className="flex items-end gap-2">
                    <PillField
                      label={t('New genre')}
                      hideLabel
                      value={newGenre}
                      onChange={(e) => setNewGenre(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddGenre()}
                      placeholder={t('e.g. Funk, Soul')}
                      autoFocus
                    />
                    <IconButton label={t('Add genre')} icon={<Check />} variant="filled" className="mb-1" onClick={handleAddGenre} />
                  </div>
                )}
              </fieldset>
              {error && <FormError>{error}</FormError>}
            </motion.div>
          )}

          {step === 'extras' && (
            <motion.div
              key="extras"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              className="flex flex-col gap-4"
            >
              <p className="bw-body-md text-muted-foreground">{stepInfo.subtitle}</p>
              {/* Audio */}
              <FileSlot
                label={t('Recording')}
                hint={t('MP3, M4A, WAV · max 50 MB')}
                file={audioFile}
                existing={existingAudio && isStoredSongFile(existingAudio) ? t('Recording uploaded') : undefined}
                onClear={() => {
                  setAudioFile(null);
                  setExistingAudio(undefined);
                }}
              />
              {/* Chart */}
              <FileSlot
                label={t('Chart / sheet music')}
                hint={t('PDF or photo · max 20 MB')}
                file={chartFile}
                existing={existingChart && isStoredSongFile(existingChart) ? t('Chart uploaded') : undefined}
                onClear={() => {
                  setChartFile(null);
                  setExistingChart(undefined);
                }}
              />

              <label className="inline-flex items-center justify-center gap-2 h-12 px-5 rounded-full bg-surface-inverse text-surface-inverse-foreground bw-button-md cursor-pointer active:scale-[0.97] transition-transform">
                <input type="file" multiple accept={songFileAccept()} onChange={handleFileChange} className="hidden" />
                <Plus className="w-[18px] h-[18px]" />
                {t('Choose files')}
              </label>

              <div className="flex items-start gap-3 p-4 rounded-[16px] bg-card">
                <Cloud className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
                <p className="bw-body-sm text-muted-foreground">
                  {cloudParts[0]}<span className="text-foreground">{t('Choose files')}</span>{cloudParts[1]}<span className="text-foreground">{t('Browse')}</span>{cloudParts[2]}
                </p>
              </div>
              <PillField
                type="url"
                label={t('YouTube video')}
                icon={<Youtube className="w-5 h-5" />}
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                placeholder="https://youtube.com/watch?v=…"
              />
              <PillField
                type="url"
                label={t('Sheet music')}
                icon={<FileMusic className="w-5 h-5" />}
                value={chartUrl}
                onChange={(e) => setChartUrl(e.target.value)}
                placeholder={t('URL to PDF or sheet music…')}
              />
              <PillField
                type="url"
                label={t('Chords')}
                icon={<LinkIcon className="w-5 h-5" />}
                value={chordsUrl}
                onChange={(e) => setChordsUrl(e.target.value)}
                placeholder={t('Link to chords (Ultimate Guitar, etc.)')}
              />

              <label className="flex flex-col gap-2 p-4 rounded-[24px] bg-field border border-border focus-within:border-2 focus-within:border-foreground transition-[border-color]">
                <span className="flex items-center gap-2 bw-label-sm text-muted-foreground">
                  <StickyNote className="w-4 h-4" />
                  {t('Notes')}
                </span>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t('Arrangement ideas, key changes…')}
                  rows={4}
                  className="w-full bg-transparent outline-none bw-body-lg text-foreground placeholder:text-muted-foreground/60 min-h-[96px] resize-none"
                />
              </label>

              <label className="flex flex-col gap-2 p-4 rounded-[24px] bg-field border border-border focus-within:border-2 focus-within:border-foreground transition-[border-color]">
                <span className="flex items-center gap-2 bw-label-sm text-muted-foreground">
                  <BookOpen className="w-4 h-4" />
                  {t('Lyrics · text, Markdown or JSON')}
                </span>
                <textarea
                  {...lyricsField}
                  aria-describedby={tooLongNow ? lyricsWarnId : undefined}
                  placeholder={[`# ${t('Verse 1')}`, t('First line…'), '', `[${t('Chorus')}]`, '…'].join('\n')}
                  rows={6}
                  className="w-full bg-transparent outline-none bw-body-lg text-foreground placeholder:text-muted-foreground/60 min-h-[140px] resize-y font-mono text-[15px]"
                />
                <span className="bw-body-sm text-muted-foreground">{t('Read them in the app from the song menu or the player.')}</span>
                <VoicePartsKept lyrics={lyrics} />
              </label>
              {/* Outside the label (not part of the field's name); described by it, announced once. */}
              {tooLongNow && (
                <p id={lyricsWarnId} className="bw-body-sm text-destructive px-4 -mt-2">
                  {lyricsTooLongText(savedLyricsLength(lyrics))}
                </p>
              )}
              <span role="status" className="sr-only">{lyricsAnnounce}</span>
              {lyricsConflict && (
                <div className="flex flex-col gap-3 p-4 rounded-[24px] bg-card">
                  <p role="alert" className="bw-body-md flex gap-3 items-start">
                    <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
                    <span className="min-w-0">
                      {t('Someone else changed these lyrics while you were editing. Your changes are still here, not saved yet.')}
                    </span>
                  </p>
                  <p className="bw-body-sm text-muted-foreground">
                    {t('Load the latest version to see their changes (yours are dropped), or save yours over theirs.')}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <PillButton size="md" variant="outline" fullWidth={false} onClick={loadLatestLyrics} disabled={saving}>
                      {t('Load the latest version')}
                    </PillButton>
                    <PillButton size="md" variant="dark" fullWidth={false} onClick={saveMyLyricsInstead} loading={saving}>
                      {t('Save mine instead')}
                    </PillButton>
                  </div>
                </div>
              )}
              {voiceHints.length > 0 && (
                <div className="flex flex-col gap-2 p-4 rounded-[24px] bg-card -mt-2" role="status">
                  <p className="bw-body-md">
                    {voiceHints.length === 1
                      ? t('1 line looks like backing vocals or all together.')
                      : t('{n} lines look like backing vocals or all together.', { n: voiceHints.length })}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <PillButton size="sm" variant="dark" fullWidth={false} onClick={() => setLyrics(applyVoiceSuggestions(lyrics, voiceHints))}>
                      {t('Mark the voice parts')}
                    </PillButton>
                    <PillButton size="sm" variant="ghost" fullWidth={false} onClick={() => setVoiceHintOff(true)}>
                      {t('Not now')}
                    </PillButton>
                  </div>
                </div>
              )}
              <PillButton size="sm" variant="outline" fullWidth={false} className="self-start -mt-2" icon={<FileText className="w-4 h-4" />} onClick={() => setLyricsImportOpen(true)}>
                {t('Paste or import lyrics')}
              </PillButton>
              <ChordImportSheet
                open={lyricsImportOpen}
                onClose={() => setLyricsImportOpen(false)}
                onPick={handleImport}
                title={title}
                hasLyrics={!!lyrics.trim()}
                initialTab="lyrics"
              />

              {error && <FormError>{error}</FormError>}
            </motion.div>
          )}
        </>
      </div>

      {/* CTA bar */}
      <div className="shrink-0 px-4 pt-3 bg-background flex flex-col gap-2" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
        {duplicateOf && !success && (
          <p className="max-w-2xl mx-auto w-full bw-body-sm text-muted-foreground" role="status">
            {t('“{title}” is already in your library. Save again to add a second copy.', { title: duplicateOf })}
          </p>
        )}
        {/* The optional steps can be skipped: save with what's there. */}
        {step !== 'extras' && !success && (
          <div className="max-w-2xl mx-auto w-full flex justify-center">
            <PillButton variant="ghost" size="sm" fullWidth={false} onClick={handleSubmit} disabled={!canProceed() || saving}>
              {isEdit ? t('Save now') : !isAdmin ? t('Suggest now') : t('Add song now')}
            </PillButton>
          </div>
        )}
        <div className="max-w-2xl mx-auto w-full grid grid-cols-[2fr_3fr] gap-3">
          <PillButton variant="outline" onClick={prevStep} disabled={saving}>
            {step === 'details' ? t('Cancel') : t('Back')}
          </PillButton>
          <PillButton
            onClick={nextStep}
            disabled={!canProceed() || saving}
            loading={saving}
            className={success ? 'bg-success text-success-foreground' : undefined}
            icon={success ? <Check className="w-[18px] h-[18px]" /> : step === 'extras' ? <Disc3 className="w-[18px] h-[18px]" /> : undefined}
          >
            {success ? (
              isEdit ? t('Saved!') : t('Added!')
            ) : step === 'extras' ? (
              isEdit ? t('Save song') : !isAdmin ? t('Suggest a song') : t('Add song')
            ) : (
              <>
                {t('Next')}
                <ArrowUpRight className="w-5 h-5" />
              </>
            )}
          </PillButton>
        </div>
      </div>
    </motion.div>
  );
};

/** One upload slot: the picked file, an already uploaded one, or empty. */
const FileSlot: React.FC<{
  label: string;
  hint: string;
  file: File | null;
  existing?: string;
  onClear: () => void;
}> = ({ label, hint, file, existing, onClear }) => {
  const t = useT();
  return (
  <div className="flex flex-col gap-2">
    <span className="bw-label-sm text-muted-foreground">{label}</span>
    {file || existing ? (
      <div className="flex items-center gap-3 pl-4 pr-1 py-3 rounded-[16px] bg-card">
        <FileText className="w-6 h-6 shrink-0" aria-hidden />
        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span className="bw-body-lg truncate">{file ? file.name : existing}</span>
          <span className="bw-body-sm text-muted-foreground">
            {file ? t('{size} MB · uploads when you save', { size: (file.size / 1024 / 1024).toFixed(1) }) : t('Stored for your band')}
          </span>
        </div>
        <IconButton label={t('Remove {label}', { label: label.toLowerCase() })} icon={<X />} variant="ghost" size="sm" onClick={onClear} />
      </div>
    ) : (
      <div className="flex items-center gap-3 px-4 py-4 rounded-[16px] border-[1.5px] border-dashed border-foreground/25">
        <FileMusic className="w-6 h-6 shrink-0 text-muted-foreground" aria-hidden />
        <span className="bw-body-sm text-muted-foreground">{hint}</span>
      </div>
    )}
  </div>
  );
};
