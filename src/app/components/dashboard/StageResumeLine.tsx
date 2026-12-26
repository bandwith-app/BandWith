import React, { useEffect, useState } from 'react';
import { t } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';

/**
 * Live opened on the song where it was tonight (lib/stageResume.ts): it says
 * so, with the way back to the first song one tap away (or to the leader's,
 * for a member on another one). Gone at the first move, Play or count-in. In the flow, so it never lies over a song or a fold.
 */
export function StageResumeLine({ title, toLeader, onStartOver, className }: { title: string; toLeader?: boolean; onStartOver: () => void; className?: string }) {
  return (
    <div role="status" data-stage-resume className={`flex items-center justify-between gap-3 min-w-0 shrink-0 ${className ?? ''}`}>
      <span className="bw-label-sm text-white/80 truncate min-w-0">{t('Back at {title}', { title })}</span>
      <button
        type="button"
        onClick={() => {
          haptic.tap();
          onStartOver();
        }}
        className="flex items-center min-h-11 px-3 rounded-full border border-white/40 text-white bw-label-xs whitespace-nowrap shrink-0"
      >
        {toLeader ? t('Follow leader') : t('Start from the top')}
      </button>
    </div>
  );
}

/** How long "… was removed from the setlist" stays. */
const REMOVED_LINE_MS = 8_000;

/** The song on screen was removed from the setlist by someone (useStageLive().removed): its words, for a while. */
export function useRemovedLine(removed: { title: string; at: number } | null | undefined): string | null {
  const [over, setOver] = useState<number | null>(null);
  const at = removed?.at ?? null;
  useEffect(() => {
    if (at === null) return;
    const timer = window.setTimeout(() => setOver(at), Math.max(0, at + REMOVED_LINE_MS - Date.now()));
    return () => window.clearTimeout(timer);
  }, [at]);
  return removed?.title && removed.at !== over ? t('{title} was removed from the setlist', { title: removed.title }) : null;
}

/** The same place and look as "Back at …", with nothing to tap. */
export function StageRemovedLine({ text, className }: { text: string; className?: string }) {
  return (
    <p role="status" data-stage-removed className={`bw-label-sm text-white/80 min-w-0 shrink-0 [overflow-wrap:anywhere] ${className ?? ''}`}>
      {text}
    </p>
  );
}
