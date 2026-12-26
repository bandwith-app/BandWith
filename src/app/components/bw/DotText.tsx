import React, { useEffect, useRef } from 'react';

/**
 * 5×7 dot-matrix glyphs (Figma: "Dot Glyph"). Each string is one row,
 * top → bottom, "1" = lit.
 */
const GLYPHS: Record<string, string> = {
  // Plain, with no slash: small and with its unlit dots showing, a slashed zero reads as an 8.
  '0': '01110/10001/10001/10001/10001/10001/01110',
  '1': '00100/01100/00100/00100/00100/00100/01110',
  '2': '01110/10001/00001/00010/00100/01000/11111',
  '3': '11111/00010/00100/00010/00001/10001/01110',
  '4': '00010/00110/01010/10010/11111/00010/00010',
  '5': '11111/10000/11110/00001/00001/10001/01110',
  '6': '00110/01000/10000/11110/10001/10001/01110',
  '7': '11111/00001/00010/00100/01000/01000/01000',
  '8': '01110/10001/10001/01110/10001/10001/01110',
  '9': '01110/10001/10001/01111/00001/00010/01100',
  A: '01110/10001/10001/11111/10001/10001/10001',
  B: '11110/10001/10001/11110/10001/10001/11110',
  C: '01110/10001/10000/10000/10000/10001/01110',
  D: '11100/10010/10001/10001/10001/10010/11100',
  E: '11111/10000/10000/11110/10000/10000/11111',
  F: '11111/10000/10000/11110/10000/10000/10000',
  G: '01110/10001/10000/10111/10001/10001/01111',
  H: '10001/10001/10001/11111/10001/10001/10001',
  I: '01110/00100/00100/00100/00100/00100/01110',
  J: '00111/00010/00010/00010/00010/10010/01100',
  K: '10001/10010/10100/11000/10100/10010/10001',
  L: '10000/10000/10000/10000/10000/10000/11111',
  M: '10001/11011/10101/10101/10001/10001/10001',
  N: '10001/10001/11001/10101/10011/10001/10001',
  O: '01110/10001/10001/10001/10001/10001/01110',
  P: '11110/10001/10001/11110/10000/10000/10000',
  Q: '01110/10001/10001/10001/10101/10010/01101',
  R: '11110/10001/10001/11110/10100/10010/10001',
  S: '01111/10000/10000/01110/00001/00001/11110',
  T: '11111/00100/00100/00100/00100/00100/00100',
  U: '10001/10001/10001/10001/10001/10001/01110',
  V: '10001/10001/10001/10001/10001/01010/00100',
  W: '10001/10001/10001/10101/10101/10101/01010',
  X: '10001/10001/01010/00100/01010/10001/10001',
  Y: '10001/10001/10001/01010/00100/00100/00100',
  Z: '11111/00001/00010/00100/01000/10000/11111',
  '+': '00000/00100/00100/11111/00100/00100/00000',
  '-': '00000/00000/00000/11111/00000/00000/00000',
  // Not read (offline, a failed read): drawn like the dash.
  '—': '00000/00000/00000/11111/00000/00000/00000',
  '/': '00001/00001/00010/00100/01000/10000/10000',
  ':': '00000/00100/00100/00000/00100/00100/00000',
  '.': '00000/00000/00000/00000/00000/01100/01100',
  ',': '00000/00000/00000/00000/01100/00100/01000',
  '%': '11001/11001/00010/00100/01000/10011/10011',
  '€': '00111/01000/11110/01000/11110/01000/00111',
  $: '00100/01111/10100/01110/00101/11110/00100',
  '£': '00110/01001/01000/11100/01000/01000/11111',
  ' ': '00000/00000/00000/00000/00000/00000/00000',
};

/** Every character has its dots (any space counts as one): else it would be a hole in the number. */
export const drawsInDots = (text: string): boolean => [...text.toUpperCase()].every((ch) => /\s/.test(ch) || ch in GLYPHS);

const ROWS = 7;
const COLS = 5;
/** The columns a mark's dots stand in. */
const MARKS: Record<string, readonly [number, number]> = { ':': [2, 2], '.': [1, 2], ',': [1, 2], ' ': [2, 2] };

interface DotTextProps {
  /** Text to render. Unsupported characters render as a blank cell. */
  text: string | number;
  /** Glyph height in px (Figma: 34 on dashboard metrics, 24 on cards). */
  size?: number;
  /** Draw unlit cells in --dot-off as well (the "grid" look). */
  showGrid?: boolean;
  className?: string;
  /** Accessible label; defaults to the text itself. */
  label?: string;
  /** LED-style micro-motion: a left → right sweep on first paint, and only
   *  the glyphs that changed refresh afterwards. On by default. */
  animate?: boolean;
  /** Room between two glyphs, in columns of dots. 1 by default; 2 for a number that stands alone and large. */
  air?: number;
}

/**
 * Dot-matrix text. Lit dots use currentColor, so the colour comes from the
 * parent's text colour.
 */
export const DotText: React.FC<DotTextProps> = ({ text, size = 34, showGrid = false, className, label, animate = true, air = 1 }) => {
  // First paint sweeps the whole string; later renders keep the dots of
  // unchanged glyphs (same key, no replay) and re-light only changed ones.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
  }, []);
  const firstPaint = !mounted.current;
  // The thin space of "10 040" in French is a space like any other.
  const chars = String(text).toUpperCase().replace(/\s/g, ' ').split('');
  // 7 rows of dots; a dot is ~0.83 of the pitch, as in the Figma glyph (5/6).
  const pitch = size / (ROWS - 1 + 0.83);
  const r = (pitch * 0.83) / 2;
  const gap = pitch * air;
  // With more room, a mark is as wide as its own dots: "5:00", not "5 : 00".
  const cells = chars.map((ch) => {
    const cols = air > 1 && MARKS[ch] ? MARKS[ch] : [0, COLS - 1];
    return { from: cols[0], to: cols[1], w: (cols[1] - cols[0]) * pitch + 2 * r };
  });
  const width = cells.reduce((n, c) => n + c.w, 0) + Math.max(0, chars.length - 1) * gap;

  const dots: React.ReactNode[] = [];
  let ox = 0;
  chars.forEach((ch, ci) => {
    const rows = (GLYPHS[ch] ?? GLYPHS[' ']).split('/');
    const { from, to, w } = cells[ci];
    const x0 = ox - from * pitch;
    ox += w + gap;
    for (let row = 0; row < ROWS; row++) {
      for (let col = from; col <= to; col++) {
        const on = rows[row]?.[col] === '1';
        if (!on && !showGrid) continue;
        const delay = firstPaint
          ? Math.min(420, (ci * (COLS + 1) + col) * 14 + row * 4)
          : col * 22 + row * 6;
        dots.push(
          <circle
            key={`${ci}-${ch}-${row}-${col}`}
            cx={x0 + r + col * pitch}
            cy={r + row * pitch}
            r={r}
            fill={on ? 'currentColor' : 'var(--dot-off)'}
            className={animate && on ? 'bw-dot-in' : undefined}
            style={animate && on ? ({ '--d': `${delay}ms` } as React.CSSProperties) : undefined}
          />,
        );
      }
    }
  });

  return (
    <svg
      role="img"
      aria-label={label ?? String(text)}
      width={width}
      height={size}
      viewBox={`0 0 ${width} ${size}`}
      className={className}
      style={{ display: 'block', flexShrink: 1, maxWidth: '100%', height: 'auto' }}
    >
      {dots}
    </svg>
  );
};
