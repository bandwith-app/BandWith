/**
 * My own files for a song (song_personal_files, 109), kept on the device
 * for live mode with no signal (live pack, plan §3.1). Native apps only:
 * downloaded once into the library with no cloud backup (like the Regia's
 * audio, regiaAudio.ts), opened from there with the system's share/preview
 * sheet. Signed URLs expire after an hour, so the pack never keeps them.
 */
import { Capacitor } from '@capacitor/core';
import { downloadWhole, isMissing, sizeOnServer } from './nativeDownload';
import { resolveSongFileUrl, safeName } from './services/songFiles';
import type { LivePackFile } from './livePack';
import { extByContent, knownExt, openCached, safeName as shownName } from '@/lib/nativeFiles';

const DIR = 'live-pack';
/** In the cache: the copy a viewer is shown (openPackFile). One at a time, gone at sign-out with the kept files. */
const OPENED = 'opened';

const fs = () => import('@capacitor/filesystem');

export const packFilesAvailable = () => Capacitor.isNativePlatform();

/** Where a file goes: live-pack/<user>/<file id>-<name>. */
export const packFilePath = (userId: string, file: Pick<LivePackFile, 'id' | 'name'>) => `${DIR}/${userId}/${file.id}-${safeName(file.name || 'file')}`;
const locOf = async (userId: string, file: Pick<LivePackFile, 'id' | 'name'>) => {
  const { Directory } = await fs();
  return { path: packFilePath(userId, file), directory: Directory.LibraryNoCloud as string };
};

/**
 * Is the file on the device? 'there' (size > 0), 'gone' (surely not: missing
 * or empty), 'unknown' (the check failed: it may well be there, so nothing
 * that removes it or forgets it may follow from this).
 */
export async function packFileState(local: LivePackFile['local']): Promise<'there' | 'gone' | 'unknown'> {
  if (!local || !packFilesAvailable()) return 'gone';
  try {
    const { Filesystem } = await fs();
    const st = await Filesystem.stat(local as never);
    return st.size > 0 ? 'there' : 'gone';
  } catch (e) {
    return isMissing(e) ? 'gone' : 'unknown';
  }
}

/** The file is on the device (its size > 0). */
export async function hasPackFile(local: LivePackFile['local']): Promise<boolean> {
  return (await packFileState(local)) === 'there';
}

/** The size of a stored file, without downloading it. Null: it doesn't say. */
export async function remoteFileSize(ref: string): Promise<number | null> {
  const url = await resolveSongFileUrl(ref).catch(() => null);
  const size = url ? await sizeOnServer(url) : null;
  return typeof size === 'number' ? size : null;
}

/**
 * Is this copy shorter than the file it is of? Up to 1.1.0 a download that broke off stayed and counted (Android):
 * each copy of then is looked at once with internet, against what is stored. `whole` on the ones known not to be.
 */
export async function packFileCut(file: Pick<LivePackFile, 'ref' | 'size' | 'local'>): Promise<boolean> {
  const { local } = file;
  if (!local || local.whole || !packFilesAvailable() || (typeof navigator !== 'undefined' && navigator.onLine === false)) return false;
  try {
    const { Filesystem } = await fs();
    const { size } = await Filesystem.stat(local as never);
    const stored = file.size && size >= file.size ? file.size : await remoteFileSize(file.ref);
    if (stored == null) return false; // not said now: asked again at the next refresh
    if (size < stored) return true;
    local.whole = true;
    return false;
  } catch {
    return false;
  }
}

/** Download one of my files onto the device; null when it can't be (offline, link gone). `mayStart`: asked right before the transfer itself starts (false: none starts, null). */
export async function downloadPackFile(userId: string, file: LivePackFile, mayStart: () => boolean = () => true): Promise<LivePackFile['local'] | null> {
  if (!packFilesAvailable()) return null;
  const loc = await locOf(userId, file);
  // Here already, though no pack knows it: a run that ended before it was saved.
  const here: NonNullable<LivePackFile['local']> = { ...loc };
  if ((await hasPackFile(here)) && !(await packFileCut({ ...file, local: here }))) return here;
  const url = await resolveSongFileUrl(file.ref).catch(() => null);
  if (!url) return null;
  try {
    const { Filesystem } = await fs();
    await Filesystem.mkdir({ path: `${DIR}/${userId}`, directory: loc.directory as never, recursive: true }).catch(() => undefined);
    if (!mayStart()) return null;
    await downloadWhole(url, loc);
    return { ...loc, whole: true };
  } catch {
    return null;
  }
}

export { isMissing };

/**
 * Every file in the user's folder on the device (whatever pack, if any,
 * points to it). No folder: none. A folder that can't be read: an error.
 */
export async function listPackFiles(userId: string): Promise<Array<NonNullable<LivePackFile['local']>>> {
  if (!packFilesAvailable()) return [];
  const { Filesystem, Directory } = await fs();
  const folder = { path: `${DIR}/${userId}`, directory: Directory.LibraryNoCloud };
  try {
    await Filesystem.stat(folder);
  } catch (e) {
    if (isMissing(e)) return []; // no folder yet
    throw e; // can't tell what is there
  }
  const { files } = await Filesystem.readdir(folder);
  return files.filter((f) => f.type !== 'directory').map((f) => ({ path: `${DIR}/${userId}/${f.name}`, directory: Directory.LibraryNoCloud as string }));
}

