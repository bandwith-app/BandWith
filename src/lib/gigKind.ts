/**
 * The one rule for what is a gig. The wizards save the gig's kind (wedding,
 * bar, festival…) in `event_type`, so a gig is any event that is not one of
 * these. Never ask for event_type 'gig' alone (lib/__tests__/gigKind.test.ts).
 */
export const NOT_GIG_TYPES = ['rehearsal', 'quote'] as const;

export function isGigType(eventType: string | null | undefined): boolean {
  return !(NOT_GIG_TYPES as readonly string[]).includes((eventType || '').toLowerCase());
}
