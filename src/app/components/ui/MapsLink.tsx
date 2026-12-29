import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import React, { useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '@/app/components/ui/utils';
import { ArrowUpRight, Copy, MapPin, Navigation } from '@/app/components/icons';
import { RailCover } from '@/lib/railActions';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { useSystemBack } from '@/lib/backStack';

/**
 * Tappable addresses → "Directions" chooser (Apple Maps / Google Maps / Waze / Copy).
 *
 * The links are universal links, so on iOS/Android they open the installed app
 * (Capacitor hands external window.open URLs to the OS); otherwise the website.
 */

// ── Chooser store ───────────────────────────────────────────────

let current: string | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Open the maps chooser for an address / venue query. No-op for empty queries. */
export const openMaps = (query: string | null | undefined) => {
  const q = (query || '').trim();
  if (!q) return;
  current = q;
  emit();
};
const closeMaps = () => {
  current = null;
  emit();
};
// Its account left: the next one never finds it open.
onDeviceAccountLeaves(closeMaps);

/** The way to a place, from where the person is. */
export const mapsUrls = (query: string) => {
  const q = encodeURIComponent(query);
  return {
    apple: `https://maps.apple.com/?daddr=${q}`,
    google: `https://www.google.com/maps/dir/?api=1&destination=${q}`,
    waze: `https://waze.com/ul?q=${q}&navigate=yes`,
  };
};

const isAppleDevice = () =>
  typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);

// ── Host (mount once near the app root) ─────────────────────────

const ChooserSheet: React.FC<{ query: string }> = ({ query }) => {
  const tr = useT();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const urls = mapsUrls(query);
  const go = (url: string) => {
    haptic.tap();
    window.open(url, '_blank', 'noopener,noreferrer');
    closeMaps();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(query);
      setCopied(true);
      setTimeout(closeMaps, 700);
    } catch {
      // Stays open: the address is here to select by hand.
      setFailed(true);
    }
  };

  // Android Back and Escape close the chooser, not the screen beneath.
  useSystemBack(true, closeMaps);

  const options = [
    ...(isAppleDevice() ? [{ id: 'apple', label: 'Apple Maps', url: urls.apple }] : []),
    { id: 'google', label: 'Google Maps', url: urls.google },
    { id: 'waze', label: 'Waze', url: urls.waze },
    ...(!isAppleDevice() ? [{ id: 'apple', label: 'Apple Maps', url: urls.apple }] : []),
  ];

  return (
    <>
      <RailCover sheet />
      <motion.div
        key="maps-scrim"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={closeMaps}
        className="bw-rail-sheet fixed inset-0 z-[200] bg-black/60"
      />
      <motion.div
        key="maps-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={tr('Directions')}
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', damping: 32, stiffness: 360 }}
        // Swipe down to dismiss, like the system sheets.
        drag="y"
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.7 }}
        dragSnapToOrigin
        onDragEnd={(_, info) => {
          if (info.offset.y > 80 || info.velocity.y > 500) closeMaps();
        }}
        className="bw-rail-sheet bw-sheet-card touch-none fixed bottom-0 left-0 right-0 z-[201] bw-sheet-page bg-background text-foreground rounded-t-[32px] sm:rounded-[32px] px-5 pt-3 sm:max-w-lg sm:mx-auto sm:bottom-6 flex flex-col gap-4"
        style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}
      >
        <span className="bw-grabber mx-auto w-10 h-[5px] rounded-full bg-muted-foreground/55 cursor-grab" aria-hidden />
        <div className="flex flex-col gap-1">
          <span className="bw-label-sm text-muted-foreground">{tr('Directions')}</span>
          <span className="flex items-start gap-2 bw-label-md [overflow-wrap:anywhere] select-text">
            <MapPin className="w-4 h-4 mt-[2px] shrink-0" aria-hidden />
            {query}
          </span>
          {failed && <p role="alert" className="bw-body-md">{tr('Couldn’t copy. Select the words and copy them.')}</p>}
        </div>
        <div className="flex flex-col gap-2">
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => go(o.url)}
              className="flex items-center justify-between gap-3 min-h-12 px-4 rounded-[16px] bg-card bw-label-md active:scale-[0.98] transition-transform"
            >
              <span className="flex items-center gap-2">
                <Navigation className="w-4 h-4" aria-hidden />
                {o.label}
              </span>
              <ArrowUpRight className="w-4 h-4" aria-hidden />
            </button>
          ))}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={copy}
              className="flex items-center justify-center gap-2 min-h-12 rounded-full border border-foreground bw-button-sm"
            >
              <Copy className="w-4 h-4" aria-hidden />
              {copied ? tr('Copied') : tr('Copy address')}
            </button>
            <button
              type="button"
              onClick={closeMaps}
              className="min-h-12 rounded-full border border-foreground bw-button-sm"
            >
              {tr('Cancel')}
            </button>
          </div>
        </div>
      </motion.div>
    </>
  );
};

export const MapsChooserHost: React.FC = () => {
  const query = useSyncExternalStore(subscribe, () => current, () => null);
  if (typeof document === 'undefined') return null;
  return createPortal(<AnimatePresence>{query && <ChooserSheet key="maps" query={query} />}</AnimatePresence>, document.body);
};

// ── Inline link ─────────────────────────────────────────────────

interface MapsLinkProps {
  /** What to search in the maps app (venue + address). */
  query: string | null | undefined;
  children: React.ReactNode;
  className?: string;
  /** Show the small "Directions ↗" cue (default true). */
  cue?: boolean;
  /** Render the leading pin icon. */
  pin?: boolean;
}

/**
 * An address the user can tap to open Maps. Shows a pin + a small "Directions ↗" cue so
 * it reads as tappable; falls back to plain text when there's nothing to search.
 */
export const MapsLink: React.FC<MapsLinkProps> = ({ query, children, className, cue = true, pin = false }) => {
  const tr = useT();
  const q = (query || '').trim();
  if (!q) {
    return (
      <span className={cn('inline-flex items-center gap-1.5 min-w-0', className)}>
        {pin && <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden />}
        <span className="truncate">{children}</span>
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        openMaps(q);
      }}
      aria-label={tr('Directions to {place}', { place: q })}
      title={tr('Directions to {place}', { place: q })}
      className={cn(
        'group inline-flex items-center gap-1.5 min-w-0 max-w-full text-left active:opacity-70',
        className,
      )}
    >
      {pin && <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden />}
      <span className="truncate underline decoration-dotted decoration-1 underline-offset-[3px]">{children}</span>
      {cue && (
        <span className="inline-flex items-center gap-0.5 shrink-0 px-1.5 h-[18px] rounded-full border border-current/40 bw-label-xs opacity-80">
          {tr('Directions')}
          <ArrowUpRight className="w-2.5 h-2.5" aria-hidden />
        </span>
      )}
    </button>
  );
};
