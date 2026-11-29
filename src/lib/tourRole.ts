import type { TourRole } from './guidedTour';

/**
 * Which guided tour Settings › Help & support offers again ("Show the tour
 * again"), or null for none yet.
 *
 * In a band: the admin's or the member's. No band (`!useBandFeatures()`):
 * a deputy (linked to at least one band as one) gets the deputy tour, as on
 * Deputy gigs (owner via the hub 11-29, plan live-v2 A5); a pure solo
 * account the solo tour (Part N). `deputyBands` is null while not known: no
 * row until it is, so a deputy never gets the solo tour by mistake.
 */
export function settingsTourRole(input: { isSolo: boolean; isAdmin: boolean; deputyBands: number | null }): TourRole | null {
  if (!input.isSolo) return input.isAdmin ? 'admin' : 'member';
  if (input.deputyBands === null) return null;
  return input.deputyBands > 0 ? 'deputy' : 'solo';
}

/** Settings asks the main screen to start a tour (AuthenticatedApp listens). */
export const START_TOUR_EVENT = 'bw:start-tour';
export type StartTourDetail = { role: TourRole };
