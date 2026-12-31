import { beforeEach, describe, expect, it, vi } from 'vitest';

// 349: the demo answers the band's one link as the server does (supabase/tests/band_link.pglite.mjs).
vi.mock('@/lib/supabase', async () => {
  const { createDemoClient } = await import('@/lib/demo/demoClient');
  return { supabase: createDemoClient() };
});

import { supabase } from '@/lib/supabase';
import { acceptInvitation, decideJoinRequest, previewInvitation } from '@/lib/services/invitations';
import { askByBandLink, bandLinkMessage, getBandLink, joinRequestPeople, lookBandLink, myJoinRequests, newBandLink, turnOffBandLink } from '@/lib/services/bandLink';
import { IDS } from '@/lib/demo/seed';

const db = supabase as any;
const rows = async (name: string): Promise<any[]> => (await db.from(name).select('*')).data;
const day = 86_400_000;

/** Somebody else's band, with its link. */
const otherBand = async (id: string, link: Record<string, unknown> = {}) => {
  await db.from('bands').insert({ id, name: 'Hudson Street Band', created_by: IDS.marta });
  await db.from('band_members').insert({ id: `m-${id}`, band_id: id, user_id: IDS.marta, role: 'admin', is_active: true });
  await db.from('band_invite_links').insert({
    id: `l-${id}`, band_id: id, token: `t-${id}`, created_by: IDS.marta, created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 30 * day).toISOString(), ended_at: null, ...link,
  });
  return `t-${id}`;
};

beforeEach(() => localStorage.setItem('bw-demo-session', '1'));

describe('demo: the band link, for its admins', () => {
  it('none, then one that stays the same until it is replaced or turned off', async () => {
    expect((await getBandLink(IDS.band))?.state).toBe('none');
    const first = await newBandLink(IDS.band);
    expect(first).toMatchObject({ state: 'on', madeBy: 'Leo M.' });
    expect((await newBandLink(IDS.band)).token).toBe(first.token);
    const second = await newBandLink(IDS.band, first.token);
    expect(second.token).not.toBe(first.token);
    expect(await lookBandLink(first.token!)).toMatchObject({ state: 'off' });
    expect((await turnOffBandLink(IDS.band)).state).toBe('off');
    expect(await lookBandLink(second.token!)).toMatchObject({ state: 'off', me: 'member' });
  });

  it('only for them', async () => {
    await otherBand('b-foreign');
    await expect(getBandLink('b-foreign')).rejects.toMatchObject({ code: 'not_band_admin' });
  });

  it('what is shared says what BandWith is, who lets them in and the link', () => {
    const text = bandLinkMessage('Velvet Static', 'abc', 'Leo');
    expect(text).toContain('Velvet Static');
    expect(text).toContain('Leo');
    expect(text).toContain('/join?band=abc');
    expect(text.split('\n').slice(0, 3).join('\n').length).toBeLessThan(260);
  });
});

describe('demo: whoever opens it', () => {
  it('sees the name and who invites; asks once; an admin lets them in as a member', async () => {
    const token = await otherBand('b-ask');
    expect(await lookBandLink(token)).toMatchObject({ state: 'on', bandName: 'Hudson Street Band', inviterName: 'Marta C.', me: null, bandId: null });
    const asked = await askByBandLink(token);
    expect(asked.status).toBe('pending');
    expect((await askByBandLink(token)).requestId).toBe(asked.requestId);
    expect(await lookBandLink(token)).toMatchObject({ me: 'pending', requestId: asked.requestId });
    expect(await myJoinRequests()).toMatchObject([{ id: asked.requestId, bandName: 'Hudson Street Band', byLink: true, status: 'pending' }]);
    const notes = (await rows('notifications')).filter((n) => n.data?.request_id === asked.requestId);
    expect(notes).toMatchObject([{ user_id: IDS.marta, data: { kind: 'join_request', by_link: true, instrument: 'Vocals' } }]);
  });

  it('off or expired: says so, and nobody asks with it', async () => {
    const off = await otherBand('b-off', { ended_at: new Date().toISOString() });
    expect(await lookBandLink(off)).toMatchObject({ state: 'off', bandName: '', inviterName: null, bandLogoUrl: null });
    await expect(askByBandLink(off)).rejects.toMatchObject({ code: 'invite_not_found' });
    const old = await otherBand('b-old', { expires_at: new Date(Date.now() - day).toISOString() });
    expect(await lookBandLink(old)).toMatchObject({ state: 'expired' });
    await expect(askByBandLink(old)).rejects.toMatchObject({ code: 'invite_expired' });
  });

  it('is not an invitation: the invitations’ own functions know no such thing, and nothing is asked', async () => {
    const token = await otherBand('b-before');
    expect(await lookBandLink('nothing')).toBeNull();
    await expect(previewInvitation(token)).rejects.toMatchObject({ code: 'invite_not_found' });
    await expect(acceptInvitation({ token })).rejects.toMatchObject({ code: 'invite_not_found' });
    expect(await lookBandLink(token)).toMatchObject({ me: null });
  });
});

describe('demo: the admin who answers', () => {
  const ask = async (id: string, user: string) => {
    const link = await newBandLink(IDS.band);
    const l = (await rows('band_invite_links')).find((r) => r.token === link.token);
    await db.from('profiles').insert({ id: user, email: `${user}@example.com`, full_name: 'Nina Park', instrument: 'Violin' });
    await db.from('band_join_requests').insert({
      id, link_id: l.id, band_id: IDS.band, user_id: user, accepted_email: `${user}@example.com`, status: 'pending',
      created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 30 * day).toISOString(),
    });
  };

  it('sees who, and lets them in as a member even with the link off', async () => {
    await ask('r-1', 'u-nina');
    await turnOffBandLink(IDS.band);
    expect((await joinRequestPeople(['r-1'])).get('r-1')).toEqual({ name: 'Nina Park', instrument: 'Violin', byLink: true, wasHere: null, closed: false });
    expect(await decideJoinRequest('r-1', true)).toBe('approved');
    expect((await rows('band_members')).find((m) => m.user_id === 'u-nina')).toMatchObject({ role: 'member', is_active: true });
    // The second admin's tap reads the first one's answer.
    expect(await decideJoinRequest('r-1', false)).toBe('approved');
  });

  it('is told when they were in the band before', async () => {
    await ask('r-2', 'u-back');
    await db.from('band_members').insert({ id: 'm-back', band_id: IDS.band, user_id: 'u-back', role: 'admin', is_active: false });
    expect((await joinRequestPeople(['r-2'])).get('r-2')?.wasHere).toBe('left');
    await decideJoinRequest('r-2', true);
    expect((await rows('band_members')).find((m) => m.user_id === 'u-back')).toMatchObject({ role: 'member', is_active: true });
  });
});

describe('demo: a link full for today', () => {
  it('lets no more ask, tells its admins so, and a new one starts again', async () => {
    const first = await newBandLink(IDS.band);
    const link = (await rows('band_invite_links')).find((l) => l.token === first.token);
    for (let i = 0; i < 20; i++) {
      await db.from('band_join_requests').insert({ id: `full-${i}`, link_id: link.id, band_id: IDS.band, user_id: `u-${i}`, status: 'declined', created_at: new Date().toISOString() });
    }
    expect((await getBandLink(IDS.band))?.full).toBe(true);
    expect((await newBandLink(IDS.band, first.token)).full).toBe(false);
  });
});
