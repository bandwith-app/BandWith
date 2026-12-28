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

/**
 * The invite's link. INVITE_PATH=/invite (a secret of the functions) once the web app that answers there is
 * out: the installed apps open that path and nothing else. Until then, and with the web app rolled back,
 * the address every version has always answered. Both carry the token in `invite`.
 */
export const inviteLink = (appUrl: string, token: string, path?: string | null): string =>
  `${appUrl}${path === "/invite" ? path : "/"}?invite=${token}`;

/** The address as 232 masks it: two letters, •••, the domain (lower-cased). */
export function maskInviteEmail(email: string): string {
  const e = email.trim().toLowerCase();
  const at = e.indexOf("@");
  const local = at < 0 ? e : e.slice(0, at);
  const domain = at < 0 ? "" : e.slice(at + 1);
  return Array.from(local).slice(0, 2).join("") + "•••@" + domain;
}

/**
 * Builds shipped before 232 send "Send again" with the address the Invited
 * list shows, masked for an account. Of the band's open invites, the one
 * behind that mask; none when no invite or more than one matches.
 */
export function matchMaskedInvite<T extends { email: string }>(masked: unknown, rows: readonly T[]): T | null {
  if (typeof masked !== "string" || !isMaskedEmail(masked)) return null;
  const want = masked.trim().toLowerCase();
  const hits = rows.filter((r) => typeof r.email === "string" && maskInviteEmail(r.email) === want);
  return hits.length === 1 ? hits[0] : null;
}
