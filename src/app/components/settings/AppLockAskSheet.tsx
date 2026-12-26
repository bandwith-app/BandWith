import React from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { ScanFace, Fingerprint, Lock } from '@/app/components/icons';
import type { DeviceAuthKind } from '@/lib/appLock';
import { RailCover } from '@/lib/railActions';
import { useSheetDrag } from '@/app/components/bw/useSheetDrag';
import { useT } from '@/lib/i18n';
import { useSystemBack } from '@/lib/backStack';
import { useFocusTrap } from '@/lib/focusTrap';
import { placeOf } from '@/lib/bandTab';

/**
 * UX audit 12-15, E-12: the one-time question after the first sign-in on a
 * phone: lock BandWith with Face ID / the fingerprint? Both answers weigh the
 * same; closing the sheet asks again on the next launch. Settings › Privacy &
 * account › App lock changes it later.
 */
export const AppLockAskSheet: React.FC<{
  open: boolean;
  kind: DeviceAuthKind;
  onAnswer: (on: boolean) => void;
  onDismiss: () => void;
}> = ({ open, kind, onAnswer, onDismiss }) => {
  const t = useT();
  const title =
    kind === 'faceId'
      ? t('Lock BandWith with Face ID?')
      : kind === 'touchId'
        ? t('Lock BandWith with Touch ID?')
        : kind === 'passcode'
          ? t('Lock BandWith with your passcode?')
          : t('Lock BandWith with your fingerprint?');
  const Icon = kind === 'faceId' ? ScanFace : kind === 'passcode' ? Lock : Fingerprint;
  const drag = useSheetDrag(onDismiss);
  useSystemBack(open, onDismiss);
  // A modal question: the keyboard stays in it (Codex audit 12-17, 05 #6).
  const sheetRef = React.useRef<HTMLDivElement>(null);
  useFocusTrap(sheetRef, open);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <React.Fragment key="app-lock-ask">
          <RailCover sheet />
          <motion.div
            key="app-lock-ask-scrim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onDismiss}
            className="bw-rail-sheet fixed inset-0 z-[200] bg-black/60"
          />
          <motion.div
            key="app-lock-ask-sheet"
            ref={sheetRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="app-lock-ask-title"
            aria-describedby="app-lock-ask-body"
            data-testid="app-lock-ask-sheet"
            // Not a layer for useLayerOpen: the question waits for Stage mode and sheets, never for itself.
            data-bw-yields=""
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 360 }}
            {...drag.sheet}
            onPointerDown={drag.handle.onPointerDown}
            className="bw-rail-sheet bw-sheet-card touch-none fixed bottom-0 left-0 right-0 z-[201] bg-sheet text-sheet-foreground rounded-t-[32px] sm:rounded-[32px] px-5 pt-3 sm:max-w-lg sm:mx-auto sm:bottom-6 flex flex-col gap-4"
            style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}
          >
            <span className="bw-grabber mx-auto w-10 h-[5px] rounded-full bg-sheet-foreground/85" aria-hidden />
            <div className="flex items-start gap-3">
              <Icon className="w-6 h-6 shrink-0 mt-0.5" aria-hidden />
              <div className="flex flex-col gap-1">
                <span id="app-lock-ask-title" className="bw-label-md">
                  {title}
                </span>
                <span id="app-lock-ask-body" className="bw-body-sm text-sheet-foreground/70">
                  {t('It asks when the app starts again after being closed, not when you switch back to it. You can change this anytime in {place}.', { place: placeOf('privacy', t) })}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onAnswer(false)}
                className="min-h-12 rounded-full border border-sheet-foreground/25 bw-button-sm"
              >
                {t('Not now')}
              </button>
              <button
                type="button"
                onClick={() => onAnswer(true)}
                className="min-h-12 rounded-full border border-sheet-foreground/25 bw-button-sm"
              >
                {t('Turn on')}
              </button>
            </div>
          </motion.div>
        </React.Fragment>
      )}
    </AnimatePresence>,
    document.body
  );
};
