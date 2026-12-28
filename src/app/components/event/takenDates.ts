import { createContext, useContext } from 'react';
import type { TakenDate } from './AlsoThatDay';

/**
 * What I'm on already, in every band, on my own and as a sub: for my eyes only, read by the line "Also that day"
 * beside every answer. The app gives it (AuthenticatedApp); null: nothing gave it.
 */
const TakenDates = createContext<readonly TakenDate[] | null>(null);
export const TakenDatesProvider = TakenDates.Provider;
export const useTakenDates = () => useContext(TakenDates);
