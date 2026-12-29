import { Capacitor, registerPlugin } from '@capacitor/core';
import { readable } from '@/lib/fileName';
import { t } from '@/lib/i18n';
import { isInternalAppUrl } from '@/lib/internalUrl';

export type FileShareResult = 'shared' | 'downloaded' | 'cancelled';

const blobToBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error || new Error('Could not read the file'));
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.readAsDataURL(blob);
  });

export const safeName = (name: string) => readable(name).replace(/[^\w.\- ]+/g, '_').trim() || 'document';

const isCancel = (err: unknown) => {
  const e = err as { name?: string; message?: string } | undefined;
  return e?.name === 'AbortError' || /cancel|abort|dismiss/i.test(String(e?.message || ''));
};

/** Browser download through a temporary link (web only: WebViews ignore it). */
export const downloadBlobOnWeb = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName(fileName);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
};

/**
 * Hands a generated file to the system share sheet.
 * - iOS / Android: writes it to the app cache and opens the native sheet
 *   (Save to Files, Mail with attachment, WhatsApp, AirDrop…).
 * - Web: Web Share with the file when supported, otherwise a download.
 * Resolves 'cancelled' when the user closes the sheet.
 */
export const shareFile = async (
  blob: Blob,
  fileName: string,
  opts: { title?: string; text?: string; dialogTitle?: string } = {}
): Promise<FileShareResult> => {
  const name = safeName(fileName);

  if (Capacitor.isNativePlatform()) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([
      import('@capacitor/filesystem'),
      import('@capacitor/share'),
    ]);
    const data = await blobToBase64(blob);
    const written = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache });
    try {
      await Share.share({
        title: opts.title,
        text: opts.text,
        files: [written.uri],
        dialogTitle: opts.dialogTitle || opts.title,
      });
      return 'shared';
    } catch (err) {
      if (isCancel(err)) return 'cancelled';
      throw err;
    }
  }

  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
  const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ title: opts.title, text: opts.text, files: [file] } as ShareData);
      return 'shared';
    } catch (err) {
      if (isCancel(err)) return 'cancelled';
      // Fall through to a plain download.
    }
  }
  downloadBlobOnWeb(blob, name);
  return 'downloaded';
};

type FileOpener = { open(options: { path: string; mimeType?: string }): Promise<void> };
let fileOpener: FileOpener | null = null;
const nativeOpener = (): FileOpener => {
  // App-local plugin (android FileOpenerPlugin.java, iOS FileOpenerPlugin in
  // BandWithBridgeViewController.swift): ACTION_VIEW / Quick Look.
  fileOpener ??= registerPlugin<FileOpener>('BwFileOpener');
  return fileOpener;
};

const MIME_BY_EXT: Record<string, string> = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', aif: 'audio/aiff', aiff: 'audio/aiff', flac: 'audio/flac', ogg: 'audio/ogg', opus: 'audio/ogg', pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', heic: 'image/heic', webp: 'image/webp', txt: 'text/plain' };

/** The ending a file's own first bytes call for, among those a viewer opens; '' when they don't say. */
export const extByContent = (head: string): string =>
  head.startsWith('%PDF') ? 'pdf'
    : head.startsWith('\x89PNG') ? 'png'
      : head.startsWith('\xff\xd8\xff') ? 'jpg'
        : head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP' ? 'webp'
          : /^.{4}ftyp(heic|heix|mif1)/s.test(head) ? 'heic'
            : '';

export const knownExt = (name: string): string => {
  const ext = /\.([a-z0-9]{1,8})$/i.exec(name)?.[1].toLowerCase() ?? '';
  return ext in MIME_BY_EXT ? ext : '';
};

/**
 * Opens a file already in the app's cache in the system viewer; the share sheet when its ending names no type
 * a viewer takes, or there is no viewer.
 */
export const openCached = async (uri: string, name: string): Promise<void> => {
  const mimeType = MIME_BY_EXT[knownExt(name)];
  if (mimeType) {
    try {
      await nativeOpener().open({ path: uri, mimeType });
      return;
    } catch (err) {
      console.warn('[nativeFiles] Open failed, using the share sheet:', err);
    }
  }
  const { Share } = await import('@capacitor/share');
  await Share.share({ title: name, files: [uri] }).catch((e) => {
    if (!isCancel(e)) throw e;
  });
};

export type FileOpenResult = 'opened' | 'downloaded' | FileShareResult;

/**
 * Opens a generated file for the person to look at (the "PDF" / "Download"
 * action, distinct from Share).
 * - iOS: Quick Look on the file, with the system share button (Save to
 *   Files, Print, Mail…).
 * - Android: the PDF viewer the phone uses (ACTION_VIEW through the
 *   FileProvider), like tapping the file in Files.
 * - Web: a normal browser download.
 * On a phone with no viewer, or an app built before the opener, the file
 * goes to the share sheet instead: the button always does something visible.
 *
 * Before 12-02 this wrote the file to Documents and only showed a line of
 * text: on Android the partner saw "nothing happens".
 */
export const openFile = async (blob: Blob, fileName: string, opts: { dialogTitle?: string } = {}): Promise<FileOpenResult> => {
  const name = safeName(fileName);
  if (!Capacitor.isNativePlatform()) {
    downloadBlobOnWeb(blob, name);
    return 'downloaded';
  }
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const data = await blobToBase64(blob);
  const written = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache });
  try {
    await nativeOpener().open({ path: written.uri, mimeType: blob.type || 'application/pdf' });
    return 'opened';
  } catch (err) {
    console.warn('[nativeFiles] Open failed, using the share sheet:', err);
    return shareFile(blob, name, { dialogTitle: opts.dialogTitle || t('Open PDF') });
  }
};

/** Opens an external URL (wa.me, mailto:, https) outside the app on native. */
export const openExternal = async (url: string) => {
  if (isInternalAppUrl(url)) {
    console.warn('[nativeFiles] Link refused: an internal address of the app');
    return;
  }
  if (Capacitor.isNativePlatform()) {
    // Capacitor hands target=_blank to the OS (UIApplication.open / an
    // Android intent), so wa.me opens WhatsApp and mailto: opens Mail.
    window.open(url, '_blank');
    return;
  }
  if (/^mailto:|^tel:|^sms:/i.test(url)) {
    window.location.href = url;
    return;
  }
  // With 'noopener' window.open always returns null, which used to send the
  // app itself to the link too: open first, then cut the link back.
  const w = window.open(url, '_blank');
  if (!w) {
    window.location.href = url;
    return;
  }
  try {
    w.opener = null;
  } catch {
    /* cross-origin */
  }
};

export type LinkShareResult = 'shared' | 'copied' | 'cancelled';

/**
 * Shares a link with a short message (the rider's web link). Native share
 * sheet on iOS / Android, Web Share in browsers that have it, otherwise the
 * link is copied to the clipboard.
 */
export const shareLink = async (url: string, opts: { title?: string; text?: string; dialogTitle?: string } = {}): Promise<LinkShareResult> => {
  if (Capacitor.isNativePlatform()) {
    const { Share } = await import('@capacitor/share');
    try {
      await Share.share({ title: opts.title, text: opts.text, url, dialogTitle: opts.dialogTitle || opts.title });
      return 'shared';
    } catch (err) {
      if (isCancel(err)) return 'cancelled';
      throw err;
    }
  }
  const nav = navigator as Navigator;
  if (nav.share) {
    try {
      await nav.share({ title: opts.title, text: opts.text, url });
      return 'shared';
    } catch (err) {
      if (isCancel(err)) return 'cancelled';
    }
  }
  await navigator.clipboard?.writeText(url);
  return 'copied';
};
