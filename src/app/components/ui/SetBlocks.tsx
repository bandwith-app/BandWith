import React, { useState } from 'react';
import { BwSheet, IconButton, ListRow } from '@/app/components/bw/Screen';
import { PillButton, PillField } from '@/app/components/bw/Form';
import { ArrowLeftRight, ChevronDown, ChevronUp, Layers, MoreHorizontal, Pencil, Plus, Trash2 } from '@/app/components/icons';
import { SortableSongList, type SortableSong } from '@/app/components/ui/SortableSongList';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { setStartNumbers } from '@/lib/setlistOrder';
import { NEW_SPARES } from '@/lib/setBlocks';
import { cleanSetName, headShown, SET_NAME_MAX, setLabel } from '@/lib/setMarks';

/**
 * The sets of a setlist, one block each (12-11, simpler sets), the same in
 * the gig overview, the gig form and the Repertoire:
 * - a set's songs, long-press and drag to reorder them, ✕ to remove one;
 * - "Add songs to Set N" under each set (just "Add songs" with one set);
 * - "New set" under the last one; a set's ··· moves it up or down or removes it.
 * - ⇄ on a song moves it to another set or to a new one (owner 12-12); adding
 *   a song from another set in the picker moves it too.
 * - a set's ··· names it, and "Add spares" keeps songs in reserve, last, with "+" for a number (366).
 * Members see the same sets without any control.
 */
export interface SetBlocksSet<S extends SortableSong = SortableSong> {
  uid: string;
  songs: S[];
  name?: string;
  spare?: boolean;
}

interface SetBlocksProps<S extends SortableSong> {
  sets: SetBlocksSet<S>[];
  canEdit: boolean;
  onReorder?: (setUid: string, songs: S[]) => void;
  onRemoveSong?: (setUid: string, songUid: string) => void;
  /** Moves a song (row uid) to the end of another set; null: a new set at the end. */
  onMoveSong?: (songUid: string, toSetUid: string | null) => void;
  /** Opens the song picker for this set (null: no set yet, the first one is made). */
  onAddSongs?: (setUid: string | null) => void;
  onNewSet?: () => void;
  /** A set's own name (none: by its number). Given: the set menu has "Name this set", and there is "Add spares". */
  onNameSet?: (setUid: string, name: string | undefined) => void;
  onMoveSet?: (setUid: string, delta: -1 | 1) => void;
  onRemoveSet?: (setUid: string) => void;
  /** Under the set's name, e.g. "5 songs · 19 min" (default: the song count). */
  setMeta?: (set: SetBlocksSet<S>, index: number) => string;
  renderRow?: React.ComponentProps<typeof SortableSongList<S>>['renderRow'];
  /** Reading (not editing): a tap on a song opens it. */
  onOpenSong?: (song: S) => void;
  /** The same tap while editing too (a gig's setlist: there is no reading first). */
  openWhileEditing?: boolean;
  /** Reading: something of its own at the end of a song's row. */
  songEnd?: (song: S) => React.ReactNode;
  /** Adding is not possible yet (the setlist is still loading). */
  addDisabled?: boolean;
  /** The line on how to open and move a song is said elsewhere on the page. */
  noHint?: boolean;
  /** Stacking of the set menu (above the sheet that holds the list). */
  layerZ?: number;
  className?: string;
}

