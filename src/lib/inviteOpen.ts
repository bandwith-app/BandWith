/**
 * Opening an invite from inside the app (UX audit 12-15 A-13: "Join with a
 * code" in the Switch band sheet). The app shell listens and treats the token
 * like an invite link opened while signed in (App → InviteLinkNotice and the
 * pending-invite card), so a pasted code and a tapped link behave the same.
 */
export const INVITE_EVENT = 'bw:open-invite';

export function openInviteToken(token: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<string>(INVITE_EVENT, { detail: token }));
}
