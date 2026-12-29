/**
 * The band's shared files (migration 255, audit 12-15 D-20): the venue's
 * load-in PDF, a stage plot, the W-9, press photos. Bucket `band-files` is
 * private; objects live under `<band id>/…`. Members read, admins write (RLS
 * on table and bucket). Rows keep `sb://band-files/<path>`; a short-lived
 * signed URL opens the file. Every call returns its error instead of
 * throwing; a write RLS filtered out (0 rows) is reported as an error too.
 */
import { supabase } from '../supabase';
import { safeName } from './songFiles';
import { getCacheKey, getOfflineItem, setOfflineItem } from '../offline/storage';

export const BAND_FILES_BUCKET = 'band-files';
const REF_PREFIX = `sb://${BAND_FILES_BUCKET}/`;
export const BAND_FILE_MAX_MB = 25;
export const BAND_FILE_MAX_BYTES = BAND_FILE_MAX_MB * 1024 * 1024;

/** What the picker offers: documents, pictures and recordings. */
export const BAND_FILE_ACCEPT = '.pdf,.png,.jpg,.jpeg,.heic,.webp,.mp3,.m4a,.aac,.wav,.txt,.docx,application/pdf,image/*,audio/*';

const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  heic: 'image/heic',
  webp: 'image/webp',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  wav: 'audio/wav',
  txt: 'text/plain',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

export interface BandFile {
  id: string;
  band_id: string;
  name: string;
  mime: string | null;
  size: number | null;
  ref: string;
  uploaded_by: string | null;
  created_at: string;
  updated_at?: string;
}

/** The type the bucket accepts for this file, or null (not one the band can share). */
export function bandFileType(file: Pick<File, 'name' | 'type'>): string | null {
  const ext = file.name.toLowerCase().split('.').pop() ?? '';
  const byExt = MIME_BY_EXT[ext];
  if (byExt) return byExt;
  return Object.values(MIME_BY_EXT).includes(file.type) ? file.type : null;
}

/** Why a file can't be shared (the words to show), or null. */
export function bandFileProblem(file: Pick<File, 'name' | 'type' | 'size'>, t: (k: string, v?: Record<string, string | number>) => string): string | null {
  if (!bandFileType(file)) return t('This kind of file can’t be shared. Use a PDF, a picture, an MP3, M4A, AAC or WAV recording, a text file or a Word document.');
  if (!file.size) return t('{name} is empty.', { name: file.name });
  if (file.size > BAND_FILE_MAX_BYTES) return t('This file is over {mb} MB.', { mb: BAND_FILE_MAX_MB });
  return null;
}

// Per user and band: sign-out and leaving the band clear it with the rest (offline/storage).
const listKey = (userId: string | null | undefined, bandId: string) => getCacheKey(userId, bandId, 'band_files');

// Re-review 13/14/18/19/21/22/23: per person and band, every list read
// (from any screen) and every file added, renamed or deleted on this
// device starts a new generation. A read answering after a newer one began
// is stale: it leaves the device's copy alone. Changes are applied to
// answers that may miss them: a stale one gets those made after it was
// asked, the device's copy those made after the last fresh list. A change
// goes once no read still out, nor the device's copy, needs it. A file
// deleted here is never added back by a late upload answer.
type ListChange = (list: BandFile[]) => BandFile[];
// `fresh`: the generation the device's copy holds (set once it is
// written; writes go in order; re-review 25). `out`: each read still out
// and the oldest change it needs. `renames`: the newest rename saved per
// file (a late answer to an older one is not replayed; re-review 24/25).
type ListState = {
  generation: number;
  fresh: number;
  out: Map<number, number>;
  changes: Array<{ at: number; change: ListChange }>;
  deleted: Set<string>;
  renames: Map<string, number>;
  asked: number;
  writing: Promise<unknown>;
};
const bandLists = new Map<string, ListState>();
const listState = (userId: string | null | undefined, bandId: string) => {
  const key = `${userId ?? ''}|${bandId}`;
  let state = bandLists.get(key);
  if (!state) bandLists.set(key, (state = { generation: 0, fresh: 0, out: new Map(), changes: [], deleted: new Set(), renames: new Map(), asked: 0, writing: Promise.resolve() }));
  return state;
};
const noteListChange = (state: ListState, change: ListChange) => {
  state.changes.push({ at: ++state.generation, change });
};
const prune = (state: ListState) => {
  const needed = Math.min(state.fresh, ...state.out.values());
  state.changes = state.changes.filter((c) => c.at > needed);
};
const replayAfter = (state: ListState, after: number, list: BandFile[]) =>
  state.changes.filter((c) => c.at > after).reduce((acc, c) => c.change(acc), list);
const addRow = (state: ListState, row: BandFile) => {
  if (!state.deleted.has(row.id)) noteListChange(state, (list) => (list.some((f) => f.id === row.id) ? list : [row, ...list]));
};

/** The list on screen with this device's changes since the last fresh list (re-review 23). */
export const withDeviceChanges = (bandId: string, userId: string | null | undefined, list: BandFile[]) => {
  const state = listState(userId, bandId);
  return replayAfter(state, state.fresh, list);
};

