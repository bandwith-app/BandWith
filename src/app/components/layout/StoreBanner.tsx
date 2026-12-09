import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Capacitor } from '@capacitor/core';
import { supabase } from '@/lib/supabase';
import { inLiveMode } from '@/lib/liveMode';
import { useLocale, useT } from '@/lib/i18n';
import {
  STORE_BANNER_SNOOZE_KEY,
  parseStoreSwitches,
  previewSwitches,
  storeBadge,
  storeBannerFor,
  storeOsOf,
  storeUrlFor,
  type StoreOs,
} from '@/lib/storeBanner';

/** How often Stage / Live mode is looked for while the banner is up. */
const LIVE_CHECK_MS = 1_000;

const readSnooze = (): string | null => {
  try {
    return localStorage.getItem(STORE_BANNER_SNOOZE_KEY);
  } catch {
    return null;
  }
};

/**
 * "Get the app" smart banner on app.bandwith.fun (src/lib/storeBanner.ts,
 * docs/plans/apk-to-play.md "Smart banner"): a card under the status bar
 * with the official App Store / Google Play badge as its button.
 *
 * - Phone and tablet browsers only; never in the native app, never on a
 *   computer, never over Stage / Live mode.
 * - Each store has its remote switch (bw_store_banner, migration 229), OFF by
 *   default; no answer → no banner.
 * - It never covers the page: its height is published as --store-banner-h
 *   and added to --safe-top (theme.css), so every screen starts below it.
 * - The X hides it for 30 days on this browser.
 * - The web app has no analytics (src/lib/appAnalytics.ts): nothing is sent;
 *   a Google Play install still says it came from here (install referrer).
 */
export const StoreBanner: React.FC = () => {
  const [os, setOs] = useState<StoreOs | null>(null);
  const [live, setLive] = useState(inLiveMode);

  useEffect(() => {
    if (typeof navigator === 'undefined' || Capacitor.isNativePlatform()) return;
    const ua = navigator.userAgent;
    const touch = navigator.maxTouchPoints ?? 0;
    // A computer never asks the server.
    if (!storeOsOf(ua, touch)) return;
    let alive = true;
    const preview = previewSwitches(window.location.search);
    void (async () => {
      try {
        let switches = preview;
        if (!switches) {
          const { data, error } = await supabase.rpc('bw_store_banner');
          if (error) return;
          switches = parseStoreSwitches(data);
        }
        if (!alive) return;
        setOs(storeBannerFor({ ua, maxTouchPoints: touch, native: false, switches, snoozedAt: preview ? null : readSnooze(), now: Date.now() }));
      } catch {
        /* no answer: no banner */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!os) return;
    setLive(inLiveMode());
    const id = window.setInterval(() => setLive(inLiveMode()), LIVE_CHECK_MS);
    return () => window.clearInterval(id);
  }, [os]);

  if (!os || live) return null;
  return <Banner os={os} onClose={() => setOs(null)} />;
};

/** The room the banner takes under the status bar: its height and the 8px gap above it. */
const STORE_BANNER_GAP = 8;

const Banner: React.FC<{ os: StoreOs; onClose: () => void }> = ({ os, onClose }) => {
  const t = useT();
  const badge = storeBadge(os, useLocale());
  const ref = useRef<HTMLElement>(null);

  // Never over the page: the banner's height goes to --store-banner-h, which
  // theme.css adds to --safe-top, so top bars and screens step below it (the
  // same way as the offline strip's --offline-h).
  useEffect(() => {
    const root = document.documentElement;
    const el = ref.current;
    if (!el) return;
    const measure = () => root.style.setProperty('--store-banner-h', `${Math.round(el.offsetHeight) + STORE_BANNER_GAP}px`);
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      root.style.removeProperty('--store-banner-h');
    };
  }, []);
  const close = () => {
    try {
      localStorage.setItem(STORE_BANNER_SNOOZE_KEY, String(Date.now()));
    } catch {
      /* storage blocked: closed for this visit only */
    }
    onClose();
  };
  return createPortal(
    <section ref={ref} className="bw-store-banner" role="region" aria-label={t('Get the BandWith app')} data-store={os} data-testid="store-banner">
      <button type="button" className="bw-store-banner__close" aria-label={t('Close')} onClick={close}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
      <img className="bw-store-banner__icon" src="/brand/app-icon-144.png" width={44} height={44} alt="" />
      <p className="bw-store-banner__text">
        <span className="bw-store-banner__name">BandWith</span>
        <span className="bw-store-banner__benefit">{t('Your band, in your pocket.')}</span>
        <span className="bw-store-banner__official">{t('Official app · Free')}</span>
      </p>
      <a className="bw-store-banner__badge" href={storeUrlFor(os, 'app')} target="_blank" rel="noopener" aria-label={`BandWith: ${badge.alt}`}>
        <img src={badge.src} alt={badge.alt} width={badge.width} height={badge.height} />
      </a>
    </section>,
    document.body,
  );
};
