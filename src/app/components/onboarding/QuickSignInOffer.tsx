import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Fingerprint, ScanFace } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { useSheetDrag } from '@/app/components/bw/useSheetDrag';
import { useCloseOnBack } from '@/lib/overlayBack';
import { useAutoTurn } from '@/lib/autoOpen';
import { supabase } from '@/lib/supabase';
import { rememberQuickSignInDeclined } from '@/lib/quickSignInPrompt';
import { takeQuickSignInOffer, type QuickSignInOfferNote } from '@/lib/quickSignInOffer';
import type { BiometricStatus } from '@/lib/services/biometric';
import { useT } from '@/lib/i18n';

/**
 * "Enable Face ID?" once the password sign-in has worked (UX audit 12-15 ·
 * E-17). Sign in leaves a note (quickSignInOffer); this sheet, mounted over
 * the signed-in app, reads it once. Enable keeps the new session's refresh
 * token (never the password); Not now is remembered for this account.
 */
export const QuickSignInOffer: React.FC = () => {
  const t = useT();
  const [note, setNote] = useState<QuickSignInOfferNote | null>(null);
  const [status, setStatus] = useState<BiometricStatus | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const taken = takeQuickSignInOffer();
    if (!taken) return;
    let live = true;
    void (async () => {
      try {
        const mod = await import('@/lib/services/biometric');
        const s = await mod.checkBiometricAvailability({ allowWebTest: import.meta.env.DEV });
        if (live && s.isAvailable) {
          setStatus(s);
          setNote(taken);
        }
      } catch {
        /* no biometrics here: nothing to offer */
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  // In line with everything else that opens by itself: after the tour, never with it (lib/autoOpen).
  const up = useAutoTurn('quick-sign-in', 'permission', !!note && !!status);

  const close = () => setNote(null);
  const decline = () => {
    if (note) rememberQuickSignInDeclined(note.email);
    close();
  };
  const drag = useSheetDrag(decline);
  useCloseOnBack(up, decline);

  const enable = async () => {
    setSaving(true);
    try {
      const mod = await import('@/lib/services/biometric');
      const { data: { session } } = await supabase.auth.getSession();
      if (session) await mod.saveSessionForBiometric(session, { allowWebTest: import.meta.env.DEV });
    } finally {
      setSaving(false);
      close();
    }
  };

  const name =
    status?.biometryType === 'faceId' ? 'Face ID'
      : status?.biometryType === 'touchId' ? 'Touch ID'
        : status?.biometryType === 'fingerprint' ? t('Fingerprint')
          : status?.biometryType === 'iris' ? t('Iris') : t('Biometric');
  const Icon = status?.biometryType === 'faceId' ? ScanFace : Fingerprint;
  const replacing = note?.replacing;

  // On <body>, above whatever screen the sign-in landed on.
  return createPortal(
    <AnimatePresence>
      {up && note && status && (
        <>
          <motion.div
            key="quick-offer-scrim"
            className="fixed inset-0 z-[300] bg-black/60"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={decline}
          />
          <motion.div
            key="quick-offer-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="quick-offer-title"
            {...drag.sheet}
            onPointerDown={drag.handle.onPointerDown}
            className="bw-sheet-card touch-none fixed inset-x-0 bottom-0 z-[301] bw-sheet-page bg-background text-foreground rounded-t-[24px] px-5 pt-2 sm:max-w-lg sm:mx-auto sm:bottom-6 sm:rounded-[24px]"
            style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 320 }}
          >
            <div className="mx-auto mb-5 h-1 w-10 rounded-full bg-muted-foreground/55" aria-hidden />
            <div className="w-16 h-16 rounded-[20px] bg-accent text-accent-foreground flex items-center justify-center mb-5">
              <Icon className="w-8 h-8" strokeWidth={1.75} />
            </div>
            <p className="bw-label-sm text-muted-foreground mb-1">{t('Faster sign-in')}</p>
            <h2 id="quick-offer-title" className="bw-h2 text-[28px] mb-3">
              {replacing ? t('Use {name} for this account?', { name }) : t('Enable {name}?', { name })}
            </h2>
            <p className="text-[16px] leading-[1.4] text-muted-foreground mb-6 break-words">
              {replacing
                ? t('{name} now signs in {email}. Switch it to {newEmail}?', { name, email: replacing, newEmail: note.email })
                : t('Sign in faster next time using {name}.', { name })}
            </p>
            <div className="flex flex-col gap-3">
              <PillButton spoken={replacing ? t('Switch {name}', { name }) : t('Enable {name}', { name })} onClick={() => void enable()} loading={saving}>
                {replacing ? t('Switch', { context: 'sign in' }) : t('Turn on')}
              </PillButton>
              <PillButton variant="ghost" size="md" onClick={decline}>
                {t('Not now')}
              </PillButton>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
};

export default QuickSignInOffer;
