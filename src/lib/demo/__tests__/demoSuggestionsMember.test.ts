/** Dec 25: as a member the demo shows neither the admins' "Lyrics correction" notice nor other people's suggestions, like the database (108). */
import { describe, expect, it, beforeEach } from 'vitest';
import { createDemoClient } from '../demoClient';
import { DEMO_USER } from '../seed';

describe('demo: song suggestions as a member', () => {
  let c: any;
  const notices = async () => (await c.from('notifications').select('*').eq('type', 'song_suggestion')).data.length;
  const waiting = async () => (await c.from('song_suggestions').select('id').eq('status', 'pending')).data.length;
  beforeEach(() => {
    localStorage.clear();
    c = createDemoClient();
  });

  it('the admin has them to review; a member has neither the notice nor the rows', async () => {
    expect(await notices()).toBeGreaterThan(0);
    expect(await waiting()).toBeGreaterThan(0);
    const me = (await c.from('band_members').select('*').eq('user_id', DEMO_USER.id)).data;
    for (const m of me) await c.from('band_members').update({ role: 'member' }).eq('id', m.id);
    expect(await notices()).toBe(0);
    expect(await waiting()).toBe(0);
  });
});
