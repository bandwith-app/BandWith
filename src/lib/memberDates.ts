/**
 * The dates that are a member's: those whose line-up they are in and did not decline, and their own
 * gigs outside any band, which have no line-up (Home left them out while the calendar showed them).
 */
export function isMemberDate(
  event: { id: string; band_id?: string | null },
  lineups: Record<string, Array<{ userId?: string | null; status?: string | null }> | undefined>,
  userId: string,
): boolean {
  if (!event.band_id) return true;
  const mine = (lineups[event.id] || []).find((m) => m.userId === userId);
  return !!mine && mine.status !== 'declined';
}
