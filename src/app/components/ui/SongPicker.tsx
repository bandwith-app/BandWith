import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useToastClear } from '@/app/hooks/useToastClear';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { Search, Plus, X, Link, Check } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { BwSheet, Tag } from '@/app/components/bw/Screen';
import { FormError, PillButton, PillField, Selector } from '@/app/components/bw/Form';
import { getSongs, type Song } from '@/lib/services/songs';
import { SONG_TITLE, SongFactsRow } from '@/app/components/strong/SongRows';
import { AddSongSheet } from '@/app/components/songs/QuickAddSong';
import { useBand } from '@/lib/BandContext';
import { genresOf, parseGenres, songHasGenre } from '@/lib/songGenres';
import { useT } from '@/lib/i18n';
import { userMessage } from '@/lib/userError';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { sessionUserId } from '@/lib/sessionUser';
import { offlineQueueUser } from '@/lib/offline/syncQueue';
import { readRepertoire } from '@/lib/offline/repertoire';
import { isOfflineError } from '@/lib/offline/networkErrors';
import { usePendingRepertoire } from '@/lib/offline/repertoireQueue';
import { EmptyState, NoMatch } from '@/app/components/ui/EmptyState';
import { tickWords } from '@/lib/tickWords';

export interface PickedSong {
  id: string;
  title: string;
  artist: string;
  /** The song's own key. */
  key?: string | null;
  duration_seconds?: number;
  bpm?: number | null;
  category?: string;
  source_url?: string;
}

interface SongPickerProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (song: PickedSong) => void;
  onSelectMultiple?: (songs: PickedSong[]) => void;
  multiSelect?: boolean;
  /** Already selected song IDs to show as checked */
  selectedIds?: string[];
  /** Theme color scheme */
  theme?: 'lime' | 'blue' | 'beige';
  /** Sheet overline, e.g. the target set ("Set 1 · Dinner"). */
  overline?: string;
  /**
   * When set, tapping a song from `selectedIds` unchecks it and confirming
   * reports those songs here, so the caller can take them out of its list.
   */
  onRemoveSelected?: (ids: string[]) => void;
  /** Stacking; above 110 when opened from a higher layer (poll builder, z 120). */
  zIndex?: number;
  /**
   * The band whose library to show, when it is not the selected band (an
   * admin publishing another band's proposal, Codex #297 B4).
   */
  bandId?: string;
  /** Admin of `bandId` (the selected band's role does not apply to it). */
  bandAdmin?: boolean;
  /**
   * Songs already in another set of the setlist, with that set's name
   * ("Set 1"): shown as such, and ticking one moves it to this set.
   */
  elsewhere?: Record<string, string>;
  /**
   * 317: songs waiting on this phone to be sent can be picked (the Repertoire's
   * setlist editor: a setlist holding one is sent right after it). Off for a
   * gig's setlist, which is saved at once.
   */
  withWaiting?: boolean;
}



