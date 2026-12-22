/**
 * Part N: with #340 and #341 on main, the What's new places "to-practise" and
 * "add-song" get their "New" badge for accounts from before this release,
 * until the place is opened.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { RehearsalNote } from '@/lib/rehearsalNotes';

vi.mock('@/lib/supabase', () => ({ isDemoMode: false, supabase: {} }));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u-me', created_at: '2026-10-01T10:00:00Z' } }),
  useOptionalAuth: () => ({ user: { id: 'u-me', created_at: '2026-10-01T10:00:00Z' } }),
}));
vi.mock('@/lib/flags', () => ({ useBandFlag: () => true }));
const note: RehearsalNote = {
  id: 'n1', bandId: 'b', eventId: 'e', date: '2026-11-12', sessionId: null, songId: 's1', songTitle: 'Paper Boats',
  preset: 'ending', section: null, body: null, scope: 'band', status: 'open', markedAtS: null, createdBy: 'u-admin',
  okBy: null, okAt: null, createdAt: '2026-11-12T20:00:00.000Z', assignees: [],
};
vi.mock('@/app/components/event/useBandNotes', () => ({
  useBandNotes: () => ({ notes: [note], hidden: new Set(), hide: vi.fn(), loaded: true, practised: vi.fn(), ok: vi.fn() }),
}));
const opened = vi.fn();
vi.mock('@/lib/toPractisePage', () => ({ openToPractise: (...a: unknown[]) => opened(...a) }));

// These places changed in the release before: their badge is checked on it.
vi.mock('@/lib/whatsNew', async (original) => {
  const m = await original<typeof import('@/lib/whatsNew')>();
  const release = m.RELEASES.find((r) => r.id === '2026-12-live-v2')!;
  return {
    ...m,
    badgeShown: (place: Parameters<typeof m.badgeShown>[0], a: Parameters<typeof m.badgeShown>[1]) => m.badgeShown(place, { ...a, release }),
    markPlaceSeen: (userId: string | null | undefined, place: Parameters<typeof m.markPlaceSeen>[1]) => m.markPlaceSeen(userId, place, release),
  };
});

import { ToPractiseRow } from '../ToPractiseRow';
import { SHIPPED, badgeShown } from '@/lib/whatsNew';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('What’s new: the To practice page and song suggestions are on main', () => {
  it('both features are switched on, so their lines and badges show', () => {
    expect(SHIPPED['to-practise-page']).toBe(true);
    expect(SHIPPED['song-suggestions']).toBe(true);
    const who = { userId: 'u-me', createdAt: '2026-10-01T10:00:00Z' };
    expect(badgeShown('to-practise', who)).toBe(true);
    expect(badgeShown('add-song', who)).toBe(true);
  });

  it('Repertoire › To practice shows "New" until it is opened', () => {
    render(<ToPractiseRow bandId="b" userId="u-me" />);
    const row = screen.getByRole('button', { name: /To practice/ });
    expect(row.querySelector('[data-new-badge]')).not.toBeNull();
    fireEvent.click(row);
    expect(opened).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /To practice/ }).querySelector('[data-new-badge]')).toBeNull();
    cleanup();
    render(<ToPractiseRow bandId="b" userId="u-me" />);
    expect(screen.getByRole('button', { name: /To practice/ }).querySelector('[data-new-badge]')).toBeNull();
  });
});
