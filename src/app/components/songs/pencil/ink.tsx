import React from 'react';
import { dotIcon } from '@/app/components/icons/dots';
import { drawnPath } from '@/lib/songPage/freehand';
import { UNDER_OF, type Drawn, type Kind, type Whose } from '@/lib/songPage/pencil';
import { cn } from '@/app/components/ui/utils';
import type { Shape } from '@/lib/songPage/noteShapes';

/** What a mark looks like: a pencil's line, always over the page and in pink; the highlighter alone has its own three colors. */
export type Stroked = Exclude<Kind, 'text' | 'marker'>;
const PATH: Record<Stroked, [string, string]> = {
  breath: ['0 0 12 14', 'M1.5 3.5C3 6 4 9 5 12.5C6.5 8 8.5 4 11 1.5'],
  stop: ['0 0 14 16', 'M2 14.5L6.5 1.5M8 14.5L12.5 1.5'],
  circle: ['0 0 100 40', 'M58 3C24 0 3 9 2 21C1 34 30 39 58 37C86 35 99 27 97 17C95 7 70 1 40 5'],
  hold: ['0 0 22 13', 'M1.5 11.5C2 5 6 1.5 11 1.5C16 1.5 20 5 20.5 11.5M11 9.6L11 10.2'],
  louder: ['0 0 40 10', 'M39 1.2C26 2.6 13 4 1.5 5.2C14 6.4 27 7.6 39 9'],
  softer: ['0 0 40 10', 'M1 1.2C14 2.6 27 4 38.5 5.2C26 6.4 13 7.6 1 9'],
  draw: ['0 0 24 14', 'M1.5 9C4 2 8 1 8.5 5C9 9 5 13 8.5 12.5C13 12 14 3 17 3.5C19.5 4 17 10 22.5 8'],
};
export const COLORS = ['y', 'b', 'v'] as const;
export type Color = (typeof COLORS)[number];
export const colorOf = (t?: string) => `var(--marker-${COLORS.includes(t as Color) ? t : 'y'})`;

/** My pencil: the app's own pencil, writing. Never the band's "Edit song". */
export const MyPencilIcon = dotIcon('MyPencil', { d: 'M9.5 14L9.5 14M3.5 20C5.5 16.5 7.5 16.5 9 19C10.5 21.5 12.5 21.5 14.5 19C16 17.3 18 17.3 20 19', bold: 'M13 10.5L18.5 5' });
export const EraserIcon = dotIcon('Eraser', { d: 'M7.5 11L13 5.5M16 5.5L19 8.5M19 11.5L13.5 17M14.5 20.5H20.5', bold: 'M5.5 14.5L10 19' });

export const Stroke: React.FC<{ k: Stroked; w: number; h: number; s?: number }> = ({ k, w, h, s = 2 }) => (
  <svg aria-hidden width={w} height={h} viewBox={PATH[k][0]} preserveAspectRatio="none" fill="none" stroke="currentColor" strokeWidth={s} strokeLinecap="round" strokeLinejoin="round" style={{ overflow: 'visible', display: 'block' }}>
    <path d={PATH[k][1]} vectorEffect="non-scaling-stroke" />
  </svg>
);
/** Louder or softer, as long as what it covers; over a line break it goes on opening. */
const Hairpin: React.FC<{ w: number; h: number; open: [number, number] }> = ({ w, h, open: [a, z] }) => (
  <svg aria-hidden width={w} height={h} viewBox={`0 0 ${w} ${h}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" style={{ overflow: 'visible', display: 'block' }}>
    <path d={`M0 ${(h / 2) * (1 - a)}L${w} ${(h / 2) * (1 - z)}M0 ${(h / 2) * (1 + a)}L${w} ${(h / 2) * (1 + z)}`} />
  </svg>
);
/** A line as it is being drawn. */
export const FreeLine: React.FC<{ pts: [number, number][] }> = ({ pts }) => (
  <svg aria-hidden width="100%" height="100%" className="absolute inset-0" style={{ overflow: 'visible' }} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
    <path d={drawnPath(pts)} />
  </svg>
);

const box = (s: Shape): React.CSSProperties => ({ left: s.x, top: s.y, width: s.w, height: s.h });
/** `turn`: on a score, whose white ink is turned to black under it on the dark page. */
export const Highlight: React.FC<{ d: Drawn; turn?: boolean }> = ({ d, turn }) => (
  <>
    {turn && d.shapes.map((s, i) => <span key={`turn ${i}`} data-turn className="absolute block rounded-[5px]" style={box(s)} />)}
    {d.shapes.map((s, i) => (
      <span key={i} data-mark="marker" className="absolute block rounded-[5px]" style={{ ...box(s), background: colorOf(d.t) }} />
    ))}
  </>
);
/** A piece of a word that lies on a marker: what it says, where, and how it is written. */
export interface Letter {
  t: string;
  style: React.CSSProperties;
}
const WRITTEN = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontFeatureSettings', 'letterSpacing', 'textTransform'] as const;
export function letterOf(r: Range, root: HTMLElement): Letter {
  const o = root.getBoundingClientRect();
  const z = o.width && root.offsetWidth ? o.width / root.offsetWidth : 1;
  const b = r.getClientRects?.()[0] ?? new DOMRect();
  const e = r.startContainer.parentElement!;
  const css = getComputedStyle(e);
  return {
    t: String(r),
    style: { left: (b.left - o.left) / z, top: (b.top - o.top) / z, lineHeight: `${b.height / z}px`, ...Object.fromEntries(WRITTEN.map((k) => [k, css[k]])) },
  };
}
/** The words on a marker, written again in black: only seen on the dark page, and never a second time by who hears it, looks for them or copies them. The line of the band's style shows under the marker by itself. */
export const Again: React.FC<{ letters: Letter[] }> = ({ letters }) => (
  <div data-again>
    {letters.map((l, i) => <span key={i} data-t={l.t} className="absolute whitespace-pre" style={l.style} />)}
  </div>
);
/** Everything but the highlighter. */
export const Ink: React.FC<{ d: Drawn; px: number; whose?: Whose }> = ({ d, px, whose = 'mine' }) => {
  const under = UNDER_OF[whose];
  if (d.pts) return <span data-mark="draw" className="contents"><FreeLine pts={d.pts} /></span>;
  return (
    <>
      {d.shapes.map((s, i) => (
        <span key={i} data-mark={d.k} className="absolute block" style={{ left: s.x, top: s.y }}>
          {d.k === 'text' ? (
            // The line of whose it is belongs to the words themselves: under them at any size of text.
            <span {...(under ? { [`data-${whose}-line`]: '' } : {})} className={cn('block whitespace-nowrap font-semibold italic', under && 'border-b-[3px] border-current')} style={{ fontSize: px, lineHeight: `${s.h}px`, borderBottomStyle: under ?? undefined }}>{d.t}</span>
          ) : s.open ? (
            <Hairpin w={s.w} h={s.h} open={s.open} />
          ) : (
            <Stroke k={d.k as Stroked} w={s.w} h={s.h} s={d.k === 'circle' ? 2 : 2.3} />
          )}
        </span>
      ))}
    </>
  );
};
