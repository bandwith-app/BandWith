// @vitest-environment jsdom
// Follow-up of 12-20 #75: the Edit page sent status "confirmed" with every save. Queued with no
// signal and sent later, it put back on a gig another admin had cancelled meanwhile (and told the
// lineup), and a quote's page made a date confirmed meanwhile a hold again. An edit never writes
// the status now, not even one queued by an older build; a gig cancelled meanwhile stays
// cancelled, and what was typed is kept in "Not saved" with why.
import { describe, it, expect, beforeEach, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  row: { status: 'confirmed' as string | null },
  readError: null as unknown,
  rpc: [] as string[],
  updateEvent: vi.fn(),
  replayExtras: vi.fn(),
}));
vi.mock('@/lib/offline/eventExtras', async (orig) => ({
  ...(await orig<typeof import('@/lib/offline/eventExtras')>()),
  replayEventExtras: (...a: unknown[]) => mocks.replayExtras(...a),
}));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: () => {
      const q: any = new Proxy({}, {
        get: (_t, p) =>
          p === 'then'
            ? (r: any) => Promise.resolve({ data: [], error: null }).then(r)
            : p === 'maybeSingle'
              ? async () => ({ data: mocks.readError ? null : { id: 'e1', status: mocks.row.status }, error: mocks.readError })
              : () => q,
      });
      return q;
    },
    rpc: async (name: string) => {
      mocks.rpc.push(name);
      return { data: 1, error: null, status: 200 };
    },
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) },
  },
}));
vi.mock('@/lib/services/events', () => ({
  createEvent: vi.fn(), deleteEvent: vi.fn(), createPersonalGig: vi.fn(), updatePersonalGig: vi.fn(),
  updateEvent: (...a: unknown[]) => mocks.updateEvent(...a),
}));
vi.mock('@/lib/services/songs', () => ({ createSetlist: vi.fn(), replaceSetlistSongs: vi.fn(), updateSetlist: vi.fn() }));
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'u1', newLocalId: () => crypto.randomUUID() }));
vi.mock('@/lib/services/composerStage', () => ({ persistComposerStage: vi.fn() }));

let q: typeof import('@/lib/offline/syncQueue');
let outbox: typeof import('@/lib/liveOutbox');
beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  mocks.row.status = 'confirmed';
  mocks.readError = null;
  mocks.rpc.length = 0;
  mocks.updateEvent.mockReset().mockResolvedValue({ data: { id: 'e1' }, error: null });
  mocks.replayExtras.mockReset().mockResolvedValue([]);
  q = await import('@/lib/offline/syncQueue');
  outbox = await import('@/lib/liveOutbox');
  q.setOfflineQueueUser('u1');
});
const lineup = { lineup: [{ user_id: 'leo', fee: 200 }], lineupBase: [] };
const edit = (payload: Record<string, unknown>) => q.enqueueMutation('update_event', { eventId: 'e1', ...payload });
const written = () => mocks.updateEvent.mock.calls.map((c) => c[1]);

describe('an edit sent later never changes the status', () => {
  it('queued by an older build with "confirmed": the rest is saved, the status and the type are not sent', async () => {
    await edit({ updates: { title: 'Friday at The Loft', status: 'confirmed', event_type: 'club', _isPendingSync: true } });
    await q.processSyncQueue();
    expect(written()).toEqual([{ title: 'Friday at The Loft' }]);
  });

  it('a quote’s date confirmed meanwhile: "tentative" from the open page is not sent', async () => {
    await edit({ updates: { title: 'Wedding', status: 'tentative', event_type: 'quote', _isPendingSync: true } });
    await q.processSyncQueue();
    expect(written()).toEqual([{ title: 'Wedding' }]);
  });

  it('a type changed on the gig’s own page is still sent', async () => {
    await edit({ updates: { event_type: 'wedding', _isPendingSync: true } });
    await q.processSyncQueue();
    expect(written()).toEqual([{ event_type: 'wedding' }]);
  });
});

