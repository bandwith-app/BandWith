import React from 'react';
import { AlertTriangle, BookOpen, Check, Edit3, FileMusic, FileText, Link as LinkIcon, Mic, Minus, Music2, Plus, RotateCcw, StickyNote, Upload, X, Youtube } from '@/app/components/icons';
import { BwSheet } from '@/app/components/bw/Screen';
import { FormError, IconButton, PillButton, PillField, Selector } from '@/app/components/bw';
import { UnsavedChangesSheet } from '@/app/components/bw/UnsavedChanges';
import { cn } from '@/app/components/ui/utils';
import { intlLocale, useT } from '@/lib/i18n';
import { userMessage } from '@/lib/userError';
import { getBandGenres, type Song } from '@/lib/services/songs';
import { classifySongFile, isStoredSongFile, prepareSongFile, removeSongFiles, safeHttpsUrl, songFileAccept, uploadSongFile } from '@/lib/services/songFiles';
import { linkFields } from '@/lib/services/quickAddSong';
import { genresOf, parseGenres } from '@/lib/songGenres';
import { normalizeLyrics } from '@/lib/songFormat';
import { lyricsTooLong, MAX_LYRICS_LENGTH, savedLyricsLength } from '@/lib/songPayload';
import { asSongChart, keyLabel, type SongChart } from '@/lib/ireal';
import { foldSemitones, parseKey, prefersFlats, semitoneLabel, transposeChart, transposeKey, transposeLyrics } from '@/lib/transpose';
import { applyVoiceSuggestions } from '@/lib/voiceParts';
import type { ImportedSong } from '@/lib/songImport';
import { joinChordsLink, saveSongEdit, splitChordsLink, type SongEditPatch } from '@/lib/songEdit';
import type { SongDetails } from '@/lib/songDetailsSuggestion';
import { IrealImportField } from '@/app/components/rehearsal/IrealImportField';
import { AnalyzeAudioSheet } from './AnalyzeAudio';
import { chordAnalyzerOn } from '@/lib/chordAnalyzer/flag';
import { TempoKeyTools } from '@/app/components/rehearsal/TempoKeyTools';
import { openChordEditor } from './ChordEditor';
import { useVoiceSuggestions } from './useVoiceSuggestions';
import { useVoiceSafeText, VoicePartsKept } from './VoiceSafeText';
import { KeyField } from './KeyField';
import { BpmField } from './BpmField';
import { DurationField } from './DurationField';

/*
 * The song page's sections, each edited in its own sheet and saved there
 * (song editor redesign, 12-15): one save model, the old 3-step form's jobs
 * split by what they are for.
 *   Info             · title, artist, key, BPM, duration, genre, status
 *   Lyrics & chords  · the one home for chords: lyrics with chords in them,
 *                      the chord chart, the import, transpose for the band
 *   Audio & files    · recording and chart (a file or a link each, never one
 *                      silently replacing the other), YouTube, Spotify, a
 *                      chords link
 *   Band notes       · the notes the whole band reads
 */

export type SongSection = 'info' | 'lyrics' | 'files' | 'notes';

/** A section's sheet: Save writes it; closing with changes asks first. */
const EditSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  overline: string;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  error: string | null;
  children: React.ReactNode;
  testId: string;
}> = ({ open, onClose, title, overline, dirty, saving, onSave, error, children, testId }) => {
  const t = useT();
  const [asking, setAsking] = React.useState(false);
  const requestClose = () => {
    if (saving) return;
    if (dirty) setAsking(true);
    else onClose();
  };
  return (
    <>
      <BwSheet
        open={open}
        onClose={requestClose}
        tone="light"
        overline={overline}
        title={title}
        zIndex={120}
        footer={
          <PillButton onClick={onSave} disabled={!dirty || saving} loading={saving} icon={<Check className="w-[18px] h-[18px]" />}>
            {t('Save')}
          </PillButton>
        }
      >
        <div className="flex flex-col gap-4" data-testid={testId}>
          {/* Locked while saving (the status write included): an edit typed then would be dropped by the close (Codex audit c 12-18, #8). */}
          <fieldset disabled={saving} aria-busy={saving || undefined} className="contents">
            {children}
          </fieldset>
          {error && <FormError>{error}</FormError>}
        </div>
      </BwSheet>
      <UnsavedChangesSheet
        open={asking}
        title={t('Save your changes?')}
        saving={saving}
        onSave={() => {
          setAsking(false);
          onSave();
        }}
        onDiscard={() => {
          setAsking(false);
          onClose();
        }}
        onKeepEditing={() => setAsking(false)}
      />
    </>
  );
};

