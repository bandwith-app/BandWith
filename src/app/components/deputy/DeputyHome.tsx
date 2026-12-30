import React from 'react';
import { Capacitor } from '@capacitor/core';
import { useBackWiring } from '@/lib/useBackWiring';
import { DuoAuthLayout } from '@/app/components/onboarding/DuoAuthLayout';
import { usePushNotifications } from '@/app/hooks/usePushNotifications';
import { markAsRead } from '@/lib/services/notifications';
import { useAuth } from '@/lib/AuthContext';
import { DeputyGigsScreen, DeputyHomeFooter } from './DeputyGigsScreen';
import { GuidedTour } from '@/app/components/onboarding/GuidedTour';
import { NotifyAsk } from '@/app/components/notifications/NotifyAsk';
import { useAutoTurn } from '@/lib/autoOpen';
import { useNetworkStatus } from '@/lib/offline/useNetworkStatus';
import { subDroppedMessage } from '@/lib/offline/subAnswers';
import { tourAutoStart } from '@/lib/guidedTour';
import { askSpot, clearSpot } from '@/lib/spotlight';
import { focusFirstRequest } from './focusFirstRequest';

/**
 * Home for an account that has no band of its own but plays as a deputy
 * (086): "Sub gigs", with pushes on, and a way to set up a band. On the
 * open iPhone Duo the brand page sits on the leading page, like sign-in.
 */
const DeputyHome: React.FC<{ onStartBand: () => void; onSignOut: () => void }> = ({ onStartBand, onSignOut }) => {
  const { isAuthenticated } = useAuth();
  // Back closes what is open over this home, as inside the app.
  useBackWiring(Capacitor.isNativePlatform());
  const { initialize, isSupported } = usePushNotifications();
  // First visits: the deputy's guided tour (GuidedTour), resumed where it was skipped.
  const [showTour, setShowTour] = React.useState(() => tourAutoStart('deputy'));
  const tourTurn = useAutoTurn('tour', 'tour', showTour);

  // What waits on this device goes from here too, and an answer the server didn't take is said (walk 2-L1).
  const [notSent, setNotSent] = React.useState<string>();
  useNetworkStatus(undefined, (dropped) => {
    setNotSent(subDroppedMessage(dropped) ?? undefined);
    window.dispatchEvent(new Event('bw:refresh-deputy-gigs'));
  });

  // Requests reach the deputy as pushes: register this device.
  React.useEffect(() => {
    if (isAuthenticated && isSupported) initialize().catch(console.error);
  }, [isAuthenticated, isSupported, initialize]);

  // A push tapped while here: this is already the screen, just refresh.
  React.useEffect(() => {
    const onNavigate = (ev: Event) => {
      const d = (ev as CustomEvent).detail as { requestId?: string; pollId?: string; notificationId?: string } | undefined;
      if (d?.notificationId) void markAsRead(d.notificationId);
      window.dispatchEvent(new CustomEvent('bw:refresh-deputy-gigs'));
      clearSpot();
      if (d?.requestId) askSpot({ kind: 'request', id: d.requestId, ...(d.pollId ? { parts: [`poll:${d.pollId}`] } : {}) });
    };
    window.addEventListener('push-navigate', onNavigate);
    return () => window.removeEventListener('push-navigate', onNavigate);
  }, []);

  return (
    <DuoAuthLayout screenKey="deputy-home">
      <DeputyGigsScreen standalone notSent={notSent} footer={<DeputyHomeFooter onStartBand={onStartBand} onSignOut={onSignOut} />} />
      {showTour && tourTurn && <GuidedTour role="deputy" onClose={() => setShowTour(false)} onAction={focusFirstRequest} />}
      <NotifyAsk />
    </DuoAuthLayout>
  );
};

export default DeputyHome;
