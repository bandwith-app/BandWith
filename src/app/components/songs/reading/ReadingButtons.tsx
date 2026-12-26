import React from 'react';
import { ChevronUp } from '@/app/components/icons';
import { IconButton } from '@/app/components/bw/Screen';
import { useToastClear } from '@/app/hooks/useToastClear';
import { useT } from '@/lib/i18n';
import { inkOf } from '@/lib/songPage/useFit';
import { watchSize } from '@/lib/watchSize';
import type { usePlayButton } from './SongPlayParts';

/** Both, one over the other, with what stays free around them (song-reading.css has the same numbers). */
export const CORNER = { width: 48 + 16 + 8, height: 8 + 48 + 12 + 48 + 8 };

/** What is read or touched on the page and isn't text. */
const THINGS = 'button, [data-cell], [data-score-sheet], img, canvas';
/**
 * The arrow's words are wider than the arrow: where they would lie over a line (large text, a narrow page, a long
 * song) it goes without. Asked again at every size of the page and of the song; once scrolled away they don't come back.
 */
export function useWordsClear(on: boolean, root: React.RefObject<HTMLElement | null>, body: React.RefObject<HTMLElement | null>, what: string): boolean {
  const [clear, setClear] = React.useState(true);
  const pill = React.useRef({ width: 0, height: 0 });
  React.useLayoutEffect(() => {
    const B = body.current;
    if (!on || !B) return;
    const look = (scrolled: boolean) => {
      const at = root.current?.querySelector('[data-reading-buttons]');
      const words = at?.querySelector<HTMLElement>('[data-way-in="words"]');
      if (words) pill.current = { width: words.offsetWidth, height: words.offsetHeight };
      if (!at) return;
      const box = at.getBoundingClientRect(), under = at.querySelector('[data-read-play]') ? 48 + 12 : 0;
      const bottom = box.bottom - under, top = bottom - pill.current.height, left = box.right - pill.current.width;
      // A line's box has some air over and under its letters.
      const lies = (r: DOMRect) => r.width > 0 && r.right > left && r.left < box.right && r.bottom > top + 4 && r.top < bottom - 4;
      const free = !inkOf(B).some(lies) && ![...B.querySelectorAll(THINGS)].some((e) => lies(e.getBoundingClientRect()));
      setClear((was) => free && (was || !scrolled));
    };
    const stop = watchSize([B, B.firstElementChild], () => look(false));
    let frame = 0;
    const scrolled = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => look(true));
    };
    B.addEventListener('scroll', scrolled, { passive: true });
    return () => {
      stop();
      cancelAnimationFrame(frame);
      B.removeEventListener('scroll', scrolled);
    };
  }, [on, what]); // eslint-disable-line react-hooks/exhaustive-deps
  return clear;
}

/**
 * What stays on the page while the song is read and its menus are away: the way to the menu, and
 * Play or Pause in one touch. Solid, in the corner under the thumb: they lie over the words and never
 * move them, and the page lets its last lines go above them.
 */
export const ReadingButtons: React.FC<{
  /** The first times the arrow says it in words too, where they lie over nothing (useWordsClear). */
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
