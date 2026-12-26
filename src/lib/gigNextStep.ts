/**
 * "What happens next" under a new gig, before Create gig (owner, Dec 15): who
 * gets told and asked, and that each musician sees only their own fee.
 *
 * Everyone on the lineup but the creator gets a notification and answers
 * whether they're in (AuthenticatedApp → notifyEventMembersCreated, status
 * "pending"); the creator is confirmed at once.
 *
 * New rehearsal says it with the same words and in the same place (12-26): there too everyone
 * is asked and answers. With no signal both are kept on the device and the notices leave later.
 */
type T = (source: string, vars?: Record<string, string | number>) => string;

/** Who gets a notification and answers; nobody else on it: null. */
export function askedText(t: T, others: string[], online = true): string | null {
  const count = others.length;
  if (count === 0) return null;
  if (!online) {
    return count === 1
      ? t('No signal: it’s saved on this device. 1 member gets a notification when you’re back online.')
      : t('No signal: it’s saved on this device. {count} members get a notification when you’re back online.', { count });
  }
  return count === 1
    ? t("{name} gets a notification and says if they’re in.", { name: others[0] })
    : t("{count} musicians get a notification and say if they’re in.", { count });
}

export interface GigNextStepInput {
  /** Names of the others on the lineup (the creator left out). */
  others: string[];
  /** "Fee to be discussed": no fee goes out yet. */
  feeTbd: boolean;
  /** Admins set fees; members never see the fee line. */
  isAdmin: boolean;
  online?: boolean;
}

export function gigNextStepText(t: T, { others, feeTbd, isAdmin, online = true }: GigNextStepInput): string {
  const asked = askedText(t, others, online);
  if (!asked) {
    return online ? t('Only you are on the lineup. Add musicians now or later from the gig.') : t('No signal: it’s saved on this device and sent when you’re back online.');
  }
  if (!isAdmin || feeTbd) return asked;
  return `${asked} ${t('Each musician sees only their own fee.')}`;
}
