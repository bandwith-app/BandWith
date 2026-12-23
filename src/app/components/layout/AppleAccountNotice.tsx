import React, { useEffect, useState } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { onMaybeInAppleAccount } from '@/lib/appleSignIn';
import { useT } from '@/lib/i18n';

/**
 * iPhone and iPad, after an account made with Apple was deleted but Apple
 * could not be told (no answer, or the person went on without its sheet):
 * where to remove BandWith by hand, as Apple asks. On the web, not in this
 * device's Settings: it may be on somebody else's Apple Account. Over the welcome screen,
 * so it is mounted once, above the app.
 */
export const AppleAccountNotice: React.FC = () => {
  const t = useT();
  const [open, setOpen] = useState(false);
  useEffect(() => onMaybeInAppleAccount(() => setOpen(true)), []);
  const close = () => setOpen(false);

  return (
    <BwSheet
      open={open}
      onClose={close}
      title={t('One last step with Apple')}
      tone="light"
      zIndex={1010}
      portal
      footer={<PillButton onClick={close}>{t('Got it')}</PillButton>}
    >
      <p className="bw-body-md text-muted-foreground">
        {t('BandWith may still be in your Apple Account. To remove it, go to account.apple.com › Sign-In & Security › Sign in with Apple.')}
      </p>
    </BwSheet>
  );
};

export default AppleAccountNotice;
