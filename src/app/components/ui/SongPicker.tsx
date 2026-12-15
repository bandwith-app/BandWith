import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Search, Plus, X, Link, Check } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { BwSheet, Tag } from '@/app/components/bw/Screen';
import { FormError, PillButton, PillField, Selector } from '@/app/components/bw/Form';
import { getSongs, createSong, type Song } from '@/lib/services/songs';
import { useBand } from '@/lib/BandContext';
import { safeHttpsUrl } from '@/lib/services/songFiles';
import { genresOf, parseGenres, songHasGenre } from '@/lib/songGenres';
import { useT } from '@/lib/i18n';
import { userMessage } from '@/lib/userError';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';

export interface PickedSong {
  id: string;
  title: string;
  artist: string;
  duration_seconds?: number;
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
}

type Tab = 'library' | 'add';

function detectUrlType(input: string): { spotify_id?: string; youtube_url?: string; audio_url?: string } {
  const trimmed = input.trim();
  const spotify = trimmed.match(/spotify(?::|\.com\/)(?:.*?)track[:/]([a-zA-Z0-9]{10,40})/);
  if (spotify) return { spotify_id: spotify[1] };
  // Everything else must be an https link (no javascript:, data:, file: …).
  const url = safeHttpsUrl(trimmed);
  if (!url) return {};
  if (/(^|\.)(youtube\.com|youtu\.be)$/i.test(new URL(url).hostname)) return { youtube_url: url };
  return { audio_url: url };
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
}) => {
  const t = useT();
  const { selectedBand, isAdmin: selectedIsAdmin } = useBand();
  const bandId = bandIdProp || selectedBand?.id;
  const isAdmin = bandIdProp && bandIdProp !== selectedBand?.id ? !!bandAdmin : selectedIsAdmin;
  const [tab, setTab] = useState<Tab>('library');
  const [search, setSearch] = useState('');
  const [songs, setSongs] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [multiSelected, setMultiSelected] = useState<Set<string>>(new Set());
  // Songs from selectedIds the user unchecked (only with onRemoveSelected).
  const [unselected, setUnselected] = useState<Set<string>>(new Set());

  // Add form
  const [newTitle, setNewTitle] = useState('');
  const [newArtist, setNewArtist] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen || !bandId) return;
    let cancelled = false;
    const fetchSongs = async () => {
      setLoading(true);
      setLoadError(null);
      const { data, error } = await getSongs(bandId, { columns: 'list' });
      if (cancelled) return;
      if (error) setLoadError(userMessage(error, t("Couldn't load your song library.")));
      else if (data) setSongs(data);
      setLoading(false);
    };
    fetchSongs();
    return () => { cancelled = true; };
  }, [isOpen, bandId, reloadKey]);

  const filtered = useMemo(() => {
    if (!search.trim()) return songs;
    const q = search.toLowerCase();
    return songs.filter(s =>
      s.title.toLowerCase().includes(q) ||
      (s.artist && s.artist.toLowerCase().includes(q))
    );
  }, [songs, search]);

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
      duration_seconds: song.duration_seconds,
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

  const handleConfirmMulti = useCallback(() => {
    if (onRemoveSelected && unselected.size > 0) onRemoveSelected(Array.from(unselected));
    if (!onSelectMultiple) { onClose(); return; }
    const selected = songs.filter(s => multiSelected.has(s.id)).map(s => ({
      id: s.id, title: s.title, artist: s.artist || '',
      duration_seconds: s.duration_seconds, category: s.category,
    }));
    onSelectMultiple(selected);
    onClose();
  }, [multiSelected, unselected, songs, onSelectMultiple, onRemoveSelected, onClose]);

  const handleAddSong = useCallback(async () => {
    if (!newTitle.trim() || !bandId) return;
    setSaving(true);
    setSaveError(null);

    const urlFields = newUrl.trim() ? detectUrlType(newUrl.trim()) : {};
    const songData: Partial<Song> = {
      band_id: bandId,
      title: newTitle.trim(),
      artist: newArtist.trim() || undefined,
      // Members can only suggest songs (108): an admin reviews them.
      status: isAdmin ? 'ready' : 'suggested',
      priority: 'medium',
      ...urlFields,
    };

    const { data: created, error: createError } = await createSong(songData);
    setSaving(false);
    if (createError || !created) {
      setSaveError(userMessage(createError, t("Couldn't save this song.")));
      return;
    }

    if (created) {
      setSongs(prev => [created, ...prev]);
      const picked: PickedSong = {
        id: created.id,
        title: created.title,
        artist: created.artist || '',
        duration_seconds: created.duration_seconds,
        category: created.category,
        source_url: newUrl.trim() || undefined,
      };
      onSelect(picked);
      setNewTitle('');
      setNewArtist('');
      setNewUrl('');
      setTab('library');
    }
  }, [newTitle, newArtist, newUrl, bandId, isAdmin, onSelect, t]);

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
    // Carry the search over as the new song's title ("+ Add “fly” as a new song").
    if (query && !newTitle.trim()) setNewTitle(query);
    setTab('add');
  };

  const footer =
    tab === 'add' ? (
      <PillButton
        icon={<Check className="w-5 h-5" />}
        onClick={handleAddSong}
        disabled={!newTitle.trim()}
        loading={saving}
      >
        {saving ? t('Saving…') : t('Save & add')}
      </PillButton>
    ) : multiSelect && unselected.size > 0 ? (
      <PillButton icon={<Check className="w-5 h-5" />} onClick={handleConfirmMulti}>
        {t('Update setlist')}
      </PillButton>
    ) : multiSelect && multiSelected.size > 0 ? (
      <PillButton icon={<Plus className="w-5 h-5" />} onClick={handleConfirmMulti}>
        {multiSelected.size === 1
          ? t('Add {count} song', { count: multiSelected.size })
          : t('Add {count} songs', { count: multiSelected.size })}
      </PillButton>
    ) : (
      <PillButton icon={<Plus className="w-5 h-5" />} onClick={goToManual}>
        {t('New song')}
      </PillButton>
    );

  return (
    <BwSheet
      picker
      open={isOpen}
      onClose={onClose}
      overline={overline ?? t('Song library')}
      title={tab === 'library' ? t('Add songs') : t('New song')}
      footer={footer}
      zIndex={zIndex}
    >
      <div className="flex flex-col gap-3">
        {tab === 'library' ? (
          <>
            {/* Search (Figma Input on the dark sheet) */}
            <div className={cn(laptop ? 'flex items-center gap-2 -mx-5 px-5 overflow-x-auto scrollbar-hide' : 'contents')}>
            <PillField
              hideLabel={laptop}
              className={laptop ? 'w-[240px] shrink-0' : undefined}
              tone="sheet"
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
            <SourceTabs tab={tab} onLibrary={() => setTab('library')} onManual={goToManual} />

            {/* Category filters */}
            {categories.length > 0 && (
              <div className={cn('flex gap-2', laptop ? 'shrink-0' : 'flex-wrap')}>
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
            {loading ? (
              <p className="py-12 text-center bw-body-md text-sheet-foreground/70">{t('Loading songs…')}</p>
            ) : loadError ? (
              <div role="alert" className="py-8 flex flex-col items-center gap-3 text-center">
                <p className="bw-label-md text-sheet-foreground">{t("Couldn't load the song library")}</p>
                <p className="bw-body-sm text-sheet-foreground/70 max-w-[280px] [overflow-wrap:anywhere]">{loadError}</p>
                <PillButton variant="white" size="sm" fullWidth={false} onClick={() => setReloadKey(k => k + 1)}>
                  {t('Try again')}
                </PillButton>
              </div>
            ) : displayed.length === 0 ? (
              <p className="py-12 text-center bw-body-md text-sheet-foreground/70">
                {songs.length === 0 ? t('No songs in your library yet.') : t('No matches found.')}
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                {displayed.map(song => {
                  const isChecked = allSelected.has(song.id);
                  const inSet = selectedIds.includes(song.id) && !multiSelected.has(song.id) && !unselected.has(song.id);
                  const subtitle = [song.artist || t('Unknown artist'), parseGenres(song.genre).join(', ')].filter(Boolean).join(' · ');
                  return (
                    <button
                      key={song.id}
                      type="button"
                      aria-pressed={isChecked}
                      onClick={() => handleSelectSong(song)}
                      className={cn(
                        'w-full flex items-center gap-3 p-3 rounded-full text-left transition-colors active:scale-[0.99]',
                        isChecked ? 'bg-sheet-foreground/[0.08]' : 'hover:bg-sheet-foreground/[0.04]'
                      )}
                    >
                      <DotCheck checked={isChecked} />
                      <span className="flex-1 min-w-0 flex flex-col">
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="bw-label-md text-sheet-foreground truncate">{song.title}</span>
                          {inSet && (
                            <Tag className="bg-sheet-foreground/[0.12] text-sheet-foreground">{t('In set')}</Tag>
                          )}
                          {!inSet && elsewhere?.[song.id] && (
                            <Tag variant={isChecked ? 'accent' : undefined} className={isChecked ? undefined : 'bg-sheet-foreground/[0.12] text-sheet-foreground'}>
                              {isChecked
                                ? t('Moves from {set}', { set: elsewhere[song.id] })
                                : t('In {set}', { set: elsewhere[song.id] })}
                            </Tag>
                          )}
                        </span>
                        <span className="bw-body-sm text-sheet-foreground/85 truncate">{subtitle}</span>
                      </span>
                      {song.duration_seconds ? (
                        <span className="bw-label-sm text-sheet-foreground/85 shrink-0 tabular-nums">
                          {formatDuration(song.duration_seconds)}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}

            {/* "+ Add … as a new song" (Figma Button SM, accent text) */}
            {!loading && (
              <button
                type="button"
                onClick={goToManual}
                className="self-start h-9 inline-flex items-center bw-button-sm text-accent active:scale-[var(--press-scale,0.97)] transition-transform"
              >
                {query ? t('+ Add “{query}” as a new song', { query }) : t('+ Add a new song')}
              </button>
            )}
          </>
        ) : (
          <>
            <SourceTabs tab={tab} onLibrary={() => setTab('library')} onManual={goToManual} />
            <PillField
              tone="sheet"
              label={t('Song title *')}
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={t('Enter song title')}
              autoFocus
            />
            <PillField
              tone="sheet"
              label={t('Artist')}
              type="text"
              value={newArtist}
              onChange={(e) => setNewArtist(e.target.value)}
              placeholder={t('Enter artist name')}
            />
            <PillField
              tone="sheet"
              label={t('Link (Spotify, YouTube, Drive)')}
              icon={<Link className="w-5 h-5" />}
              type="url"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              placeholder={t('Paste URL')}
              hint={t('Spotify, YouTube, Google Drive, or any audio link')}
            />
            {saveError && <FormError>{saveError}</FormError>}
          </>
        )}
      </div>
    </BwSheet>
  );
};

/** Selector on the dark sheet: the sheet's inverse (+ check) when active, an outline otherwise. */
const sheetSelector = (active: boolean) =>
  active
    ? 'bg-sheet-foreground text-sheet'
    : 'border-sheet-foreground/85 text-sheet-foreground';

const SourceTabs: React.FC<{ tab: Tab; onLibrary: () => void; onManual: () => void }> = ({ tab, onLibrary, onManual }) => {
  const t = useT();
  return (
    <div className="flex items-center gap-2">
      <Selector selected={tab === 'library'} onClick={onLibrary} className={sheetSelector(tab === 'library')}>
        {t('From library')}
      </Selector>
      <Selector selected={tab === 'add'} onClick={onManual} className={sheetSelector(tab === 'add')}>
        {t('Type it in')}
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
