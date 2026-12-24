import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowUpRight,
  Search,
  Plus,
  X,
  Music,
  Upload,
  ListMusic,
} from '@/app/components/icons';
import { useOnboarding, OnboardingSong } from '@/lib/OnboardingContext';
import { analyzeSongList, decodeSongListBytes, SONG_LIST_ACCEPT } from '@/lib/songListImport';
import { ChordImportSheet } from '@/app/components/rehearsal/ChordImportSheet';
import type { ImportedSong } from '@/lib/songImport';
import { keyLabel } from '@/lib/ireal';
import { DurationField } from '@/app/components/songs/DurationField';
import { KeyField } from '@/app/components/songs/KeyField';
import { BpmField } from '@/app/components/songs/BpmField';
import { AuthScreen, Kicker, PillButton, PillField } from '@/app/components/bw/Form';
import { ChoicePill, OnboardingSheet, WizardTop, wizardStep, CLOCK_CLEAR_END } from './OnboardingChrome';
import { useSheetDrag } from '@/app/components/bw/useSheetDrag';
import { useT } from '@/lib/i18n';
import { useCatalogSearch } from '@/app/components/songs/CatalogSuggestions';
import { catalogKey } from '@/lib/songCatalog';
import { siteEncoreSets, siteTitleKey, waitingSiteSetlist } from '@/lib/siteSetlist';
import { siteSetlistName } from '@/lib/services/siteSetlistApply';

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
  const { songs, addSong, removeSong, addSongs, path, seedSiteSetlist, siteListNotice } = useOnboarding();

  // A setlist made on the website waits: the step starts with its songs.
  useEffect(() => {
    if (path === 'creator') seedSiteSetlist?.();
  }, [path, seedSiteSetlist]);
  const fromSite = songs.filter((s) => s.siteKey).length;
  const siteList = fromSite > 0 ? waitingSiteSetlist()?.list : undefined;
  const encores = siteList ? siteEncoreSets(siteList, new Set(songs.map((s) => siteTitleKey(s.title)))) : [];

  const [searchQuery, setSearchQuery] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Null until the person says: a list from the website shows whole.
  const [showAll, setShowAllSongs] = useState<boolean | null>(null);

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
  const [durSecs, setDurSecs] = useState<number | undefined>(undefined);

  const formatDuration = (seconds?: number) => {
    if (!seconds) return '--:--';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  /** Picked by this pill, or the same title from the website's list (never twice). */
  const added = (song: OnboardingSong) =>
    songs.find((s) => s.id === song.id || (!!s.siteKey && s.siteKey === siteTitleKey(song.title)));
  const isSongAdded = (song: OnboardingSong) => !!added(song);

  const toggleSuggestion = (song: OnboardingSong) => {
    const there = added(song);
    if (there) {
      removeSong(there.id);
    } else {
      addSong({ source: 'catalog', ...song });
    }
  };

  const [importMessage, setImportMessage] = useState<string | null>(null);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setImportMessage(t('That file is too large for a song list (max 2 MB).'));
      return;
    }
    addList(decodeSongListBytes(await file.arrayBuffer()));
  };

  /** A list from a file or a paste: one title per line, junk lines skipped, songs already picked left out. */
  const addList = (text: string): boolean => {
    // They land in this list, where each one can still be removed.
    const list = analyzeSongList(text, songs);
    const fresh = list.songs;
    const parsed = { length: fresh.length + list.duplicates.length };
    if (parsed.length === 0) {
      setImportMessage(t('No songs found. Use one song per line or a CSV with a “title” column.'));
      return false;
    }
    addSongs(
      fresh.map((p, i) => ({
        id: `import-${Date.now()}-${i}`,
        title: p.title,
        artist: p.artist,
        key: p.key,
        bpm: p.bpm,
        duration: p.duration,
        genre: p.genre,
        source: 'import' as const,
      })),
    );
    setImportMessage(
      fresh.length === parsed.length
        ? fresh.length === 1
          ? t('Imported {count} song.', { count: fresh.length })
          : t('Imported {count} songs.', { count: fresh.length })
        : fresh.length === 1
          ? t('Imported {count} new song ({skipped} already in your list).', { count: fresh.length, skipped: parsed.length - fresh.length })
          : t('Imported {count} new songs ({skipped} already in your list).', { count: fresh.length, skipped: parsed.length - fresh.length }),
    );
    return true;
  };

  // Paste a list (Notes, a chat) and songs from iReal Pro: the song editor's import.
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasted, setPasted] = useState('');
  const [irealOpen, setIrealOpen] = useState(false);
  const addPasted = () => {
    if (addList(pasted)) {
      setPasted('');
      setPasteOpen(false);
    }
  };
  const addFromIreal = (song: ImportedSong) => {
    const title = (song.title || song.chart?.title || '').trim();
    if (!title) {
      // Pasted lyrics have no title: keep them in the custom-song form, which asks for one.
      setCustomSong({
        artist: (song.artist || song.chart?.composer || '').trim() || undefined,
        key: song.key || keyLabel(song.chart?.key) || undefined,
        bpm: song.bpm || song.chart?.bpm || undefined,
        source: 'import',
        ...(song.chart ? { chordChart: song.chart } : {}),
        ...(song.lyrics ? { lyrics: song.lyrics } : {}),
      });
      setShowImportModal(false);
      setShowAddModal(true);
      return;
    }
    addSong({
      id: `ireal-${Date.now()}`,
      title,
      artist: (song.artist || song.chart?.composer || '').trim() || undefined,
      key: song.key || keyLabel(song.chart?.key) || undefined,
      bpm: song.bpm || song.chart?.bpm || undefined,
      source: 'import',
      ...(song.chart ? { chordChart: song.chart } : {}),
      ...(song.lyrics ? { lyrics: song.lyrics } : {}),
    });
    setImportMessage(t('Imported {count} song.', { count: 1 }));
  };

  const handleAddCustomSong = () => {
    if (!customSong.title?.trim()) return;

    addSong({
      id: `custom-${Date.now()}`,
      title: customSong.title.trim(),
      artist: customSong.artist?.trim(),
      duration: durSecs,
      bpm: customSong.bpm,
      key: customSong.key,
      source: customSong.source ?? 'manual',
      ...(customSong.chordChart ? { chordChart: customSong.chordChart } : {}),
      ...(customSong.lyrics ? { lyrics: customSong.lyrics } : {}),
    });

    setCustomSong({});
    setDurSecs(undefined);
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
  const showAllSongs = showAll ?? fromSite > 0;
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

      {siteListNotice && (
        <p role="status" className="px-4 py-3 rounded-[16px] bg-card bw-body-md text-foreground">
          {siteListNotice === 'gone'
            ? t('The setlist from the website has expired, so its songs were taken off.')
            : t('A newer setlist from the website replaced the earlier one.')}
        </p>
      )}

      {fromSite > 0 && siteList && (
        <div role="status" className="flex items-center gap-3 px-4 py-3 rounded-[16px] bg-card min-w-0">
          <ListMusic className="w-5 h-5 shrink-0" aria-hidden />
          <p className="flex-1 min-w-0 flex flex-col gap-0.5">
            <span className="bw-body-lg font-medium text-foreground">
              {fromSite === 1 ? t('{count} song from your setlist', { count: fromSite }) : t('{count} songs from your setlist', { count: fromSite })}
            </span>
            <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{siteSetlistName(siteList)}</span>
            {encores.length > 0 && (
              <span className="bw-body-sm text-muted-foreground">
                {encores.length === 1 ? t('The encore becomes Set {n}.', { n: encores[0] }) : t('The encores become sets {list}.', { list: encores.join(', ') })}
              </span>
            )}
          </p>
        </div>
      )}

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
              selected={isSongAdded(song)}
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
                  className="-my-3 -mr-3 w-11 h-11 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors shrink-0"
                >
                  <X className="w-4 h-4" strokeWidth={2} />
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
          {(hiddenCount > 0 || showAllSongs) && songs.length > COLLAPSED_COUNT && (
            <button
              type="button"
              onClick={() => setShowAllSongs(!showAllSongs)}
              aria-expanded={showAllSongs}
              className="self-start min-h-11 bw-label-sm text-muted-foreground py-2"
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
                  {(customSong.lyrics || customSong.chordChart) && (
                    <p role="status" className="bw-body-sm">
                      {t('Give these lyrics a song title.')}
                    </p>
                  )}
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

                  {/* Key · BPM · Duration: the song editor's shared controls. */}
                  <div className="grid grid-cols-3 gap-3 items-start">
                    <KeyField
                      id="custom-song-key"
                      label={t('Key')}
                      value={customSong.key || ''}
                      onChange={(key) => setCustomSong((prev) => ({ ...prev, key }))}
                    />
                    <BpmField
                      value={customSong.bpm ? String(customSong.bpm) : ''}
                      onChange={(v) => {
                        const n = parseInt(v, 10);
                        setCustomSong((prev) => ({ ...prev, bpm: n > 0 ? n : undefined }));
                      }}
                    />
                    <DurationField seconds={durSecs} onChange={setDurSecs} />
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
                    'Pick a song list exported from Excel, Numbers or Google Sheets (CSV), or a plain text list with one song per line, like “Superstition - Stevie Wonder”.',
                  )}
                </p>

                <div className="flex flex-col gap-3">
                  <label className="w-full flex items-center gap-4 p-4 rounded-[20px] bg-card text-left cursor-pointer active:scale-[0.99] transition-transform">
                    <input type="file" accept={SONG_LIST_ACCEPT} className="hidden" onChange={handleImportFile} />
                    <span className="w-11 h-11 rounded-full bg-accent text-accent-foreground flex items-center justify-center shrink-0">
                      <Upload className="w-5 h-5" />
                    </span>
                    <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                      <span className="bw-label-md text-foreground">{t('Choose a CSV or TXT file')}</span>
                      <span className="bw-body-sm text-muted-foreground">{t('From this device, iCloud Drive, Google Drive or Dropbox')}</span>
                    </span>
                    <ArrowUpRight className="w-5 h-5 text-muted-foreground" />
                  </label>
                  <button
                    type="button"
                    onClick={() => setPasteOpen((v) => !v)}
                    aria-expanded={pasteOpen}
                    className="w-full flex items-center gap-4 p-4 rounded-[20px] bg-card text-left active:scale-[0.99] transition-transform"
                  >
                    <span className="w-11 h-11 rounded-full bg-accent text-accent-foreground flex items-center justify-center shrink-0">
                      <ListMusic className="w-5 h-5" />
                    </span>
                    <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                      <span className="bw-label-md text-foreground">{t('Paste a list')}</span>
                      <span className="bw-body-sm text-muted-foreground">{t('From Notes, an email or a chat')}</span>
                    </span>
                  </button>
                  {pasteOpen && (
                    <div className="flex flex-col gap-2">
                      <label className="flex flex-col gap-2">
                        <span className="bw-label-sm text-muted-foreground">{t('Your song list')}</span>
                        <textarea
                          value={pasted}
                          onChange={(e) => setPasted(e.target.value)}
                          rows={5}
                          placeholder={'Superstition - Stevie Wonder\nSeptember - Earth, Wind & Fire'}
                          className="w-full p-4 rounded-[20px] bg-field border border-border outline-none bw-body-md text-foreground placeholder:text-muted-foreground/60 resize-y focus:border-2 focus:border-foreground"
                        />
                      </label>
                      <PillButton size="md" onClick={addPasted} disabled={!pasted.trim()}>
                        {t('Add these songs')}
                      </PillButton>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setIrealOpen(true)}
                    className="w-full flex items-center gap-4 p-4 rounded-[20px] bg-card text-left active:scale-[0.99] transition-transform"
                  >
                    <span className="w-11 h-11 rounded-full bg-accent text-accent-foreground flex items-center justify-center shrink-0">
                      <Music className="w-5 h-5" />
                    </span>
                    <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                      <span className="bw-label-md text-foreground">{t('From iReal Pro')}</span>
                      <span className="bw-body-sm text-muted-foreground">{t('A song or a playlist, with its chords')}</span>
                    </span>
                    <ArrowUpRight className="w-5 h-5 text-muted-foreground" />
                  </button>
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
      <ChordImportSheet open={irealOpen} onClose={() => setIrealOpen(false)} onPick={addFromIreal} title="" zIndex={120} />
    </AuthScreen>
  );
};

export default AddSongs;
