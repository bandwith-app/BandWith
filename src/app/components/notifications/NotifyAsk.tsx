import React, { useCallback, useEffect, useState } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { useAuth } from '@/lib/AuthContext';
import { onAppResume } from '@/lib/appResume';
import { useAutoTurn } from '@/lib/autoOpen';
import { todayLocal } from '@/lib/dates';
import { useT } from '@/lib/i18n';
import { NOTIFY_MOMENT_EVENT, notifyAskDue, notifyNotNow } from '@/lib/notifyAsk';
import { askNotificationPermission, checkPushPermissions, isNative } from '@/lib/services/pushNotifications';

/** One line on why, then the system's own question (walk L5). Never for who already answered it. */
export const NotifyAsk: React.FC = () => {
  const t = useT();
  const { user } = useAuth();
  const userId = user?.id;
  const [due, setDue] = useState<'moment' | 'day' | null>(null);

  const look = useCallback(() => {
    if (!userId || !isNative()) return;
    void checkPushPermissions().then((status) => setDue(status === 'prompt' ? notifyAskDue(todayLocal()) : null));
  }, [userId]);
  useEffect(() => {
    look();
    window.addEventListener(NOTIFY_MOMENT_EVENT, look);
    const off = onAppResume(look);
    return () => {
      window.removeEventListener(NOTIFY_MOMENT_EVENT, look);
      off();
    };
  }, [look]);

  // After what the person just did, it isn't held back by a tour seen before; a tour that comes in between leaves it to the next opening.
  const up = useAutoTurn('notify', 'permission', !!due, { free: due === 'moment' });

  const notNow = () => {
    notifyNotNow();
    setDue(null);
  };
  const turnOn = () => {
    setDue(null);
    if (userId) void askNotificationPermission(userId);
  };

  return (
    <BwSheet open={up} onClose={notNow} title={t('Turn on notifications?')}>
      <div className="flex flex-col gap-4 pb-2" data-testid="notify-ask">
        <p className="bw-body-md text-muted-foreground">{t('So you hear when you’re called for a gig.')}</p>
        <PillButton onClick={turnOn}>{t('Turn on')}</PillButton>
        <PillButton variant="ghost" size="md" onClick={notNow}>
          {t('Not now')}
        </PillButton>
      </div>
    </BwSheet>
  );
};
