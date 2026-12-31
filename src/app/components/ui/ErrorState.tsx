import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, WifiOff } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { t } from '@/lib/i18n';
import { noteTrouble } from '@/lib/reviewMemory';
import { getIsNetworkOnline, subscribeNetworkStatus } from '@/lib/offline/networkState';

export interface ErrorStateProps {
  /** Default: "Couldn't load this". */
  title?: string;
  /** Short explanation; pass the Supabase error message when it is user-readable. */
  body?: string;
  /** Primary "Try again". Hidden when omitted. */
  onRetry?: () => void;
  /** Secondary "Go back". Hidden when omitted. */
  onBack?: () => void;
  retryLabel?: string;
  backLabel?: string;
  /** Shows a spinner on "Try again" while the retry is in flight. */
  retrying?: boolean;
  /** More ways on, between Try again and Back ("Message the admin", "Remove notice"). */
  actions?: { label: string; onClick: () => void; busy?: boolean }[];
  icon?: React.ReactNode;
  /** Nothing to do with the signal (the page broke): its own words with or without it. */
  anySignal?: boolean;
  className?: string;
}

const subscribeOnline = (cb: () => void) => {
  const off = subscribeNetworkStatus(cb);
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    off();
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
};
// A Wi-Fi with no internet behind it counts as no signal (readDeadline.ts).
const isOnline = getIsNetworkOnline;

/**
 * Figma "State / Error": icon tile, title, body, primary "Try again" and
 * secondary "Go back". Centred in whatever container it is placed in.
 *
 * No signal (offline phase 1; owner, 12-11: no dead ends offline): a screen
 * with "Try again" is about loading, so it says the thing isn't on this phone
 * yet and shows up once back online, and tries again by itself then. Screens
 * with no "Try again" (deleted, hidden) keep their words.
 */
export const ErrorState: React.FC<ErrorStateProps> = (props) => {
  const online = useSyncExternalStore(subscribeOnline, isOnline, () => true);
  const retryRef = useRef(props.onRetry);
  retryRef.current = props.onRetry;
  useEffect(() => {
    // Broken, not missing: the signal coming back changes nothing, and what was on the page would be lost.
    if (props.anySignal) return;
    const again = () => retryRef.current?.();
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [props.anySignal]);
  if (!online && props.onRetry && !props.anySignal) {
    return (
      <ErrorStateView
        {...props}
        title={t('Not on this device yet')}
        body={t('It shows up here as soon as you’re back online.')}
        icon={<WifiOff className="w-7 h-7 text-foreground" />}
      />
    );
  }
  return <ErrorStateView {...props} />;
};

const ErrorStateView: React.FC<ErrorStateProps> = ({
  title = t("Couldn't load this"),
  body = t('Check your connection and try again.'),
  onRetry,
  onBack,
  retryLabel = t('Try again'),
  backLabel = t('Go back'),
  retrying = false,
  actions,
  icon,
  className,
}) => (
  <motion.div
    // An error in front of them: no review card today (lib/reviewAsk).
    ref={(el) => { if (el) noteTrouble(); }}
    role="alert"
    initial={{ opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.25 }}
    className={cn('flex flex-col items-center justify-center text-center gap-6 px-6 py-12 w-full', className)}
  >
    <div className="flex flex-col items-center gap-4">
      <span
        className="w-16 h-16 rounded-[20px] bg-card text-destructive flex items-center justify-center"
        aria-hidden="true"
      >
        {icon || <AlertTriangle className="w-7 h-7" />}
      </span>
      <div className="flex flex-col items-center gap-2">
        <h2 className="bw-h2 text-foreground">{title}</h2>
        {body && <p className="bw-body-md text-muted-foreground max-w-[300px] [overflow-wrap:anywhere]">{body}</p>}
      </div>
    </div>
    {(onRetry || onBack || !!actions?.length) && (
      <div className="flex flex-col gap-2 w-full max-w-[320px]">
        {onRetry && (
          <PillButton variant="dark" onClick={onRetry} loading={retrying}>
            {retryLabel}
          </PillButton>
        )}
        {actions?.map((a) => (
          <PillButton key={a.label} variant="outline" onClick={a.onClick} loading={a.busy}>
            {a.label}
          </PillButton>
        ))}
        {onBack && (
          <PillButton variant="outline" onClick={onBack}>
            {backLabel}
          </PillButton>
        )}
      </div>
    )}
  </motion.div>
);

export default ErrorState;
