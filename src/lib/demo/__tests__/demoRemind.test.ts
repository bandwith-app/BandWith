import { beforeEach, describe, expect, it } from 'vitest';
import { createDemoClient } from '../demoClient';

/** 350 in the demo, with the database's rules (supabase/tests/answers_reminded_and_kept.pglite.mjs). */
describe('demo: remind, and what each one said about a possible date', () => {
  let c: any;
  let jazz: string;
  const names = (rows: any[]) => rows.map((r) => r.name).sort();
  const lineup = async () => {
    const rows = (await c.from('event_members').select('user_id, status').eq('event_id', jazz)).data as any[];
    const people = (await c.from('profiles').select('id, full_name')).data as any[];
    return Object.fromEntries(rows.map((r) => [people.find((p) => p.id === r.user_id).full_name, r.status]));
  };
  beforeEach(async () => {
    localStorage.clear();
    c = createDemoClient();
    jazz = (await c.from('events').select('id').eq('title', 'Jazz Club Night').single()).data.id;
  });

  it('a possible gig: who said nothing about the date, once a day', async () => {
    const waiting = (await c.rpc('bw_lineup_waiting', { p_kind: 'event', p_id: jazz })).data as any[];
    expect(names(waiting)).not.toContain('Marta C.');
    expect(waiting.every((w) => w.reminded_at === null)).toBe(true);
    const sent = (await c.rpc('bw_remind_unanswered', { p_kind: 'event', p_id: jazz })).data;
    expect(sent).toEqual({ sent: waiting.map((w) => w.user_id), waiting: [] });
    expect((await c.rpc('bw_remind_unanswered', { p_kind: 'event', p_id: jazz })).data).toEqual({ sent: [], waiting: sent.sent });
  });

  it('confirmed: who said "I can\'t" is out, who said "I\'m free" is still to confirm and says so; Undo asks again', async () => {
    const before = await lineup();
    const no = Object.keys(before).find((n) => n.startsWith('Lena'))!;
    const yes = Object.keys(before).find((n) => n.startsWith('Marta'))!;
    await c.from('event_members').update({ status: 'pending' }).eq('event_id', jazz);
    await c.from('events').update({ status: 'confirmed' }).eq('id', jazz);
    expect((await lineup())[no]).toBe('declined');
    expect((await lineup())[yes]).toBe('pending');
    const waiting = (await c.rpc('bw_lineup_waiting', { p_kind: 'event', p_id: jazz })).data as any[];
    expect(waiting.find((w) => w.name === yes)?.said_free).toBe(true);
    await c.from('events').update({ status: 'tentative' }).eq('id', jazz);
    expect((await lineup())[no]).toBe('pending');
  });
});
