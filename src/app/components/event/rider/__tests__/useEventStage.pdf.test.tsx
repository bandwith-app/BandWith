/**
 * The gig's rider PDF holds what the venue's link holds (walk 8, C1): the rider's own "Requirements & notes",
 * else the band's. A member may not read them: their PDF has none, and the card says so (RiderStage).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';

const made = vi.hoisted(() => ({ rider: null as null | Record<string, unknown>, docs: [] as { content?: string | null }[], listed: 0, offline: false }));
vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn(), auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } } }));
vi.mock('@/lib/services/bandStage', async (orig) => ({
  ...(await orig<object>()),
  getBandStage: vi.fn(async () => ({ data: null, error: null, available: true, mixes: true })),
  getBandTerms: vi.fn(async () => ({ data: 'The band’s usual: water on stage.', error: null })),
}));
vi.mock('@/lib/services/plugIns', async (orig) => ({ ...(await orig<object>()), getBandPlugs: vi.fn(async () => ({ data: (await orig<{ NO_PLUGS: unknown }>()).NO_PLUGS, error: null })) }));
vi.mock('@/lib/services/eventStage', async (orig) => ({
  ...(await orig<object>()),
  getEventStage: vi.fn(async () => ({ data: { data: null, saved: false, revision: null, updatedAt: null, agreedResetAt: null }, error: null })),
  getEventRider: vi.fn(async () => ({ data: made.rider, error: null })),
}));
vi.mock('@/lib/services/contracts', async (orig) => ({
  ...(await orig<object>()),
  listContracts: vi.fn(async () => {
    made.listed += 1;
    return made.offline ? { data: null, error: new Error('TypeError: Failed to fetch') } : { data: [{ id: 'r-1', type: 'rider', content: 'Hot meal for five, green room.' }], error: null };
  }),
  fetchBandName: vi.fn(async () => 'Velvet Static'),
  markRiderSent: vi.fn(async () => ({ data: null, error: null })),
  buildContractPdfReady: vi.fn(async (doc: { content?: string | null }) => {
    made.docs.push(doc);
    return new Blob();
  }),
}));
vi.mock('@/lib/nativeFiles', () => ({ shareFile: vi.fn(async () => 'downloaded'), shareLink: vi.fn() }));
vi.mock('@/lib/usePlan', () => ({ fetchBandPlan: vi.fn(async () => null) }));

import { useEventStage } from '../useEventStage';

const share = async (isAdmin: boolean) => {
  const opts = { eventId: 'evt-1', bandId: 'band-1', eventTitle: 'Friday at Harbor Bar', lineup: [{ name: 'Sam', instrument: 'Bass' }], isAdmin, units: 'ft' } as unknown as Parameters<typeof useEventStage>[0];
  const hook = renderHook(() => useEventStage(opts));
  await waitFor(() => expect(hook.result.current.stageRead && hook.result.current.riderRead && !hook.result.current.loading).toBe(true));
  await act(async () => void (await hook.result.current.shareRiderPdf()));
  return hook;
};
const linked = { id: 'r-1', title: 'Rider', version: 1, status: 'sent', sentAt: '2026-11-01T00:00:00Z' };

afterEach(() => {
  cleanup();
  Object.assign(made, { rider: null, docs: [], listed: 0, offline: false });
});

describe('the gig’s rider PDF', { timeout: 30000 }, () => {
  it('holds the linked rider’s requirements & notes', async () => {
    made.rider = linked;
    await share(true);
    expect(made.docs[0].content).toBe('Hot meal for five, green room.');
  });

  it('with no rider made yet, the band’s', async () => {
    await share(true);
    expect(made.docs[0].content).toBe('The band’s usual: water on stage.');
  });

  it('the rider’s text can’t be read: no PDF without it', async () => {
    made.rider = linked;
    made.offline = true;
    const hook = await share(true);
    expect(made.docs).toHaveLength(0);
    expect(hook.result.current.error).toContain('PDF');
  });

  it('a member’s PDF is made without asking for what they may not read', async () => {
    made.rider = linked;
    await share(false);
    expect(made.listed).toBe(0);
    expect(made.docs[0].content ?? '').toBe('');
  });
});
