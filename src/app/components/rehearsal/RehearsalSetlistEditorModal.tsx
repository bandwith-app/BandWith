import React, { useState, useMemo, useEffect, useRef } from 'react';
import { ListMusic, Save, Copy, Clock, Check } from '@/app/components/icons';
import { RehearsalSong, SetlistTemplate } from './types';
import { BwSheet, PillButton, PillField } from '@/app/components/bw';
import { SongPicker, type PickedSong } from '@/app/components/ui/SongPicker';
import { SetBlocks } from '@/app/components/ui/SetBlocks';
import { useRemovedToast } from '@/app/components/ui/useSetUndo';
import { putBack } from '@/lib/setBlocks';
import { dateName, useT } from '@/lib/i18n';
import { SuggestionAccept } from '@/app/components/bw/SuggestInput';

/** A picked song as the rehearsal wizard's library keeps it. */
const rehearsalSongOf = (p: PickedSong): RehearsalSong => ({
  id: p.id,
  title: p.title,
  artist: p.artist || '',
  key: p.key,
  duration: p.duration_seconds ? `${Math.floor(p.duration_seconds / 60)}:${String(p.duration_seconds % 60).padStart(2, '0')}` : '0:00',
  priority: 'medium',
  type: 'song',
  category: p.category,
});

interface Props {
  isOpen: boolean;
  onClose: () => void;
  initialTemplate: SetlistTemplate | null;
  library: RehearsalSong[];
  onSave: (template: SetlistTemplate) => void;
  onCreate: (template: SetlistTemplate) => void;
  currentUserInitials: string;
  bandId?: string;
  onSongCreated?: (song: RehearsalSong) => void;
}

