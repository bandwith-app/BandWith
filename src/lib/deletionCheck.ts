import type { Entitlements } from '@/lib/plans';
import type { HandOverCandidate } from '@/lib/services/handOver';
import { handOverCandidates } from '@/lib/services/handOver';

/**
 * What deleting the account does to the person's bands, shown BEFORE the
 * delete dialog asks for DELETE (UX audit 12-15, E-2).
 *
 * - blockers: bands where the person is the only active admin and others stay
 *   (the server refuses them: bw_account_deletion_blockers, 045). Each one is
 *   handed over first (E-1, 254).
 * - alone: bands where nobody else is active; they go with the account.
 * - paid: bands the person pays Pro for. The server cancels a web (Paddle)
 *   subscription; App Store and Google Play subscriptions are the person's to
 *   cancel in the store (delete-account/index.ts), or they keep renewing. The
 *   band goes back to Free either way.
 */
export interface DeletionBandMember {
  user_id: string;
  role: string;
  is_active?: boolean | null;
}
export interface DeletionBand<M extends DeletionBandMember = DeletionBandMember> {
  id: string;
  name: string;
  members: M[];
}
export interface DeletionCheck {
  blockers: { id: string; name: string; candidates: HandOverCandidate[] }[];
  alone: { id: string; name: string }[];
  paid: { id: string; name: string; source: 'apple' | 'google' | 'paddle' }[];
  /** A band's plan did not load (offline): the dialog says the store line in general. */
  planUnknown: boolean;
}

export function deletionBands<M extends DeletionBandMember>(
  bands: DeletionBand<M>[],
  me: string,
  nameOf: (m: M) => string,
): Pick<DeletionCheck, 'blockers' | 'alone'> {
  const blockers: DeletionCheck['blockers'] = [];
  const alone: DeletionCheck['alone'] = [];
  for (const b of bands) {
    const active = b.members.filter((m) => m.is_active !== false);
    const mine = active.find((m) => m.user_id === me);
    if (!mine) continue;
    const others = active.filter((m) => m.user_id !== me);
    if (others.length === 0) {
      alone.push({ id: b.id, name: b.name });
    } else if (mine.role === 'admin' && !others.some((m) => m.role === 'admin')) {
      blockers.push({ id: b.id, name: b.name, candidates: handOverCandidates(b.members, me, nameOf) });
    }
  }
  return { blockers, alone };
}

export async function deletionCheck<M extends DeletionBandMember>(
  bands: DeletionBand<M>[],
  me: string,
  nameOf: (m: M) => string,
  planOf: (bandId: string) => Promise<Entitlements | null>,
): Promise<DeletionCheck> {
  const { blockers, alone } = deletionBands(bands, me, nameOf);
  let planUnknown = false;
  const plans = await Promise.all(bands.map((b) => planOf(b.id).then(
    (ent) => { if (!ent) planUnknown = true; return ent; },
    () => { planUnknown = true; return null; },
  )));
  const paid: DeletionCheck['paid'] = [];
  bands.forEach((b, i) => {
    const ent = plans[i];
    if (!ent?.isPayer) return;
    if (ent.source === 'apple' || ent.source === 'google' || ent.source === 'paddle') paid.push({ id: b.id, name: b.name, source: ent.source });
  });
  return { blockers, alone, paid, planUnknown };
}