/**
 * The band's files, newest first. Offline (or when the server can't be
 * reached) the last list seen on this device, marked `cached`, with this
 * device's changes since. `stale`: a newer read began, or a file was
 * added, renamed or deleted, before this one answered; those changes are
 * applied to its files.
 */
export async function listBandFiles(
  bandId: string,
  userId?: string | null,
): Promise<{ files: BandFile[]; cached: boolean; error: string | null; stale?: true }> {
  const state = listState(userId, bandId);
  const began = ++state.generation;
  state.out.set(began, began);
  try {
    const { data, error, count } = await supabase
      .from('band_files')
      .select('id, band_id, name, mime, size, ref, uploaded_by, created_at, updated_at', { count: 'exact' })
      .eq('band_id', bandId)
      .order('created_at', { ascending: false });
    // Re-review 8/9: only a list is an answer. An empty-body 502 has message
    // '', an empty 404 no data and no error, a 404 with [] in it arrives as
    // [] with no count: all errors, never cached. An empty list counts only
    // when the server counted 0.
    if (!error && Array.isArray(data) && (data.length > 0 || count === 0)) {
      const files = data as BandFile[];
      if (state.generation !== began) return { files: replayAfter(state, began, files), cached: false, error: null, stale: true };
      if (!userId) state.fresh = began;
      else
        state.writing = state.writing
          .then(() => setOfflineItem(listKey(userId, bandId), files))
          .then(() => {
            state.fresh = Math.max(state.fresh, began);
            prune(state);
          })
          .catch(() => undefined);
      return { files, cached: false, error: null };
    }
    // The device's copy is as old as the last fresh list now: it gets the
    // changes since, kept until this read is done (re-review 24).
    const copyFrom = state.fresh;
    state.out.set(began, Math.min(began, copyFrom));
    const kept = userId ? await getOfflineItem<BandFile[]>(listKey(userId, bandId)).catch(() => null) : null;
    // Measured after the copy is read: a change landing meanwhile counts.
    const r = { files: replayAfter(state, copyFrom, kept ?? []), cached: !!kept, error: error?.message || 'error' };
    return state.generation !== began ? { ...r, stale: true } : r;
  } finally {
    state.out.delete(began);
    prune(state);
  }
}

