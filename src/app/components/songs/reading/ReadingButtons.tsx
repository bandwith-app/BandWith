import React from 'react';
import { ChevronUp } from '@/app/components/icons';
import { IconButton } from '@/app/components/bw/Screen';
import { useToastClear } from '@/app/hooks/useToastClear';
import { useT } from '@/lib/i18n';
import { watchSize } from '@/lib/watchSize';
import { cn } from '@/app/components/ui/utils';
import type { usePlayButton } from './SongPlayParts';

/** The arrow says it in words where the strip has room for them on one line, beside Play. */
function useWordsFit(on: boolean): [boolean, React.RefObject<HTMLDivElement | null>] {
  const row = React.useRef<HTMLDivElement | null>(null);
  const [fit, setFit] = React.useState(true);
  /** What the words asked for, the last time they were there. */
  const asked = React.useRef(0);
  React.useLayoutEffect(() => {
    const el = row.current;
    if (!on || !el) return;
    const see = () => {
      const words = el.querySelector<HTMLElement>('[data-way-in="words"]');
      // Not drawn (0): nothing to ask yet.
      if (words) asked.current = !words.offsetWidth ? 0 : words.offsetWidth + (el.querySelector('[data-read-play]') ? 12 + 48 : 0);
      setFit(asked.current <= el.clientWidth);
    };
    // The words too: the phone's text can grow while they are there.
    return watchSize([el, el.querySelector('[data-way-in="words"]')], see);
  }, [on, fit]);
  return [fit, row];
}

/**
 * What stays while the song is read and its menus are away: the way to the menu, and Play or Pause in one
 * touch, at the far right. They have their own room, the page's color, and the song ends before it: nothing
 * ever passes under them. Along the bottom; on a phone on its side, where height is scarce, down the right.
 * The room is there with the menus out too, so opening one moves no word.
 */
export const ReadingButtons: React.FC<{
  /** Down the right instead of along the bottom. */
  side?: boolean;
  /** The room alone: the menus, a sheet or the count have their own buttons. */
  idle?: boolean;
  /** The first times the arrow says it in words too, when they fit. */
  words: boolean;
  onMenu: (e: React.MouseEvent) => void;
  /** A tap beside them, as anywhere on the page. */
  onTap?: (e: React.MouseEvent) => void;
  /** Undefined: nothing to play. */
  play?: ReturnType<typeof usePlayButton> & { onPress: (e: React.MouseEvent) => void };
}> = ({ side, idle, words, onMenu, onTap, play }) => {
  const t = useT();
  const toastClear = useToastClear();
  const [fit, row] = useWordsFit(!idle && words && !side);
  const name = t('Show the menu');
  return (
    // First for who hears the page, last for who sees it.
    <div ref={idle ? undefined : toastClear} data-reading-strip={side ? 'side' : 'bottom'} onClick={onTap} className={cn('order-last shrink-0', side ? 'w-16 pr-4 flex flex-col justify-end' : 'px-4 pt-2')}>
      {!idle && (
        <div ref={row} data-reading-buttons className={cn('flex items-center justify-end gap-3', side && 'flex-col')}>
          {words && fit && !side ? (
            <button type="button" data-way-in="words" aria-expanded={false} onClick={onMenu} className="shrink-0 h-12 pl-5 pr-3.5 rounded-full border-[1.5px] border-foreground bg-background text-foreground inline-flex items-center gap-2 active:scale-[var(--press-scale,0.97)] transition-transform">
              <span className="bw-label-sm normal-case whitespace-nowrap">{name}</span>
              <ChevronUp aria-hidden className="w-5 h-5 shrink-0" />
            </button>
          ) : (
            <IconButton data-way-in="icon" aria-expanded={false} label={name} icon={<ChevronUp />} className="w-12 h-12 bg-background" onClick={onMenu} />
          )}
          {play && <IconButton data-read-play={play.is} label={play.label} icon={play.icon} variant="accent" className="w-12 h-12" onClick={play.onPress} />}
        </div>
      )}
    </div>
  );
};