export function SetBlocks<S extends SortableSong>({
  sets,
  canEdit,
  onReorder,
  onRemoveSong,
  onMoveSong,
  onAddSongs,
  onNewSet,
  onNameSet,
  onMoveSet,
  onRemoveSet,
  noHint = false,
  setMeta,
  renderRow,
  onOpenSong,
  openWhileEditing = false,
  songEnd,
  addDisabled,
  layerZ = 120,
  className,
}: SetBlocksProps<S>) {
  const t = useT();
  const [menuSet, setMenuSet] = useState<string | null>(null);
  const many = headShown(sets);
  const starts = setStartNumbers(sets);
  const total = sets.reduce((n, s) => n + s.songs.length, 0);
  const nameOf = (i: number) => setLabel(sets, i, t);
  const spares = sets.find((s) => s.spare);
  const [naming, setNaming] = useState<{ uid: string; value: string } | null>(null);
  const saveName = () => {
    if (naming) onNameSet?.(naming.uid, cleanSetName(naming.value));
    setNaming(null);
  };
  const countOf = (n: number) => (n === 1 ? t('{count} song', { count: n }) : t('{count} songs', { count: n }));
  const opens = !canEdit || openWhileEditing ? onOpenSong : undefined;
  const menuIndex = sets.findIndex((s) => s.uid === menuSet);
  const [moving, setMoving] = useState<{ setUid: string; songUid: string; title: string } | null>(null);
  const movingFrom = moving ? sets.find((s) => s.uid === moving.setUid) : undefined;
  // A new set for it only when its set keeps other songs.
  const canMoveToNew = !!movingFrom && (movingFrom.spare || movingFrom.songs.length > 1);

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      {canEdit && total > 1 && !noHint && (
        <p className="bw-label-xs text-muted-foreground">{opens ? t('Tap a song to open it, long-press and drag to reorder') : t('Long-press a song and drag to reorder')}</p>
      )}

      {sets.map((set, i) => (
        <section key={set.uid} aria-label={many ? nameOf(i) : undefined} className="flex flex-col gap-1">
          {many && (
            <div className="flex items-center gap-2 pl-1 pb-1 border-b border-foreground/80">
              {/* The name gives way (two lines, then cut), never the count, the minutes or the menu (walk A1). */}
              <div className="flex-1 min-w-0 flex flex-wrap items-baseline gap-x-2">
                <h3 className="bw-label-md min-w-0 max-w-full line-clamp-2 [overflow-wrap:anywhere]">{nameOf(i)}</h3>
                <span className="max-w-full bw-label-xs text-muted-foreground">
                  {set.spare ? `${countOf(set.songs.length)} · ${t('Not in the total')}` : setMeta ? setMeta(set, i) : countOf(set.songs.length)}
                </span>
              </div>
              {canEdit && (
                <IconButton
                  label={t('{set} options', { set: nameOf(i) })}
                  variant="ghost"
                  size="sm"
                  icon={<MoreHorizontal />}
                  onClick={() => setMenuSet(set.uid)}
                />
              )}
            </div>
          )}
          {set.spare && <p className="bw-body-sm text-muted-foreground px-1 pt-1">{t('For when there’s time. Live doesn’t start them by itself.')}</p>}
          {set.songs.length > 0 ? (
            <SortableSongList
              songs={set.songs}
              startNumber={starts[i]}
              numberAs={set.spare ? '+' : undefined}
              canReorder={canEdit}
              label={many ? nameOf(i) : t('Setlist')}
              onReorder={(list) => onReorder?.(set.uid, list)}
              onRemove={canEdit && onRemoveSong ? (uid) => onRemoveSong(set.uid, uid) : undefined}
              rowAction={
                canEdit && onMoveSong && (sets.length > 1 || set.songs.length > 1)
                  ? (song) => {
                      const title = song.title || t('Untitled song');
                      return (
                        <IconButton
                          label={t('Move {title} to another set', { title })}
                          variant="ghost"
                          size="sm"
                          icon={<ArrowLeftRight />}
                          className="w-8 h-8 -my-1 shrink-0"
                          data-row-tool=""
                          onClick={() => setMoving({ setUid: set.uid, songUid: song.uid, title })}
                        />
                      );
                    }
                  : !canEdit
                    ? songEnd
                    : undefined
              }
              onRowClick={opens}
              renderRow={renderRow}
            />
          ) : (
            many && <p className="bw-body-sm text-muted-foreground px-1 py-2">{t('No songs in this set yet.')}</p>
          )}
          {canEdit && onAddSongs && (
            <button
              type="button"
              disabled={addDisabled}
              onClick={() => onAddSongs(set.uid)}
              className="mt-1 min-h-12 px-3 py-2 rounded-[14px] border-[1.5px] border-dashed border-foreground/40 inline-flex items-center justify-center gap-2 bw-button-sm text-foreground disabled:opacity-40 active:scale-[var(--press-scale,0.97)] transition-transform"
            >
              <Plus className="w-4 h-4" aria-hidden />
              {!many ? t('Add songs') : set.spare ? t('Add spares') : t('Add songs to {set}', { set: nameOf(i) })}
            </button>
          )}
        </section>
      ))}

      {canEdit && sets.length === 0 && onAddSongs && (
        <PillButton
          variant="outline"
          size="sm"
          fullWidth={false}
          disabled={addDisabled}
          icon={<Plus className="w-4 h-4" />}
          onClick={() => onAddSongs(null)}
        >
          {t('Add songs')}
        </PillButton>
      )}
      {canEdit && onNewSet && sets.length > 0 && total > 0 && (
        <div className="flex flex-wrap justify-center gap-2">
          <PillButton variant="outline" size="sm" fullWidth={false} disabled={addDisabled} icon={<Layers className="w-4 h-4" />} onClick={onNewSet}>
            {t('New set')}
          </PillButton>
          {!spares && onNameSet && onAddSongs && (
            <PillButton variant="outline" size="sm" fullWidth={false} disabled={addDisabled} icon={<Plus className="w-4 h-4" />} onClick={() => onAddSongs(NEW_SPARES)}>
              {t('Add spares')}
            </PillButton>
          )}
        </div>
      )}

      <BwSheet open={!!naming} onClose={() => setNaming(null)} overline={t('Setlist')} title={t('Name this set')} zIndex={layerZ} portal
        leaveGuard={{ dirty: !!naming && naming.value.trim() !== (sets.find((s) => s.uid === naming.uid)?.name ?? ''), onSave: saveName }}>
        {naming && (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              saveName();
            }}
          >
            <PillField
              label={t('Set name')}
              value={naming.value}
              maxLength={SET_NAME_MAX}
              enterKeyHint="done"
              // The one thing this sheet is for: the cursor is in it, as in "Create setlist" (walk A8).
              autoFocus
              placeholder={setLabel(sets.map((s) => (s.uid === naming.uid ? { ...s, name: undefined } : s)), sets.findIndex((s) => s.uid === naming.uid), t)}
              onChange={(e) => setNaming({ ...naming, value: e.target.value })}
            />
            <PillButton type="submit">{t('Save')}</PillButton>
          </form>
        )}
      </BwSheet>

      <BwSheet
        open={!!movingFrom}
        onClose={() => setMoving(null)}
        overline={t('Move to set')}
        title={moving?.title ?? ''}
        zIndex={layerZ}
        portal
      >
        <div className="flex flex-col gap-2">
          {sets.map((s, i) =>
            s.uid === moving?.setUid ? null : (
              <ListRow
                key={s.uid}
                icon={<Layers />}
                title={nameOf(i)}
                subtitle={countOf(s.songs.length)}
                onClick={() => {
                  if (moving) onMoveSong?.(moving.songUid, s.uid);
                  setMoving(null);
                }}
              />
            )
          )}
          {!spares && onNameSet && total > 1 && (
            <ListRow
              icon={<Plus />}
              title={t('Spares')}
              subtitle={t('Not in the total')}
              onClick={() => {
                if (moving) onMoveSong?.(moving.songUid, NEW_SPARES);
                setMoving(null);
              }}
            />
          )}
          {canMoveToNew && (
            <ListRow
              icon={<Plus />}
              title={t('New set')}
              subtitle={t('Set {n}, at the end', { n: sets.filter((s) => !s.spare).length + 1 })}
              onClick={() => {
                if (moving) onMoveSong?.(moving.songUid, null);
                setMoving(null);
              }}
            />
          )}
        </div>
      </BwSheet>

      <BwSheet
        open={menuIndex >= 0}
        onClose={() => setMenuSet(null)}
        overline={t('Setlist')}
        title={menuIndex >= 0 ? nameOf(menuIndex) : ''}
        zIndex={layerZ}
        portal
      >
        <div className="flex flex-col gap-2">
          {menuIndex >= 0 && !sets[menuIndex].spare && onNameSet && (
            <ListRow
              icon={<Pencil />}
              title={t('Name this set')}
              subtitle={t('The whole band reads it')}
              onClick={() => {
                setNaming({ uid: sets[menuIndex].uid, value: sets[menuIndex].name ?? '' });
                setMenuSet(null);
              }}
            />
          )}
          {menuIndex > 0 && !sets[menuIndex].spare && (
            <ListRow
              icon={<ChevronUp />}
              title={t('Move set up')}
              onClick={() => {
                onMoveSet?.(sets[menuIndex].uid, -1);
                setMenuSet(null);
              }}
            />
          )}
          {menuIndex >= 0 && menuIndex < sets.length - 1 && !sets[menuIndex].spare && !sets[menuIndex + 1].spare && (
            <ListRow
              icon={<ChevronDown />}
              title={t('Move set down')}
              onClick={() => {
                onMoveSet?.(sets[menuIndex].uid, 1);
                setMenuSet(null);
              }}
            />
          )}
          {menuIndex >= 0 && (
            <ListRow
              icon={<Trash2 />}
              title={sets[menuIndex].spare ? t('Remove spares') : t('Remove set')}
              subtitle={
                sets[menuIndex].songs.length > 0
                  ? t('Its songs leave the setlist and stay in the library.')
                  : undefined
              }
              className="text-destructive"
              onClick={() => {
                onRemoveSet?.(sets[menuIndex].uid);
                setMenuSet(null);
              }}
            />
          )}
        </div>
      </BwSheet>
    </div>
  );
}
