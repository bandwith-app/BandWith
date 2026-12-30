import React, { useEffect, useState } from 'react';
import { noteOwnCard } from '@/lib/autoOpen';
import { createPortal } from 'react-dom';
import { BrandMark, BwSheet, PillButton } from '@/app/components/bw';
import { useMinVersion, type Platform } from '@/lib/minVersion';
import { ANDROID_APK_URL, checkAndroidUpdate, openAndroidUpdate } from '@/lib/androidUpdate';
import { openExternal } from '@/lib/nativeFiles';
import { PLAY_LISTING_URL, isPlayBuild } from '@/lib/androidStore';
import { useAuth } from '@/lib/AuthContext';
import { useT } from '@/lib/i18n';
import { inLiveMode } from '@/lib/liveMode';
import { isApkFarewellBuild } from '@/lib/apkFarewell';

/** Where iPhone and iPad update, unless the server says another page (`app_versions.store_url`). */
export const APP_STORE_URL = 'https://apps.apple.com/app/id6833975020';
const reloadKey = (min: string) => `bw-min-reloaded:${min}`;
/** "Later" on the soft update, remembered per platform and version. */
export const softUpdateKey = (platform: Platform, latest: string) => `bw-soft-update-later:${platform}:${latest}`;

const laterSaid = (platform: Platform, latest: string): boolean => {
  try {
    return localStorage.getItem(softUpdateKey(platform, latest)) === '1';
  } catch {
    return false;
  }
};

async function update(platform: Platform, storeUrl: string | null) {
  if (platform === 'android' && isPlayBuild()) {
    await openExternal(PLAY_LISTING_URL);
    return;
  }
  if (platform === 'android') {
    const next = await checkAndroidUpdate(true).catch(() => null);
    if (next) await openAndroidUpdate(next, 'settings');
    else await openExternal(ANDROID_APK_URL);
    return;
  }
  if (platform === 'ios') {
    await openExternal(storeUrl?.startsWith('https://') ? storeUrl : APP_STORE_URL);
    return;
  }
  window.location.reload();
}

/**
 * "Update BandWith" (paid plans P4): full screen when this build is older
 * than the server's minimum for its platform (162). Data is not touched and
 * signing out still works. Never shown over Stage / Live mode; the web
 * reloads once on its own (a newer bundle is already on the server).
 */
export const UpdateRequired: React.FC = () => {
  const t = useT();
  const { status, platform, info } = useMinVersion();
  const { isAuthenticated, signOut } = useAuth();
  const [live, setLive] = useState(inLiveMode);
  // The farewell APK (APK → Google Play) has its own full screen: an update
  // from here would fetch this same APK again (the last GitHub release).
  const blocked = status === 'blocked' && !isApkFarewellBuild();

  // Wait for Live mode to end before showing anything.
  useEffect(() => {
    if (!blocked) return;
    setLive(inLiveMode());
    const id = window.setInterval(() => setLive(inLiveMode()), 15_000);
    return () => window.clearInterval(id);
  }, [blocked]);

  // The web: one automatic reload per minimum (a newer bundle is served).
  useEffect(() => {
    if (!blocked || live || platform !== 'web' || !info?.minVersion) return;
    try {
      if (sessionStorage.getItem(reloadKey(info.minVersion))) return;
      sessionStorage.setItem(reloadKey(info.minVersion), '1');
    } catch {
      return;
    }
    window.location.reload();
  }, [blocked, live, platform, info?.minVersion]);

  // The app underneath is out of reach (taps, focus, screen readers) while shown.
  const shown = blocked && !live;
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

  if (!shown) return <SoftUpdate status={status} platform={platform} storeUrl={info?.storeUrl ?? null} latest={info?.latestVersion ?? null} />;

  const button = platform === 'web' ? t('Reload') : t('Update');

  return createPortal(
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="bw-update-required-title"
      data-testid="update-required"
      className="fixed inset-0 z-[1000] bg-background text-foreground flex flex-col items-center justify-center px-6"
      style={{ paddingTop: 'var(--safe-top)', paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}
    >
      <div className="w-full max-w-sm flex flex-col items-center gap-6 text-center">
        <BrandMark size={56} title="" />
        <div className="flex flex-col gap-2">
          <h1 id="bw-update-required-title" className="bw-h2">
            {t('Update BandWith')}
          </h1>
          <p className="bw-body-md text-muted-foreground">
            {t('This version is too old to keep working with your band. Update to carry on: nothing is lost.')}
          </p>
        </div>
        <div className="w-full flex flex-col gap-3">
          <PillButton onClick={() => void update(platform, info?.storeUrl ?? null)}>{button}</PillButton>
          {isAuthenticated && (
            <PillButton variant="outline" onClick={() => void signOut()}>
              {t('Sign out')}
            </PillButton>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};

/**
 * A newer version is on the store (app_versions.latest_version, set by the
 * release once the build is live there) but this one still works: a branded
 * sheet offers the update, once per version ("Later" remembers it). Not on
 * the web (a newer bundle loads by itself), never over Stage / Live mode,
 * never in the farewell APK (its own screen sends to Google Play).
 */
const SoftUpdate: React.FC<{ status: string; platform: Platform; storeUrl: string | null; latest: string | null }> = ({
  status,
  platform,
  storeUrl,
  latest,
}) => {
  const t = useT();
  const offered = status === 'soft' && platform !== 'web' && !!latest && !isApkFarewellBuild();
  const [later, setLater] = useState(() => (offered && latest ? laterSaid(platform, latest) : false));
  const [live, setLive] = useState(inLiveMode);

  useEffect(() => {
    setLater(offered && latest ? laterSaid(platform, latest) : false);
  }, [offered, platform, latest]);

  // Wait for Live mode to end before offering anything.
  useEffect(() => {
    if (!offered) return;
    setLive(inLiveMode());
    const id = window.setInterval(() => setLive(inLiveMode()), 15_000);
    return () => window.clearInterval(id);
  }, [offered]);

  const open = offered && !later && !live;
  // One card of ours a visit: with this one up, the store's review card waits for another day.
  useEffect(() => {
    if (open) noteOwnCard();
  }, [open]);
  if (!open || !latest) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(softUpdateKey(platform, latest), '1');
    } catch {
      // Private mode: it shows again next time, nothing else.
    }
    setLater(true);
  };

  return (
    <BwSheet
      open
      onClose={dismiss}
      tone="light"
      zIndex={190}
      title={
        <span className="flex items-center gap-3" data-testid="soft-update">
          <BrandMark size={32} title="" />
          <span>{t('A new version of BandWith is out')}</span>
        </span>
      }
      footer={
        <div className="flex flex-col gap-2">
          <PillButton onClick={() => void update(platform, storeUrl)}>{t('Update')}</PillButton>
          <PillButton variant="outline" onClick={dismiss}>
            {t('Later')}
          </PillButton>
        </div>
      }
    >
      <p className="bw-body-md text-muted-foreground">
        {platform === 'ios'
          ? t('Update from the App Store to get the latest fixes and features. Nothing is lost.')
          : t('Update from Google Play to get the latest fixes and features. Nothing is lost.')}
      </p>
    </BwSheet>
  );
};

export default UpdateRequired;
