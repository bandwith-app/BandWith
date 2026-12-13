/**
 * Upgrade nudges (owner 12-13, "Sì, costruisci gli avvisi di upgrade"): the
 * heads-up before a Free limit stops the band. Right after the action that
 * used the month's last client event, or that filled the band's storage past
 * 90%, the app's one PlanLimitSheet opens in its heads-up form: once per
 * band, limit and month, to admins of a Free band, with the plans on, never
 * over Stage / Live. Admins get no heads-up (naming one is a choice already).
 *
 * Everything stays behind `plans_enforced`: with the plans off `limitFor`
 * knows no limit, so nothing is ever near.
 */
import { invalidatePlan } from '@/lib/usePlan';
import { inLiveMode, showPlanLimit } from '@/lib/planLimit';
import { limitFor, type Entitlements, type LimitKey } from '@/lib/plans';

/** Share of the storage room from which the heads-up shows. */
export const STORAGE_NEAR = 0.9;

type NudgeKey = Extract<LimitKey, 'client_events_month' | 'storage_mb'>;

/** The numbers when this admin's Free band is near the limit, else null. */
export function nearLimit(ent: Entitlements | null | undefined, key: LimitKey): { used: number; limit: number } | null {
  if (!ent?.isAdmin || ent.plan !== 'free') return null;
  const limit = limitFor(ent, key);
  if (limit === null || limit <= 0) return null;
  const used = ent.usage[key] ?? 0;
  if (key === 'client_events_month') return used >= limit ? { used, limit } : null;
  if (key === 'storage_mb') return used >= limit * STORAGE_NEAR && used < limit ? { used, limit } : null;
  return null;
}

const monthOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const seenKey = (bandId: string, key: LimitKey, now: Date) => `bw-plan-nudge:${bandId}:${key}:${monthOf(now)}`;

const seen = (k: string) => {
  try {
    return localStorage.getItem(k) === '1';
  } catch {
    return false;
  }
};
const remember = (k: string) => {
  try {
    localStorage.setItem(k, '1');
  } catch {
    /* storage blocked: it may show again, never more than once a session per action */
  }
};

/**
 * After an action that used part of a limit (a quote or contract reached the
 * client, a file was uploaded): fresh numbers, then the heads-up if near and
 * not shown yet this month. Quiet on any failure.
 */
export async function notePlanUse(bandId: string | null | undefined, key: NudgeKey, now = new Date()): Promise<void> {
  if (!bandId) return;
  try {
    const ent = await invalidatePlan(bandId);
    const near = nearLimit(ent, key);
    if (!near) return;
    const k = seenKey(bandId, key, now);
    // Over Stage it waits for the next time: not remembered as shown.
    if (seen(k) || inLiveMode()) return;
    remember(k);
    showPlanLimit({ key, bandId, used: near.used, limit: near.limit, near: true });
  } catch {
    /* nothing to say */
  }
}
