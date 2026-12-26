import React from 'react';
import { ChordToken } from './MusicSymbol';
import { cn } from './utils';
import { useT } from '@/lib/i18n';
import { chordLabel } from '@/lib/ireal';
import { drawing, shapesFor } from '@/lib/songPage/shapes';

/** The shapes the band chose, by chord as it is written ("Em": "022000"). */
export type ShapeMap = Record<string, string>;
export const shapeOf = (chord: string, own?: ShapeMap): string | undefined => own?.[chord] ?? shapesFor(chord)[0];

/** A tap on a chord, where a page shows its shape; null: a chord is only read. */
export const ChordTapContext = React.createContext<((chord: string, el: Element) => void) | null>(null);
const OVER_WORDS = 'before:-top-5 before:-bottom-1 before:-left-2 before:-right-2';
/** In its bar: a finger's room, never over the next chord. */
const IN_BAR = 'before:-inset-y-2.5 before:-inset-x-1';
/** What makes the chord's name something to tap: a finger's room around it, up and at its sides, never over its word. `alone`: the only one of its bar. */
export function useChordTap(bar = false) {
  const tap = React.useContext(ChordTapContext);
  const down = React.useRef(0);
  return (chord: string, alone = false): React.HTMLAttributes<HTMLElement> & { className?: string; 'data-tap-chord'?: true } =>
    tap
      ? {
          'data-tap-chord': true,
          className: cn("relative cursor-pointer before:absolute before:content-['']", bar ? cn(IN_BAR, alone && 'before:min-w-11') : OVER_WORDS),
          onPointerDown: (e) => {
            down.current = e.timeStamp;
          },
          onClick: (e) => {
            // Held: "Play from here" or a note, never the shape too. Copying the words: neither.
            if ((down.current && e.timeStamp - down.current > 400) || window.getSelection?.()?.toString()) return;
            e.stopPropagation();
            tap(chordLabel(chord), e.currentTarget);
          },
        }
      : {};
}

/** Strings down, frets across, as chord books draw it; the low string is on the left. */
export const ChordDiagram: React.FC<{ shape: string; size?: number; label?: string }> = ({ shape, size = 72, label }) => {
  const d = drawing(shape);
  const fret = 15;
  const x = (s: number) => 16 + s * 12;
  const y = (f: number) => 14 + (f - d.from + 0.5) * fret;
  const w = 84;
  const h = 14 + d.rows * fret + 3;
  return (
    <svg data-shape={shape} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} width={size} height={(size * h) / w} viewBox={`0 0 ${w} ${h}`} fill="none" stroke="currentColor" strokeWidth={1} className="block">
      {Array.from({ length: d.rows + 1 }, (_, i) => (
        <path key={`f${i}`} d={`M${x(0)} ${14 + i * fret}H${x(5)}`} strokeWidth={!i && d.from === 1 ? 3.5 : 1} />
      ))}
      {Array.from({ length: 6 }, (_, s) => (
        <path key={`s${s}`} d={`M${x(s)} 14V${14 + d.rows * fret}`} />
      ))}
      {d.from > 1 && (
        <text x={9} y={y(d.from) + 3.5} fontSize={10} fontWeight={600} textAnchor="end" fill="currentColor" stroke="none">
          {d.from}
        </text>
      )}
      {d.heads.map((k, s) =>
        k === 'o' ? (
          <circle key={s} cx={x(s)} cy={6} r={2.8} />
        ) : k === 'x' ? (
          <path key={s} d={`M${x(s) - 2.6} 3.4L${x(s) + 2.6} 8.6M${x(s) + 2.6} 3.4L${x(s) - 2.6} 8.6`} strokeWidth={1.2} />
        ) : null,
      )}
      {d.barre && <path d={`M${x(d.barre.a)} ${y(d.barre.fret)}H${x(d.barre.z)}`} strokeWidth={8.5} strokeLinecap="round" />}
      {d.dots.map((k) => (
        <circle key={k.s} cx={x(k.s)} cy={y(k.fret)} r={4.6} fill="currentColor" stroke="none" />
      ))}
    </svg>
  );
};

/** For who reads: each chord of the song once. One without a shape isn't shown. */
export const ShapesRow: React.FC<{ chords: string[]; own?: ShapeMap; size?: number; className?: string }> = ({ chords, own, size = 64, className }) => {
  const t = useT();
  const all = chords.flatMap((c) => {
    const s = shapeOf(c, own);
    return s ? [[c, s] as const] : [];
  });
  if (!all.length) return null;
  return (
    <ul data-shapes-row aria-label={t('Chord shapes')} className={cn('flex flex-wrap gap-x-4 gap-y-4', className)}>
      {all.map(([c, s]) => (
        <li key={c} className="flex flex-col items-center gap-1">
          <span aria-hidden className="bw-label-md normal-case font-bold">
            <ChordToken token={c} />
          </span>
          <ChordDiagram shape={s} size={size} label={shapeInWords(t, c, s)} />
        </li>
      ))}
    </ul>
  );
};

/** "Em: open, 2, 2, open, open, open", from the low string: for who can't see the drawing. */
export const shapeInWords = (t: ReturnType<typeof useT>, chord: string, shape: string) =>
  `${chordLabel(chord)}: ${[...shape].map((c) => (c === 'x' ? t('not played') : c === '0' ? t('open', { context: 'string' }) : parseInt(c, 36))).join(', ')}`;
