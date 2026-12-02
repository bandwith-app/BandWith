/**
 * Plan F7: the demo client answers bw_set_w9_on_file (213) like the
 * database: admins only, a musician or a deputy of the band.
 */
import { describe, expect, it, beforeEach } from 'vitest';
import { createDemoClient } from '../demoClient';
import { DEMO_USER } from '../seed';

describe('demo client: W-9 on file (213)', () => {
  let c: any;
  let band: string;
  let marta: string;
  beforeEach(async () => {
    localStorage.clear();
    c = createDemoClient();
    band = (await c.from('bands').select('id').limit(1)).data[0].id;
    marta = (await c.from('profiles').select('id').eq('full_name', 'Marta C.').single()).data.id;
  });
  const set = (kind: string, payee: string, on: boolean) => c.rpc('bw_set_w9_on_file', { p_band_id: band, p_kind: kind, p_payee_id: payee, p_on: on });
  const flags = async () => (await c.from('band_payee_tax').select('payee_kind, payee_id, w9_on_file').eq('band_id', band)).data as any[];

  it('an admin ticks and unticks the flag of a musician', async () => {
    expect((await set('member', marta, true)).data).toBe(true);
    expect((await flags()).find((r) => r.payee_id === marta)).toMatchObject({ payee_kind: 'member', w9_on_file: true });
    expect((await set('member', marta, false)).data).toBe(false);
    expect((await flags()).find((r) => r.payee_id === marta)).toMatchObject({ w9_on_file: false });
  });

  it('someone who is not in the band cannot be flagged', async () => {
    const res = await set('member', '00000000-0000-0000-0000-00000000dead', true);
    expect(res.data).toBeNull();
    expect(res.error?.code).toBe('P0002');
    expect((await set('client', marta, true)).error?.code).toBe('22023');
  });

  it('privacy: a member of the band is refused', async () => {
    const me = (await c.from('band_members').select('id').eq('user_id', DEMO_USER.id).limit(1)).data[0];
    await c.from('band_members').update({ role: 'member' }).eq('id', me.id);
    const res = await set('member', marta, true);
    // The demo keeps its data in memory across tests: give the role back.
    await c.from('band_members').update({ role: 'admin' }).eq('id', me.id);
    expect(res.data).toBeNull();
    expect(res.error?.code).toBe('42501');
  });
});
