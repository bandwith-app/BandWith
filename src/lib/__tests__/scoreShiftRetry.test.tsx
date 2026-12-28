// The score's file went up and its number didn't: said so, and the next Save finishes it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';

const h = vi.hoisted(() => ({ writes: [] as Record<string, unknown>[] }));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/services/songs', async (real) => ({ ...(await real<typeof import('@/lib/services/songs')>()), getBandGenres: () => Promise.resolve([]) }));
vi.mock('@/lib/score/draft', async (real) => ({ ...(await real<typeof import('@/lib/score/draft')>()), saveDigital: () => Promise.resolve('shift') }));
vi.mock('@/lib/offline/repertoireQueue', async (real) => ({
  ...(await real<typeof import('@/lib/offline/repertoireQueue')>()),
  saveSongEditOrQueue: async ({ send }: { send: () => Promise<unknown> }) => ({ sent: await send() }),
}));
vi.mock('@/lib/songDraftSave', () => ({
  saveSongDraft: async (loaded: Song, draft: SongDraft) => {
    const changes = draftChanges(loaded, draft) as Record<string, unknown>;
    h.writes.push(changes);
    return { saved: { ...loaded, ...changes } };
  },
}));

import { useSongEdit } from '@/app/components/songs/useSongEdit';
import { draftChanges, type SongDraft } from '@/lib/songDraft';
import type { Song } from '@/lib/services/songs';

afterEach(cleanup);

const song = { id: 's1', band_id: 'b1', title: 'Night Ferry', artist: '', key: 'F', bpm: 112, status: 'ready', lyrics: '[F]Night [C]ferry', chord_chart: null, notes: null, score_shift: 0, created_at: '', updated_at: 'a' } as unknown as Song;

describe('the file up, its number not written', () => {
  it('a true message, and one more Save writes it', async () => {
    const done = vi.fn();
    const { result } = renderHook(() => useSongEdit({ song, onDone: done, onSaved: () => {}, onSetStatus: () => true }));
    act(() => result.current.setDraft((d) => ({ ...d, digital: { file: { form: { chart: { sections: [] } } } as never, players: {}, shift: 2, on: null }, scoreShift: 2, key: 'G' })));
    await act(async () => void (await result.current.persist.run()));
    expect(result.current.persist.error).toBe('The digital score is saved, its transposition isn’t. Save again to finish.');
    expect(result.current.draft.digital ?? null).toBeNull();
    expect(result.current.draft.scoreShift).toBe(2);
    expect(done).not.toHaveBeenCalled();
    await act(async () => void (await result.current.persist.run()));
    expect(h.writes[h.writes.length - 1]).toEqual({ score_shift: 2 });
    expect(done).toHaveBeenCalled();
  });
});
