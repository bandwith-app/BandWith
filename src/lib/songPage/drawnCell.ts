import React from 'react';

/** A chart's bars on the page. Drawn with its repeat signs, a bar is there once; written out in full, once each time it is played. */

/** Marks a chart written out in full. */
export const FULL = 'data-chart-full';

/** Every name a bar answers to, when the score writes once what the song has twice (score.ts). */
export const NAMES = 'data-cells';
/** On a song with no chart a score's bar is named by its place in the song: "@12". */
export const atBar = (i: number): string => `@${i}`;

/** Called by what draws its bars late (the engraver): the bar being played lights on them, paused too. */
export const BarsDrawnContext = React.createContext<(() => void) | null>(null);

/** The bar with this name; drawn once, it stands for all its times. */
export const drawnCell = (root: ParentNode, name: string): Element | null =>
  root.querySelector(`[data-cell="${name}"]`) ?? root.querySelector(`[${NAMES}~="${name}"]`) ?? root.querySelector(`[data-cell="${name.split(':').slice(0, 2).join(':')}"]`);

/** The bar touched, by its name. Written out in full, it always says which time ("0:1:1"), and a section's name is its first bar. */
export function touchedCell(target: Element): string | undefined {
  const full = target.closest(`[${FULL}]`);
  const cell = target.closest('[data-cell]') ?? (full ? target.closest('[data-chart-section]')?.querySelector('[data-cell]') : null);
  const name = cell?.getAttribute('data-cell') ?? undefined;
  return full && name?.split(':').length === 2 ? `${name}:1` : name;
}
