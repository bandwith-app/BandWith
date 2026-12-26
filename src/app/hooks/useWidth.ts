import { useLayoutEffect, useState } from 'react';
import { watchSize } from '@/lib/watchSize';

/** An element's own width, kept up to date (0 until it is measured). */
export function useWidth(el: HTMLElement | null): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!el) return setWidth(0);
    return watchSize(el, () => setWidth(el.clientWidth));
  }, [el]);
  return width;
}
