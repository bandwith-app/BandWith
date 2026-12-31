/**
 * Band membership rules shared by the Band members list and Member detail:
 * who can co-manage, when you can leave, and how a member's instrument and
 * default fee are read and edited.
 */
import { canUse, type Entitlements } from '@/lib/plans';
import { parseAmount } from '@/lib/amount';

/**
 * Whether one more admin fits the band's plan (paid plans, limit `admins`).
 * Always true while the plans are off or the plan is not known yet; the
 * server checks it again (161).
 */
export const canCoManage = (plan: Entitlements | null | undefined, activeAdmins: number): boolean =>
  canUse(plan, 'admins', activeAdmins);

interface MemberRow {
  user_id: string;
  role: string;
  is_active?: boolean | null;
}

/**
 * Why the signed-in user can't leave the band, or null when they can.
 * A member can always leave; an admin only while another active admin stays.
 */
export function leaveBandBlock(members: MemberRow[], userId: string | null | undefined): 'last_admin' | null {
  if (!userId) return null;
  const me = members.find((m) => m.user_id === userId);
  if (!me || me.role !== 'admin') return null;
  const otherAdmins = members.filter((m) => m.user_id !== userId && m.role === 'admin' && m.is_active !== false);
  return otherAdmins.length > 0 ? null : 'last_admin';
}

/**
 * A co-admin's account deletion holds the band's last-admin check (180). The
 * server's message is plain English for older builds; the code is the hint
 * (and was the message before 180 round 4).
 */
export function isDeletionHold(error: { message?: string; hint?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.hint === 'account_deletion_in_progress' || /account_deletion_in_progress/.test(error.message ?? '');
}

/**
 * The instrument to show for a band member: the band's own entry
 * (band_members.instrument), else the one on their profile. Members who
 * joined by invite have no band entry until an admin sets one.
 */
export function memberInstrument(member: {
  instrument?: string | null;
  profile?: { instrument?: string | null } | null;
}): string {
  return (member.instrument || '').trim() || (member.profile?.instrument || '').trim();
}

/** A typed fee ("150", "150,50", ""): the number, or null when empty. */
export function parseFeeInput(text: string): { value: number | null; invalid: boolean } {
  const s = text.trim();
  if (!s) return { value: null, invalid: false };
  // The amount as the user writes it ("1.250,50" in German): src/lib/amount.ts.
  const n = parseAmount(s);
  if (n == null) return { value: null, invalid: true };
  return { value: n, invalid: false };
}

/**
 * Notices the database sends the band when its roster changes (migration 046),
 * and "You're an admin now" / "You're a member now" (293, Dec 20 feedback
 * 290): what this person may see changed, so the bands reload. And an admin
 * let them into a band (256, 349): it opens without starting the app again.
 */
export const isRosterChange = (type: string | null | undefined, data?: Record<string, unknown> | null): boolean =>
  type === 'member_joined' || type === 'member_left' || (type === 'system' && (data?.kind === 'role_changed' || data?.kind === 'join_request_approved'));

/**
 * A request to join arrived, or its card changed (read: answered, or closed by itself): the cards on screen read
 * again (256, 368).
 */
export const isJoinRequestNews = (type: string | null | undefined, data?: Record<string, unknown> | null): boolean =>
  type === 'system' && (data?.kind === 'join_request' || data?.kind === 'join_requests_many');

/**
 * Whether a fresh band list says the same as the one on screen (same bands,
 * same members, roles, instruments and fees), so a refresh can keep it.
 */
export function bandsUnchanged(prev: readonly unknown[], next: readonly unknown[]): boolean {
  if (prev.length !== next.length) return false;
  try {
    return JSON.stringify(prev) === JSON.stringify(next);
  } catch {
    return false;
  }
}