/**
 * Saves a patch, then closes; the page and the lists get the saved song.
 * The sheet stays busy until the whole save is done (the status written in `after` included), and a
 * save that ends after the sheet was closed or opened again closes nothing: the editor open by then
 * (another section, or a new opening of this one) keeps its unsaved text (Codex re-audit 12-18, #8).
 */
function useSectionSave(song: Song, onSaved: (song: Song) => void, onClose: () => void, open: boolean) {
  const t = useT();
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  /** Bumped at every opening and closing (and song switch): a save only acts on the opening it started in. */
  const opening = React.useRef(0);
  React.useEffect(() => {
    opening.current += 1;
  }, [open, song.id]);
  const run = async (
    patch: SongEditPatch,
    /** after: runs once saved; the song it returns (if any) is the one handed back (a status written there). */
    opts?: { lyricsBase?: string | null; chartBase?: unknown; after?: (saved: Song) => Promise<Song | void> | Song | void },
  ) => {
    const mine = opening.current;
    const same = () => opening.current === mine;
    setSaving(true);
    setError(null);
    try {
      const res = await saveSongEdit(song, patch, opts);
      if (res.error) {
        if (same()) setError(userMessage(res.error, t('Could not save the song.')));
        return res;
      }
      if (res.conflict !== undefined) return res;
      if (res.stale) {
        if (same()) setError(t('Someone changed this song while you were editing. Close it and open it again to get the latest version, then save again.'));
        return res;
      }
      if (res.saved) {
        const after = await opts?.after?.(res.saved);
        onSaved(after || res.saved);
      }
      if (same()) onClose();
      return res;
    } finally {
      setSaving(false);
    }
  };
  return { saving, setSaving, error, setError, run };
}

// ─────────────────────────────────────────────────────────── Info ──