export const RehearsalSetlistEditorModal: React.FC<Props> = ({
  isOpen, onClose, initialTemplate, library, onSave, onCreate, currentUserInitials, bandId, onSongCreated
}) => {
  const t = useT();
  const [name, setName] = useState('');
  const [currentSongIds, setCurrentSongIds] = useState<string[]>([]);
  // 12-11 one song picker: the same "Add songs" sheet as a gig's sets and the Repertoire (#536).
  const [pickerOpen, setPickerOpen] = useState(false);
  // Songs picked that the wizard's library did not have yet (shown until it does).
  const [picked, setPicked] = useState<RehearsalSong[]>([]);

  const initialNameRef = useRef('');
  const initialSongIdsRef = useRef<string[]>([]);

  const removed = useRemovedToast();
  const { close: closeRemoved } = removed;
  useEffect(() => {
    if (!isOpen) closeRemoved();
  }, [isOpen, closeRemoved]);

  // Initialize
  useEffect(() => {
    if (isOpen) {
      if (initialTemplate) {
        setName(initialTemplate.name);
        setCurrentSongIds(initialTemplate.songIds);
        initialNameRef.current = initialTemplate.name;
        initialSongIdsRef.current = initialTemplate.songIds;
      } else {
        // Empty: "New Setlist" is offered with an accept button, never typed in (12-02 #6).
        setName('');
        setCurrentSongIds([]);
        initialNameRef.current = '';
        initialSongIdsRef.current = [];
      }
      setPickerOpen(false);
      setPicked([]);
    }
  }, [isOpen, initialTemplate]);

  const hasChanges = useMemo(() => {
    if (name !== initialNameRef.current) return true;
    if (currentSongIds.length !== initialSongIdsRef.current.length) return true;
    return currentSongIds.some((id, i) => id !== initialSongIdsRef.current[i]);
  }, [name, currentSongIds]);

  // Derived Songs (Current List)
  const currentSongs = useMemo(() => {
    const find = (id: string) => library.find((s) => s.id === id) ?? picked.find((s) => s.id === id);
    return currentSongIds.map(find).filter(Boolean) as RehearsalSong[];
  }, [currentSongIds, library, picked]);

  const addPicked = (songs: PickedSong[]) => {
    const fresh = songs.filter((p) => !library.some((s) => s.id === p.id)).map(rehearsalSongOf);
    if (fresh.length > 0) {
      setPicked((prev) => [...prev, ...fresh.filter((f) => !prev.some((x) => x.id === f.id))]);
      fresh.forEach((song) => onSongCreated?.(song));
    }
    // A song is in the list once.
    setCurrentSongIds((prev) => [...prev, ...songs.map((p) => p.id).filter((id, i, all) => !prev.includes(id) && all.indexOf(id) === i)]);
  };

  const handleRemoveSong = (id: string) => {
    const was = currentSongIds.map((uid) => ({ uid }));
    setCurrentSongIds((prev) => prev.filter((sid) => sid !== id));
    removed.song(currentSongs.find((s) => s.id === id)?.title ?? '', () =>
      setCurrentSongIds((prev) => putBack(prev.map((uid) => ({ uid })), { uid: id }, was).map((x) => x.uid)));
  };

  const handleSaveAction = (asNew: boolean) => {
      if (!name) return;

      const now = new Date().toISOString();
      let template: SetlistTemplate;

      if (!asNew && initialTemplate) {
          // Update existing
          template = {
              ...initialTemplate,
              name,
              songIds: currentSongIds,
              version: initialTemplate.version + 1,
              updatedAt: now,
              updatedBy: currentUserInitials,
              lastChangeSummary: {
                  added: currentSongIds.length - initialTemplate.songIds.length > 0 ? currentSongIds.length - initialTemplate.songIds.length : 0,
                  removed: initialTemplate.songIds.length - currentSongIds.length > 0 ? initialTemplate.songIds.length - currentSongIds.length : 0
              }
          };
          onSave(template);
      } else {
          // Create new / Save as New
          template = {
              id: `tpl-${Date.now()}`,
              name: asNew && initialTemplate ? `${name} (Copy)` : name,
              songIds: currentSongIds,
              keys: initialTemplate?.keys,
              version: 1,
              updatedAt: now,
              updatedBy: currentUserInitials,
              derivedFromId: asNew && initialTemplate ? initialTemplate.id : undefined
          };
          onCreate(template);
      }
      onClose();
  };

  const sheetTitle = initialTemplate ? t('Edit setlist') : t('New setlist');

  const footer = (
    <div>
      {hasChanges ? (
        <PillButton spoken={initialTemplate ? t('Update setlist') : undefined} onClick={() => handleSaveAction(false)} disabled={!name} icon={<Save className="w-[18px] h-[18px]" />}>
          {initialTemplate ? t('Save') : t('Create setlist')}
        </PillButton>
      ) : (
        <PillButton onClick={onClose} icon={<Check className="w-[18px] h-[18px]" />}>
          {t('Done')}
        </PillButton>
      )}
    </div>
  );

  return (
    <>
    <BwSheet
      open={isOpen}
      onClose={onClose}
      closeLabel={t('Close')}
      overline={currentSongs.length === 1 ? t('Setlist · {count} song', { count: currentSongs.length }) : t('Setlist · {count} songs', { count: currentSongs.length })}
      title={sheetTitle}
      footer={footer}
      zIndex={110}
    >
      <div className="flex flex-col gap-4">
        {/* Name + meta */}
        <PillField
          label={t('Setlist name')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={initialTemplate ? t('e.g. Summer tour 2026') : t('New Setlist')}
          trailing={initialTemplate ? undefined : <SuggestionAccept value={name} suggestion={t('New Setlist')} onAccept={setName} />}
        />
        {initialTemplate && (
          <p className="flex items-center gap-1.5 bw-label-sm text-sheet-foreground/70">
            <Clock className="w-3.5 h-3.5" />
            {t('Edited {date} · v{version} · by {name}', {
              date: dateName(new Date(initialTemplate.updatedAt), { month: 'short', day: 'numeric', year: 'numeric' }),
              version: initialTemplate.version,
              name: initialTemplate.updatedBy,
            })}
          </p>
        )}
        {initialTemplate && hasChanges && (
          <button
            type="button"
            onClick={() => handleSaveAction(true)}
            disabled={!name}
            className="self-start min-h-11 -my-2 inline-flex items-center gap-1.5 bw-label-sm text-sheet-foreground/80 hover:text-sheet-foreground disabled:opacity-40 cursor-pointer"
          >
            <Copy className="w-4 h-4" />
            {t('Save as new')}
          </button>
        )}

        {currentSongs.length === 0 && (
          <div className="flex flex-col items-center text-center gap-2 py-6">
            <ListMusic className="w-8 h-8 text-sheet-foreground/40" />
            <h4 className="bw-h3">{t('List is empty')}</h4>
            <p className="bw-body-sm text-sheet-foreground/60 max-w-[240px]">{t('Tap Add songs to build your set.')}</p>
          </div>
        )}

        {/* The list as a gig's set: long-press to reorder, ✕ to remove, Add songs under it. */}
        <SetBlocks
          sets={[{ uid: 'list', songs: currentSongs.map((song) => ({ uid: song.id, title: song.title, artist: song.artist, songKey: initialTemplate?.keys?.[song.id] ?? song.key, ownKey: song.key })) }]}
          canEdit
          layerZ={130}
          onReorder={(_uid, list) => setCurrentSongIds(list.map((it) => it.uid))}
          onRemoveSong={(_uid, songUid) => handleRemoveSong(songUid)}
          onAddSongs={() => setPickerOpen(true)}
        />
      </div>
    </BwSheet>

    {/* The one song picker of the app, over the setlist. */}
    {isOpen && pickerOpen && (
      <SongPicker
        isOpen
        multiSelect
        zIndex={120}
        bandId={bandId}
        overline={name || t('Setlist')}
        selectedIds={currentSongIds}
        onClose={() => setPickerOpen(false)}
        onSelect={(song) => addPicked([song])}
        onSelectMultiple={(songs) => addPicked(songs)}
        onRemoveSelected={(ids) => setCurrentSongIds((prev) => prev.filter((id) => !ids.includes(id)))}
      />
    )}
    </>
  );
};
