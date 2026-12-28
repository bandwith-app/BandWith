/**
 * Feedback 12-20 #140 (the rider link): the link went out but marking the
 * rider as sent failed, and the page still said "Link copied" while the rider
 * stayed a draft. Now the hook knows it (riderNotMarked) and the page says
 * "Shared, but not marked as sent." with "Mark as sent".
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  markRiderSentTo: vi.fn(),
  shareLink: vi.fn(),
}));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), confirm: vi.fn() } }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), storage: { from: vi.fn() } } }));
vi.mock('@/lib/usePlan', () => ({ usePlan: () => null, fetchBandPlan: vi.fn(async () => null) }));
vi.mock('@/lib/services/eventStage', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/eventStage')>()),
  getEventStage: vi.fn(async () => ({ data: null, error: null })),
  getEventRider: vi.fn(async () => ({
    data: { id: 'rider-1', title: 'Technical rider · Year-End Gala', status: 'draft', sentAt: null, viewedAt: null },
    error: null,
  })),
  riderShareLink: vi.fn(async () => ({ data: 'https://bandwith.fun/r/abc', error: null })),
}));
vi.mock('@/lib/services/contracts', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/contracts')>()),
  markRiderSent: mocks.markRiderSentTo,
}));
vi.mock('@/lib/nativeFiles', () => ({ shareFile: vi.fn(), shareLink: mocks.shareLink, openFile: vi.fn(), openExternal: vi.fn() }));

import { useEventStage, type EventStageState } from '../useEventStage';
import { RiderStageScreen } from '../RiderStage';

vi.setConfig({ testTimeout: 30_000 });

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

beforeEach(() => {
  mocks.markRiderSentTo.mockReset();
  mocks.shareLink.mockReset().mockResolvedValue('copied');
});

const open = () =>
  renderHook(() =>
    useEventStage({ eventId: 'gig-1', bandId: 'band-1', eventTitle: 'Year-End Gala', lineup: [], isAdmin: false }),
  );

describe('the rider hook', () => {
  it('the link went out but marking failed: riderNotMarked, and "Mark as sent" marks it', async () => {
    mocks.markRiderSentTo.mockResolvedValueOnce({ data: null, error: new Error('offline') });
    const { result } = open();
    await waitFor(() => expect(result.current.rider?.id).toBe('rider-1'));
    let res: string | undefined;
    await act(async () => {
      res = await result.current.shareRiderLink();
    });
    expect(res).toBe('copied');
    expect(result.current.riderNotMarked).toBe(true);
    expect(result.current.rider?.sentAt).toBeNull();

    mocks.markRiderSentTo.mockResolvedValueOnce({ data: { id: 'rider-1', status: 'sent', sent_at: '2026-12-21T15:00:00Z' }, error: null });
    let marked: boolean | undefined;
    await act(async () => {
      marked = await result.current.markRiderSent();
    });
    expect(marked).toBe(true);
    expect(result.current.riderNotMarked).toBe(false);
    expect(result.current.rider?.sentAt).toBeTruthy();
  });

  it('marked: nothing to say', async () => {
    mocks.markRiderSentTo.mockResolvedValue({ data: { id: 'rider-1', status: 'sent', sent_at: '2026-12-21T15:00:00Z' }, error: null });
    const { result } = open();
    await waitFor(() => expect(result.current.rider?.id).toBe('rider-1'));
    await act(async () => {
      await result.current.shareRiderLink();
    });
    expect(result.current.riderNotMarked).toBe(false);
    expect(result.current.rider?.sentAt).toBeTruthy();
  });
});

it('the venue answered before it was marked: their answer is what the page has, never "Sent" over it', async () => {
  const { getEventRider } = await import('@/lib/services/eventStage');
  const { result } = open();
  await waitFor(() => expect(result.current.rider?.status).toBe('draft'));
  const answer = { answer: 'ok' as const, version: 1, at: '2026-12-21T15:01:00Z' };
  mocks.markRiderSentTo.mockResolvedValue({ data: { id: 'rider-1', status: 'viewed', sent_at: '2026-12-21T15:00:00Z', viewed_at: '2026-12-21T15:01:00Z' }, error: null });
  vi.mocked(getEventRider).mockResolvedValueOnce({ data: { id: 'rider-1', title: 'Technical rider', version: 1, status: 'viewed', sentAt: '2026-12-21T15:00:00Z', viewedAt: '2026-12-21T15:01:00Z', answer }, error: null });
  await act(async () => {
    await result.current.shareRiderLink();
  });
  expect(result.current.riderNotMarked).toBe(false);
  expect(result.current.rider).toMatchObject({ status: 'viewed', answer });
});

describe('the rider page', () => {
  it('says so, with "Mark as sent"', async () => {
    const markRiderSent = vi.fn(async () => true);
    const state = {
      stage: null,
      rider: null,
      isSuggestion: false,
      lineup: [],
      loading: false,
      error: null,
      save: vi.fn(),
      createRider: vi.fn(),
      shareRiderPdf: vi.fn(),
      shareRiderLink: vi.fn(),
      riderNotMarked: true,
      markRiderSent,
    } as unknown as EventStageState;
    render(<RiderStageScreen state={state} isAdmin eventTitle="Year-End Gala" people={[]} canEditPlot={false} onClose={vi.fn()} />);
    const alert = screen.getByTestId('rider-not-marked');
    expect(alert.textContent).toContain('Shared, but not marked as sent.');
    fireEvent.click(screen.getByRole('button', { name: 'Mark as sent' }));
    await waitFor(() => expect(markRiderSent).toHaveBeenCalled());
  });
});