describe('the gig was cancelled meanwhile', () => {
  for (const [name, payload] of [
    ['queued by this build', { updates: { title: 'Friday at The Loft', _isPendingSync: true }, editedAs: 'gig' }],
    ['queued by an older build', { updates: { title: 'Friday at The Loft', status: 'confirmed', _isPendingSync: true } }],
  ] as const) {
    it(`${name}: nothing is written, nobody is invited, and it is kept with why`, async () => {
      mocks.row.status = 'cancelled';
      await edit({ ...payload, extras: lineup });
      const res = await q.processSyncQueue();
      expect(written()).toEqual([]);
      expect(mocks.replayExtras).not.toHaveBeenCalled();
      expect(res.droppedMutations).toMatchObject([{ reason: 'refused', changed: 'cancelled' }]);
      expect(await q.getPendingMutations()).toEqual([]);
    });
  }

  it('its fees, queued first, are not written either, and "Not saved" says why', async () => {
    mocks.row.status = 'cancelled';
    await edit({ updates: { fee: 1200, _isPendingSync: true }, editedAs: 'gig', feeSave: { requestId: '11111111-1111-4111-8111-111111111111', title: 'Friday at The Loft', expectedFee: 1000, members: [] } });
    await q.processSyncQueue();
    expect(mocks.rpc).toEqual([]);
    expect(outbox.readRefusedLiveOps('u1')).toMatchObject([{ kind: 'eventChange', title: 'Friday at The Loft', reason: 'cancelled' }]);
  });

  it('cancelled between the save and the retry of its lineup: nobody is invited (review 3)', async () => {
    mocks.replayExtras.mockResolvedValueOnce(Object.assign(['lineup'], { error: { message: 'TypeError: Failed to fetch', code: '' } }));
    await edit({ updates: { title: 'Friday at The Loft', _isPendingSync: true }, editedAs: 'gig', extras: lineup });
    await q.processSyncQueue();
    expect(mocks.replayExtras).toHaveBeenCalledTimes(1);
    expect((await q.getPendingMutations()).map((m) => m.payload)).toMatchObject([{ extrasOnly: true, editedAs: 'gig' }]);
    mocks.row.status = 'cancelled';
    await q.processSyncQueue();
    expect(mocks.replayExtras).toHaveBeenCalledTimes(1);
    expect(await q.getPendingMutations()).toEqual([]);
  });

  it('only the lineup is refused then: the setlist and the to-dos left with it are still sent (review 4)', async () => {
    const extras = { ...lineup, setlist: { bandId: 'b1', name: 'Set', songs: [] }, tasks: { drafts: [{ title: 'Bring the PA' }], originalIds: [], eventDate: null } };
    mocks.replayExtras.mockResolvedValueOnce(Object.assign(['lineup', 'setlist', 'tasks'], { error: { message: 'TypeError: Failed to fetch', code: '' } }));
    await edit({ updates: { title: 'Friday at The Loft', _isPendingSync: true }, editedAs: 'gig', extras });
    await q.processSyncQueue();
    mocks.row.status = 'cancelled';
    const res = await q.processSyncQueue();
    expect(res.droppedMutations).toMatchObject([{ changed: 'cancelled', mutation: { payload: { extras: lineup } } }]);
    await q.processSyncQueue(undefined, { force: true });
    expect(mocks.replayExtras).toHaveBeenCalledTimes(2);
    expect(Object.keys(mocks.replayExtras.mock.calls[1][1] as object).sort()).toEqual(['setlist', 'tasks']);
    expect(await q.getPendingMutations()).toEqual([]);
  });

  it('the status could not be read: it waits, nothing is written', async () => {
    mocks.readError = { message: 'TypeError: Failed to fetch', code: '' };
    await edit({ updates: { title: 'x', _isPendingSync: true }, editedAs: 'gig' });
    await q.processSyncQueue();
    expect(written()).toEqual([]);
    expect(await q.getPendingMutations()).toHaveLength(1);
  });

  it('a gig opened as cancelled is edited, and stays cancelled', async () => {
    mocks.row.status = 'cancelled';
    await edit({ updates: { notes: 'Rain date in May', _isPendingSync: true } });
    await q.processSyncQueue();
    expect(written()).toEqual([{ notes: 'Rain date in May' }]);
  });
});

describe('editedAs', () => {
  it('a gig, a quote’s date, or nothing to check', async () => {
    const { editedAs } = await import('@/lib/services/cancelledMeanwhile');
    expect(editedAs({ status: 'CONFIRMED' })).toBe('gig');
    expect(editedAs({ status: 'QUOTE' })).toBe('quote');
    expect(editedAs({ status: 'DRAFT', cancelled: true })).toBeNull();
    expect(editedAs({ status: 'REHEARSAL' })).toBeNull();
    expect(editedAs(null)).toBeNull();
  });
});
