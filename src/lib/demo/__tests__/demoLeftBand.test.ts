import { describe, it, expect, beforeEach } from 'vitest';
import { createDemoClient } from '../demoClient';

// Second walk H3: after leaving, no notice of that band still asks (353's demo twin).
beforeEach(() => localStorage.clear());

describe('demo: leaving a band closes every question it had asked you', () => {
  it('the poll and the possible date too', async () => {
    const client = createDemoClient() as any;
    const { data: me } = await client.auth.getUser();
    const uid = me?.user?.id ?? (await client.auth.signInWithPassword({ email: 'demo@example.com', password: 'demo' })).data.user.id;
    const { data: row } = await client.from('band_members').select('id, band_id').eq('user_id', uid).limit(1).single();
    await client.from('band_members').delete().eq('id', row.id);
    const { data: notices } = await client.from('notifications').select('type, data, read').eq('user_id', uid);
    const open = notices.filter((n: any) => ['date_hold', 'event_invite', 'rehearsal_poll'].includes(n.type) && !n.data?.band_left);
    expect(open).toEqual([]);
    expect(notices.some((n: any) => n.type === 'rehearsal_poll')).toBe(true);
  });
});