/** Admin: put the file in the band's folder, then its row. A failed row takes the file back out. */
export async function uploadBandFile(
  bandId: string,
  file: File,
  userId: string,
): Promise<{ file: BandFile | null; error: string | null; unconfirmed?: boolean }> {
  const mime = bandFileType(file);
  if (!mime) return { file: null, error: 'type' };
  const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}`;
  const path = `${bandId}/${id}-${safeName(file.name)}`;
  const up = await supabase.storage.from(BAND_FILES_BUCKET).upload(path, file, { contentType: mime, upsert: false });
  if (up.error) return { file: null, error: up.error.message || 'not saved' };
  const { data, error, status } = await supabase
    .from('band_files')
    .insert({ band_id: bandId, name: file.name.slice(0, 200), mime, size: file.size, ref: `${REF_PREFIX}${path}`, uploaded_by: userId })
    .select('id, band_id, name, mime, size, ref, uploaded_by, created_at, updated_at')
    .single();
  // Re-review 10: only the row of this file is an answer; a 404 with []
  // in it arrives as 200 and [], which is no row (asked about below).
  if (error || !isRowOf(data, path)) {
    if (!refused(status, error)) {
      // Re-review 5: no answer (connection lost, gateway timeout): the row
      // may still commit after any lookup, so the file is never removed on
      // that alone. A row found is the upload; none: the file stays, with no
      // row, readable by the band's admins only (264), shown nowhere, and it
      // goes with the band.
      const found = await findRow(path);
      if (found) {
        addRow(listState(userId, bandId), found);
        return { file: found, error: null };
      }
      // Re-review 6: not known either way: the screen says so and reads the
      // list again, instead of "try again" (which could add it twice).
      return { file: null, error: error?.message || 'not saved', unconfirmed: true };
    }
    // The server said no (nothing saved): the file goes. A removal that
    // fails is tried once more (Codex 12-17 H6); still there, it stays as
    // above. Re-review 3: no sweep of such files, as it could take the file
    // of an upload whose row is still on its way.
    if (!(await removeStored(path))) return { file: null, error: error?.message || 'not saved' };
    await removeStored(path);
    return { file: null, error: error?.message || 'not saved' };
  }
  const row = data as BandFile;
  addRow(listState(userId, bandId), row);
  return { file: row, error: null };
}

/** Admin: a new name (the file stays where it is). With `list` (band and person), reads asked before it come back stale (re-review 19). */
export async function renameBandFile(
  fileId: string,
  name: string,
  list?: { bandId: string; userId: string | null },
): Promise<{ error: string | null }> {
  const clean = name.trim().slice(0, 200);
  if (!clean) return { error: 'empty' };
  const state = list ? listState(list.userId, list.bandId) : null;
  const ticket = state ? ++state.asked : 0;
  const { data, error } = await supabase.from('band_files').update({ name: clean }).eq('id', fileId).select('id');
  if (error) return { error: error.message || 'error' }; // an empty-body 502 has no words (re-review 20)
  if (!(data as unknown[] | null)?.length) return { error: 'not allowed' };
  if (state && ticket > (state.renames.get(fileId) ?? 0)) {
    state.renames.set(fileId, ticket);
    noteListChange(state, (files) => files.map((f) => (f.id === fileId ? { ...f, name: clean } : f)));
  }
  return { error: null };
}

/**
 * The stored file removed: null, or why not (Storage's error, or a failed
 * request). Re-review 12-17: Storage's delete policy refusing answers no
 * error and an empty list, so the list must name the file, or the file must
 * be gone already (as songFiles' sweep checks).
 */
async function removeStored(path: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.storage.from(BAND_FILES_BUCKET).remove([path]);
    if (error) return error.message || 'not removed';
    if (Array.isArray(data) && (data as Array<{ name?: unknown }>).some((o) => o?.name === path)) return null;
    return (await stillStored(path)) ? 'not removed' : null;
  } catch (e) {
    return e instanceof Error && e.message ? e.message : 'not removed';
  }
}

/**
 * The server answered and refused the row (a Postgres or PostgREST code,
 * or a 4xx): nothing was saved. No answer, or a 5xx with no code (a
 * gateway timing out while the database may still commit): not known.
 */
function refused(status: number, error: { code?: string } | null): boolean {
  if (!error) return false;
  if (error.code && /^([0-9A-Z]{5}|PGRST\d+)$/.test(error.code)) return true;
  return status >= 400 && status < 500;
}

/** The row that names this upload, if one saved (null: none, or it can't be told). */
/** The row of the file at this path (re-review 10/12), nothing else. */
function isRowOf(data: unknown, path: string): data is BandFile {
  const row = data as Partial<BandFile> | null;
  return !!row && !Array.isArray(row) && typeof row.id === 'string' && row.ref === `${REF_PREFIX}${path}`;
}

async function findRow(path: string): Promise<BandFile | null> {
  try {
    const { data, error } = await supabase
      .from('band_files')
      .select('id, band_id, name, mime, size, ref, uploaded_by, created_at, updated_at')
      .eq('ref', `${REF_PREFIX}${path}`)
      .limit(1);
    const row = error || !Array.isArray(data) ? null : data[0];
    return isRowOf(row, path) ? row : null;
  } catch {
    return null;
  }
}

/** Whether the file is still in the bucket; true when it can't be told. */
async function stillStored(path: string): Promise<boolean> {
  try {
    const { data, error } = await supabase.storage.from(BAND_FILES_BUCKET).info(path);
    if (data) return true;
    const e = error as { statusCode?: unknown; status?: unknown; message?: unknown } | null;
    return !(e && (String(e.statusCode ?? e.status ?? '') === '404' || /not found/i.test(String(e.message ?? ''))));
  } catch {
    return true;
  }
}

/**
 * Admin: the stored file, then the row (Codex 12-17 H6). A file Storage
 * didn't remove keeps its row, so the delete reports the failure and can be
 * tried again; a file already gone is no error, so a retry after a failed
 * row delete finishes it.
 */
export async function deleteBandFile(file: Pick<BandFile, 'id' | 'ref'> & { band_id?: string }, userId?: string | null): Promise<{ error: string | null }> {
  if (file.ref.startsWith(REF_PREFIX)) {
    const left = await removeStored(file.ref.slice(REF_PREFIX.length));
    if (left) return { error: left };
  }
  const { data, error } = await supabase.from('band_files').delete().eq('id', file.id).select('id');
  if (error) return { error: error.message || 'error' };
  if (!(data as unknown[] | null)?.length) return { error: 'not allowed' };
  // Reads asked before it may still list it (re-review 18).
  if (file.band_id) {
    const state = listState(userId, file.band_id);
    state.deleted.add(file.id);
    const drop: ListChange = (list) => list.filter((f) => f.id !== file.id);
    noteListChange(state, drop);
    // 12-20 feedback case 253: the copy kept on this device drops it too, so a restart offline
    // (or with the list read failing) never brings it back. In line with the list's own writes.
    if (userId) {
      const key = listKey(userId, file.band_id);
      state.writing = state.writing
        .then(async () => {
          const kept = await getOfflineItem<BandFile[]>(key);
          if (kept?.some((f) => f.id === file.id)) await setOfflineItem(key, drop(kept));
        })
        .catch(() => undefined);
    }
  }
  return { error: null };
}

/** A signed link to open or download the file (an hour), or null. */
export async function bandFileUrl(ref: string, download?: string): Promise<string | null> {
  if (!ref.startsWith(REF_PREFIX)) return null;
  const { data, error } = await supabase.storage
    .from(BAND_FILES_BUCKET)
    .createSignedUrl(ref.slice(REF_PREFIX.length), 60 * 60, download ? { download } : undefined);
  return error ? null : data?.signedUrl ?? null;
}

/** "1.2 MB", "340 KB". */
export const fileSizeLabel = (bytes: number | null | undefined): string => {
  if (!bytes || bytes < 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};
