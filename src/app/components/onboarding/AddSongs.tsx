import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowUpRight,
  Search,
  Plus,
  X,
  Music,
  Upload,
  Music2,
} from '@/app/components/icons';
import { useOnboarding, OnboardingSong } from '@/lib/OnboardingContext';
import { analyzeSongList, decodeSongListBytes, SONG_LIST_ACCEPT } from '@/lib/songListImport';
import { findIrealLink, findIrealLinkInHtml, keyLabel, parseIrealLink } from '@/lib/ireal';
import { DurationField, durationSeconds } from '@/app/components/songs/DurationField';
import { KeyField } from '@/app/components/songs/KeyField';
import { AuthScreen, Kicker, PillButton, PillField } from '@/app/components/bw/Form';
import { ChoicePill, OnboardingSheet, WizardTop, wizardStep, CLOCK_CLEAR_END } from './OnboardingChrome';
import { useSheetDrag } from '@/app/components/bw/useSheetDrag';
import { useT } from '@/lib/i18n';
import { useCatalogSearch } from '@/app/components/songs/CatalogSuggestions';
import { catalogKey } from '@/lib/songCatalog';

// Popular songs suggestions (would come from API in production)
const SUGGESTED_SONGS: OnboardingSong[] = [
  {
    id: 's1',
    title: 'Superstition',
    artist: 'Stevie Wonder',
    duration: 225,
    bpm: 95,
    key: 'Eb',
  },
  {
    id: 's2',
    title: 'Billie Jean',
    artist: 'Michael Jackson',
    duration: 294,
    bpm: 117,
    key: 'F#m',
  },
  {
    id: 's3',
    title: 'I Feel Good',
    artist: 'James Brown',
    duration: 165,
    bpm: 145,
    key: 'D',
  },
  {
    id: 's4',
    title: 'September',
    artist: 'Earth, Wind & Fire',
    duration: 215,
    bpm: 126,
    key: 'A',
  },
  {
    id: 's5',
    title: 'Valerie',
    artist: 'Amy Winehouse',
    duration: 213,
    bpm: 100,
    key: 'Eb',
  },
  {
    id: 's6',
    title: 'Uptown Funk',
    artist: 'Bruno Mars',
    duration: 270,
    bpm: 115,
    key: 'Dm',
  },
];

interface AddSongsProps {
  onBack: () => void;
  onComplete: () => void;
  closeModalRef?: React.MutableRefObject<(() => boolean) | null>;
}

