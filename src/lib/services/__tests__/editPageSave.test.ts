// Follow-up of 12-20 #118: the full Edit page wrote its whole lineup and every fee over what
// another admin had changed while it was open. Only what was changed on the page is saved.
import { describe, it, expect, beforeEach, vi } from 'vitest';

const db = vi.hoisted(() => ({
  rows: [] as { user_id: string; status: string; role?: string | null; fee?: number }[],
  failDelete: false,
  lineupRpc: [] as { user_id: string; fee: number; status: string; role: string | null }[][],
}));

vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: () => {
      let gone: string[] | null = null;
      const q: any = {
        select: () => q,
        delete: () => { gone = []; return q; },
        eq: () => q,
        in: (_c: string, ids: string[]) => { gone = ids; return q; },
        then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => {
          if (gone && db.failDelete) { db.failDelete = false; return Promise.resolve({ data: null, error: new Error('refused') }).then(ok, no); }
          if (gone) db.rows = db.rows.filter((r) => !gone!.includes(r.user_id));
          return Promise.resolve({ data: gone ? null : db.rows.map((r) => ({ ...r })), error: null }).then(ok, no);
        },
      };
      return q;
    },
    rpc: async (_n: string, args: any) => {
      db.lineupRpc.push(args.p_rows);
      for (const r of args.p_rows) {
        const at = db.rows.findIndex((x) => x.user_id === r.user_id);
        if (at < 0) db.rows.push(r); else db.rows[at] = { ...db.rows[at], fee: r.fee, role: r.role };
      }
      return { data: null, error: null };
    },
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) },
  },
}));

import { addedAgain, pageLineupSave, pageMoneyChange, queuedPageLineup } from '../editPageSave';

const ME = 'me';
const people = [{ id: ME, fee: '300', name: 'Sam', role: 'Vocals' }, { id: 'marta', fee: '250', name: 'Marta', role: 'Drums' }];
const opened = { fee: '1500', feeTbd: false, memberFees: { [ME]: '300', marta: '250' } };
const page = { opened, fee: 1500, feeTbd: false, members: people, title: 'Harbor Wedding', symbol: '$' };

describe('the fees of the Edit page', () => {
  it('left alone, none is written: a newer one stays', () => {
    expect(pageMoneyChange(page)).toBeNull();
    // No fee and 0 are the same.
    expect(pageMoneyChange({ ...page, opened: { ...opened, fee: undefined }, fee: 0 })).toBeNull();
  });

  it('changed, only those go, each over the one the page opened with', () => {
    const out = pageMoneyChange({ ...page, fee: 1600, members: [people[0], { ...people[1], fee: '280' }] })!;
    expect(out.fees).toEqual({ fee: 1600 });
    expect(out.save).toMatchObject({ expectedFee: 1500, members: [{ user_id: 'marta', expected: 250, fee: 280, name: 'Marta' }], title: 'Harbor Wedding', symbol: '$' });
  });

  it('a musician’s fee alone does not touch the gig’s', () => {
    const out = pageMoneyChange({ ...page, members: [people[0], { ...people[1], fee: '280' }] })!;
    expect(out.fees).toEqual({});
    expect(out.save).not.toHaveProperty('expectedFee');
  });

  it('who is added here goes with the total that counts them: another admin’s fee for them refuses it (E3)', () => {
    const joe = { id: 'joe', fee: '150', name: 'Joe' };
    const loadedIds = [ME, 'marta'];
    expect(pageMoneyChange({ ...page, loadedIds, fee: 1650, members: [...people, joe] })!.save.added).toEqual([{ user_id: 'joe', fee: 150 }]);
    // The gig's fee stays as it was, or is still to be agreed: nothing counts them.
    expect(pageMoneyChange({ ...page, loadedIds, members: [...people, joe] })).toBeNull();
    expect(pageMoneyChange({ ...page, loadedIds, fee: 0, feeTbd: true, members: [...people, joe] })!.save).not.toHaveProperty('added');
    // Added in a change that still waits: that one adds them.
    const again = [{ user_id: 'joe', expected: 100, fee: 150 }];
    expect(pageMoneyChange({ ...page, loadedIds, again, fee: 1650, members: [...people, joe] })!.save).not.toHaveProperty('added');
  });

  it('“Fee TBD” set and taken away', () => {
    expect(pageMoneyChange({ ...page, fee: 0, feeTbd: true, members: [] })!.fees).toEqual({ fee: 0, payment_status: 'tbd' });
    const set = pageMoneyChange({ ...page, opened: { fee: '0', feeTbd: true, memberFees: {} }, fee: 900, members: [] })!;
    expect(set.fees).toEqual({ fee: 900, payment_status: 'pending' });
    expect(set.save.expectedFee).toBe(0);
    // Still to be agreed: nothing changed.
    expect(pageMoneyChange({ ...page, opened: { fee: '0', feeTbd: true, memberFees: {} }, fee: 0, feeTbd: true, members: [] })).toBeNull();
  });

  it('who is new on the page has no fee to replace: it goes with the lineup', () => {
    expect(pageMoneyChange({ ...page, members: [...people, { id: 'leo', fee: '200' }] })).toBeNull();
    const again = addedAgain({ members: new Map([['leo', 150]]) }, [ME, 'marta'], [...people, { id: 'leo', fee: '200', name: 'Leo' }]);
    expect(again).toEqual([{ user_id: 'leo', expected: 150, fee: 200, name: 'Leo' }]);
    expect(pageMoneyChange({ ...page, again })!.save.members).toEqual(again);
  });
});

