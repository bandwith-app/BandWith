/**
 * "What happens next" under a new gig, before Create gig (owner, Dec 15): who
 * gets told and asked, and that each musician sees only their own fee.
 *
 * Everyone on the lineup but the creator gets a notification and answers
 * whether they're in (AuthenticatedApp → notifyEventMembersCreated, status
 * "pending"); the creator is confirmed at once.
 */
type T = (source: string, vars?: Record<string, string | number>) => string;

export interface GigNextStepInput {
  /** Names of the others on the lineup (the creator left out). */
  others: string[];
  /** "Fee to be discussed": no fee goes out yet. */
  feeTbd: boolean;
  /** Admins set fees; members never see the fee line. */
  isAdmin: boolean;
}

export function gigNextStepText(t: T, { others, feeTbd, isAdmin }: GigNextStepInput): string {
  if (others.length === 0) {
    return t('Only you are on the lineup. Add musicians now or later from the gig.');
  }
  const asked =
    others.length === 1
      ? t("{name} gets a notification and says if they’re in.", { name: others[0] })
      : t("{count} musicians get a notification and say if they’re in.", { count: others.length });
  if (!isAdmin || feeTbd) return asked;
  return `${asked} ${t('Each musician sees only their own fee.')}`;
}
