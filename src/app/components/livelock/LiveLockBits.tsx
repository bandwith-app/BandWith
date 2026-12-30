/** What Live itself shows about its lock: the sign, the way into the repertoire, and the one-time row about the rest of the device. */
import React from 'react';
import { ChevronRight, Lock, X } from '@/app/components/icons';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { deviceCanCheck, liveLockPlatform, openLockedRepertoire, sawLockOffer, useLiveLock, useLiveLocked, useLockOfferDue } from '@/lib/liveLock';

export const LockSign: React.FC<{ className?: string }> = ({ className }) => {
  const t = useT();
  if (!useLiveLocked()) return null;
  return (
    <span data-live-locked="" role="status" className={cn('inline-flex items-center gap-1 shrink-0 pl-2 -my-0.5 self-center !leading-none text-white bw-label-xs whitespace-nowrap', className)} style={{ fontFamily: 'var(--font-mono)' }}>
      <Lock aria-hidden className="w-3.5 h-3.5" />
      {t('Locked', { context: 'live' })}
    </span>
  );
};

/** At the foot of the setlist, only while locked. */
export const AllSongsRow: React.FC = () => {
  const t = useT();
  const { locked, place } = useLiveLock();
  if (!locked || !place?.bandId) return null;
  return (
    <button
      type="button"
      data-all-songs=""
      onClick={() => {
        haptic.tap();
        openLockedRepertoire();
      }}
      className="flex w-full items-center gap-3 min-h-14 py-3 border-t border-white/20 text-left text-white shrink-0"
    >
      <span className="flex-1 min-w-0 flex flex-col gap-1">
        <span className="bw-h2 normal-case">{t('All songs')}</span>
        <span className="bw-body-sm text-white/70">{t('The band’s repertoire, to read and play')}</span>
      </span>
      <ChevronRight aria-hidden className="w-5 h-5 shrink-0" />
    </button>
  );
};

/** Once per device, where there is something to lock with. */
export function useLockOffer(): boolean {
  const due = useLockOfferDue();
  const [can, setCan] = React.useState(false);
  React.useEffect(() => {
    if (!due) return;
    let alive = true;
    void deviceCanCheck().then((ok) => alive && setCan(ok));
    return () => {
      alive = false;
    };
  }, [due]);
  return due && can;
}

const isTablet = () => typeof window !== 'undefined' && Math.min(window.screen.width, window.screen.height) >= 700;

export const LockOfferRow: React.FC<{ className?: string }> = ({ className }) => {
  const t = useT();
  const [steps, setSteps] = React.useState(false);
  const android = liveLockPlatform() === 'android';
  const title = android
    ? isTablet() ? t('Lock the tablet when you leave BandWith') : t('Lock the phone when you leave BandWith')
    : isTablet() ? t('Keep the rest of the tablet locked') : t('Keep the rest of the phone locked');
  const content = android
    ? {
        lead: t('Pin BandWith and the device stays in it. To leave, it asks for its code.'),
        lines: [
          t('Open Settings, search for App pinning and turn it on. If it offers to ask for the PIN before unpinning, turn that on too.'),
          t('Open BandWith, then the recent apps. Tap the BandWith icon, then Pin.'),
          t('To leave, swipe up and hold, or hold Back and Recents together. Then enter your code.'),
        ],
        foot: [t('The names change a little from one device to another.'), t('Without pinning, leaving BandWith doesn’t lock the device.')],
      }
    : {
        lead: t('BandWith locks its own pages by itself. Guided Access also keeps whoever holds the device inside BandWith.'),
        lines: [
          t('Open Settings, then Accessibility, then Guided Access. Turn it on.'),
          t('Tap Passcode Settings and set a code. You can add Face ID.'),
          t('Open BandWith, click the side button three times and tap Start. To leave, click it again and use that code.'),
        ],
        foot: [t('With a Home button, use that one. On a tablet, the top button.'), t('BandWith can’t see or start this by itself.')],
      };
  return (
    <div data-lock-offer="" className={cn('flex items-center gap-2 min-w-0 shrink-0', className)}>
      <Lock aria-hidden className="w-5 h-5 text-white/95 shrink-0" />
      <p className="flex-1 min-w-0 text-[15px] leading-[1.3] text-white/95">{title}</p>
      <button
        type="button"
        onClick={() => {
          haptic.tap();
          setSteps(true);
        }}
        className="inline-flex items-center justify-center min-h-11 px-4 rounded-full border border-white/40 text-white bw-label-xs whitespace-nowrap shrink-0"
      >
        {t('How')}
      </button>
      <button
        type="button"
        onClick={() => {
          haptic.tap();
          sawLockOffer();
        }}
        aria-label={t('Close')}
        className="size-11 flex items-center justify-center rounded-full text-white/95 shrink-0"
      >
        <X aria-hidden className="w-5 h-5" />
      </button>
      <BwSheet
        open={steps}
        onClose={() => setSteps(false)}
        title={title}
        footer={
          <PillButton
            onClick={() => {
              haptic.confirm();
              setSteps(false);
              sawLockOffer();
            }}
          >
            {t('Done')}
          </PillButton>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="bw-body-md">{content.lead}</p>
          <ol className="flex flex-col gap-3">
            {content.lines.map((line, i) => (
              <li key={i} className="flex items-baseline gap-3">
                <span aria-hidden className="bw-num text-[15px] font-medium w-5 shrink-0" style={{ fontFamily: 'var(--font-mono)' }}>{i + 1}</span>
                <span className="bw-body-md min-w-0">{line}</span>
              </li>
            ))}
          </ol>
          {content.foot.map((f) => (
            <p key={f} className="bw-body-sm text-muted-foreground">{f}</p>
          ))}
        </div>
      </BwSheet>
    </div>
  );
};
