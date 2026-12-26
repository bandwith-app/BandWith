/**
 * A native download is saved under its name only once it is all here. Android's plugin writes straight into the file
 * it is given and leaves what it wrote when it breaks off (iOS downloads to a temporary place and moves it), and
 * nothing at all runs when the app is killed: so it comes down beside, in `<name>.<run>.part`, is checked, and only
 * then takes the name. What a killed app left is swept (sweepParts).
 */
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import type { Directory as Dir } from '@capacitor/filesystem';
import { noteIfNoRoom } from './deviceRoom';

export interface Place {
  path: string;
  directory: string;
}

const PART = '.part';
export const isPart = (name: string): boolean => name.endsWith(PART);

/** Coming down now, in this run of the app. */
const live = new Set<string>();
let runs = 0;

/** It ended before all of it was here. */
export class CutShort extends Error {}

let loaded: Promise<[typeof import('@capacitor/filesystem'), typeof import('@capacitor/file-transfer')]> | null = null;
/** The plugins, imported once (concurrent first imports would load them twice). */
const plugins = async () => {
  const [{ Filesystem }, { FileTransfer }] = await (loaded ??= Promise.all([import('@capacitor/filesystem'), import('@capacitor/file-transfer')]));
  return { Filesystem, FileTransfer };
};
const as = (p: Place) => p as { path: string; directory: Dir };

/**
 * `url` into `to` (its folder must be there), in place of whatever has that name. Throws when it didn't come, or not
 * whole, or `ok` (it is all here, under the name it is given) says no: then `to` is as it was, and nothing else stays.
 */
export async function downloadWhole(
  url: string,
  to: Place,
  { onProgress, ok }: { onProgress?: (fraction: number | null) => void; ok?: (at: Place) => Promise<boolean> } = {},
): Promise<void> {
  const { Filesystem, FileTransfer } = await plugins();
  const part = { path: `${to.path}.${Date.now().toString(36)}${++runs}${PART}`, directory: to.directory };
  live.add(part.path);
  let expected = 0;
  const listener = await FileTransfer.addListener?.('progress', (p) => {
    if (p.url !== url) return;
    if (p.lengthComputable && p.contentLength > 0) expected = p.contentLength;
    onProgress?.(p.lengthComputable && p.contentLength > 0 ? Math.min(1, p.bytes / p.contentLength) : null);
  });
  try {
    const { uri } = await Filesystem.getUri(as(part));
    // No CORS, straight to disk (a 50 MB file never sits in memory).
    await FileTransfer.downloadFile({ url, path: uri, progress: true });
    const { size } = await Filesystem.stat(as(part));
    // More than it said is a file sent compressed; less is one that broke off.
    if (!size || size < expected) throw new CutShort();
    if (ok && !(await ok(part))) throw new Error('refused');
    const name = () => Filesystem.rename({ from: part.path, directory: part.directory as Dir, to: to.path, toDirectory: to.directory as Dir });
    await name().catch(async () => {
      // iOS doesn't move a file over another.
      await Filesystem.deleteFile(as(to));
      await name();
    });
  } catch (e) {
    await Filesystem.deleteFile(as(part)).catch(() => undefined);
    await noteIfNoRoom(expected);
    // `left`: what came couldn't be deleted.
    const left = await Filesystem.stat(as(part)).then(() => true, () => false);
    throw Object.assign(e instanceof Error ? e : new Error(String(e)), { left });
  } finally {
    live.delete(part.path);
    void listener?.remove();
  }
}

/** What is left of downloads of an app that was killed goes. Never one coming down now. */
export async function sweepParts(folder: Place): Promise<void> {
  const { Filesystem } = await plugins();
  try {
    const { files } = await Filesystem.readdir(as(folder));
    for (const f of files) {
      const path = `${folder.path}/${f.name}`;
      if (isPart(f.name) && !live.has(path)) await Filesystem.deleteFile(as({ path, directory: folder.directory })).catch(() => undefined);
    }
  } catch {
    /* no such folder */
  }
}

/** Capacitor's "does not exist" (OS-PLUG-FILE-0008 on iOS and Android; the web build's message). */
export function isMissing(e: unknown): boolean {
  const err = e as { code?: unknown; message?: unknown } | null;
  return err?.code === 'OS-PLUG-FILE-0008' || /does not exist/i.test(String(err?.message ?? ''));
}

/** How big the file at a link is, without downloading it. A site that doesn't let the page ask (Google Drive) is asked by the phone. */
export async function sizeOnServer(url: string): Promise<number | 'not said' | 'no answer'> {
  // A page (Drive's notice, a Wi-Fi sign-in) and a file sent compressed have a size that isn't the file's.
  const read = (ok: boolean, h: (name: string) => string | null | undefined) =>
    ok && !h('content-encoding') && !/^text\/html/i.test(h('content-type') ?? '') && Number(h('content-length')) > 0 ? Number(h('content-length')) : ('not said' as const);
  let said: number | 'not said' | 'no answer' = 'no answer';
  try {
    const r = await fetch(url, { method: 'HEAD' });
    said = read(r.ok, (name) => r.headers.get(name));
  } catch {
    /* no internet, or a site that doesn't answer pages */
  }
  if (typeof said === 'number' || !Capacitor.isNativePlatform()) return said;
  try {
    const r = await CapacitorHttp.request({ method: 'HEAD', url, connectTimeout: 15_000, readTimeout: 15_000 });
    const h: Record<string, string> = Object.fromEntries(Object.entries(r.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
    return read(r.status >= 200 && r.status < 300, (name) => h[name]);
  } catch {
    return said;
  }
}
