import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BrandMark, PillButton } from '@/app/components/bw';
import {
  countPending,
  farewellStep,
  isApkFarewellBuild,
  openPlayApp,
  openPlayListing,
  pendingTotal,
  playAppInstalled,
  removeThisApp,
  sendPending,
} from '@/lib/apkFarewell';
import { onAppResume } from '@/lib/appResume';
import { useAuth } from '@/lib/AuthContext';
import { inLiveMode } from '@/lib/liveMode';
import { useT } from '@/lib/i18n';

/** While changes wait, how often the count is read again (the app underneath keeps sending them). */
const RECOUNT_MS = 10_000;

/**
 * APK → Google Play (docs/plans/apk-to-play.md): the farewell screen of the
 * last sideloaded APK (com.bandwith.app). Full screen and branded like
 * "Update BandWith" (UpdateRequired), never over Stage / Live mode.
 *
 * 1. "BandWith is now on Google Play" → the Play app on fun.bandwith.app.
 * 2. Back in front with the Play app installed: "Done! Remove the old
 *    version" (Android's uninstall dialog) or "Open the new BandWith".
 *    Removal is offered only once nothing made on this phone still waits
 *    (Stage/rehearsal changes, chat messages, offline edits, gig drafts):
 *    until then "Send now", while the app underneath keeps sending them.
 *
 * Shown only in the farewell build (VITE_APK_FAREWELL=1, scripts/release-android.sh).
 */
export const ApkFarewell: React.FC = () => {
  const on = isApkFarewellBuild();
  return on ? <Farewell /> : null;
};

const Farewell: React.FC = () => {
  const t = useT();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [live, setLive] = useState(inLiveMode);
  const [playInstalled, setPlayInstalled] = useState(false);
  const [pending, setPending] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [stillWaiting, setStillWaiting] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // Wait for Live mode to end before showing anything.
  useEffect(() => {
    setLive(inLiveMode());
    const id = window.setInterval(() => setLive(inLiveMode()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const recount = useCallback(async () => {
    const counts = await countPending(userId);
    if (alive.current) setPending(pendingTotal(counts));
  }, [userId]);

  // Step 2 starts when the app comes back from Google Play with the new app installed.
  const check = useCallback(async () => {
    const installed = await playAppInstalled();
    if (!alive.current) return;
    setPlayInstalled(installed);
    if (installed) await recount();
  }, [recount]);

  useEffect(() => {
    void check();
    return onAppResume(() => void check());
  }, [check]);

  // Changes still waiting: the app underneath keeps sending them; follow the count.
  useEffect(() => {
    if (!playInstalled || !pending) return;
    const id = window.setInterval(() => void recount(), RECOUNT_MS);
    return () => window.clearInterval(id);
  }, [playInstalled, pending, recount]);

  // The app underneath is out of reach (taps, focus, screen readers) while shown.
  const shown = !live;
  useEffect(() => {
    const root = document.getElementById('root');
    if (!shown || !root) return;
    root.setAttribute('inert', '');
    root.setAttribute('aria-hidden', 'true');
    return () => {
      root.removeAttribute('inert');
      root.removeAttribute('aria-hidden');
    };
  }, [shown]);

  if (!shown) return null;

  const step = farewellStep({ playInstalled, pending });

  const sendNow = async () => {
    if (sending) return;
    setSending(true);
    setStillWaiting(false);
    const counts = await sendPending(userId).catch(() => null);
    if (!alive.current) return;
    setSending(false);
    if (!counts) {
      setStillWaiting(true);
      return;
    }
    const left = pendingTotal(counts);
    setPending(left);
    setStillWaiting(left > 0);
  };

  const openNew = async () => {
    if (!(await openPlayApp())) await openPlayListing();
  };

  let title: string;
  let body: string;
  let actions: React.ReactNode;
  let note: string | null = null;

  if (step === 'get') {
    title = t('BandWith is now on Google Play');
    body = t('This version of BandWith is retiring. Get the new one from Google Play and sign in with the same account: your bands, songs and plan are all there.');
    actions = <PillButton spoken={t('Get it on Google Play')} onClick={() => void openPlayListing()}>{t('Download')}</PillButton>;
    note = t('Then come back here to remove this old version.');
  } else if (step === 'pending' && pending) {
    title = pending === 1 ? t('Almost done: 1 change still on this device') : t('Almost done: {count} changes still on this device', { count: pending });
    body = t('Changes made on this device haven’t reached your band yet. Stay online and tap Send now: you can remove the old version once everything is sent.');
    actions = (
      <>
        <PillButton loading={sending} onClick={() => void sendNow()}>
          {t('Send now')}
        </PillButton>
        <PillButton variant="outline" onClick={() => void openNew()}>
          {t('Open the new BandWith')}
        </PillButton>
      </>
    );
    if (stillWaiting) note = t('Still waiting. Check your connection and try again.');
  } else {
    title = t('Done! Remove the old version');
    body =
      step === 'checking'
        ? t('Checking that everything on this device has reached your band…')
        : t('BandWith from Google Play is on this device. Remove this old version so there’s only one: nothing is lost, it’s all in your account.');
    actions = (
      <>
        <PillButton spoken={t('Remove the old version')} disabled={step === 'checking'} onClick={() => void removeThisApp()}>
          {t('Remove')}
        </PillButton>
        <PillButton variant="outline" onClick={() => void openNew()}>
          {t('Open the new BandWith')}
        </PillButton>
      </>
    );
  }

  return createPortal(
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="bw-apk-farewell-title"
      aria-describedby="bw-apk-farewell-body"
      data-testid="apk-farewell"
      data-step={step}
      className="fixed inset-0 z-[1000] bg-background text-foreground flex flex-col items-center justify-center px-6"
      style={{ paddingTop: 'var(--safe-top)', paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}
    >
      <div className="w-full max-w-sm flex flex-col items-center gap-6 text-center">
        <BrandMark size={56} title="" />
        <div className="flex flex-col gap-2">
          <p className="bw-label-sm text-muted-foreground">{t('Step {current} of {total}', { current: step === 'get' ? 1 : 2, total: 2 })}</p>
          <h1 id="bw-apk-farewell-title" className="bw-h2">
            {title}
          </h1>
          <p id="bw-apk-farewell-body" className="bw-body-md text-muted-foreground">
            {body}
          </p>
        </div>
        <div className="w-full flex flex-col gap-3">{actions}</div>
        {note && (
          <p className="bw-body-sm text-muted-foreground" role="status">
            {note}
          </p>
        )}
      </div>
    </div>,
    document.body,
  );
};

export default ApkFarewell;