/** Space my kept files take (bytes). */
export async function packFilesSize(files: LivePackFile[]): Promise<number> {
  if (!packFilesAvailable()) return 0;
  const { Filesystem } = await fs();
  let total = 0;
  for (const f of files) {
    if (!f.local) continue;
    try {
      total += (await Filesystem.stat(f.local as never)).size || 0;
    } catch {
      /* gone */
    }
  }
  return total;
}

/** Remove the given kept files. */
export async function removePackFiles(files: LivePackFile[]): Promise<void> {
  if (!packFilesAvailable()) return;
  const { Filesystem } = await fs();
  await Promise.all(files.filter((f) => f.local).map((f) => Filesystem.deleteFile(f.local as never).catch(() => undefined)));
}

/**
 * "Delete all": the user's whole folder goes; when it can't, each file in it.
 * Rejects when files may remain (the folder can't be read, or one won't go).
 */
export async function removeUserPackFiles(userId: string): Promise<void> {
  if (!packFilesAvailable()) return;
  const { Filesystem, Directory } = await fs();
  await removeOpenedCopy();
  try {
    await Filesystem.rmdir({ path: `${DIR}/${userId}`, directory: Directory.LibraryNoCloud, recursive: true });
    return;
  } catch {
    /* no folder, or it wouldn't go: each file below */
  }
  // No folder: nothing. A folder that can't be read: an error (listPackFiles).
  const files = await listPackFiles(userId);
  const results = await Promise.allSettled(files.map((local) => Filesystem.deleteFile(local as never)));
  if (results.some((r) => r.status === 'rejected')) throw new Error('some offline files could not be removed');
}

/** The copy shown to a viewer goes. True: surely gone. */
async function removeOpenedCopy(): Promise<boolean> {
  const { Filesystem, Directory } = await fs();
  const folder = { path: OPENED, directory: Directory.Cache };
  try {
    await Filesystem.rmdir({ ...folder, recursive: true });
    return true;
  } catch {
    return Filesystem.stat(folder).then(
      () => false,
      (e) => isMissing(e),
    );
  }
}

/** Every account's kept files go but `keep`'s (asked before each folder). True: they are surely gone. */
export async function removePackFilesExcept(keep: () => string | null | undefined): Promise<boolean> {
  if (!packFilesAvailable()) return true;
  const { Filesystem, Directory } = await fs();
  const copyGone = await removeOpenedCopy();
  const folder = { path: DIR, directory: Directory.LibraryNoCloud };
  let accounts: string[];
  try {
    await Filesystem.stat(folder);
    accounts = (await Filesystem.readdir(folder)).files.map((f) => f.name);
  } catch (e) {
    return isMissing(e) && copyGone; // no folder yet
  }
  let gone = copyGone;
  for (const a of accounts) if (a !== keep()) await removeUserPackFiles(a).catch(() => (gone = false));
  return gone;
}

/** The mark of a sign-out not finished (leftDevice.ts), a file of its own beside the folder. */
const LEFT = 'left-account';
export async function setLeftMark(on: boolean): Promise<void> {
  if (!packFilesAvailable()) return;
  const { Filesystem, Directory } = await fs();
  const file = { path: LEFT, directory: Directory.LibraryNoCloud };
  if (on) await Filesystem.writeFile({ ...file, data: 'MQ==' });
  else if (await hasLeftMark()) await Filesystem.deleteFile(file);
}
export async function hasLeftMark(): Promise<boolean> {
  if (!packFilesAvailable()) return false;
  const { Filesystem, Directory } = await fs();
  return Filesystem.stat({ path: LEFT, directory: Directory.LibraryNoCloud }).then(
    () => true,
    () => false,
  );
}

/**
 * Open a kept file in the system viewer (Quick Look, Android's PDF or picture app). The viewers read the app's
 * cache only, so a copy goes there. With no viewer for it, the share sheet (open in, save).
 */
export async function openPackFile(file: LivePackFile): Promise<boolean> {
  if (!file.local || !(await hasPackFile(file.local))) return false;
  try {
    const { Filesystem, Directory } = await fs();
    let ext = knownExt(file.local.path) || knownExt(file.name);
    // No ending that says what it is: its first bytes do.
    if (!ext) {
      const { data } = await Filesystem.readFile({ ...(file.local as { path: string; directory: never }), offset: 0, length: 16 });
      ext = extByContent(atob(data as string));
    }
    const name = shownName(!ext || knownExt(file.name) === ext ? file.name : `${file.name}.${ext}`);
    await removeOpenedCopy();
    await Filesystem.mkdir({ path: OPENED, directory: Directory.Cache, recursive: true }).catch(() => undefined);
    const { uri } = await Filesystem.copy({ from: file.local.path, directory: file.local.directory as never, to: `${OPENED}/${name}`, toDirectory: Directory.Cache });
    await openCached(uri, name);
    return true;
  } catch {
    return false;
  }
}
