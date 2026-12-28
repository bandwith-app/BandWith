import { describe, expect, it } from 'vitest';
import { deletionBands, deletionCheck, deletionPaidLine } from '@/lib/deletionCheck';
import type { MySubscription } from '@/lib/mySubscriptions';
import type { Entitlements } from '@/lib/plans';

const ME = 'me';
const m = (user_id: string, role: 'admin' | 'member', is_active = true) => ({ user_id, role, is_active, name: user_id.toUpperCase() });
const nameOf = (x: { name: string }) => x.name;

const bands = [
  // Only admin, others stay: refused by the server (045) → hand over first.
  { id: 'b1', name: 'Velvet Static', members: [m(ME, 'admin'), m('alex', 'member'), m('jo', 'member'), m('gone', 'member', false)] },
  // Another admin stays: fine.
  { id: 'b2', name: 'Hudson Horns', members: [m(ME, 'admin'), m('sam', 'admin'), m('kai', 'member')] },
  // Nobody else active: deleted with the account.
  { id: 'b3', name: 'Solo Project', members: [m(ME, 'admin'), m('old', 'member', false)] },
  // A member: never blocks.
  { id: 'b4', name: 'Jersey Shore Six', members: [m(ME, 'member'), m('lee', 'admin')] },
];

describe('deletion check before the dialog (E-2)', () => {
  it('lists the bands to hand over (with who can take them) and the bands deleted with the account', () => {
    const r = deletionBands(bands, ME, nameOf);
    expect(r.blockers).toEqual([{ id: 'b1', name: 'Velvet Static', candidates: [{ userId: 'alex', name: 'ALEX' }, { userId: 'jo', name: 'JO' }] }]);
    expect(r.alone).toEqual([{ id: 'b3', name: 'Solo Project' }]);
  });

  it('names the bands the person pays for, with the store that bills them', async () => {
    const ents: Record<string, Partial<Entitlements>> = {
      b1: { isPayer: true, source: 'apple' },
      b2: { isPayer: false, source: 'google' },
      b3: { isPayer: true, source: 'grant' as Entitlements['source'] },
      b4: { isPayer: true, source: 'paddle' },
    };
    const r = await deletionCheck(bands, ME, nameOf, async (id) => (ents[id] as Entitlements) ?? null, async () => null);
    expect(r.paid).toEqual([
      { id: 'b1', name: 'Velvet Static', plan: 'pro', source: 'apple' },
      { id: 'b4', name: 'Jersey Shore Six', plan: 'pro', source: 'paddle' },
    ]);
  });

  it('a plan that does not load hides nothing else', async () => {
    const r = await deletionCheck(bands, ME, nameOf, async () => { throw new Error('offline'); }, async () => null);
    expect(r.paid).toEqual([]);
    expect(r.planUnknown).toBe(true);
    expect(r.blockers).toHaveLength(1);
  });

  // Walk 12-28, G1: whoever hands the band over to delete the account is a member by then: no store was named.
  it('what the person pays comes from the server’s own list, a band they left included', async () => {
    const sub = (over: Partial<MySubscription>): MySubscription => ({ plan: 'pro', source: 'apple', state: 'active', until: null, renewsAt: null, holds: true, bands: [], ...over });
    const r = await deletionCheck(bands, ME, nameOf, async () => ({ isPayer: true, source: null }) as unknown as Entitlements, async () => [
      sub({ bands: [{ id: 'b4', name: 'Jersey Shore Six', member: true }] }),
      sub({ source: 'google', state: 'card_refused', bands: [{ id: 'b9', name: 'The Old Band', member: false }] }),
      sub({ source: 'paddle', plan: 'bandleader', bands: [{ id: 'b1', name: 'Velvet Static', member: true }, { id: 'b2', name: 'Hudson Horns', member: true }] }),
      // Canceled already: it ends by itself, nothing to do first.
      sub({ source: 'google', state: 'cancelled', until: '2027-01-20T00:00:00Z', bands: [{ id: 'b2', name: 'Hudson Horns', member: true }] }),
    ]);
    expect(r.planUnknown).toBe(false);
    expect(r.paid).toEqual([
      { id: 'b4', name: 'Jersey Shore Six', plan: 'pro', source: 'apple' },
      { id: 'b9', name: 'The Old Band', plan: 'pro', source: 'google' },
      { id: 'b1', name: 'Velvet Static and Hudson Horns', plan: 'bandleader', source: 'paddle' },
    ]);
  });

  // Second walk 12-28, G1: "goes back to Free" while another admin pays for the band.
  it('says what really happens to the band: another admin pays it, or nobody', async () => {
    const line = async (over: Partial<MySubscription>, ios = false) => {
      const r = await deletionCheck(bands, ME, nameOf, async () => null, async () => [{ plan: 'pro', source: 'paddle', state: 'active', until: null, renewsAt: null, holds: true, bands: [{ id: 'b2', name: 'Hudson Horns', member: true }], ...over }]);
      return deletionPaidLine(r.paid[0], ios);
    };
    expect(await line({})).toBe('Your Pro plan for Hudson Horns is canceled with your account. Hudson Horns goes back to Free.');
    expect(await line({ holds: false, otherPays: true })).toBe('Your Pro plan for Hudson Horns is canceled with your account. Hudson Horns stays on its plan: another admin pays for it.');
    expect(await line({ otherWaits: true })).toBe('Your Pro plan for Hudson Horns is canceled with your account. Hudson Horns stays on its plan: another admin pays for it.');
    expect(await line({ source: 'apple', holds: false, otherPays: true }, true)).toBe('You pay for Pro on Hudson Horns through the App Store. Cancel it there first, or it keeps renewing. Hudson Horns stays on its plan: another admin pays for it.');
    // Another admin's is in use and ending: nothing is promised.
    expect(await line({ source: 'google', holds: false })).toBe('You pay for Pro on Hudson Horns through Google Play. Cancel it there first, or it keeps renewing.');
    expect(await line({ source: 'google' }, true)).toBe('You pay for Pro on Hudson Horns through another app store. Cancel it there first, or it keeps renewing. Hudson Horns goes back to Free.');
  });

  it('a payer whose store the server doesn’t say (before 347): the general line, never silence', async () => {
    const r = await deletionCheck(bands, ME, nameOf, async (id) => ({ isPayer: id === 'b4', source: null }) as unknown as Entitlements, async () => null);
    expect(r.paid).toEqual([]);
    expect(r.planUnknown).toBe(true);
  });
});
