/**
 * The answer after a Save ("Update the band too?") with no signal: kept on the device and carried out once when
 * it is back, compared again first. A bandmate's later change is never written over: it is asked again.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const srv = vi.hoisted(() => ({
  songs: new Map<string, Record<string, unknown>>(),
  link: null as Record<string, unknown> | null,
  lost: false,
  editDown: false,
  propose: vi.fn(),
  order: [] as string[],
}));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  getSafeUser: async () => ({ data: { user: { id: 'u-1' } } }),
  supabase: { auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getSession: async () => ({ data: { session: { user: { id: 'u-1' } } } }) } },
}));
vi.mock('@/lib/services/songs', async (o) => ({
  ...(await o<object>()),
  getSong: async (id: string) => (srv.songs.has(id) ? { data: structuredClone(srv.songs.get(id)), error: null } : { data: null, error: { code: 'PGRST116', message: 'no rows' } }),
}));
vi.mock('@/lib/services/mySongs', async (o) => ({
  ...(await o<object>()),
  getSongLinks: async () => (srv.lost ? { data: null, error: { message: 'TypeError: Failed to fetch' } } : { data: srv.link ? [structuredClone(srv.link)] : [], error: null }),
  proposeSong: async (...a: unknown[]) => { srv.order.push('version'); return srv.propose(...a); },
}));
vi.mock('@/lib/offline/songEditReplay', async (o) => ({
  ...(await o<object>()),
  replaySongEdit: async (p: { songId: string }) => {
    if (srv.editDown) return { ok: false, error: { code: '40001', message: 'deadlock' } };
    srv.order.push('edit');
    srv.songs.set(p.songId, { ...srv.songs.get(p.songId), bpm: 104 });
    return { ok: true };
  },
}));

import { dropSharing, sendOrKeep } from '@/lib/offline/keptActions';
import { enqueueMutation, getPendingMutations, processSyncQueue, setOfflineQueueUser } from '@/lib/offline/syncQueue';
import { reportNetworkStatus } from '@/lib/offline/networkState';
import { readRefusedLiveOps } from '@/lib/liveOutbox';
import { shareVersion, type KeptVersion } from '../shareVersion';

const base = { title: 'Porch Song', artist: 'Theo Castellan', key: 'G', bpm: 96, time_signature: null, duration_seconds: null, lyrics: '[G]One', notes: null, chord_chart: null };
const mine = { ...base, bpm: 104 };
const yes: KeptVersion = { songId: 'm', theirId: 'v', bandId: 'vs', band: 'Velvet Static', title: 'Porch Song', admin: true, seen: base, mine };
const answer = (p = yes) => sendOrKeep('share_version', p, () => shareVersion(p), 'u-1', { landed: (x) => x === 'sent' });
const offlineYes = async (p = yes) => {
  reportNetworkStatus(false);
  expect(await answer(p)).toEqual({ kept: true });
  expect(srv.propose).not.toHaveBeenCalled();
  reportNetworkStatus(true);
};

beforeEach(async () => {
  localStorage.clear();
  setOfflineQueueUser('u-1');
  reportNetworkStatus(true);
  for (const m of await getPendingMutations()) await dropSharing(m.payload?.songId);
  srv.songs = new Map([['m', { id: 'm', ...mine }], ['v', { id: 'v', ...base }]]);
  srv.link = { id: 'l', song_id: 'm', band_id: 'vs', member: true, base, song: base, proposal: null };
  srv.lost = srv.editDown = false;
  srv.order = [];
  srv.propose.mockReset().mockResolvedValue({ data: { status: 'added' }, error: null });
});

describe('answered with no signal', () => {
  it('kept, and carried out once when the signal is back, against the band’s song as it is', async () => {
    await offlineYes();
    // Said in the words of the bar ("Back online · up to date"), once.
    const said = vi.fn();
    await processSyncQueue(said);
    await processSyncQueue(said);
    expect(said.mock.calls).toEqual([['Back online · 1 change sent']]);
    expect(srv.propose.mock.calls).toEqual([['m', 'vs', '', base]]);
    expect(await getPendingMutations()).toEqual([]);
  });

  it('a bandmate changed the band’s song meanwhile: nothing is written, it is asked again with why', async () => {
    await offlineYes();
    srv.link = { ...srv.link, song: { ...base, key: 'A' } };
    const out = await processSyncQueue();
    expect(srv.propose).not.toHaveBeenCalled();
    expect(out.droppedMutations[0]).toMatchObject({ changed: 'since', kept: true });
    expect(readRefusedLiveOps('u-1')[0]).toMatchObject({ kind: 'action', what: 'version', title: 'Porch Song', words: 'Velvet Static', reason: 'changed' });
  });

  it('changed between the check and the write: the server refuses it, the same words', async () => {
    await offlineYes();
    srv.propose.mockResolvedValue({ data: { status: 'conflict' }, error: null });
    expect((await processSyncQueue()).droppedMutations[0]).toMatchObject({ changed: 'since' });
  });

  it('the band took the song off its repertoire: it isn’t put back', async () => {
    await offlineYes();
    srv.link = { ...srv.link, song: null };
    await processSyncQueue();
    // Never tied to one of mine: the band's own row says it.
    srv.link = null;
    srv.songs.delete('v');
    await offlineYes({ ...yes, bandId: 'no' });
    await processSyncQueue();
    expect(srv.propose).not.toHaveBeenCalled();
  });

  it('mine was changed again on another device: that isn’t what I said yes for', async () => {
    await offlineYes();
    srv.songs.set('m', { id: 'm', ...mine, key: 'D' });
    await processSyncQueue();
    expect(srv.propose).not.toHaveBeenCalled();
    expect(readRefusedLiveOps('u-1')).toHaveLength(1);
  });

  it('after the change it is made of, never before; while that one waits, so does this', async () => {
    srv.songs.set('m', { id: 'm', ...base });
    reportNetworkStatus(false);
    await enqueueMutation('edit_song', { songId: 'm', bandId: 'me', title: 'Porch Song', base: {}, draft: {} }, undefined, { owner: 'u-1' });
    expect(await answer()).toEqual({ kept: true });
    reportNetworkStatus(true);
    srv.editDown = true;
    await processSyncQueue();
    expect(srv.order).toEqual([]);
    expect(await getPendingMutations()).toHaveLength(2);
    srv.editDown = false;
    await processSyncQueue(undefined, { force: true });
    expect(srv.order).toEqual(['edit', 'version']);
  });

  it('online, with the change still here: it waits behind it too', async () => {
    await enqueueMutation('edit_song', { songId: 'm', bandId: 'me', title: 'Porch Song', base: {}, draft: {} }, undefined, { owner: 'u-1' });
    expect(await answer()).toEqual({ kept: true });
    expect(srv.propose).not.toHaveBeenCalled();
  });

  it('sent, its answer lost: not sent twice', async () => {
    // Suggested: they have it as a proposal newer than the one I knew.
    srv.link = { ...srv.link, proposal: { id: 'new', status: 'pending' } };
    await enqueueMutation('share_version', { ...yes, admin: false, sent: true }, undefined, { owner: 'u-1' });
    await processSyncQueue();
    // Written: the band has what I have.
    srv.link = { ...srv.link, base: mine, song: mine, proposal: null };
    await enqueueMutation('share_version', { ...yes, sent: true }, undefined, { owner: 'u-1' });
    await processSyncQueue();
    expect(srv.propose).not.toHaveBeenCalled();
    expect(await getPendingMutations()).toEqual([]);
  });

  it('the server out of reach: it goes on waiting', async () => {
    await offlineYes();
    srv.lost = true;
    await processSyncQueue();
    expect(await getPendingMutations()).toHaveLength(1);
    expect(readRefusedLiveOps('u-1')).toEqual([]);
  });

  it('answered twice: the last one; two bands: one each', async () => {
    reportNetworkStatus(false);
    await answer();
    await answer({ ...yes, seen: { ...base, notes: 'Capo 2' } });
    await answer({ ...yes, bandId: 'no', band: 'Night Owls' });
    expect((await getPendingMutations()).map((m) => [m.payload.band, m.payload.seen.notes])).toEqual([['Velvet Static', 'Capo 2'], ['Night Owls', null]]);
  });
});

it('sent now: a band that had it by name only gets it if it is the song I looked at', async () => {
  srv.propose.mockResolvedValueOnce({ data: { status: 'linked' }, error: null });
  expect(await answer()).toEqual({ sent: 'sent' });
  expect(srv.propose).toHaveBeenCalledTimes(2);
  srv.propose.mockResolvedValueOnce({ data: { status: 'linked' }, error: null });
  srv.link = { ...srv.link, song: { ...base, key: 'A' } };
  expect(await answer()).toEqual({ sent: 'changed' });
  expect(srv.propose).toHaveBeenCalledTimes(3);
});
