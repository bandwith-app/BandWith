/**
 * The song editor's unsaved work, kept on the device (owner, 12-22): looking
 * for the lyrics means leaving for the browser, and a phone may close the app
 * meanwhile. Opening the editor of the same song again finds it.
 *
 * The song it was typed on is kept with it: a bandmate's save since then is
 * merged as the editor's own Save does (songDraft.ts), and a field both
 * changed stays a question for that Save. A file picked and not uploaded
 * can't be kept: `fileLost` says it, to pick it again.
 */
import type { Song } from './services/songs';
import { formDraftKey, readFormDraft } from './formDraft';
import { pagesToKeep } from './pages/draft';
import { digitalToKeep } from './score/draft';
import { changedFields, draftOf, mergeWithTheirs, hasPickedFile, timesToKeep, type FileSlot, type SongDraft } from './songDraft';

export interface KeptEdit {
  loaded: Song;
  draft: SongDraft;
  fileLost: boolean;
}

export const songEditorDraftKey = (userId: string | null | undefined, songId: string) => formDraftKey('song-editor', userId, songId);

const withoutFile = (s: FileSlot): FileSlot => ({ ...s, file: null });

/** What is written on the device. */
export const keptEditOf = (loaded: Song, draft: SongDraft, fileLost = false): KeptEdit => ({
  loaded,
  draft: { ...draft, audio: withoutFile(draft.audio), track: withoutFile(draft.track), score: withoutFile(draft.score), pages: pagesToKeep(draft), digital: digitalToKeep(draft), ...timesToKeep(draft) },
  fileLost: fileLost || hasPickedFile(draft),
});

/** The work kept for this song, on the song as it is now; null when there is none, or nothing of it is left to save. */
export function readKeptEdit(key: string | null, now: Song): KeptEdit | null {
  const kept = readFormDraft<KeptEdit>(key)?.value;
  if (!kept?.draft || !kept.loaded || kept.loaded.id !== now.id) return null;
  try {
    // A field added since it was written is as the song had it: not a change.
    let draft: SongDraft = { ...draftOf(kept.loaded), ...kept.draft };
    let loaded = now;
    // Always compared, also with the same `updated_at`: a status or a tempo changed elsewhere in the app
    // is on the song before its new stamp is.
    const merged = mergeWithTheirs(kept.loaded, draft, now);
    // Both changed the same field: the base stays the one it was typed on, so Save asks which to keep.
    if (merged.conflicts.length) loaded = kept.loaded;
    else draft = merged.draft;
    return changedFields(loaded, draft).length || kept.fileLost ? { loaded, draft, fileLost: !!kept.fileLost } : null;
  } catch {
    return null;
  }
}
