/**
 * The stage manager ("Regia") of one event, given to a member (plans L4,
 * migration 219): an admin names one member on a gig or a rehearsal, and on
 * that event the member leads Stage like an admin: turns the stage manager
 * on, plays the audio, moves everyone's screen. Nowhere else, and nobody
 * else; the band's admins always can.
 *
 * The server decides (bw_stage_topic_allowed, bw_stage_signer): this is what
 * the app shows. It reads the event as loaded, so it works with no signal.
 */

/** `userId` is the member named on the event. */
export const isStageManager = (userId: string | null | undefined, stageManagerUserId: string | null | undefined): boolean =>
  !!userId && !!stageManagerUserId && userId === stageManagerUserId;

/** Leads this event's Stage: a band admin, or the member named its stage manager. Never on a personal event. */
export function canLeadStage(o: { isAdmin: boolean; userId?: string | null; stageManagerUserId?: string | null; personal?: boolean }): boolean {
  if (o.personal) return false;
  return o.isAdmin || isStageManager(o.userId, o.stageManagerUserId);
}

export interface StageManagerChoice {
  userId: string;
  name: string;
}

/**
 * Who an admin can name: the band's active members with an account, minus
 * the admins (they always can). The one already named stays on the list
 * whatever became of them, so it shows and can be taken away.
 */
export function stageManagerChoices(
  roster: { userId?: string | null; name: string; isAdmin?: boolean; active?: boolean }[],
  current?: string | null,
): StageManagerChoice[] {
  const out: StageManagerChoice[] = [];
  for (const m of roster) {
    if (!m.userId || out.some((c) => c.userId === m.userId)) continue;
    const named = m.userId === current;
    if (!named && (m.isAdmin || m.active === false)) continue;
    out.push({ userId: m.userId, name: m.name });
  }
  return out;
}
