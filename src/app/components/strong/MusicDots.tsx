import React, { useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/app/components/ui/utils';
import { layLine } from '@/lib/songShape';
import { useLargeText, useTextScale } from '@/lib/textScale';
import { watchSize } from '@/lib/watchSize';
import { NoteText } from '@/app/components/ui/Accidentals';

const ROWS = 3;

export interface Piece {
  /** Seconds, bars or lines. 0: not known, one column of small dots. */
  size: number;
  /** Written under where it starts: the song's number in the setlist, the section's name. */
  label: string;
}

/**
 * A line of music in the app's own dots: a set and its songs, or a song and
 * its parts. Each piece is as wide as it lasts and has its number or name
 * under it; no height, no color to learn. Two SVG paths at most, nothing
 * per dot, so it costs an old phone no more than an icon.
 */
export const MusicDots: React.FC<{
  pieces: Piece[];
  /** What the whole line is worth; more than the pieces: the line stops earlier. */
  total?: number;
  cols?: number;
  /** Lights up from the left the first time it shows. */
  sweep?: boolean;
  className?: string;
}> = ({ pieces, total = 0, cols = 60, sweep = false, className }) => {
  // More pieces than the line has room for: smaller dots, never one left out.
  const wide = Math.max(cols, pieces.length * 3);
  const laid = layLine(pieces.map((p) => p.size), total, wide);
  const path = (want: (p: Piece) => boolean) =>
    laid.flatMap((l, i) => (want(pieces[i]) ? Array.from({ length: ROWS }, (_, r) => `M${l.at + 0.5} ${r + 0.5}h${l.cols - 0.99}`) : [])).join('');
  const dots = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round' as const, strokeDasharray: '0 1' };
  const [full, unknown] = [path((p) => p.size > 0), path((p) => !(p.size > 0))];
  // 7 px a letter, more when the phone's text is larger: a name with no room under its piece is left out, never over the next one.
  const box = useRef<HTMLSpanElement | null>(null);
  const [width, setWidth] = useState(280);
  const scale = useTextScale();
  const letter = useLargeText() ? 7 * scale : 7;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    return watchSize(el, () => {
      if (el.clientWidth) setWidth(el.clientWidth);
    });
  }, []);
  // With room for fewer than half of them, none: one name alone would look like the only part.
  const unit = width / wide;
  const fits = laid.map((l, i) => (l.cols + 1) * unit >= pieces[i].label.length * letter + 2);
  const named = fits.filter(Boolean).length * 2 >= pieces.length;
  return (
    <span ref={box} aria-hidden className={cn('w-full flex flex-col gap-1', className)}>
      <svg viewBox={`0 0 ${wide} ${ROWS}`} className="block w-full h-auto">
        <g className={sweep ? 'bw-music-in' : undefined}>
          {full && <path d={full} {...dots} strokeWidth={0.8} />}
          {unknown && <path d={unknown} {...dots} strokeWidth={0.4} />}
        </g>
      </svg>
      {named && <span className="relative w-full h-3 bw-label-xs [.bw-large-text_&]:h-[1.2em]">
        {laid.map((l, i) =>
          fits[i] ? (
            <span key={i} className="absolute top-0 bw-label-xs whitespace-nowrap" style={{ left: `${(l.at / wide) * 100}%` }}>
              <NoteText text={pieces[i].label} />
            </span>
          ) : null,
        )}
      </span>}
    </span>
  );
};
