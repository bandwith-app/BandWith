import React from 'react';
import { createPortal } from 'react-dom';
import { useLargeText } from '@/lib/textScale';

/**
 * What a page says over its bottom button: the total, what is still missing, who is told.
 *
 * With the phone's text enlarged those lines filled the screen and one field of the form was left. There only
 * the button stays at the bottom: they go in the page, at its end, and scroll with it.
 *
 * What answers a tap ("Pick the day…" after Create, an error, "I'm in" just given) or has to be read before the
 * tap (a day already taken) is not for here: it stays beside the button. A line that is a hint first and an
 * answer after the tap says so with `stay`.
 *
 *   <AboveButtonHome>                     the page (BwSheet, FullScreenSheet and PickerSheet are one already)
 *     <div scrolls>… <AboveButtonSlot /></div>
 *     <div bottom bar><AboveButton>…words…</AboveButton><PillButton/></div>
 *   </AboveButtonHome>
 */
const Home = React.createContext<{ slot: HTMLElement | null; setSlot: (el: HTMLElement | null) => void } | null>(null);

export const AboveButtonHome: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [slot, setSlot] = React.useState<HTMLElement | null>(null);
  return <Home.Provider value={React.useMemo(() => ({ slot, setSlot }), [slot])}>{children}</Home.Provider>;
};

/** Where they go: the end of what scrolls. */
export const AboveButtonSlot: React.FC<{ className?: string }> = ({ className = 'pt-6' }) => (
  <div ref={React.useContext(Home)?.setSlot} data-above-button-slot="" className={`flex flex-col gap-2 empty:hidden ${className}`} />
);

/**
 * The same surface on the screen, not only in the code: React's context goes through a portal, so a sheet
 * opened from a page would send its words to that page, behind it. Unknown surfaces keep their words.
 */
const sameSurface = (slot: HTMLElement, at: HTMLElement) => {
  const sheet = '[role="dialog"], [role="alertdialog"]';
  let both: HTMLElement | null = slot;
  while (both && !both.contains(at)) both = both.parentElement;
  return !!both && both !== document.body && both !== document.documentElement && slot.closest(sheet) === at.closest(sheet);
};

export const AboveButton: React.FC<{ stay?: boolean; children: React.ReactNode }> = ({ stay = false, children }) => {
  const slot = React.useContext(Home)?.slot ?? null;
  const large = useLargeText();
  const at = React.useRef<HTMLSpanElement | null>(null);
  const [seen, setSeen] = React.useState<{ slot: HTMLElement; same: boolean } | null>(null);
  const asking = large && !stay && !!slot && seen?.slot !== slot;
  React.useLayoutEffect(() => {
    if (asking && slot && at.current) setSeen({ slot, same: sameSurface(slot, at.current) });
  }, [asking, slot]);
  if (large && !stay && slot && seen?.slot === slot && seen.same) return createPortal(children, slot);
  return (
    <>
      {asking && <span ref={at} hidden />}
      {children}
    </>
  );
};