export const AddSongs: React.FC<AddSongsProps> = ({
  onBack,
  onComplete,
  closeModalRef,
}) => {
  const t = useT();
  const importDrag = useSheetDrag(() => setShowImportModal(false));
  const addDrag = useSheetDrag(() => setShowAddModal(false));
  const { songs, addSong, removeSong, addSongs, path } = useOnboarding();

  const [searchQuery, setSearchQuery] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showAllSongs, setShowAllSongs] = useState(false);

  useEffect(() => {
    if (closeModalRef) {
      closeModalRef.current = () => {
        if (showAddModal) {
          setShowAddModal(false);
          return true;
        }
        if (showImportModal) {
          setShowImportModal(false);
          return true;
        }
        return false;
      };
    }
    return () => {
      if (closeModalRef) closeModalRef.current = null;
    };
  }, [showAddModal, showImportModal, closeModalRef]);

  // Custom song form
  const [customSong, setCustomSong] = useState<Partial<OnboardingSong>>({});
  const [durMin, setDurMin] = useState('');
  const [durSec, setDurSec] = useState('');

  const formatDuration = (seconds?: number) => {
    if (!seconds) return '--:--';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const isSongAdded = (id: string) => songs.some((s) => s.id === id);

  const toggleSuggestion = (song: OnboardingSong) => {
    if (isSongAdded(song.id)) {
      removeSong(song.id);
    } else {
      addSong({ source: 'catalog', ...song });
    }
  };

  const [importMessage, setImportMessage] = useState<string | null>(null);

  const [pastedList, setPastedList] = useState('');

  const importedMessage = (count: number, skipped: number) =>
    skipped === 0
      ? count === 1
        ? t('Imported {count} song.', { count })
        : t('Imported {count} songs.', { count })
      : count === 1
        ? t('Imported {count} new song ({skipped} already in your list).', { count, skipped })
        : t('Imported {count} new songs ({skipped} already in your list).', { count, skipped });

  /**
   * One way in for a file and for pasted text (owner 12-15, L5): an iReal Pro
   * playlist (a link, or the HTML file iReal Pro shares) brings its songs with
   * their chord charts; anything else is read as a song list, one per line.
   * Songs already picked are left out; each new one can still be removed.
   * Returns whether anything was added.
   */
  const ingestText = (text: string, html = false): boolean => {
    const link = html ? findIrealLinkInHtml(text) : findIrealLink(text);
    if (link) {
      let charts;
      try {
        charts = parseIrealLink(link).songs;
      } catch {
        setImportMessage(t('That iReal Pro link has no songs we can read.'));
        return false;
      }
      const known = new Set(songs.map((x) => x.title.trim().toLowerCase()));
      const fresh = charts.filter((c) => {
        const k = c.title.trim().toLowerCase();
        if (known.has(k)) return false;
        known.add(k);
        return true;
      });
      const stamp = Date.now();
      addSongs(
        fresh.map((c, i) => ({
          id: `ireal-${stamp}-${i}`,
          title: c.title,
          artist: c.composer,
          key: keyLabel(c.key),
          bpm: c.bpm,
          chart: c,
          source: 'import' as const,
        })),
      );
      setImportMessage(importedMessage(fresh.length, charts.length - fresh.length));
      return fresh.length > 0;
    }
    // One title per line, junk lines skipped, songs already picked left out.
    const list = analyzeSongList(text, songs);
    const fresh = list.songs;
    const total = fresh.length + list.duplicates.length;
    if (total === 0) {
      setImportMessage(t('No songs found. Use one song per line or a CSV with a “title” column.'));
      return false;
    }
    const stamp = Date.now();
    addSongs(
      fresh.map((p, i) => ({
        id: `import-${stamp}-${i}`,
        title: p.title,
        artist: p.artist,
        key: p.key,
        bpm: p.bpm,
        duration: p.duration,
        genre: p.genre,
        source: 'import' as const,
      })),
    );
    setImportMessage(importedMessage(fresh.length, total - fresh.length));
    return fresh.length > 0;
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setImportMessage(t('That file is too large for a song list (max 2 MB).'));
      return;
    }
    const text = decodeSongListBytes(await file.arrayBuffer());
    ingestText(text, /\.html?$/i.test(file.name) || /^\s*<(!doctype|html)/i.test(text));
  };

  const handleAddPasted = () => {
    if (!pastedList.trim()) return;
    if (ingestText(pastedList)) setPastedList('');
  };

  const handleAddCustomSong = () => {
    if (!customSong.title?.trim()) return;

    addSong({
      id: `custom-${Date.now()}`,
      title: customSong.title.trim(),
      artist: customSong.artist?.trim(),
      duration: durationSeconds(durMin, durSec),
      bpm: customSong.bpm,
      key: customSong.key,
      source: 'manual',
    });

    setCustomSong({});
    setDurMin('');
    setDurSec('');
    setShowAddModal(false);
  };

  const handleSubmit = async () => {
    setIsSubmitting(true);
    await new Promise((resolve) => setTimeout(resolve, 300));
    setIsSubmitting(false);
    onComplete();
  };

  // Skip = start with an empty repertoire; drop anything picked so far.
  const handleSkip = () => {
    songs.forEach((song) => removeSong(song.id));
    onComplete();
  };

  // Typed: songs from the built-in list (P5); empty: a few popular ones.
  const catalogMatches = useCatalogSearch(searchQuery, true, 8);
  const searching = searchQuery.trim().length >= 2;
  const filteredSuggestions: OnboardingSong[] = searching
    ? catalogMatches.map((c) => ({
        id: `catalog:${catalogKey(c)}`,
        title: c.title,
        artist: c.artist,
        duration: c.duration_seconds,
        genre: c.genre,
        source: 'catalog' as const,
      }))
    : SUGGESTED_SONGS.filter(
        (song) =>
          song.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          song.artist?.toLowerCase().includes(searchQuery.toLowerCase()),
      );

  const { step, total } = wizardStep(path, 'songs');
  const COLLAPSED_COUNT = 2;
  const visibleSongs = showAllSongs ? songs : songs.slice(0, COLLAPSED_COUNT);
  const hiddenCount = songs.length - visibleSongs.length;

  return (
    <AuthScreen
      // The list grows: in a computer window the buttons stay in reach (onboarding-desktop.css).
      className="bw-auth-pin-cta"
      top={<WizardTop onBack={onBack} step={step} total={total} />}
      bodyClassName="pt-2 gap-4"
      footer={
        <>
          <PillButton variant="ghost" size="sm" className="text-muted-foreground" onClick={handleSkip} disabled={isSubmitting}>
            {t('Skip for now')}
          </PillButton>
          <PillButton
            onClick={handleSubmit}
            disabled={songs.length === 0 || isSubmitting}
            loading={isSubmitting && songs.length > 0}
            trailingIcon={<ArrowUpRight className="w-5 h-5" />}
          >
            {t('Continue')}
          </PillButton>
        </>
      }
    >
      <Kicker overline={t('Repertoire')} title={t('Build your repertoire')} className={CLOCK_CLEAR_END} />

      {/* Search */}
      <PillField
        label={t('Search songs')}
        hideLabel
        type="search"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        placeholder={t('Search song or artist…')}
        autoCapitalize="none"
        autoCorrect="off"
        enterKeyHint="search"
        icon={<Search className="w-5 h-5" strokeWidth={2} />}
        className="mt-2"
      />

      {/* Suggestions */}
      <div className="flex flex-col gap-3">
        <p id="popular-songs-label" className="bw-label-sm text-muted-foreground">
          {searching ? t('Songs you can pick') : t('Popular songs')}
        </p>
        <div role="group" aria-labelledby="popular-songs-label" className="flex flex-wrap gap-2">
          {filteredSuggestions.map((song) => (
            <ChoicePill
              key={song.id}
              tone="inverse"
              selected={isSongAdded(song.id)}
              onClick={() => toggleSuggestion(song)}
              aria-label={t('{title} by {artist}', { title: song.title, artist: song.artist ?? '' })}
            >
              {song.title}
              {searching && song.artist && <span className="opacity-60 normal-case"> · {song.artist}</span>}
            </ChoicePill>
          ))}
          {filteredSuggestions.length === 0 && (
            <p className="bw-body-sm text-muted-foreground">
              {searching ? t('No song in our list matches. Add it as your own song.') : t('No popular songs match. Add it as your own song.')}
            </p>
          )}
        </div>
      </div>

      {/* Your songs */}
      <div className="flex items-center justify-between gap-3 mt-2">
        <h2 className="bw-h3 text-foreground">{t('Your songs ({count})', { count: songs.length })}</h2>
        <div className="flex items-center -mr-3">
          <PillButton variant="ghost" size="sm" fullWidth={false} onClick={() => setShowImportModal(true)} className="text-muted-foreground">
            {t('Import')}
          </PillButton>
          <PillButton variant="ghost" size="sm" fullWidth={false} onClick={() => setShowAddModal(true)}>
            {t('+ Add song')}
          </PillButton>
        </div>
      </div>

      {songs.length === 0 ? (
        <p className="bw-body-sm text-muted-foreground -mt-2">{t('Tap a popular song or add your own. This helps build setlists later.')}</p>
      ) : (
        <div className="flex flex-col gap-2">
          <AnimatePresence initial={false}>
            {visibleSongs.map((song) => (
              <motion.div
                key={song.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0 }}
                className="flex items-center gap-3 p-4 rounded-[16px] bg-card"
              >
                <div className="flex-1 min-w-0 flex flex-col gap-1">
                  <p className="text-[18px] font-medium leading-[1.35] tracking-[-0.005em] text-foreground truncate">{song.title}</p>
                  <p className="bw-body-sm text-muted-foreground truncate">{song.artist || t('Unknown artist')}</p>
                </div>
                <span className="bw-num text-foreground shrink-0">{formatDuration(song.duration)}</span>
                <button
                  type="button"
                  onClick={() => removeSong(song.id)}
                  aria-label={t('Remove {title}', { title: song.title })}
                  className="-my-2 -mr-2 p-2 text-muted-foreground hover:text-foreground transition-colors shrink-0"
                >
                  <X className="w-4 h-4" strokeWidth={2} />
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
          {(hiddenCount > 0 || showAllSongs) && songs.length > COLLAPSED_COUNT && (
            <button
              type="button"
              onClick={() => setShowAllSongs((v) => !v)}
              aria-expanded={showAllSongs}
              className="self-start bw-label-sm text-muted-foreground py-2"
            >
              {showAllSongs
                ? t('Show less')
                : hiddenCount === 1
                  ? t('+ {count} more song', { count: hiddenCount })
                  : t('+ {count} more songs', { count: hiddenCount })}
            </button>
          )}
        </div>
      )}

      {/* Add Song Sheet */}
      <AnimatePresence>
        {showAddModal && (
          <motion.div
            className="fixed inset-0 z-50 flex items-end justify-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div className="absolute inset-0 bg-black/60" onClick={() => setShowAddModal(false)} />

            <motion.div
              className="relative w-full max-w-md"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 25 }}
              {...addDrag.sheet}
            >
              <OnboardingSheet
                overline={t('Repertoire')}
                handleProps={addDrag.handle}
                title={t('Add custom song')}
                labelledBy="add-song-title"
                onClose={() => setShowAddModal(false)}
                closeIcon={<X className="w-4 h-4" strokeWidth={2} />}
              >
                <div className="flex flex-col gap-5">
                  <PillField
                    label={t('Song title *')}
                    type="text"
                    value={customSong.title || ''}
                    onChange={(e) => setCustomSong((prev) => ({ ...prev, title: e.target.value }))}
                    placeholder={t('Enter song title')}
                    icon={<Music className="w-5 h-5" strokeWidth={1.75} />}
                  />

                  <PillField
                    label={t('Artist')}
                    type="text"
                    value={customSong.artist || ''}
                    onChange={(e) => setCustomSong((prev) => ({ ...prev, artist: e.target.value }))}
                    placeholder={t('Enter artist name')}
                  />

                  <DurationField min={durMin} sec={durSec} onMin={setDurMin} onSec={setDurSec} />

                  <div className="grid grid-cols-2 gap-3">
                    <PillField
                      label="BPM"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={3}
                      value={customSong.bpm ? String(customSong.bpm) : ''}
                      onChange={(e) => {
                        const n = parseInt(e.target.value.replace(/\D/g, '').slice(0, 3), 10);
                        setCustomSong((prev) => ({ ...prev, bpm: n > 0 ? n : undefined }));
                      }}
                      placeholder="120"
                    />
                    <KeyField
                      id="custom-song-key"
                      label={t('Key')}
                      value={customSong.key || ''}
                      onChange={(key) => setCustomSong((prev) => ({ ...prev, key }))}
                    />
                  </div>

                  <PillButton
                    onClick={handleAddCustomSong}
                    disabled={!customSong.title?.trim()}
                    trailingIcon={<Plus className="w-5 h-5" />}
                  >
                    {t('Add song')}
                  </PillButton>
                </div>
              </OnboardingSheet>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Import Sheet */}
      <AnimatePresence>
        {showImportModal && (
          <motion.div
            className="fixed inset-0 z-50 flex items-end justify-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div className="absolute inset-0 bg-black/60" onClick={() => setShowImportModal(false)} />

            <motion.div
              className="relative w-full max-w-md"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 25 }}
              {...importDrag.sheet}
            >
              <OnboardingSheet
                overline={t('Repertoire')}
                handleProps={importDrag.handle}
                title={t('Import songs')}
                labelledBy="import-songs-title"
                onClose={() => setShowImportModal(false)}
                closeIcon={<X className="w-4 h-4" strokeWidth={2} />}
              >
                <p className="bw-body-sm text-muted-foreground -mt-2 mb-5">
                  {t(
                    'Pick a song list exported from Excel, Numbers or Google Sheets (CSV), or a plain text list with one song per line, like “Superstition - Stevie Wonder”. You can also paste the list.',
                  )}
                </p>

                <div className="flex flex-col gap-3">
                  <label className="w-full flex items-center gap-4 p-4 rounded-[20px] bg-card text-left cursor-pointer active:scale-[0.99] transition-transform">
                    <input type="file" accept={`${SONG_LIST_ACCEPT},.html,.htm,text/html`} className="hidden" onChange={handleImportFile} />
                    <span className="w-11 h-11 rounded-full bg-accent text-accent-foreground flex items-center justify-center shrink-0">
                      <Upload className="w-5 h-5" />
                    </span>
                    <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                      <span className="bw-label-md text-foreground">{t('Choose a CSV or TXT file')}</span>
                      <span className="bw-body-sm text-muted-foreground">{t('From this device, iCloud Drive, Google Drive or Dropbox')}</span>
                    </span>
                    <ArrowUpRight className="w-5 h-5 text-muted-foreground" />
                  </label>
                  <div role="separator" className="flex items-center gap-3 text-muted-foreground">
                    <span className="flex-1 h-px bg-border" />
                    <span className="bw-label-sm">{t('or paste it here')}</span>
                    <span className="flex-1 h-px bg-border" />
                  </div>
                  <textarea
                    value={pastedList}
                    onChange={(e) => {
                      setPastedList(e.target.value);
                      setImportMessage(null);
                    }}
                    aria-label={t('Paste a song list or an iReal Pro link')}
                    placeholder={'Superstition - Stevie Wonder\nSeptember - Earth, Wind & Fire\n…'}
                    rows={5}
                    className="w-full rounded-[16px] bg-field border border-border px-4 py-3 outline-none focus:border-2 focus:border-foreground text-foreground placeholder:text-muted-foreground/70 bw-body-md min-h-[120px] resize-y"
                  />
                  <PillButton
                    variant={pastedList.trim() ? 'dark' : 'outline'}
                    size="md"
                    fullWidth={false}
                    className="self-start"
                    disabled={!pastedList.trim()}
                    onClick={handleAddPasted}
                  >
                    {t('Add these songs')}
                  </PillButton>
                  <p className="flex items-start gap-2 bw-body-sm text-muted-foreground">
                    <Music2 aria-hidden className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>{t('iReal Pro: share a playlist as a link or an HTML file and add it here. The songs come with their chord charts.')}</span>
                  </p>
                  {importMessage && (
                    <p role="status" className="bw-body-sm text-muted-foreground text-center">
                      {importMessage}
                    </p>
                  )}
                  <p className="bw-label-xs text-muted-foreground text-center">
                    {t('Columns we read: title, artist, key, BPM, duration')}
                  </p>
                </div>
              </OnboardingSheet>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </AuthScreen>
  );
};

export default AddSongs;
