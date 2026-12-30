/** "BandWith is locked": what comes up when something beyond Live is asked for. */
import React from 'react';
import { createPortal } from 'react-dom';
import { Lock, Play, Unlock } from '@/app/components/icons';
import { PillButton, FormError } from '@/app/components/bw/Form';
import { usePedalsRest } from '@/app/components/dashboard/useSwipeNav';
import { backToLive, unlockLive } from '@/lib/liveLock';
import { useT } from '@/lib/i18n';
import { useLockFocus } from './useLockFocus';

/** With nobody touching it, the words come back by themselves: it never stays over them while someone plays. */
export const BACK_BY_ITSELF_MS = 30_000;

export const LockScreen: React.FC<{ canGoBack: boolean; onBack: () => void }> = ({ canGoBack, onBack }) => {
  const t = useT();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(false);
  usePedalsRest(true);
  const focus = useLockFocus();
  React.useEffect(() => {
    if (!canGoBack || busy) return;
    let id = window.setTimeout(backToLive, BACK_BY_ITSELF_MS);
    const again = () => {
      window.clearTimeout(id);
      id = window.setTimeout(backToLive, BACK_BY_ITSELF_MS);
    };
    document.addEventListener('pointerdown', again, true);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('pointerdown', again, true);
    };
  }, [canGoBack, busy]);

  const unlock = async () => {
    setBusy(true);
    setError(false);
    const result = await unlockLive(t('Unlock BandWith'), { cancel: t('Cancel'), title: t('Unlock BandWith') });
    setBusy(false);
    setError(result === 'failed' || result === 'unavailable');
  };

  return createPortal(
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="bw-live-lock-title"
      data-bw-lock-screen=""
      ref={focus}
      tabIndex={-1}
      className="dark bw-fold-message fixed inset-0 z-[400] flex flex-col items-center overflow-y-auto bg-black text-white px-6 select-none outline-none"
      style={{ paddingTop: 'calc(var(--safe-top, 0px) + 24px)', paddingBottom: 'calc(var(--safe-bottom, 0px) + 24px)' }}
    >
      <div className="my-auto w-full max-w-[420px] flex flex-col gap-5 py-4">
        <Lock aria-hidden className="w-16 h-16 shrink-0" />
        <h1 id="bw-live-lock-title" className="bw-display-lg">{t('BandWith is locked')}</h1>
        <p className="bw-body-lg text-white/80">{canGoBack ? t('Money, chats and gigs stay private. The music stays open.') : t('Money, chats and gigs stay private. Unlock to open BandWith.')}</p>
      </div>
      <div className="w-full max-w-[420px] flex flex-col gap-3 shrink-0">
        {error && <FormError>{t('Couldn’t check it’s you. Try again.')}</FormError>}
        <PillButton size="main" loading={busy} icon={<Unlock className="w-[18px] h-[18px]" />} onClick={() => void unlock()}>
          {t('Unlock')}
        </PillButton>
        {canGoBack && (
          <button type="button" onClick={onBack} className="flex items-center justify-center gap-2 min-h-14 px-4 rounded-full border border-white/50 bw-label-md uppercase">
            <Play aria-hidden className="w-[18px] h-[18px] shrink-0" />
            {t('Back to Live')}
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
};
