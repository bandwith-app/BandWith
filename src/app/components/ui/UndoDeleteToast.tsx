/**
 * U2.5 · "Deleted “X” · Undo" for 10 s, above the nav (songs, setlists,
 * gear). Mounted once for the whole app; it also flushes waiting deletes
 * when the app goes to the background. A delete that failed is said here
 * (the row is already back on its screen).
 */
import React, { useEffect, useState } from 'react';
import { AlertCircle, RotateCcw, X } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { UserError, userMessage } from '@/lib/userError';
import { haptic } from '@/lib/haptics';
import {
  dismissDeleteFailure,
  type DeleteFailure,
  installDeleteFlush,
  undoDelete,
  useDeferredDeletes,
} from '@/lib/deferredDelete';
import { NoteText } from '@/app/components/ui/Accidentals';
import { LOCK_OK } from '@/lib/liveLockLayer';
import { lockGate } from '@/lib/liveLock';
import { onStageNow } from '@/lib/onStage';

const FAILURE_MS = 8_000;

/** "Couldn’t delete “X”. It’s back." and why. A service that worded its error keeps the server's as its cause, so it isn't said twice. */
const deleteFailureText = ({ label, error }: DeleteFailure, t: ReturnType<typeof useT>): string => {
  const back = t('Couldn’t delete “{name}”. It’s back.', { name: label });
  if (!(error instanceof UserError)) return userMessage(error, back);
  return error.cause ? userMessage(error.cause, back) : `${back} ${error.message}`;
};

export const UndoDeleteToast: React.FC = () => {
  const t = useT();
  const { pending, failure } = useDeferredDeletes();
  const latest = pending[pending.length - 1] ?? null;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => installDeleteFlush(), []);

  // The countdown ticks while a delete waits.
  useEffect(() => {
    if (!latest) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [latest]);

  // A failure stays a few seconds, or until closed.
  useEffect(() => {
    if (!failure) return;
    const id = setTimeout(dismissDeleteFailure, FAILURE_MS);
    return () => clearTimeout(id);
  }, [failure]);

  const seconds = latest ? Math.max(0, Math.ceil((latest.dueAt - now) / 1000)) : 0;
  const more = pending.length - 1;
  // A note of mine deleted on stage can be taken back while BandWith is locked in Live too.
  const lockOk = /^(personal|rehearsal)-note:/.test(latest?.key ?? '') && onStageNow() ? LOCK_OK : {};

  return (
    <>
      {latest ? (
        <div
          {...lockOk}
          key="undo"
          role="status"
          data-testid="undo-delete-toast"
          data-toast-act=""
          className="bw-toast bw-undo-toast bw-pane-float animate-in fade-in slide-in-from-bottom-2 duration-200 fixed left-4 right-4 max-w-[500px] mx-auto z-[250] pl-4 pr-2 py-2 min-h-14 rounded-2xl shadow-2xl flex items-center gap-3 border border-white/15 backdrop-blur-md bg-zinc-900/95 text-white"
          style={{ bottom: 'var(--bw-toast-bottom)' }}
        >
          <span className="flex-1 min-w-0 bw-label-md line-clamp-3 [overflow-wrap:anywhere]">
            <NoteText text={latest.message ?? t('Deleted “{name}”', { name: latest.label })} />
            {more > 0 && <span className="text-white/70"> {t('+{count} more', { count: more })}</span>}
          </span>
          <button
            type="button"
            aria-label={t('Undo')}
            onClick={() => {
              haptic.tap();
              // Locked in Live, a note of mine comes back after the unlock.
              if (/^(personal|rehearsal)-note:/.test(latest.key) && lockGate(() => void undoDelete(latest.key))) return;
              undoDelete(latest.key);
            }}
            className="shrink-0 h-11 min-w-11 px-4 rounded-full bg-accent text-accent-foreground bw-label-sm flex items-center gap-2 cursor-pointer active:scale-[var(--press-scale,0.97)] transition-transform"
          >
            <RotateCcw className="w-4 h-4" aria-hidden />
            {t('Undo')}
            <span aria-hidden className="tabular-nums opacity-70">{seconds}</span>
          </button>
        </div>
      ) : failure ? (
        <div
          key="failure"
          role="alert"
          className="bw-toast bw-undo-toast bw-pane-float animate-in fade-in slide-in-from-bottom-2 duration-200 fixed left-4 right-4 max-w-[500px] mx-auto z-[250] pl-4 pr-2 py-2 min-h-14 rounded-2xl shadow-2xl flex items-center gap-3 border border-white/10 backdrop-blur-md bg-destructive-solid text-white"
          style={{ bottom: 'var(--bw-toast-bottom)' }}
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
          <span className="flex-1 min-w-0 bw-label-md line-clamp-3 [overflow-wrap:anywhere]">
            {deleteFailureText(failure, t)}
          </span>
          <button
            type="button"
            aria-label={t('Close')}
            onClick={dismissDeleteFailure}
            className="shrink-0 w-11 h-11 rounded-full flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden />
          </button>
        </div>
      ) : null}
    </>
  );
};
