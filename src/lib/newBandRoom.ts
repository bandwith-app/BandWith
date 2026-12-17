/**
 * Before the New band form opens (UX audit 12-15 E-9): does the account already run as many Free
 * bands as the plan allows? The server decides at insert (161 bw_plan_guard_new_band); this only
 * spares a whole form before its refusal. Anything unknown opens the form: the server still checks.
 */
import { fetchBandPlan } from '@/lib/usePlan';
import { limitFor, plansEnforced, type Entitlements } from '@/lib/plans';
import type { PlanLimitHit } from '@/lib/planLimit';

type BandRole = { id: string; user_role?: string | null };

export async function freeBandLimitHit(
  bands: readonly BandRole[],
  fetchPlan: (bandId: string) => Promise<Entitlements | null> = fetchBandPlan,
): Promise<PlanLimitHit | null> {
  const admin = bands.filter((b) => b.user_role === 'admin');
  if (!admin.length) return null;
  let plans: Array<Entitlements | null>;
  try {
    plans = await Promise.all(admin.map((b) => fetchPlan(b.id)));
  } catch {
    return null;
  }
  if (plans.some((p) => !p)) return null;
  // Same count as the server: bands on Free (a trial or a grant is not Free).
  const free = (plans as Entitlements[]).filter((p) => p.plan === 'free');
  const ref = free[0];
  if (!ref || !plansEnforced(ref)) return null;
  const limit = limitFor(ref, 'bands_as_admin');
  if (limit === null || free.length + 1 <= limit) return null;
  return { key: 'bands_as_admin', used: free.length, limit };
}
