import { afterEach, describe, expect, it } from 'vitest';
import { createDemoClient } from '@/lib/demo/demoClient';

// Run 7 (Dec 26): in the demo a member who opened Live after the leader never heard the leader was there
// ("Waiting for the leader") until the leader did something. The real channel tells who joins who is already there.
interface Heard {
  what: 'join' | 'leave';
  key?: string;
  lead?: unknown;
}
const clients: { removeChannel: (c: unknown) => Promise<unknown> }[] = [];
const open: { client: (typeof clients)[number]; channel: unknown }[] = [];
const phone = (key: string, lead: boolean) => {
  const client = createDemoClient() as unknown as (typeof clients)[number] & { channel: (n: string, o: unknown) => any };
  const heard: Heard[] = [];
  const channel = client.channel('stage:1', { config: { presence: { key } } });
  channel
    .on('presence', { event: 'join' }, (m: any) => heard.push({ what: 'join', key: m.key, lead: m.newPresences[0]?.lead }))
    .on('presence', { event: 'leave' }, (m: any) => heard.push({ what: 'leave', key: m.key }))
    .subscribe();
  open.push({ client, channel });
  return { heard, track: () => channel.track({ lead }), leave: () => client.removeChannel(channel) };
};
const soon = () => new Promise((r) => setTimeout(r, 30));
afterEach(async () => {
  await Promise.all(open.splice(0).map((o) => o.client.removeChannel(o.channel)));
});

describe('the demo: who is on a channel', () => {
  it('whoever joins later hears who is already there, once, by the key they gave', async () => {
    const leader = phone('leader', true);
    await leader.track();
    await soon();
    const member = phone('member', false);
    await member.track();
    await soon();
    expect(member.heard).toEqual([{ what: 'join', key: 'leader', lead: true }]);
    expect(leader.heard).toEqual([{ what: 'join', key: 'member', lead: false }]);
  });

  it('whoever closes is said to have left', async () => {
    const leader = phone('leader', true);
    const member = phone('member', false);
    await leader.track();
    await member.track();
    await soon();
    await leader.leave();
    await soon();
    expect(member.heard[member.heard.length - 1]).toEqual({ what: 'leave', key: 'leader' });
  });

  // R1 (Dec 28): the gig page says who leads without being seen in Live itself.
  it('whoever only listens hears it too, and nobody hears them', async () => {
    const leader = phone('leader', true);
    await leader.track();
    await soon();
    const page = phone('page', false);
    await soon();
    expect(page.heard).toEqual([{ what: 'join', key: 'leader', lead: true }]);
    expect(leader.heard).toEqual([]);
  });
});
