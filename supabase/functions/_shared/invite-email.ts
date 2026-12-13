// Which address an invite goes to (invite-member; privacy review 12-13, P13).
//
// Member search and the band's Invited list show an account's address masked
// ("ni•••@example.com", migration 232). A masked text is never an address: an
// invite to it is refused, and "Send again" for such an invite goes by the
// invitation's id, the server reading the real address itself.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A masked address as the app shows it (search hint, Invited list). */
export const isMaskedEmail = (s: string): boolean => /•|•|\.\.\./.test(s);

/** The address to invite, lower-cased, or '' when it is not one (masked included). */
export function inviteEmail(raw: unknown): string {
  const e = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!e || isMaskedEmail(e) || !EMAIL_RE.test(e)) return "";
  return e;
}