export const SongInfoSheet: React.FC<{
  song: Song;
  open: boolean;
  onClose: () => void;
  onSaved: (song: Song) => void;
  /** Ready / Learning, as the repertoire sets it (its own write and notices). Without it, no status row (a suggestion's review sets it). */
  onSetStatus?: (song: Song, status: Song['status']) => Promise<boolean | void> | boolean | void;
  /** Values to start from instead of the song's (a member's key / tempo / length suggestion). */
  initial?: SongDetails | null;
  overline?: string;
}> = ({ song, open, onClose, onSaved, onSetStatus, initial, overline }) => {
  const t = useT();
  const [title, setTitle] = React.useState('');
  const [artist, setArtist] = React.useState('');
  const [key, setKey] = React.useState('');
  const [bpm, setBpm] = React.useState('');
  const [duration, setDuration] = React.useState<number | undefined>(undefined);
  const [genres, setGenres] = React.useState<string[]>([]);
  const [bandGenres, setBandGenres] = React.useState<string[]>([]);
  const [newGenre, setNewGenre] = React.useState('');
  const [status, setStatus] = React.useState<Song['status']>('ready');
  const save = useSectionSave(song, onSaved, onClose, open);

  React.useEffect(() => {
    if (!open) return;
    setTitle(song.title || '');
    setArtist(song.artist || '');
    const from = { key: song.key || '', bpm: song.bpm ?? null, duration_seconds: song.duration_seconds ?? null, ...(initial ?? {}) };
    setKey(from.key || '');
    setBpm(from.bpm ? String(from.bpm) : '');
    setDuration(from.duration_seconds && from.duration_seconds > 0 ? from.duration_seconds : undefined);
    setGenres(parseGenres(song.genre));
    setNewGenre('');
    setStatus(song.status);
    save.setError(null);
    let live = true;
    void getBandGenres(song.band_id)
      .then((rows) => live && setBandGenres(genresOf(rows)))
      .catch(() => live && setBandGenres([]));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening
  }, [open, song.id]);

  const typedGenres = parseGenres(newGenre);
  const allGenres = parseGenres([...genres, ...typedGenres].join(','));
  const dirty =
    title !== (song.title || '') ||
    artist !== (song.artist || '') ||
    key !== (song.key || '') ||
    bpm !== (song.bpm ? String(song.bpm) : '') ||
    (duration ?? 0) !== (song.duration_seconds || 0) ||
    allGenres.join(',').toLowerCase() !== parseGenres(song.genre).join(',').toLowerCase() ||
    (!!onSetStatus && status !== song.status);

  const toggleGenre = (g: string) =>
    setGenres((prev) => (prev.some((x) => x.toLowerCase() === g.toLowerCase()) ? prev.filter((x) => x.toLowerCase() !== g.toLowerCase()) : [...prev, g]));

  const submit = () => {
    if (!title.trim()) {
      save.setError(t('Song title is required'));
      return;
    }
    void save.run(
      { title, artist, key, bpm, durationSeconds: duration ?? 0, genres: allGenres },
      {
        // The status is written by the repertoire (its own write and notices); the song handed back
        // carries it, or the page and the list would put the old one back (Codex final audit 12-18, #17).
        after: async (saved) => {
          if (!onSetStatus || status === song.status) return;
          const ok = await onSetStatus(saved, status);
          return ok === false ? saved : { ...saved, status };
        },
      },
    );
  };

  return (
    <EditSheet open={open} onClose={onClose} overline={overline ?? song.title} title={t('Song info')} dirty={dirty} saving={save.saving} onSave={submit} error={save.error} testId="song-info-sheet">
      <PillField label={t('Song title *')} value={title} onChange={(e) => setTitle(e.target.value)} autoComplete="off" />
      <PillField label={t('Original artist')} value={artist} onChange={(e) => setArtist(e.target.value)} autoComplete="off" />
      <div className="grid grid-cols-3 gap-2 items-start">
        <KeyField label={t('Key')} value={key} onChange={setKey} />
        <BpmField value={bpm} onChange={setBpm} />
        <DurationField seconds={duration} onChange={setDuration} />
      </div>
      <TempoKeyTools tapless bpm={bpm} onBpm={(v) => setBpm(v.slice(0, 3))} audioFile={null} storedAudio={song.audio_url || undefined} canTranspose={false} moved={0} onTranspose={() => {}} />
      <fieldset className="flex flex-col gap-2">
        <legend className="bw-label-sm text-muted-foreground mb-2">{t('Genre')}</legend>
        <div className="flex flex-wrap items-center gap-2">
          {genresOf([{ genre: [...bandGenres, ...genres].join(',') }]).map((g) => (
            <Selector key={g} size="md" selected={genres.some((x) => x.toLowerCase() === g.toLowerCase())} onClick={() => toggleGenre(g)}>
              {g}
            </Selector>
          ))}
        </div>
        <PillField label={t('New genre')} hideLabel value={newGenre} onChange={(e) => setNewGenre(e.target.value)} placeholder={t('e.g. Funk, Soul')} />
      </fieldset>
      {onSetStatus && (
      <fieldset className="flex flex-col gap-2">
        <legend className="bw-label-sm text-muted-foreground mb-2">{t('Status')}</legend>
        <div className="flex flex-wrap gap-2">
          {(['ready', 'learning', ...(song.status === 'suggested' ? (['suggested'] as const) : [])] as Song['status'][]).map((s) => (
            <Selector key={s} size="md" selected={status === s} onClick={() => setStatus(s)} icon={status === s ? <Check className="w-3.5 h-3.5" /> : undefined}>
              {s === 'ready' ? t('Ready') : s === 'learning' ? t('Learning') : t('Suggested')}
            </Selector>
          ))}
        </div>
      </fieldset>
      )}
    </EditSheet>
  );
};

// ───────────────────────────────────────────────── Lyrics & chords ──

/** Transpose for the band: the key, the chord chart and the lyrics' chords move together (admins). */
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

