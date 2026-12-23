// @vitest-environment jsdom
/**
 * Review M2: the lineup did not save with the new gig, the admin fills it in by
 * hand on the page. "Lineup not saved" goes: Try again would write the
 * wizard's lineup over it and invite everyone again.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const saves = vi.hoisted(() => ({
  lineup: vi.fn(async () => ({ error: null as Error | null, added: ['sam'], removed: [] as string[] })),
}));
vi.mock('@/lib/services/eventEdits', () => ({ saveEventFields: vi.fn(), saveLineupEdit: saves.lineup }));
vi.mock('@/lib/services/rehearsalSkip', () => ({ moveRehearsalDateOnly: vi.fn() }));
vi.mock('@/lib/haptics', () => ({ haptic: { confirm: vi.fn() } }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => null }));

import { useOverviewEdit } from '../useOverviewEdit';
import { clearUnsavedPartsForTests, keepUnsavedParts, unsavedParts, type UnsavedPart } from '@/lib/unsavedEventParts';

const part = (key: UnsavedPart['key'], over: Partial<UnsavedPart> = {}): UnsavedPart => ({ key, count: 2, retry: async () => true, ...over });
const hook = () =>
  renderHook(() =>
    useOverviewEdit({
      event: { id: 1, eventId: 'e1', band_id: 'b1', title: 'Gig', date: '2099-12-01' } as never,
      kind: 'gig',
      openedAs: 'gig',
      onPatched: () => {},
      reloadMembers: () => {},
    }),
  ).result;

beforeEach(() => {
  clearUnsavedPartsForTests();
  saves.lineup.mockClear();
});

describe('saving on the page clears what Try again would write over it', () => {
  it('the lineup', async () => {
    keepUnsavedParts('e1', [part('lineup'), part('stage')]);
    const api = hook();
    await act(async () => { await api.current.saveLineup([{ user_id: 'sam' }], null); });
    expect(unsavedParts('e1').map((p) => p.key)).toEqual(['stage']);
  });

  it('a lineup save that fails keeps it', async () => {
    keepUnsavedParts('e1', [part('lineup')]);
    saves.lineup.mockResolvedValueOnce({ error: new Error('no'), added: [], removed: [] });
    const api = hook();
    await act(async () => { await api.current.saveLineup([{ user_id: 'sam' }], null); });
    expect(unsavedParts('e1').map((p) => p.key)).toEqual(['lineup']);
  });
});
