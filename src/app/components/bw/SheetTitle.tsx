import React from 'react';
import { useWordFit, WORD_FIT_STEPS } from './useWordFit';

/**
 * The title of a sheet, a picker or a form, the same everywhere: as many lines as it takes, and a word longer than
 * its line makes it smaller, never goes on in the next one (a browser's larger text leaves it 144 px on a small phone).
 */
export const SheetTitle: React.FC<{ id?: string; children: React.ReactNode }> = ({ id, children }) => {
  const ref = React.useRef<HTMLHeadingElement>(null);
  const size = useWordFit(ref, WORD_FIT_STEPS.sheet);
  return (
    <h2 ref={ref} id={id} className="bw-h1 [overflow-wrap:anywhere]" style={size ? { fontSize: size } : undefined}>
      {children}
    </h2>
  );
};