export const SongLyricsSheet: React.FC<{
  song: Song;
  open: boolean;
  onClose: () => void;
  onSaved: (song: Song) => void;
  /** Opened with the import sheet showing (an empty song's "Add lyrics & chords"). */
  startWithImport?: boolean;
}> = ({ song, open, onClose, onSaved }) => {
  const t = useT();
  const [lyrics, setLyrics] = React.useState('');
  const [chart, setChart] = React.useState<SongChart | null>(null);
  const [chartTouched, setChartTouched] = React.useState(false);
  const [key, setKey] = React.useState('');
  const [moved, setMoved] = React.useState(0);
  const [voiceHintOff, setVoiceHintOff] = React.useState(false);
  const [conflict, setConflict] = React.useState<{ stored: string | null } | null>(null);
  // Chord analyzer prototype (local dev flag): a chart found in a recording is
  // saved only over the chart stored when the sheet opened (compare-and-swap
  // on updated_at, saveSongIfChartUnchanged; 189 guards the lyrics only).
  // Undo puts back the chart the sheet had before.
  const [analyzeOpen, setAnalyzeOpen] = React.useState(false);
  const [beforeAnalysis, setBeforeAnalysis] = React.useState<{ chart: SongChart | null; touched: boolean } | null>(null);
  /** songs.chord_chart as stored when the sheet opened. */
  const chartBaseRef = React.useRef<unknown>(null);
  /** The lyrics as stored when the sheet opened: written only over these (189). */
  const baseRef = React.useRef<string | null>(null);
  const lyricsField = useVoiceSafeText(lyrics, setLyrics);
  const voiceHints = useVoiceSuggestions(lyrics, voiceHintOff);
  const save = useSectionSave(song, onSaved, onClose, open);

  const fill = (s: Song) => {
    setLyrics(s.lyrics || '');
    setChart(asSongChart(s.chord_chart));
    setChartTouched(false);
    setBeforeAnalysis(null);
    chartBaseRef.current = s.chord_chart ?? null;
    setKey(s.key || '');
    setMoved(0);
    setConflict(null);
    baseRef.current = s.lyrics ?? null;
  };
  React.useEffect(() => {
    if (!open) return;
    fill(song);
    save.setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening
  }, [open, song.id]);

  const lyricsChanged = lyrics !== (song.lyrics || '');
  const analyzed = chart?.source === 'audio-analysis';
  const dirty = lyricsChanged || chartTouched || key !== (song.key || '');
  const tooLong = lyricsChanged && lyricsTooLong(lyrics);
  const tooLongText = t('The lyrics are too long to save: {count} characters, the limit is {max}. Shorten them, the full text stays here.', {
    count: savedLyricsLength(lyrics).toLocaleString(intlLocale()),
    max: MAX_LYRICS_LENGTH.toLocaleString(intlLocale()),
  });

  const handleChart = (c: SongChart | null) => {
    setChart(c);
    setChartTouched(true);
    if (c?.key && !key.trim()) setKey(keyLabel(c.key) || '');
  };
  const handleImport = (imp: ImportedSong) => {
    if (imp.chart) handleChart(imp.chart);
    if (imp.lyrics) setLyrics(imp.lyrics);
    if (!key.trim() && imp.key) setKey(imp.key.slice(0, 8));
  };
  const transpose = (by: number) => {
    const flats = prefersFlats(key || keyLabel(chart?.key), by);
    if (parseKey(key)) setKey(transposeKey(key, by));
    if (chart) {
      setChart(transposeChart(chart, by));
      setChartTouched(true);
    }
    if (lyrics) setLyrics(transposeLyrics(lyrics, by, flats));
    setMoved((n) => foldSemitones(n + by));
  };
  const canTranspose = !!parseKey(key) || !!chart || /\[[A-G][^\]\s]{0,15}\]/.test(lyrics);

  const submit = async () => {
    if (tooLong) {
      save.setError(tooLongText);
      return;
    }
    const res = await save.run(
      {
        ...(lyricsChanged ? { lyrics: normalizeLyrics(lyrics) } : {}),
        ...(chartTouched ? { chordChart: { value: chart } } : {}),
        key,
      },
      // Any chart change (analyzed, imported, transposed, removed) lands only over the chart the sheet
      // opened with: another admin's chart saved meanwhile is never overwritten (Codex final audit 12-18, #9).
      { lyricsBase: baseRef.current, ...(chartTouched ? { chartBase: chartBaseRef.current } : {}) },
    );
    if (res.conflict !== undefined) setConflict({ stored: res.conflict });
  };

  return (
    <EditSheet open={open} onClose={onClose} overline={song.title} title={t('Lyrics & chords')} dirty={dirty} saving={save.saving} onSave={() => void submit()} error={save.error} testId="song-lyrics-sheet">
      <IrealImportField
        chart={chart}
        onChange={handleChart}
        onImport={handleImport}
        title={song.title}
        artist={song.artist || ''}
        lyrics={lyrics}
        onRemoveLyrics={() => setLyrics('')}
      />
      {analyzed && beforeAnalysis && (
        <div className="flex flex-col gap-2 p-4 rounded-[24px] bg-card -mt-2" role="status" data-analysis-preview>
          <p className="bw-body-md">{t('New chords from your recording. Save to keep them.')}</p>
          <PillButton
            size="sm"
            variant="outline"
            fullWidth={false}
            className="self-start"
            icon={<RotateCcw className="w-4 h-4" />}
            onClick={() => {
              setChart(beforeAnalysis.chart);
              setChartTouched(beforeAnalysis.touched);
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
            title={song.title}
            bpm={song.bpm}
            timeSignature={song.time_signature}
            hasChart={!!chart}
            onApply={(c) => {
              setBeforeAnalysis((b) => b ?? { chart, touched: chartTouched });
              setChart(c);
              setChartTouched(true);
            }}
          />
        </>
      )}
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
        <VoicePartsKept lyrics={lyrics} />
      </label>
      {tooLong && <p className="bw-body-sm text-destructive px-4 -mt-2">{tooLongText}</p>}
      {voiceHints.length > 0 && (
        <div className="flex flex-col gap-2 p-4 rounded-[24px] bg-card -mt-2" role="status">
          <p className="bw-body-md">
            {voiceHints.length === 1 ? t('1 line looks like backing vocals or all together.') : t('{n} lines look like backing vocals or all together.', { n: voiceHints.length })}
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
      {canTranspose && <TransposeForBand moved={moved} onMove={transpose} />}
      {!!song.lyrics?.trim() && !dirty && (
        <PillButton
          size="md"
          variant="outline"
          fullWidth={false}
          className="self-start"
          icon={<Music2 className="w-4 h-4" />}
          onClick={() => {
            onClose();
            openChordEditor(song.id);
          }}
        >
          {t('Place chords line by line')}
        </PillButton>
      )}
      {conflict && (
        <div className="flex flex-col gap-3 p-4 rounded-[24px] bg-card">
          <p role="alert" className="bw-body-md flex gap-3 items-start">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
            <span className="min-w-0">{t('Someone else changed these lyrics while you were editing. Your changes are still here, not saved yet.')}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            <PillButton
              size="md"
              variant="outline"
              fullWidth={false}
              onClick={() => {
                fill({ ...song, lyrics: conflict.stored ?? undefined });
              }}
            >
              {t('Load the latest version')}
            </PillButton>
            <PillButton
              size="md"
              variant="dark"
              fullWidth={false}
              loading={save.saving}
              onClick={() => {
                baseRef.current = conflict.stored;
                setConflict(null);
                void submit();
              }}
            >
              {t('Save mine instead')}
            </PillButton>
          </div>
        </div>
      )}
    </EditSheet>
  );
};

// ───────────────────────────────────────────────── Audio & files ──

type Slot = { ref: string | null; file: File | null; link: string };

const slotOf = (ref: string | null | undefined): Slot => ({
  ref: ref && isStoredSongFile(ref) ? ref : null,
  file: null,
  link: ref && !isStoredSongFile(ref) ? ref : '',
});

/** A recording or a chart: an uploaded file, a link, or empty; tappable to add or replace. */
const FileOrLinkSlot: React.FC<{
  label: string;
  hint: string;
  icon: React.ReactNode;
  value: Slot;
  onChange: (v: Slot) => void;
  onPickFile: () => void;
  linkLabel: string;
  storedLabel: string;
  testId: string;
}> = ({ label, hint, icon, value, onChange, onPickFile, linkLabel, storedLabel, testId }) => {
  const t = useT();
  const [linkOpen, setLinkOpen] = React.useState(!!value.link);
  React.useEffect(() => setLinkOpen((o) => o || !!value.link), [value.link]);
  const hasFile = !!value.file || !!value.ref;
  // Never one silently replacing the other: said before the save.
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
      ) : (
        <button type="button" onClick={() => setLinkOpen(true)} className="self-start min-h-9 bw-button-sm text-accent">
          {t('Or paste a link')}
        </button>
      )}
      {replacing && <p className="bw-body-sm text-muted-foreground" role="status">{value.file ? t('The new file replaces what is there now when you save.') : t('The link replaces the uploaded file when you save.')}</p>}
    </div>
  );
};

