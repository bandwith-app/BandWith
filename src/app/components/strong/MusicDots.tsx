import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { drawSet, type DrawnSong, type SectionLevel, type SongShape } from '@/lib/songShape';

/**
 * Music drawn with the app's own dots (the dot-matrix numerals): a set is a
 * line as long as its music, each song as wide as it lasts, each section as
 * tall as it is (chorus tall, verse in the middle, intro and solo low). Three
 * SVG paths at most, nothing per dot, so a list of songs costs an old phone
 * no more than a list of icons.
 */
const LIT: Record<SectionLevel, [number, number]> = { low: [2, 1], mid: [4, 2], high: [6, 4] };

/** Runs of dots, row by row from the bottom. */
const pathOf = (songs: DrawnSong[], rows: number, compact: boolean): string => {
  const out: string[] = [];
  for (const s of songs)
    for (let r = 0; r < rows; r++) {
      let from = -1;
      for (let c = 0; c <= s.cols; c++) {
        const on = c < s.cols && s.levels[c] !== null && LIT[s.levels[c]!][compact ? 1 : 0] > r;
        if (on && from < 0) from = c;
        if (!on && from >= 0) {
          out.push(`M${s.at + from + 0.5} ${rows - r - 0.5}h${c - from - 1 + 0.01}`);
          from = -1;
        }
      }
    }
  return out.join('');
};

export const MusicDots: React.FC<{
  songs: { seconds: number; shape: SongShape | null }[];
  /** What the whole line is worth; more than the songs: the line stops earlier. */
  seconds?: number;
  cols?: number;
  /** Four dots tall instead of six (a row of a list). */
  compact?: boolean;
  /** The unlit dots too, as on the date. */
  grid?: boolean;
  /** One song on its own: an empty dot between its sections, so two of the same height are told apart. */
  parts?: boolean;
  /** Lights up from the left the first time it shows. */
  sweep?: boolean;
  className?: string;
  style?: React.CSSProperties;
}> = ({ songs, seconds = 0, cols = 66, compact = false, grid = false, parts = false, sweep = false, className, style }) => {
  const rows = compact ? 4 : 6;
  // More songs than the line has room for: smaller dots, never a song left out.
  const wide = Math.max(cols, songs.length * 3);
  const drawn = drawSet(songs, seconds, wide, parts);
  const lit = pathOf(drawn.filter((s) => !s.unknown), rows, compact);
  const unknown = pathOf(drawn.filter((s) => s.unknown), rows, compact);
  const dots = { fill: 'none', strokeLinecap: 'round' as const, strokeDasharray: '0 1' };
  return (
    <svg aria-hidden viewBox={`0 0 ${wide} ${rows}`} className={cn('block w-full h-auto', className)} style={style}>
      {grid && <path d={Array.from({ length: rows }, (_, r) => `M.5 ${r + 0.5}h${wide - 0.99}`).join('')} {...dots} stroke="var(--dot-off)" strokeWidth={0.7} />}
      <g className={sweep ? 'bw-music-in' : undefined}>
        {lit && <path d={lit} {...dots} stroke="currentColor" strokeWidth={0.8} />}
        {/* No length saved: there, but not measured. */}
        {unknown && <path d={unknown} {...dots} stroke="currentColor" strokeWidth={0.35} />}
      </g>
    </svg>
  );
};

/** "Shape: Verse 1, Chorus, Verse 2": what the drawing says, for who doesn't see it. */
export const ShapeWords: React.FC<{ shape: SongShape | null }> = ({ shape }) => {
  const t = useT();
  if (!shape) return null;
  return <span className="sr-only">{t('Sections: {list}', { list: shape.map((s) => s.name).filter(Boolean).join(', ') })}</span>;
};
