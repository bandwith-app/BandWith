import React from 'react';
import { Check } from '@/app/components/icons';
import { BwSheet } from '@/app/components/bw/Screen';
import { FormError, PillButton, PillField, Selector } from '@/app/components/bw';
import { UnsavedChangesSheet } from '@/app/components/bw/UnsavedChanges';
import { useT } from '@/lib/i18n';
import { userMessage } from '@/lib/userError';
import { getBandGenres, type Song } from '@/lib/services/songs';
import { genresOf, parseGenres } from '@/lib/songGenres';
import { saveSongEdit, type SongEditPatch } from '@/lib/songEdit';
import type { SongField } from '@/lib/setlistChanges';
import type { SongDetails } from '@/lib/songDetailsSuggestion';
import { TempoKeyTools } from '@/app/components/rehearsal/TempoKeyTools';
import { KeyField } from './KeyField';
import { BPM_IN_ROW, BpmField } from './BpmField';
import { DurationField } from './DurationField';

/*
 * Song info in a sheet (title, artist, key, BPM, length, genre, status), for
 * the places that edit those details on their own: a member's key / tempo /
 * length suggestion under review (SongSuggestionsView). The song page edits
 * everything in its Editor (SongEditor, Dec 20 feedback block 3).
 */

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
    opts?: { lyricsBase?: string | null; chartBase?: unknown; tell?: (fields: SongField[]) => void; after?: (saved: Song) => Promise<Song | void> | Song | void },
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
  /** The band isn't told by the save: called with what changed, to tell it later. */
  onTell?: (fields: SongField[]) => void;
}> = ({ song, open, onClose, onSaved, onSetStatus, initial, overline, onTell }) => {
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
        tell: onTell,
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
        <BpmField className={BPM_IN_ROW} value={bpm} onChange={setBpm} />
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
