import { useEffect, useState } from 'react';

/**
 * True while the iPhone Duo is in Laptop pose with the keyboard up: only a
 * strip of the Deck (or none) is left above the keys. Read from <html>,
 * where posture.ts sets `data-bw-posture` and keyboardInsets.ts
 * `data-keyboard`.
 */
const read = () => {
  if (typeof document === 'undefined') return false;
  const root = document.documentElement;
  return root.getAttribute('data-bw-posture') === 'tabletop' && root.getAttribute('data-keyboard') === 'open';
};

export function useLaptopKeyboard(): boolean {
  const [on, setOn] = useState(read);
  useEffect(() => {
    setOn(read());
    const mo = new MutationObserver(() => setOn(read()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-bw-posture', 'data-keyboard'] });
    return () => mo.disconnect();
  }, []);
  return on;
}
