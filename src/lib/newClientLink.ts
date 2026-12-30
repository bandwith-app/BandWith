/**
 * Another client name on a quote already sent makes a new link, and the one they had stops (migration 367): the form says
 * it before the save, by the server's own rule. Spaces and letter case are no other name; a quote with no name yet, a
 * draft and an accepted one keep their link.
 */
const bare = (v: unknown) => String(v ?? '').toLowerCase().replace(/\s/g, '');

export function newClientNeedsNewLink(saved: { clientName?: string | null; status?: string | null } | undefined, typed: string): boolean {
  const was = bare(saved?.clientName);
  return !!was && was !== 'client' && was !== bare(typed) && ['sent', 'viewed', 'negotiating', 'declined', 'expired'].includes(String(saved?.status ?? '').toLowerCase());
}
