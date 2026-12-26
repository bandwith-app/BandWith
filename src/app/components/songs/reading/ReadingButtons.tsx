import React from 'react';
import { ChevronUp } from '@/app/components/icons';
import { IconButton } from '@/app/components/bw/Screen';
import { useToastClear } from '@/app/hooks/useToastClear';
import { useT } from '@/lib/i18n';
import type { usePlayButton } from './SongPlayParts';

/** Both, one over the other, with what stays free around them (song-reading.css has the same numbers). */
export const CORNER = { width: 48 + 16 + 8, height: 8 + 48 + 12 + 48 + 8 };

/**
 * What stays on the page while the song is read and its menus are away: the way to the menu, and
 * Play or Pause in one touch. Solid, in the corner under the thumb: they lie over the words and never
 * move them, and the page lets its last lines go above them.
 */
export const ReadingButtons: React.FC<{
  /** The first times the arrow says it in words too. */
  words: boolean;
  onMenu: (e: React.MouseEvent) => void;
  /** Undefined: nothing to play. */
  play?: ReturnType<typeof usePlayButton> & { onPress: (e: React.MouseEvent) => void };
}> = ({ words, onMenu, play }) => {
  const t = useT();
  const toastClear = useToastClear();
  const name = t('Show the menu');
  return (
    <div ref={toastClear} data-reading-buttons className="absolute inset-x-4 z-[21] flex flex-col items-end gap-3 pointer-events-none">
      {words ? (
        <button type="button" data-way-in="words" aria-expanded={false} onClick={onMenu} className="pointer-events-auto max-w-full h-12 pl-5 pr-3.5 rounded-full border-[1.5px] border-foreground bg-background text-foreground inline-flex items-center gap-2 active:scale-[var(--press-scale,0.97)] transition-transform">
          <span className="bw-label-sm normal-case whitespace-nowrap">{name}</span>
          <ChevronUp aria-hidden className="w-5 h-5 shrink-0" />
        </button>
      ) : (
        <IconButton data-way-in="icon" aria-expanded={false} label={name} icon={<ChevronUp />} className="pointer-events-auto w-12 h-12 bg-background" onClick={onMenu} />
      )}
      {play && <IconButton data-read-play={play.is} label={play.label} icon={play.icon} variant="accent" className="pointer-events-auto w-12 h-12" onClick={play.onPress} />}
    </div>
  );
};