const spotifyLink = (id?: string | null) => (id ? `https://open.spotify.com/track/${id}` : '');

export const SongFilesSheet: React.FC<{
  song: Song;
  open: boolean;
  onClose: () => void;
  onSaved: (song: Song) => void;
}> = ({ song, open, onClose, onSaved }) => {
  const t = useT();
  const [audio, setAudio] = React.useState<Slot>(slotOf(null));
  const [chart, setChart] = React.useState<Slot>(slotOf(null));
  const [youtube, setYoutube] = React.useState('');
  const [spotify, setSpotify] = React.useState('');
  const [chordsUrl, setChordsUrl] = React.useState('');
  /** A song with no BPM gets the one in a newly picked recording, if the admin uses it. */
  const [bpm, setBpm] = React.useState('');
  const pickFor = React.useRef<'audio' | 'chart'>('audio');
  const fileInput = React.useRef<HTMLInputElement>(null);
  const save = useSectionSave(song, onSaved, onClose, open);
  const stored = splitChordsLink(song.notes);

  React.useEffect(() => {
    if (!open) return;
    setAudio(slotOf(song.audio_url));
    setChart(slotOf(song.chart_url));
    setYoutube(song.youtube_url || '');
    setSpotify(spotifyLink(song.spotify_id));
    setChordsUrl(stored.chordsUrl);
    setBpm(song.bpm ? String(song.bpm) : '');
    save.setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening
  }, [open, song.id]);

  const slotValue = (s: Slot) => (s.file ? '\u0000file' : s.link.trim() || s.ref || null);
  const dirty =
    slotValue(audio) !== (song.audio_url || null) ||
    slotValue(chart) !== (song.chart_url || null) ||
    youtube.trim() !== (song.youtube_url || '') ||
    spotify.trim() !== spotifyLink(song.spotify_id) ||
    chordsUrl.trim() !== stored.chordsUrl ||
    bpm !== (song.bpm ? String(song.bpm) : '');

  const pick = (which: 'audio' | 'chart') => {
    pickFor.current = which;
    fileInput.current?.click();
  };
  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const p = await prepareSongFile(f);
    if (p.error !== null) {
      save.setError(p.error);
      return;
    }
    save.setError(null);
    // The file goes where it belongs, whichever slot was tapped.
    const kind = classifySongFile(p.file) ?? pickFor.current;
    if (kind === 'audio') setAudio((s) => ({ ...s, file: p.file }));
    else setChart((s) => ({ ...s, file: p.file }));
  };

  const submit = async () => {
    const bad = (v: string) => !!v.trim() && !safeHttpsUrl(v);
    if (bad(audio.link) || bad(chart.link) || bad(youtube) || bad(chordsUrl)) {
      save.setError(t('Links must start with https://'));
      return;
    }
    const spot = spotify.trim() ? linkFields(spotify) : {};
    if (spotify.trim() && !spot.spotify_id) {
      save.setError(t('Paste a Spotify track link, like https://open.spotify.com/track/…'));
      return;
    }
    const uploaded: string[] = [];
    save.setSaving(true);
    try {
      const up = async (file: File) => {
        const r = await uploadSongFile(song.band_id, file);
        if (r.error) throw r.error;
        uploaded.push(r.ref);
        return r.ref;
      };
      const audioRef = audio.file ? await up(audio.file) : safeHttpsUrl(audio.link) ?? audio.ref;
      const chartRef = chart.file ? await up(chart.file) : safeHttpsUrl(chart.link) ?? chart.ref;
      save.setSaving(false);
      const res = await save.run({
        audioUrl: audioRef ?? null,
        chartUrl: chartRef ?? null,
        youtubeUrl: safeHttpsUrl(youtube) ?? null,
        spotifyId: spot.spotify_id ?? null,
        notes: joinChordsLink(stored.notes, chordsUrl, t('Chords')),
        ...(bpm !== (song.bpm ? String(song.bpm) : '') ? { bpm } : {}),
      });
      if (res.error && uploaded.length) await removeSongFiles(uploaded);
    } catch (err) {
      save.setSaving(false);
      if (uploaded.length) await removeSongFiles(uploaded);
      save.setError(userMessage(err, t('Could not save the song.')));
    }
  };

  return (
    <EditSheet open={open} onClose={onClose} overline={song.title} title={t('Audio & files')} dirty={dirty} saving={save.saving} onSave={() => void submit()} error={save.error} testId="song-files-sheet">
      <FileOrLinkSlot
        testId="slot-recording"
        label={t('Recording')}
        hint={t('MP3, M4A, WAV · max 50 MB')}
        icon={<Mic className="w-6 h-6" />}
        value={audio}
        onChange={setAudio}
        onPickFile={() => pick('audio')}
        linkLabel={t('Recording link')}
        storedLabel={t('Recording uploaded')}
      />
      {/* A recording picked for a song with no BPM: the one in it is proposed (live-ready songs §6). */}
      {audio.file && !song.bpm && (
        <TempoKeyTools tapless bpm={bpm} onBpm={(v) => setBpm(v.slice(0, 3))} audioFile={audio.file} canTranspose={false} moved={0} onTranspose={() => {}} />
      )}
      <FileOrLinkSlot
        testId="slot-chart"
        label={t('Chart / sheet music')}
        hint={t('PDF or photo · max 20 MB')}
        icon={<FileMusic className="w-6 h-6" />}
        value={chart}
        onChange={setChart}
        onPickFile={() => pick('chart')}
        linkLabel={t('Sheet music link')}
        storedLabel={t('Chart uploaded')}
      />
      <input ref={fileInput} type="file" accept={songFileAccept()} onChange={(e) => void handleFile(e)} className="hidden" aria-hidden tabIndex={-1} data-files-input />
      <PillField type="url" label={t('YouTube video')} icon={<Youtube className="w-5 h-5" />} value={youtube} onChange={(e) => setYoutube(e.target.value)} placeholder="https://youtube.com/watch?v=…" />
      <PillField type="url" label={t('Spotify')} icon={<Music2 className="w-5 h-5" />} value={spotify} onChange={(e) => setSpotify(e.target.value)} placeholder="https://open.spotify.com/track/…" />
      <PillField type="url" label={t('Chords link')} icon={<LinkIcon className="w-5 h-5" />} value={chordsUrl} onChange={(e) => setChordsUrl(e.target.value)} placeholder={t('Link to chords (Ultimate Guitar, etc.)')} />
    </EditSheet>
  );
};

