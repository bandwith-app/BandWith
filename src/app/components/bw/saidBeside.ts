import { createContext } from 'react';

/**
 * Two columns: the sentences the right column says for an empty or failed list (bw/StartPage.tsx). Around the list,
 * an EmptyState or a LoadFailed with one of them shows nothing, so it is said, and announced, once; what another
 * group of the list has to say stays. Empty on one column: the page says everything itself.
 */
export const SaidBeside = createContext<readonly unknown[]>([]);
