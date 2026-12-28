import { createContext, createElement, useContext, type ReactNode } from 'react';
import { useOptionalAuth } from '@/lib/AuthContext';
import { addDaysLocal } from '@/lib/assetStatus';
import { todayLocal } from '@/lib/dates';
import { AWAY_MAX_DAYS, useMyBusyDays } from '@/lib/services/busyDays';
import type { TakenDate } from './AlsoThatDay';

/**
 * What I'm on already, in every band, on my own and as a sub: for my eyes only, read by the line "Also that day"
 * beside every answer. The app gives it (AuthenticatedApp); null: nothing gave it.
 */
const TakenDates = createContext<readonly TakenDate[] | null>(null);
/** The days I marked myself away (third walk Q4): the same line says so. It never stops an answer. */
const AwayDays = createContext<ReadonlySet<string>>(new Set());

export const TakenDatesProvider = ({ value, children }: { value: readonly TakenDate[] | null; children?: ReactNode }) => {
  const userId = useOptionalAuth()?.user?.id;
  const today = todayLocal();
  const { days } = useMyBusyDays(userId, today, addDaysLocal(today, AWAY_MAX_DAYS));
  return createElement(TakenDates.Provider, { value }, createElement(AwayDays.Provider, { value: days }, children));
};
export const useTakenDates = () => useContext(TakenDates);
export const useAwayDays = () => useContext(AwayDays);
