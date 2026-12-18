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

/**
 * The band's files, newest first. Offline (or when the server can't be
 * reached) the last list seen on this device, marked `cached`.
 */
export async function listBandFiles(bandId: string, userId?: string | null): Promise<{ files: BandFile[]; cached: boolean; error: string | null }> {
  const { data, error } = await supabase
    .from('band_files')
    .select('id, band_id, name, mime, size, ref, uploaded_by, created_at, updated_at')
    .eq('band_id', bandId)
    .order('created_at', { ascending: false });
  if (!error) {
    const files = (data as BandFile[] | null) ?? [];
    if (userId) void setOfflineItem(listKey(userId, bandId), files).catch(() => undefined);
    await retryCleanup(bandId).catch(() => undefined);
    return { files, cached: false, error: null };
  }
  const kept = userId ? await getOfflineItem<BandFile[]>(listKey(userId, bandId)).catch(() => null) : null;
  return { files: kept ?? [], cached: !!kept, error: error.message ?? 'error' };
}

/** Admin: put the file in the band's folder, then its row. A failed row takes the file back out. */
export async function uploadBandFile(bandId: string, file: File, userId: string): Promise<{ file: BandFile | null; error: string | null }> {
  const mime = bandFileType(file);
  if (!mime) return { file: null, error: 'type' };
  const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}`;
  const path = `${bandId}/${id}-${safeName(file.name)}`;
  const up = await supabase.storage.from(BAND_FILES_BUCKET).upload(path, file, { contentType: mime, upsert: false });
  if (up.error) return { file: null, error: up.error.message };
  const { data, error } = await supabase
    .from('band_files')
    .insert({ band_id: bandId, name: file.name.slice(0, 200), mime, size: file.size, ref: `${REF_PREFIX}${path}`, uploaded_by: userId })
    .select('id, band_id, name, mime, size, ref, uploaded_by, created_at, updated_at')
    .single();
  if (error || !data) {
    // Codex 12-17 H6: a removal that fails is tried once more, then kept on
    // this device and tried again the next time the band's files load.
    if (!(await takeBackOut(path)) && !(await takeBackOut(path))) keepForCleanup(path);
    return { file: null, error: error?.message ?? 'not saved' };
  }
  return { file: data as BandFile, error: null };
}

/** Admin: a new name (the file stays where it is). */
export async function renameBandFile(fileId: string, name: string): Promise<{ error: string | null }> {
  const clean = name.trim().slice(0, 200);
  if (!clean) return { error: 'empty' };
  const { data, error } = await supabase.from('band_files').update({ name: clean }).eq('id', fileId).select('id');
  if (error) return { error: error.message };
  return (data as unknown[] | null)?.length ? { error: null } : { error: 'not allowed' };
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

// Uploads whose row didn't save and whose file couldn't be taken back out
// yet (re-review 2, 12-17): kept here, not per user, so any admin of the
// band on this device finishes them. After a month they're dropped (264:
// a file with no row is readable by the band's admins only).
const CLEANUP_KEY = 'bw-band-files-cleanup-v1';
const CLEANUP_DAYS = 30;
type PendingCleanup = { path: string; at: number };
const readCleanup = (): PendingCleanup[] => {
  try {
    const v = JSON.parse(localStorage.getItem(CLEANUP_KEY) || '[]');
    return Array.isArray(v) ? v.filter((p) => p && typeof p.path === 'string' && typeof p.at === 'number') : [];
  } catch {
    return [];
  }
};
const writeCleanup = (list: PendingCleanup[]) => {
  try {
    if (list.length) localStorage.setItem(CLEANUP_KEY, JSON.stringify(list.slice(-50)));
    else localStorage.removeItem(CLEANUP_KEY);
  } catch {
    /* storage blocked: the next upload failure is tried again on its own */
  }
};
function keepForCleanup(path: string) {
  console.warn('band-files: upload not taken back out yet', path);
  writeCleanup([...readCleanup().filter((p) => p.path !== path), { path, at: Date.now() }]);
}

/**
 * An upload whose row didn't save, taken back out. Only when no row names
 * it: an insert whose answer was lost may have saved, and then the file is
 * the band's. True when settled (removed, already gone, or the band's).
 */
async function takeBackOut(path: string): Promise<boolean> {
  try {
    const { data, error } = await supabase.from('band_files').select('id').eq('ref', `${REF_PREFIX}${path}`).limit(1);
    if (error) return false;
    if ((data as unknown[] | null)?.length) return true;
  } catch {
    return false;
  }
  return !(await removeStored(path));
}

/** The band's kept uploads, tried again; settled and month-old ones leave the list. */
async function retryCleanup(bandId: string) {
  const mine = readCleanup().filter((p) => p.path.startsWith(`${bandId}/`));
  if (!mine.length) return;
  const settled = new Set<string>();
  for (const p of mine) if (await takeBackOut(p.path)) settled.add(p.path);
  const since = Date.now() - CLEANUP_DAYS * 24 * 60 * 60 * 1000;
  writeCleanup(readCleanup().filter((p) => !settled.has(p.path) && p.at > since));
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
export async function deleteBandFile(file: Pick<BandFile, 'id' | 'ref'>): Promise<{ error: string | null }> {
  if (file.ref.startsWith(REF_PREFIX)) {
    const left = await removeStored(file.ref.slice(REF_PREFIX.length));
    if (left) return { error: left };
  }
  const { data, error } = await supabase.from('band_files').delete().eq('id', file.id).select('id');
  if (error) return { error: error.message };
  if (!(data as unknown[] | null)?.length) return { error: 'not allowed' };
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
