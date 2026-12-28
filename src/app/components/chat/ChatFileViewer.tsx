import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Capacitor } from '@capacitor/core';
import { Download, FileText, Loader2, Share2, X } from '@/app/components/icons';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { ActionError } from '@/app/components/bw/SaveStatus';
import { IconButton, PillButton } from '@/app/components/bw';
import { useT } from '@/lib/i18n';
import { useHoldSound } from '@/lib/liveMode';
import { useSystemBack } from '@/lib/backStack';
import { chatFileKind, chatFileSaveName, formatFileSize } from '@/lib/chatFiles';
import { chatFileBlob, chatFileUrl } from '@/lib/services/chatFileStorage';
import { mayBeOggOpus, needsRewrap, playableSound } from '@/lib/oggOpus';
import { downloadBlobOnWeb, openFile, shareFile } from '@/lib/nativeFiles';
import { lazyScreen } from '@/app/components/ui/lazyLayer';

// pdf.js loads with the first PDF that needs it, not with the app.
const ChatPdfPages = lazyScreen(() => import('./ChatPdfPages').then((m) => ({ default: m.ChatPdfPages })));

/** Audio or video with the device's own controls. While it plays no notification comes over it (Quiet Live). */
const Played: React.FC<React.VideoHTMLAttributes<HTMLVideoElement> & { as: 'audio' | 'video' }> = ({ as: Tag, ...rest }) => {
  const [playing, setPlaying] = useState(false);
  useHoldSound(playing);
  const stopped = () => setPlaying(false);
  return <Tag controls {...rest} onPlay={() => setPlaying(true)} onPause={stopped} onEnded={stopped} />;
};

/** pdf.js didn't load or broke while drawing (an old WebView): the file panel instead. */
class PdfBoundary extends React.Component<{ onError: () => void; children: React.ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.broken ? null : this.props.children;
  }
}

/**
 * A phone or tablet (the app or a browser): Android can't show a PDF in a
 * frame, and iPhone and iPad show only its first page there. The viewer draws
 * its pages with pdf.js instead (ChatPdfPages), except in the iPhone and iPad
 * app, where it opens in Quick Look.
 */
export const pdfNeedsViewer = () => {
  const platform = Capacitor.getPlatform();
  if (platform === 'android' || platform === 'ios') return true;
  if (typeof navigator === 'undefined') return false;
  if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return true;
  // iPadOS Safari says it is a Mac: a touch screen gives it away.
  return /Macintosh/.test(navigator.userAgent) && (navigator.maxTouchPoints ?? 0) > 1;
};

export interface ChatFileRef {
  path: string;
  name: string;
  size?: number | null;
  mime?: string | null;
}

/**
 * A file from the chat, opened inside the app (feedback 12-20, case 224).
 *
 * It covers the chat it came from, nothing else: the detail column on a
 * tablet, a computer and the open Duo, the whole screen on a phone. The chat
 * stays where it was underneath, so Close (or Back) comes back to the same
 * message. Pictures, audio, video, text and PDFs show here; Word, Excel and
 * PowerPoint, and a PDF in the iPhone or iPad app, open with one tap in the
 * device's own preview (Quick Look on iPhone and iPad) or the app that reads
 * them, or download in a browser.
 */
