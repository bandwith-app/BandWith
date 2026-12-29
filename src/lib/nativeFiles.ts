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

const safeName = (name: string) => readable(name).replace(/[^\w.\- ]+/g, '_').trim() || 'document';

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
