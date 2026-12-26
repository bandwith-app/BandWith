import React, { useLayoutEffect, useRef, useState } from 'react';
import { onFontsChanged } from '@/lib/fontsChanged';

/**
 * The words of a button that name someone ("Reply to Northwind Conferences"). Where they don't fit on
 * its one line, the same button in plain words ("Reply to the client"): never a name cut at both ends.
 */
export const NamedLabel: React.FC<{ named: string; plain: string }> = ({ named, plain }) => {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [fits, setFits] = useState(true);

  useLayoutEffect(() => {
    const el = ref.current;
    const button = el?.closest('button');
    if (!el || !button) return;
    const measure = () => {
      const words = el.firstChild;
      if (!words || button.clientWidth === 0) return;
      const shown = words.nodeValue;
      words.nodeValue = named;
      const css = getComputedStyle(button);
      // The label and its icon, in what is left between the button's sides.
      const room = button.clientWidth - (parseFloat(css.paddingLeft) || 0) - (parseFloat(css.paddingRight) || 0);
      const wide = (el.parentElement ?? el).getBoundingClientRect().width / (button.getBoundingClientRect().width / button.offsetWidth || 1);
      words.nodeValue = shown;
      setFits(wide <= room + 0.5);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(button);
    const stopFonts = onFontsChanged(measure);
    return () => {
      ro.disconnect();
      stopFonts();
    };
  }, [named]);

  return <span ref={ref}>{fits ? named : plain}</span>;
};
