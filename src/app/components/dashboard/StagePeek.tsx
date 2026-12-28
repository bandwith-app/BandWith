/**
 * Live v2 (plan L1): the follow pill while a member peeks at another song.
 * "You're browsing · Back to the band" with a ring counting down (tap: back now) and "Stay here" (on your
 * own until Follow). Minimal on purpose: the redesign (plan part D) restyles it.
 */
import React, { useEffect, useState } from 'react';
import { t } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { PEEK_MS } from '@/lib/followPeek';

interface Props {
  /** When the screen goes back to the live song (Date.now ms). */
  until: number;
  /** The full length of a peek, for the ring. */
  total?: number;
  accentColor: string;
  onFollow: () => void;
  onStay: () => void;
}

export const StagePeekPill: React.FC<Props> = ({ until, total = PEEK_MS, accentColor, onFollow, onStay }) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [until]);
  const leftMs = Math.max(0, until - now);
  const secs = Math.ceil(leftMs / 1000);
  const frac = Math.min(1, leftMs / Math.max(1, total));
  const R = 9;
  const C = 2 * Math.PI * R;
  return (
    <span className="flex items-center gap-2 min-w-0">
      <button
        type="button"
        onClick={() => {
          haptic.tap();
          onFollow();
        }}
        className="flex items-center gap-2 min-h-14 px-4 rounded-full border border-transparent text-black bw-label-xs whitespace-nowrap min-w-0"
        style={{ backgroundColor: accentColor }}
      >
        <svg
          role="progressbar"
          aria-label={t('Time left before going back to the band')}
          aria-valuemin={0}
          aria-valuemax={Math.ceil(total / 1000)}
          aria-valuenow={secs}
          width="22"
          height="22"
          viewBox="0 0 22 22"
          className="shrink-0 -rotate-90"
        >
          <circle cx="11" cy="11" r={R} fill="none" stroke="rgba(0,0,0,0.25)" strokeWidth="3" />
          <circle cx="11" cy="11" r={R} fill="none" stroke="black" strokeWidth="3" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} strokeLinecap="round" />
        </svg>
        {/* Audit 12-15 C-1: say that this phone left the band, and the way back. */}
        <span className="truncate">{t("You're browsing · Back to the band")}</span>
        <span className="sr-only">{t('Back to the band in {n} s', { n: secs })}</span>
      </button>
      <button
        type="button"
        onClick={() => {
          haptic.tap();
          onStay();
        }}
        className="flex items-center min-h-14 px-4 rounded-full border border-white/40 text-white bw-label-xs whitespace-nowrap"
      >
        {t('Stay here')}
      </button>
    </span>
  );
};