export const SongPicker: React.FC<SongPickerProps> = ({
  isOpen,
  onClose,
  onSelect,
  onSelectMultiple,
  multiSelect = false,
  selectedIds = [],
  theme = 'lime',
  overline,
  onRemoveSelected,
  zIndex = 110,
  bandId: bandIdProp,
  bandAdmin,
  elsewhere,
  withWaiting = false,
}) => {
  const t = useT();
  const { selectedBand, isAdmin: selectedIsAdmin } = useBand();
  const bandId = bandIdProp || selectedBand?.id;
  const isAdmin = bandIdProp && bandIdProp !== selectedBand?.id ? !!bandAdmin : selectedIsAdmin;
  const [search, setSearch] = useState('');
  const [songs, setSongs] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [multiSelected, setMultiSelected] = useState<Set<string>>(new Set());
  // Songs from selectedIds the user unchecked (only with onRemoveSelected).
  const [unselected, setUnselected] = useState<Set<string>>(new Set());

  // Add form
  // "New song": the quick add sheet over the picker (song editor redesign, 12-15).
  const [addOpen, setAddOpen] = useState(false);
  const [addMounted, setAddMounted] = useState(false);
  const [addTitle, setAddTitle] = useState('');

  useEffect(() => {
    if (!isOpen || !bandId) return;
    let cancelled = false;
    const fetchSongs = async () => {
      setLoading(true);
      setLoadError(null);
      const { data, error } = await getSongs(bandId, { columns: 'list' });
      if (cancelled) return;
      // 317: no signal, the songs kept on this phone (Repertoire keeps them).
      const kept = error && isOfflineError(error) ? await readRepertoire(await sessionUserId(), bandId) : null;
      if (cancelled) return;
      if (kept) setSongs(kept.songs);
      else if (error) setLoadError(userMessage(error, t("Couldn't load your song library.")));
      else if (data) setSongs(data);
      setLoading(false);
    };
    fetchSongs();
    return () => { cancelled = true; };
  }, [isOpen, bandId, reloadKey]);

  // 317: the songs waiting to be sent, first, when this list may hold them.
  const pending = usePendingRepertoire(withWaiting && isOpen ? bandId : null, offlineQueueUser());
  const listed = useMemo(
    () => (pending.songs.length ? [...pending.songs.filter((p) => !songs.some((s) => s.id === p.id)), ...songs] : songs),
    [pending.songs, songs],
  );
  const filtered = useMemo(() => {
    if (!search.trim()) return listed;
    const q = search.trim().toLowerCase();
    return listed.filter(s =>
      s.title.toLowerCase().includes(q) ||
      (s.artist && s.artist.toLowerCase().includes(q))
    );
  }, [listed, search]);

  // Filter chips: the genre tags of the band's songs.
  const categories = useMemo(() => genresOf(songs), [songs]);

  const [filterCategory, setFilterCategory] = useState<string | null>(null);

  const displayed = useMemo(() => {
    if (!filterCategory) return filtered;
    return filtered.filter(s => songHasGenre(s, filterCategory));
  }, [filtered, filterCategory]);

  const handleSelectSong = useCallback((song: Song) => {
    const picked: PickedSong = {
      id: song.id,
      title: song.title,
      artist: song.artist || '',
      key: song.key,
      duration_seconds: song.duration_seconds,
      bpm: song.bpm,
      category: song.category,
    };
    if (multiSelect && onRemoveSelected && selectedIds.includes(song.id)) {
      setUnselected(prev => {
        const next = new Set(prev);
        if (next.has(song.id)) next.delete(song.id);
        else next.add(song.id);
        return next;
      });
    } else if (multiSelect) {
      setMultiSelected(prev => {
        const next = new Set(prev);
        if (next.has(song.id)) next.delete(song.id);
        else next.add(song.id);
        return next;
      });
    } else {
      onSelect(picked);
      onClose();
    }
  }, [multiSelect, onSelect, onClose, onRemoveSelected, selectedIds]);

  // Messages keep off the sheet's songs and its button (walk D8).
  const toastClear = useToastClear(true);
  // The songs ticked (and unticked) go to the caller; closing is the caller's.
  const commitMulti = useCallback(() => {
    if (onRemoveSelected && unselected.size > 0) onRemoveSelected(Array.from(unselected));
    if (!onSelectMultiple) return;
    // The order they were ticked is the order they are played (walk D7).
    const byId = new Map(listed.map(s => [s.id, s]));
    const selected = Array.from(multiSelected).flatMap(id => byId.get(id) ?? []).map(s => ({
      id: s.id, title: s.title, artist: s.artist || '', key: s.key,
      duration_seconds: s.duration_seconds, bpm: s.bpm, category: s.category,
    }));
    onSelectMultiple(selected);
  }, [multiSelected, unselected, listed, onSelectMultiple, onRemoveSelected]);
  // Dec 20 feedback 23: songs ticked or unticked, and every way out asks
  // first (Save adds them); untouched, the picker closes at once. Once added
  // or discarded, the ticks go: the picker opens clean next time.
  const picked = multiSelect && (multiSelected.size > 0 || unselected.size > 0);
  const clearPicked = useCallback(() => {
    setMultiSelected(new Set());
    setUnselected(new Set());
  }, []);
  const handleConfirmMulti = useCallback(() => {
    commitMulti();
    clearPicked();
    onClose();
  }, [commitMulti, clearPicked, onClose]);

  // The new song, saved by the quick add sheet: in the list and picked for the set.
  // `late`: it arrives after its sheet was closed (317), so a sheet opened since stays open.
  const openRef = useRef(isOpen);
  useEffect(() => {
    openRef.current = isOpen;
    return () => void (openRef.current = false);
  }, [isOpen]);
  const handleAdded = useCallback((created: Song, late?: boolean) => {
    if (!late) setAddOpen(false);
    // Added to the band chosen before (an import that had stopped): not for this set.
    if (created.band_id && bandId && created.band_id !== bandId) return;
    setSongs(prev => (prev.some(x => x.id === created.id) ? prev : [created, ...prev]));
    onSelect({
      id: created.id,
      title: created.title,
      artist: created.artist || '',
      key: created.key,
      duration_seconds: created.duration_seconds,
      bpm: created.bpm,
      category: created.category,
      source_url: created.youtube_url || created.audio_url || undefined,
    });
  }, [onSelect, bandId]);

  // Laptop pose: the sheet only has the Deck, so search and filters share one row.
  const laptop = useLaptopPose();

  const formatDuration = (seconds?: number) => {
    if (!seconds) return '';
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  if (!isOpen) return null;

  const allSelected = new Set(
    [...selectedIds.filter(id => !unselected.has(id)), ...Array.from(multiSelected)],
  );
  const query = search.trim();

  const goToManual = () => {
    // Carry the search over as the new song's title ("Add “fly” as a new song").
    setAddTitle(query);
    setAddMounted(true);
    setAddOpen(true);
  };

  const footer =
    multiSelect && unselected.size > 0 ? (
      <PillButton spoken={t('Update setlist')} icon={<Check className="w-5 h-5" />} onClick={handleConfirmMulti}>
        {t('Save')}
      </PillButton>
    ) : multiSelect && multiSelected.size > 0 ? (
      <BottomAction words={t('Add')} about={multiSelected.size === 1 ? t('1 song') : t('{count} songs', { count: multiSelected.size })} spoken={multiSelected.size === 1 ? t('Add {count} song', { count: multiSelected.size }) : t('Add {count} songs', { count: multiSelected.size })} icon={<Plus className="w-5 h-5" />} onClick={handleConfirmMulti} />
    ) : // Nothing picked yet: "New song" is the tab beside "From library".
    null;

  return (
    <BwSheet
      picker
      open={isOpen}
      onClose={onClose}
      overline={overline ?? t('Song library')}
      title={t('Add songs')}
      footer={footer}
      zIndex={zIndex}
      leaveGuard={{ dirty: picked, onSave: () => { commitMulti(); clearPicked(); }, onDiscard: clearPicked }}
    >
      <div ref={toastClear} className="flex flex-col gap-3">
        {(
          <>
            {/* Search (Figma Input on the dark sheet) */}
            <div className={cn(laptop ? 'flex items-center gap-2 -mx-5 px-5 overflow-x-auto scrollbar-hide' : 'contents')}>
            <PillField
              hideLabel={laptop}
              className={laptop ? 'w-[240px] shrink-0' : undefined}
              label={t('Search library')}
              icon={<Search className="w-5 h-5" />}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('Title or artist')}
              trailing={
                search ? (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label={t('Clear search')}
                    className="-m-2 p-2 shrink-0 text-sheet-foreground/70"
                  >
                    <X className="w-4 h-4" />
                  </button>
                ) : undefined
              }
            />

            {/* Source tabs (Figma Selector SM: Accent = active) */}
            <SourceTabs onManual={goToManual} />

            {/* Category filters */}
            {categories.length > 0 && (
              <div className={cn('flex gap-x-2 gap-y-4', laptop ? 'shrink-0' : 'flex-wrap')}>
                <Selector
                  selected={!filterCategory}
                  onClick={() => setFilterCategory(null)}
                  className={sheetSelector(!filterCategory)}
                >
                  {t('All')}
                </Selector>
                {categories.map(cat => (
                  <Selector
                    key={cat}
                    selected={filterCategory === cat}
                    onClick={() => setFilterCategory(filterCategory === cat ? null : cat)}
                    className={sheetSelector(filterCategory === cat)}
                  >
                    {cat}
                  </Selector>
                ))}
              </div>
            )}
            </div>

            {/* Song list */}
            <NoMatch read={!loading && !loadError} when={songs.length > 0 && displayed.length === 0} query={search} onClear={() => setSearch('')} filter={filterCategory ? { name: filterCategory, onClear: () => setFilterCategory(null) } : null} sheet />
            {loading ? (
              <p className="py-12 text-center bw-body-md text-sheet-foreground/70">{t('Loading songs…')}</p>
            ) : loadError ? (
              <div role="alert" className="py-8 flex flex-col items-center gap-3 text-center">
                <p className="bw-label-md text-sheet-foreground">{t("Couldn't load the song library")}</p>
                <p className="bw-body-sm text-sheet-foreground/70 max-w-[280px] [overflow-wrap:anywhere]">{loadError}</p>
                <PillButton variant="dark" size="sm" fullWidth={false} onClick={() => setReloadKey(k => k + 1)}>
                  {t('Try again')}
                </PillButton>
              </div>
            ) : displayed.length === 0 ? (
              songs.length === 0 && <EmptyState sheet>{t('No songs in your library yet.')}</EmptyState>
            ) : (
              <div className="flex flex-col gap-3">
                {displayed.map(song => {
                  const isChecked = allSelected.has(song.id);
                  const inSet = selectedIds.includes(song.id) && !multiSelected.has(song.id) && !unselected.has(song.id);
                  return (
                    <button
                      key={song.id}
                      type="button"
                      aria-pressed={isChecked}
                      onClick={() => handleSelectSong(song)}
                      className={cn(
                        'w-full flex items-center gap-3 p-3 rounded-[24px] text-left transition-colors active:scale-[0.99]',
                        isChecked ? 'bg-sheet-foreground/[0.08]' : 'hover:bg-sheet-foreground/[0.04]'
                      )}
                    >
                      <DotCheck checked={isChecked} />
                      <span className={cn('flex-1 min-w-0 flex flex-col gap-1.5', tickWords(isChecked))}>
                        {/* The set's name may be long (40 letters): it goes under the title, which stays whole. */}
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                          <span className={cn(SONG_TITLE, 'min-w-0 max-w-full')}>{song.title}</span>
                          {inSet && (
                            <Tag className="bg-sheet-foreground/[0.12] text-sheet-foreground">{t('In set')}</Tag>
                          )}
                          {!inSet && elsewhere?.[song.id] && (
                            <Tag variant={isChecked ? 'accent' : undefined} className={cn('max-w-full h-auto min-h-4 rounded-[8px] whitespace-normal [overflow-wrap:anywhere]', !isChecked && 'bg-sheet-foreground/[0.12] text-sheet-foreground')}>
                              {isChecked
                                ? elsewhere[song.id] === t('Spares') ? t('Moves from the spares') : t('Moves from {set}', { set: elsewhere[song.id] })
                                : elsewhere[song.id] === t('Spares') ? t('In the spares') : t('In {set}', { set: elsewhere[song.id] })}
                            </Tag>
                          )}
                        </span>
                        <SongFactsRow on artist={song.artist} songKey={song.key} state={parseGenres(song.genre).join(', ')} />
                      </span>
                      {song.duration_seconds ? (
                        <span className={cn('bw-label-sm text-sheet-foreground/85 shrink-0 tabular-nums', tickWords(isChecked))}>
                          {formatDuration(song.duration_seconds)}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}

            {/* "Add … as a new song" */}
            {!loading && (
              <PillButton variant="outline" size="md" fullWidth={false} icon={<Plus className="w-[18px] h-[18px] shrink-0" />} className="self-start max-w-full" onClick={goToManual}>
                {query ? t('Add “{query}” as a new song', { query }) : t('Add a new song')}
              </PillButton>
            )}
          </>
        )}
      </div>
      {/* Mounted once first opened (then kept, for its closing animation). */}
      {bandId && addMounted && (
        <AddSongSheet
          open={addOpen}
          onClose={() => setAddOpen(false)}
          bandId={bandId}
          isAdmin={!!isAdmin}
          initialTitle={addTitle}
          onSaved={(song) => handleAdded(song)}
          // Kept on the phone: picked here only where a waiting song can be. Saved late: while this picker is open.
          onKept={(song, how) => {
            if (withWaiting || (!how?.queued && openRef.current)) handleAdded(song, how?.late);
          }}
          zIndex={zIndex + 10}
        />
      )}
    </BwSheet>
  );
};

/** Selector on the dark sheet: the sheet's inverse (+ check) when active, an outline otherwise. */
const sheetSelector = (active: boolean) =>
  active
    ? 'bg-sheet-foreground text-sheet'
    : 'border-sheet-foreground/85 text-sheet-foreground';

const SourceTabs: React.FC<{ onManual: () => void }> = ({ onManual }) => {
  const t = useT();
  return (
    <div className="flex items-center gap-2">
      <Selector selected onClick={() => {}} className={sheetSelector(true)}>
        {t('From library')}
      </Selector>
      <Selector selected={false} onClick={onManual} className={sheetSelector(false)}>
        {t('New song')}
      </Selector>
    </div>
  );
};

/**
 * Figma "Control" checkbox: a 4×4 dot-matrix square on the 6px pitch —
 * outline dots in dot/mid when off, all dots lit when checked.
 */
const DotCheck: React.FC<{ checked: boolean }> = ({ checked }) => {
  const dots: React.ReactNode[] = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const edge = r === 0 || r === 3 || c === 0 || c === 3;
      if (!checked && !edge) continue;
      dots.push(
        <circle
          key={`${r}-${c}`}
          cx={3 + c * 6}
          cy={3 + r * 6}
          r={2.4}
          fill={checked ? 'currentColor' : 'var(--dot-mid)'}
        />,
      );
    }
  }
  return (
    <svg width={24} height={24} viewBox="0 0 24 24" className="shrink-0 text-sheet-foreground" aria-hidden>
      {dots}
    </svg>
  );
};
