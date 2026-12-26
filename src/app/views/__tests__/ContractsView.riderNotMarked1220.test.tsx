/**
 * Feedback 12-20 #140 (riders on Contracts & docs): "Share web link" copied
 * the link and said "Link copied" even when the rider could not be marked as
 * sent, so it stayed a draft with nothing said. Now the page says so.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.setConfig({ testTimeout: 60_000 });

const mocks = vi.hoisted(() => ({ update: vi.fn(), shareLink: vi.fn() }));
vi.mock('@/lib/services/contracts', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/contracts')>()),
  listContracts: vi.fn(async () => ({
    data: [
      {
        id: 'c-1', band_id: 'b-1', event_id: 'e-2', title: 'Technical rider', type: 'rider', status: 'draft',
        event_name: 'Year-End Gala', version: 1, created_at: '2026-12-01T10:00:00Z', sent_at: null,
      },
    ],
    error: null,
  })),
  listLinkableEvents: vi.fn(async () => []),
  fetchBandName: vi.fn(async () => 'Velvet Static'),
  updateContract: mocks.update,
}));
vi.mock('@/lib/services/eventStage', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/eventStage')>()),
  riderShareLink: vi.fn(async () => ({ data: 'https://bandwith.fun/r/abc', error: null })),
}));
vi.mock('@/lib/nativeFiles', async (orig) => ({
  ...(await orig<typeof import('@/lib/nativeFiles')>()),
  shareLink: mocks.shareLink,
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { ContractsView } from '../ContractsView';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const shareWebLink = async () => {
  render(<ContractsView onBack={() => {}} bandId="b-1" />);
  await screen.findByRole('list', { name: 'Documents (1)' });
  fireEvent.click(screen.getByRole('button', { name: 'Actions for Technical rider' }));
  fireEvent.click(await within(await screen.findByRole('dialog', { name: 'Options' })).findByRole('button', { name: 'Share web link' }));
  await waitFor(() => expect(mocks.update).toHaveBeenCalled());
};

describe('Contracts & docs: the rider link went out but the rider is still a draft (#140)', () => {
  it('says so, not "Link copied"', async () => {
    mocks.shareLink.mockResolvedValue('copied');
    mocks.update.mockResolvedValue({ data: null, error: new Error('offline') });
    await shareWebLink();
    expect(await screen.findByText('Shared, but not marked as sent.')).toBeTruthy();
    expect(screen.queryByText('Link copied')).toBeNull();
  });

  it('marked: "Link copied" as before', async () => {
    mocks.shareLink.mockResolvedValue('copied');
    mocks.update.mockResolvedValue({ data: { id: 'c-1', band_id: 'b-1', title: 'Technical rider', type: 'rider', status: 'sent', sent_at: '2026-12-21T15:00:00Z', version: 1 }, error: null });
    await shareWebLink();
    expect(await screen.findByText('Link copied')).toBeTruthy();
  });
});
