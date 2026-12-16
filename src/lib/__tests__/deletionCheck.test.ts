import { describe, expect, it } from 'vitest';
import { deletionBands, deletionCheck } from '@/lib/deletionCheck';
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
    const r = await deletionCheck(bands, ME, nameOf, async (id) => (ents[id] as Entitlements) ?? null);
    expect(r.paid).toEqual([
      { id: 'b1', name: 'Velvet Static', source: 'apple' },
      { id: 'b4', name: 'Jersey Shore Six', source: 'paddle' },
    ]);
  });

  it('a plan that does not load hides nothing else', async () => {
    const r = await deletionCheck(bands, ME, nameOf, async () => { throw new Error('offline'); });
    expect(r.paid).toEqual([]);
    expect(r.planUnknown).toBe(true);
    expect(r.blockers).toHaveLength(1);
  });
});
