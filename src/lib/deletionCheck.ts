import type { MySubscription } from '@/lib/mySubscriptions';
import { isPaidSource, type Entitlements, type PaidSource } from '@/lib/plans';
import type { HandOverCandidate } from '@/lib/services/handOver';
import { handOverCandidates } from '@/lib/services/handOver';
import { formatList, t } from '@/lib/i18n';

/**
 * What deleting the account does to the person's bands, shown BEFORE the
 * delete dialog asks for DELETE (UX audit 12-15, E-2).
 *
 * - blockers: bands where the person is the only active admin and others stay
 *   (the server refuses them: bw_account_deletion_blockers, 045). Each one is
 *   handed over first (E-1, 254).
 * - alone: bands where nobody else is active; they go with the account.
 * - paid: what the person pays, admin or not, a band they left included (347). The server cancels a web (Paddle)
 *   subscription; App Store and Google Play subscriptions are the person's to
 *   cancel in the store (delete-account/index.ts), or they keep renewing. The
 *   band goes back to Free, unless another admin pays for it.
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
  /** `then`: the band doesn't go to Free with it: another admin pays ("stays"), or has the plan in use now and it ends ("other"). */
  paid: { id: string; name: string; plan: 'pro' | 'bandleader'; source: PaidSource; then?: 'stays' | 'other' }[];
  /** What the person pays is not known (offline, or the server doesn't say): the dialog says the store line in general. */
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
  subscriptionsOf: () => Promise<MySubscription[] | null>,
): Promise<DeletionCheck> {
  const { blockers, alone } = deletionBands(bands, me, nameOf);
  const mine = await subscriptionsOf().catch(() => null);
  if (mine) {
    // Canceled already: it ends by itself. A refused card or a pause can still be charged.
    const paid = mine
      .filter((s) => s.state !== 'cancelled')
      .map((s) => ({ id: s.bands[0]?.id ?? '', name: formatList(s.bands.map((b) => b.name)), plan: s.plan, source: s.source, ...(s.otherPays || s.otherWaits ? { then: 'stays' as const } : !s.holds ? { then: 'other' as const } : {}) }));
    return { blockers, alone, paid, planUnknown: false };
  }
  // A server from before 347: band by band.
  let planUnknown = false;
  const plans = await Promise.all(bands.map((b) => planOf(b.id).then(
    (ent) => { if (!ent) planUnknown = true; return ent; },
    () => { planUnknown = true; return null; },
  )));
  const paid: DeletionCheck['paid'] = [];
  bands.forEach((b, i) => {
    const ent = plans[i];
    if (!ent?.isPayer) return;
    if (isPaidSource(ent.source)) paid.push({ id: b.id, name: b.name, plan: ent.plan === 'bandleader' ? 'bandleader' : 'pro', source: ent.source });
    else if (!ent.source) planUnknown = true; // They pay, and only admins are told where.
  });
  return { blockers, alone, paid, planUnknown };
}

/** What becomes of the band: nothing is said while another admin's plan is in use and ending. */
const after = (p: DeletionCheck['paid'][number]): string | null =>
  p.then === 'stays' ? t('{band} stays on its plan: another admin pays for it.', { band: p.name }) : p.then ? null : t('{band} goes back to Free.', { band: p.name });

/** What happens to one paid plan when the account goes. An iPhone or iPad app names no other platform's store (App Review 2.3.10). */
export function deletionPaidLine(p: DeletionCheck['paid'][number], ios: boolean): string {
  if (p.plan === 'bandleader') {
    if (p.source === 'paddle') return t('Your Bandleader plan is canceled with your account. The bands it covers go back to Free.');
    if (p.source === 'apple') return t('You pay for Bandleader through the App Store. Cancel it there first, or it keeps renewing. The bands it covers go back to Free.');
    return ios
      ? t('You pay for Bandleader through another app store. Cancel it there first, or it keeps renewing. The bands it covers go back to Free.')
      : t('You pay for Bandleader through the store on your phone or tablet. Cancel it there first, or it keeps renewing. The bands it covers go back to Free.');
  }
  const pays =
    p.source === 'paddle'
      ? t('Your Pro plan for {band} is canceled with your account.', { band: p.name })
      : p.source === 'apple'
        ? t('You pay for Pro on {band} through the App Store. Cancel it there first, or it keeps renewing.', { band: p.name })
        : ios
          ? t('You pay for Pro on {band} through another app store. Cancel it there first, or it keeps renewing.', { band: p.name })
          : t('You pay for Pro on {band} through Google Play. Cancel it there first, or it keeps renewing.', { band: p.name });
  return [pays, after(p)].filter(Boolean).join(' ');
}