describe('the lineup of the Edit page', () => {
  beforeEach(() => {
    db.lineupRpc = [];
    db.failDelete = false;
    db.rows = [
      { user_id: ME, status: 'confirmed', role: 'Lead', fee: 300 },
      { user_id: 'marta', status: 'confirmed', role: 'Drums and vocals', fee: 320 },
    ];
  });
  const save = async (members: { id: string; fee?: string; role?: string }[], base: string[]) => {
    const s = pageLineupSave('e1', members, base, ME);
    await s.takeOut().catch(() => undefined);
    return s.write();
  };

  it('someone another admin added meanwhile stays, with their yes, and is not told they are off', async () => {
    db.rows.push({ user_id: 'leo', status: 'confirmed', role: 'Bass', fee: 200 });
    expect(await save(people, [ME, 'marta'])).toMatchObject({ added: [], removed: [], kept: ['leo'], gone: [], error: null });
    expect(db.rows.find((r) => r.user_id === 'leo')).toMatchObject({ status: 'confirmed', fee: 200 });
  });

  it('someone another admin took off meanwhile is not put back', async () => {
    expect(await save([...people, { id: 'leo', fee: '200' }], [ME, 'marta', 'leo'])).toMatchObject({ added: [], removed: [], kept: [], gone: ['leo'], error: null });
    expect(db.rows.map((r) => r.user_id)).toEqual([ME, 'marta']);
  });

  it('who stays keeps the answer, the role and the fee', async () => {
    await save(people, [ME, 'marta']);
    expect(db.lineupRpc.flat()).toEqual([]);
    expect(db.rows[1]).toEqual({ user_id: 'marta', status: 'confirmed', role: 'Drums and vocals', fee: 320 });
  });

  it('added and taken off on the page: saved and told', async () => {
    expect(await save([people[0], { id: 'leo', fee: '200', role: 'Bass' }], [ME, 'marta'])).toMatchObject({ added: ['leo'], removed: ['marta'], error: null });
    expect(db.lineupRpc).toEqual([[{ user_id: 'leo', fee: 200, role: 'Bass', status: 'pending' }]]);
  });

  it('not taken off before the update: taken off after it, told once', async () => {
    db.failDelete = true;
    expect(await save([people[0]], [ME, 'marta'])).toMatchObject({ added: [], removed: ['marta'], error: null });
    expect(db.rows.map((r) => r.user_id)).toEqual([ME]);
  });

  it('who had declined, and the admin who edits, are not told', async () => {
    db.rows[1].status = 'declined';
    // Named all the same for Try again, which never puts them back.
    expect(await save([], [ME, 'marta'])).toMatchObject({ removed: [], takenOff: [ME, 'marta'] });
    expect(db.rows).toEqual([]);
  });

  it('queued: the change from the opened lineup, nobody’s fee again, an emptied one too', () => {
    expect(queuedPageLineup(people, [ME, 'marta', 'leo'], { title: 'Harbor Wedding', symbol: '$', editorId: ME })).toEqual({
      lineup: [{ user_id: ME, role: 'Vocals', fee: 300, status: 'confirmed' }, { user_id: 'marta', role: 'Drums', fee: 250, status: 'pending' }],
      lineupBase: [ME, 'marta', 'leo'],
      lineupOnlyNew: true,
      lineupSheet: { title: 'Harbor Wedding', symbol: '$', names: [{ user_id: ME, name: 'Sam' }, { user_id: 'marta', name: 'Marta' }] },
    });
    expect(queuedPageLineup([], [ME], { title: '', symbol: '$' })).toMatchObject({ lineup: [], lineupBase: [ME] });
  });
});