// ───────────────────────────────────────────────────── Band notes ──

export const SongNotesSheet: React.FC<{
  song: Song;
  open: boolean;
  onClose: () => void;
  onSaved: (song: Song) => void;
}> = ({ song, open, onClose, onSaved }) => {
  const t = useT();
  const stored = splitChordsLink(song.notes);
  const [notes, setNotes] = React.useState('');
  const save = useSectionSave(song, onSaved, onClose, open);
  React.useEffect(() => {
    if (open) {
      setNotes(stored.notes);
      save.setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening
  }, [open, song.id]);
  const dirty = notes.trim() !== stored.notes;
  return (
    <EditSheet
      open={open}
      onClose={onClose}
      overline={song.title}
      title={t('Band notes')}
      dirty={dirty}
      saving={save.saving}
      onSave={() => void save.run({ notes: joinChordsLink(notes, stored.chordsUrl, t('Chords')) })}
      error={save.error}
      testId="song-notes-sheet"
    >
      <label className="flex flex-col gap-2 p-4 rounded-[24px] bg-field border border-border focus-within:border-2 focus-within:border-foreground transition-[border-color]">
        <span className="flex items-center gap-2 bw-label-sm text-muted-foreground">
          <StickyNote className="w-4 h-4" />
          {t('Band notes')}
        </span>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={t('Arrangement ideas, key changes…')}
          rows={6}
          className="w-full bg-transparent outline-none bw-body-lg text-foreground placeholder:text-muted-foreground/60 min-h-[140px] resize-y"
        />
        <span className="bw-body-sm text-muted-foreground">{t('Everyone in the band reads these.')}</span>
      </label>
    </EditSheet>
  );
};

/** A section's heading on the song page, with its pencil for admins. */
export const SectionHead: React.FC<{
  title: string;
  onEdit?: () => void;
  editLabel?: string;
  /** Which section the pencil edits (data-section-edit, for tests and the Academy). */
  section?: string;
  className?: string;
  children?: React.ReactNode;
}> = ({ title, onEdit, editLabel, section, className, children }) => (
  <div className={cn('flex items-center gap-2 min-h-11', className)}>
    <h3 className="bw-label-md flex-1 min-w-0 truncate">{title}</h3>
    {children}
    {onEdit && <IconButton label={editLabel ?? title} icon={<Edit3 />} variant="outline" size="sm" onClick={onEdit} data-section-edit={section ?? ''} />}
  </div>
);
