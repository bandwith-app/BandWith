/** The band's invites changed here (one sent, sent again or cancelled): what counts them reads again (Home's first steps). */
export const INVITES_CHANGED = 'bw:invites-changed';
export const invitesChanged = (): void => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(INVITES_CHANGED));
};
