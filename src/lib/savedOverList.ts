/** What the personal gig's form can change, as the gig page names it. */
const FORM_FIELDS = ['title', 'date', 'time', 'timeSet', 'endTime', 'location', 'venueName', 'price', 'notes'] as const;

/**
 * A personal gig just saved, over the copy the list still has (Dec 20
 * feedback 111). Only what its form edits: the saved row doesn't carry the
 * rest (paid, currency), which stays as the list has it.
 */
export function savedOverList<T extends object>(listed: T, saved: Partial<T>): T {
  const next = { ...listed } as Record<string, unknown>;
  for (const k of FORM_FIELDS) next[k] = (saved as Record<string, unknown>)[k];
  return next as T;
}
