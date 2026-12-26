import React from 'react';
import { createPortal } from 'react-dom';
import { useLargeText } from '@/lib/textScale';

/**
 * What a page says over its bottom button: the total, what is still missing, who is told.
 *
 * With the phone's text enlarged those lines filled the screen and one field of the form was left. There only
 * the button stays at the bottom: they go in the page, at its end, and scroll with it. An error answers the tap
 * on that button: it is not for here, it stays beside it.
 *
 *   <AboveButtonHome>                     the page (BwSheet and FormSheet are one already)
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

export const AboveButton: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const slot = React.useContext(Home)?.slot;
  return useLargeText() && slot ? createPortal(children, slot) : <>{children}</>;
};
