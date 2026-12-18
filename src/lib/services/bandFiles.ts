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
  if (!bandFileType(file)) return t('This kind of file can’t be shared. Use a PDF, a picture, a recording, a text file or a Word document.');
  if (file.size > BAND_FILE_MAX_BYTES) return t('This file is over {mb} MB.', { mb: BAND_FILE_MAX_MB });
  return null;
}

// Per user and band: sign-out and leaving the band clear it with the rest (offline/storage).
const listKey = (userId: string | null | undefined, bandId: string) => getCacheKey(userId, bandId, 'band_files');

// Re-review 13/14/18/19/21: every list read (from any screen) and every
// file added, renamed or deleted starts a new generation for the band; a
// read answering after a newer one began is stale: it leaves the device's
// copy alone, and carries the changes made on this device while it was
// asked (kept only while a read is out).
type ListChange = (list: BandFile[]) => BandFile[];
const bandLists = new Map<string, { generation: number; reading: number; changes: Array<{ at: number; change: ListChange }> }>();
const listState = (bandId: string) => {
  let state = bandLists.get(bandId);
  if (!state) bandLists.set(bandId, (state = { generation: 0, reading: 0, changes: [] }));
  return state;
};
const noteListChange = (bandId: string, change: ListChange) => {
  const state = listState(bandId);
  state.generation++;
  if (state.reading) state.changes.push({ at: state.generation, change });
};

/**
 * The band's files, newest first. Offline (or when the server can't be
 * reached) the last list seen on this device, marked `cached`. `stale`: a
 * newer read began, or a file was added, renamed or deleted, before this
 * one answered; those changes are applied to its files.
 */
export async function listBandFiles(
  bandId: string,
  userId?: string | null,
): Promise<{ files: BandFile[]; cached: boolean; error: string | null; stale?: true }> {
  const state = listState(bandId);
  const began = ++state.generation;
  state.reading++;
  let answer: { data: unknown; error: { message: string } | null; count: number | null };
  try {
    answer = await supabase
      .from('band_files')
      .select('id, band_id, name, mime, size, ref, uploaded_by, created_at, updated_at', { count: 'exact' })
      .eq('band_id', bandId)
      .order('created_at', { ascending: false });
  } finally {
    state.reading--;
  }
  const { data, error, count } = answer;
  const stale = state.generation !== began;
  const later = state.changes.filter((c) => c.at > began).map((c) => c.change);
  if (!state.reading) state.changes = [];
  const replay = (list: BandFile[]) => later.reduce((acc, change) => change(acc), list);
  // Re-review 8/9: only a list is an answer. An empty-body 502 has message
  // '', an empty 404 no data and no error, a 404 with [] in it arrives as
  // [] with no count: all errors, never cached. An empty list counts only
  // when the server counted 0.
  if (!error && Array.isArray(data) && (data.length > 0 || count === 0)) {
    const files = data as BandFile[];
    if (stale) return { files: replay(files), cached: false, error: null, stale: true };
    if (userId) void setOfflineItem(listKey(userId, bandId), files).catch(() => undefined);
    return { files, cached: false, error: null };
  }
  const kept = userId ? await getOfflineItem<BandFile[]>(listKey(userId, bandId)).catch(() => null) : null;
  const r = { files: kept ?? [], cached: !!kept, error: error?.message || 'error' };
  return stale ? { ...r, files: replay(r.files), stale: true } : r;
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
        noteListChange(bandId, (list) => (list.some((f) => f.id === found.id) ? list : [found, ...list]));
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
  noteListChange(bandId, (list) => (list.some((f) => f.id === row.id) ? list : [row, ...list]));
  return { file: row, error: null };
}

/** Admin: a new name (the file stays where it is). With `bandId`, reads asked before it come back stale (re-review 19). */
export async function renameBandFile(fileId: string, name: string, bandId?: string): Promise<{ error: string | null }> {
  const clean = name.trim().slice(0, 200);
  if (!clean) return { error: 'empty' };
  const { data, error } = await supabase.from('band_files').update({ name: clean }).eq('id', fileId).select('id');
  if (error) return { error: error.message || 'error' }; // an empty-body 502 has no words (re-review 20)
  if (!(data as unknown[] | null)?.length) return { error: 'not allowed' };
  if (bandId) noteListChange(bandId, (list) => list.map((f) => (f.id === fileId ? { ...f, name: clean } : f)));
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
export async function deleteBandFile(file: Pick<BandFile, 'id' | 'ref'> & { band_id?: string }): Promise<{ error: string | null }> {
  if (file.ref.startsWith(REF_PREFIX)) {
    const left = await removeStored(file.ref.slice(REF_PREFIX.length));
    if (left) return { error: left };
  }
  const { data, error } = await supabase.from('band_files').delete().eq('id', file.id).select('id');
  if (error) return { error: error.message || 'error' };
  if (!(data as unknown[] | null)?.length) return { error: 'not allowed' };
  // Reads asked before it may still list it (re-review 18).
  if (file.band_id) noteListChange(file.band_id, (list) => list.filter((f) => f.id !== file.id));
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
