import React, { useEffect, useRef, useState } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { setOfflineSignOutGate } from '@/lib/offlineSignOut';
import { useT } from '@/lib/i18n';

/**
 * "No internet · Stay signed in / Sign out anyway": asked before a sign-out
 * with no signal (offlineSignOut.ts). Closing the sheet keeps the person
 * signed in. Mounted once, under AuthProvider.
 */
export const OfflineSignOutSheet: React.FC = () => {
  const t = useT();
  const [open, setOpen] = useState(false);
  const answer = useRef<((go: boolean) => void) | null>(null);

  useEffect(
    () =>
      setOfflineSignOutGate(
        () =>
          new Promise<boolean>((resolve) => {
            answer.current?.(false);
            answer.current = resolve;
            setOpen(true);
          }),
      ),
    [],
  );

  const done = (go: boolean) => {
    answer.current?.(go);
    answer.current = null;
    setOpen(false);
  };

  return (
    <BwSheet
      open={open}
      onClose={() => done(false)}
      title={t('No internet')}
      tone="light"
      // Above every screen, the "Update BandWith" one (z 1000) included: it signs out too.
      zIndex={1010}
      portal
      footer={
        <div className="flex flex-col gap-2">
          <PillButton spoken={t('Stay signed in')} onClick={() => done(false)}>{t('Stay')}</PillButton>
          <PillButton variant="outline" onClick={() => done(true)}>
            {t('Sign out anyway')}
          </PillButton>
        </div>
      }
    >
      <p className="bw-body-md text-muted-foreground">
        {t('If you sign out now, you can’t sign back in until you’re online again, and your bands, gigs and songs leave this device.')}
      </p>
    </BwSheet>
  );
};

export default OfflineSignOutSheet;
