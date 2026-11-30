import React from 'react';
import { DuoAuthLayout } from '@/app/components/onboarding/DuoAuthLayout';
import { usePushNotifications } from '@/app/hooks/usePushNotifications';
import { useAuth } from '@/lib/AuthContext';
import { DeputyGigsScreen, DeputyHomeFooter } from './DeputyGigsScreen';
import { GuidedTour } from '@/app/components/onboarding/GuidedTour';
import { tourAutoStart } from '@/lib/guidedTour';

/**
 * Home for an account that has no band of its own but plays as a deputy
 * (086): "Deputy gigs", with pushes on, and a way to set up a band. On the
 * open iPhone Duo the brand page sits on the leading page, like sign-in.
 */
/** The tour's last button: the first request's answers in view, the first one focused (not the note: no keyboard). */
const focusFirstRequest = () => {
  const el = document.querySelector<HTMLElement>('[data-tour="deputy-requests"]');
  if (!el) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  el.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
};

const DeputyHome: React.FC<{ onStartBand: () => void; onSignOut: () => void }> = ({ onStartBand, onSignOut }) => {
  const { isAuthenticated } = useAuth();
  const { initialize, isSupported } = usePushNotifications();
  const [focusId, setFocusId] = React.useState<string | null>(null);
  // First visits: the deputy's guided tour (GuidedTour), resumed where it was skipped.
  const [showTour, setShowTour] = React.useState(() => tourAutoStart('deputy'));

  // Requests reach the deputy as pushes: register this device.
  React.useEffect(() => {
    if (isAuthenticated && isSupported) initialize().catch(console.error);
  }, [isAuthenticated, isSupported, initialize]);

  // A push tapped while here: this is already the screen, just refresh.
  React.useEffect(() => {
    const onNavigate = (ev: Event) => {
      const d = (ev as CustomEvent).detail as { requestId?: string } | undefined;
      setFocusId(d?.requestId ?? null);
      window.dispatchEvent(new CustomEvent('bw:refresh-deputy-gigs'));
    };
    window.addEventListener('push-navigate', onNavigate);
    return () => window.removeEventListener('push-navigate', onNavigate);
  }, []);

  return (
    <DuoAuthLayout screenKey="deputy-home">
      <DeputyGigsScreen standalone focusId={focusId} footer={<DeputyHomeFooter onStartBand={onStartBand} onSignOut={onSignOut} />} />
      {showTour && <GuidedTour role="deputy" onClose={() => setShowTour(false)} onAction={focusFirstRequest} />}
    </DuoAuthLayout>
  );
};

export default DeputyHome;
