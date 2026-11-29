import type { AcademyRole } from './academy';

/**
 * Which role tour Settings › Help & support offers again ("Show the tour
 * again"), or null for none.
 *
 * In a band: the admin's or the member's. No band (`!useBandFeatures()`):
 * a deputy (linked to at least one band as one) gets the deputy tour, as on
 * Deputy gigs; a pure solo account gets none (there is no solo tour yet).
 * `deputyBands` is null while not known: no tour until it is.
 *
 * Part N (What's new + guided tour) may add a solo tour: return it here for
 * `isSolo && !deputyBands`, not the member tour.
 */
export function settingsTourRole(input: { isSolo: boolean; isAdmin: boolean; deputyBands: number | null }): AcademyRole | null {
  if (!input.isSolo) return input.isAdmin ? 'admin' : 'member';
  return input.deputyBands ? 'deputy' : null;
}
