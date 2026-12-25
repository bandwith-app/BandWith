import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, LogOut, WifiOff } from '@/app/components/icons';
import { AuthScreen, Kicker, PillButton } from '@/app/components/bw/Form';
import { DuoAuthLayout } from './DuoAuthLayout';
import { useOnline } from '@/app/components/event/useLivePack';
import { useT } from '@/lib/i18n';

interface BandsLoadErrorProps {
  onRetry: () => Promise<void> | void;
  onSignOut: () => void;
}

/**
 * Signed in, but the band list could not be loaded (offline, server error,
 * an outdated app). Shown instead of onboarding: "no answer" is not "no
 * bands", and onboarding would offer to start over in solo mode while the
 * user's bands are still there.
 *
 * With no internet (owner, 12-11: opened from scratch on a phone where the
 * bands were never saved): it says they come once back online, and it tries
 * again by itself when the signal returns.
 */
export const BandsLoadError: React.FC<BandsLoadErrorProps> = ({ onRetry, onSignOut }) => {
  const t = useT();
  const [retrying, setRetrying] = useState(false);
  const online = useOnline();
  const retryRef = useRef<() => Promise<void>>(async () => {});
  const retry = async () => {
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  };
  retryRef.current = retry;
  useEffect(() => {
    const back = () => void retryRef.current();
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, []);
  return (
    <DuoAuthLayout screenKey="bands-load-error">
      <AuthScreen
        top={<span className="bw-label-sm text-muted-foreground">BandWith</span>}
        footer={
          <>
            <PillButton onClick={() => void retry()} loading={retrying} icon={<RefreshCw className="w-5 h-5" />}>
              {t('Try again')}
            </PillButton>
            <PillButton
              variant="ghost"
              size="md"
              className="text-muted-foreground"
              onClick={onSignOut}
              icon={<LogOut className="w-[18px] h-[18px]" />}
            >
              {t('Sign out')}
            </PillButton>
          </>
        }
      >
        <div className="flex flex-col gap-5">
          <div className="w-16 h-16 rounded-[20px] bg-accent text-accent-foreground flex items-center justify-center [@media(max-height:520px)]:hidden">
            <WifiOff className="w-8 h-8" strokeWidth={1.75} aria-hidden />
          </div>
          <Kicker title={online ? t('Can’t load your bands') : t('No internet')} />
          <p className="bw-body-md text-foreground">
            {online
              ? t('Your bands and gigs are safe. Check your connection and try again. If it keeps happening, update BandWith to the latest version.')
              : t('Your bands haven’t been saved on this device yet. They show up here as soon as you’re back online: no need to sign out.')}
          </p>
        </div>
      </AuthScreen>
    </DuoAuthLayout>
  );
};

export default BandsLoadError;