export const ChatFileViewer: React.FC<{ file: ChatFileRef; chatName: string; onClose: () => void }> = ({ file, chatName, onClose }) => {
  const t = useT();
  const native = Capacitor.isNativePlatform();
  const kind = chatFileKind(file.mime, file.name);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [pdfData, setPdfData] = useState<Blob | null>(null);
  // A computer: the browser's viewer in a frame. The iPhone and iPad app:
  // Quick Look. Otherwise (Android app, phone and tablet browsers): pdf.js.
  const pdfMode = kind !== 'pdf' ? null : Capacitor.getPlatform() === 'ios' && native ? 'open' : pdfNeedsViewer() ? 'pages' : 'frame';
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<{ text: string; how: 'open' | 'share' | 'download' } | null>(null);
  // A picture, recording or video this device can't play (HEIC, AIFF, FLAC
  // in some browsers): offered to open elsewhere instead of a dead player.
  const [unplayable, setUnplayable] = useState(false);
  // A voice note on a device that can't play Ogg: what plays is the same sound rewrapped (oggOpus.ts); Share keeps the file.
  const [rewrapped, setRewrapped] = useState<string | null>(null);
  useEffect(() => () => void (rewrapped && URL.revokeObjectURL(rewrapped)), [rewrapped]);
  const closeRef = useRef<HTMLButtonElement>(null);
  const closedRef = useRef(false);
  const close = useCallback(() => {
    closedRef.current = true;
    onClose();
  }, [onClose]);

  // Android Back and Escape close the file, never the chat beneath it. Once
  // closed (fading out), a second Back belongs to the chat.
  useSystemBack(true, () => {
    if (closedRef.current) return false;
    close();
    return true;
  });

  const load = useCallback(async () => {
    setFailed(false);
    setUrl(null);
    setText(null);
    setPdfData(null);
    const signed = await chatFileUrl(file.path);
    if (!signed) {
      setFailed(true);
      return;
    }
    if (kind === 'text') {
      const blob = await chatFileBlob(signed, 'text/plain');
      if (!blob) {
        setFailed(true);
        return;
      }
      setText(await blob.text());
    }
    if (pdfMode === 'pages') {
      const blob = await chatFileBlob(signed, 'application/pdf');
      if (!blob) {
        setFailed(true);
        return;
      }
      setPdfData(blob);
    }
    if (kind === 'audio' && mayBeOggOpus(file.name) && needsRewrap()) {
      const sound = await playableSound(signed, file.name);
      if (sound !== signed) setRewrapped(sound);
    }
    setUrl(signed);
  }, [file.path, file.name, kind, pdfMode]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, []);

  // Shown here: pictures, audio, video, text and PDFs (not in the iPhone app, see pdfMode).
  const inline = !unplayable && (kind === 'image' || kind === 'audio' || kind === 'video' || kind === 'text' || pdfMode === 'frame' || pdfMode === 'pages');
  const cantShow = useCallback(() => setUnplayable(true), []);

  /** Phone: the phone's own preview (Quick Look on iPhone) or the app that opens it. Computer: a download. */
  const openElsewhere = async (how: 'open' | 'share' | 'download') => {
    if (!url || busy) return;
    setBusy(true);
    setActionError(null);
    try {
      const blob = pdfData ?? (await chatFileBlob(url, file.mime));
      if (!blob) throw new Error('not loaded');
      const saveAs = chatFileSaveName(file.name, file.mime);
      if (how === 'download' || !native) downloadBlobOnWeb(blob, saveAs);
      else if (how === 'share') await shareFile(blob, saveAs, { dialogTitle: file.name });
      else await openFile(blob, saveAs, { dialogTitle: file.name });
    } catch {
      setActionError({ text: t('Couldn’t open the file'), how });
    } finally {
      setBusy(false);
    }
  };

  const size = file.size ? formatFileSize(file.size) : '';

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={file.name}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      className="bw-chat-file-viewer absolute inset-0 z-[5] bg-background text-foreground flex flex-col"
      // The chat column's side room (the Duo's rail, a sideways phone's
      // cutout): an absolute layer would otherwise run under it.
      style={{ paddingLeft: 'inherit', paddingRight: 'inherit' }}
    >
      {/* Laptop pose: all of it on the Display (index.css, .bw-chat-detail .bw-chat-top). */}
      <div className="bw-chat-top flex-1 min-h-0 flex flex-col">
        <div className="flex items-center gap-3 px-4 pb-3 shrink-0 bw-status-clear" style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}>
          <IconButton ref={closeRef} label={t('Close')} variant="outline" icon={<X />} onClick={close} />
          <div className="flex-1 min-w-0 flex flex-col">
            <h3 className="bw-h3 text-foreground truncate">{file.name}</h3>
            <p className="bw-body-sm text-muted-foreground truncate">
              {t('From {chat}', { chat: chatName })}
              {size ? ` · ${size}` : ''}
            </p>
          </div>
          {native ? (
            <IconButton label={t('Share')} variant="ghost" icon={busy ? <Loader2 className="animate-spin" /> : <Share2 />} disabled={!url || busy} onClick={() => void openElsewhere('share')} />
          ) : (
            <IconButton label={t('Download')} variant="ghost" icon={busy ? <Loader2 className="animate-spin" /> : <Download />} disabled={!url || busy} onClick={() => void openElsewhere('download')} />
          )}
        </div>
        {actionError && (
          <ActionError
            message={actionError.text}
            onRetry={() => void openElsewhere(actionError.how)}
            retrying={busy}
            className="mx-4 mb-2 p-3"
          />
        )}

        <div className="flex-1 min-h-0 flex flex-col px-4 pb-4" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
          {failed ? (
            // The shared "couldn't load" (block 2): not only the connection —
            // the file may be gone (deleted for everyone, or you left the chat).
            <div className="flex-1 flex items-center justify-center">
              <LoadFailed message={t('Couldn’t open the file')} onRetry={() => void load()} className="w-full max-w-[420px]" />
            </div>
          ) : !url ? (
            <div className="flex-1 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-label={t('Loading')} />
            </div>
          ) : inline ? (
            pdfMode === 'pages' && pdfData ? (
              <PdfBoundary onError={cantShow}>
                <React.Suspense
                  fallback={
                    <div className="flex-1 flex items-center justify-center">
                      <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-label={t('Loading')} />
                    </div>
                  }
                >
                  <ChatPdfPages
                    data={pdfData}
                    name={file.name}
                    onError={cantShow}
                    // Links in a PDF, or its own reader's tools: the app that reads it.
                    action={native ? (
                      <PillButton variant="outline" size="md" fullWidth={false} loading={busy} onClick={() => void openElsewhere('open')}>
                        {t('Open in another app')}
                      </PillButton>
                    ) : undefined}
                  />
                </React.Suspense>
              </PdfBoundary>
            ) : kind === 'pdf' ? (
              <iframe src={url} title={file.name} className="flex-1 w-full min-h-0 rounded-[20px] border border-border bg-white" />
            ) : kind === 'image' ? (
              <div className="flex-1 min-h-0 flex items-center justify-center">
                <img src={url} alt={file.name} onError={() => setUnplayable(true)} className="max-w-full max-h-full object-contain rounded-[20px]" />
              </div>
            ) : kind === 'video' ? (
              <div className="flex-1 min-h-0 flex items-center justify-center">
                <Played as="video" src={url} playsInline onError={() => setUnplayable(true)} className="max-w-full max-h-full rounded-[20px] bg-black" aria-label={file.name} />
              </div>
            ) : kind === 'audio' ? (
              <div className="flex-1 flex items-center justify-center">
                <Played as="audio" src={rewrapped ?? url} onError={() => setUnplayable(true)} className="w-full max-w-md" aria-label={file.name} />
              </div>
            ) : (
              <pre className="flex-1 min-h-0 overflow-auto whitespace-pre-wrap break-words rounded-[20px] bg-card p-4 bw-body-md font-[inherit]">{text}</pre>
            )
          ) : (
            // Word, Excel, PowerPoint (and a PDF in the iPhone app, or one that can't be drawn): one tap opens it.
            <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center">
              <div className="w-16 h-16 rounded-full border-[1.5px] border-foreground flex items-center justify-center">
                <FileText className="w-7 h-7" />
              </div>
              <div className="flex flex-col gap-1.5 max-w-sm">
                <p className="bw-h3 break-words">{file.name}</p>
                <p className="bw-label-sm text-muted-foreground">
                  {native ? t('It opens in a preview, or in the app that reads it.') : t('Download it to open it.')}
                </p>
              </div>
              <PillButton
                variant="primary"
                size="md"
                fullWidth={false}
                loading={busy}
                icon={native ? undefined : <Download className="w-[18px] h-[18px]" />}
                onClick={() => void openElsewhere(native ? 'open' : 'download')}
              >
                {!native ? t('Download') : pdfMode === 'pages' ? t('Open in another app') : t('Open', { context: 'verb' })}
              </PillButton>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
};
