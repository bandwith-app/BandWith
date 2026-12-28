import { createContext, useContext } from 'react';

/**
 * "Live" is the gig's word. At a rehearsal the same screen and its lines say "rehearsal": whoever shows one of them
 * asks here. The event's page and Live's screen say which it is.
 */
export const AtRehearsal = createContext(false);
export const useAtRehearsal = (): boolean => useContext(AtRehearsal);
