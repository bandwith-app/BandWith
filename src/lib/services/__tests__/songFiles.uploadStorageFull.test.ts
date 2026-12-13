import { describe, it, expect, vi, beforeEach } from 'vitest';

// External review 12-13 (F20): a band with 4 MB left refuses a 12 MB upload
// (161's storage policy), but the plan sheet opens only when 1 MB does not
// fit, so the form said "Upload failed". Now the upload itself checks the
// file's real size against the band's room and says the storage is full.
// Any other refusal (an expired session, plans off, room enough) stays the
// plain upload error.
const FULL = 'Band storage is full: free up space to add this file.';
const h = vi.hoisted(() => {
  const state = { plan: null as unknown, uploadError: null as unknown };
  const client = {
    storage: {
      from: () => ({
        upload: async () => (state.uploadError ? { data: null, error: state.uploadError } : { data: { path: 'x' }, error: null }),
      }),
    },
  };
  return { state, client };
});
vi.mock('@/lib/supabase', () => ({ supabase: h.client }));
vi.mock('../../supabase', () => ({ supabase: h.client }));
vi.mock('@/lib/usePlan', () => ({ fetchBandPlan: vi.fn(async () => h.state.plan), knownPlan: () => null }));

import { uploadSongFile } from '../songFiles';

const plan = (used: number, limit: number | null, enforced = true) => ({ enforced, plan: 'free', limits: { storage_mb: limit }, usage: { storage_mb: used } });
const rls = { statusCode: '403', message: 'new row violates row-level security policy' };
const mp3 = (mb: number) => new File([new Uint8Array(Math.round(mb * 1048576))], 'take.mp3', { type: 'audio/mpeg' });

beforeEach(() => {
  h.state.plan = null;
  h.state.uploadError = null;
});

describe('uploadSongFile: a file bigger than the room left (F20)', () => {
  it('says the band storage is full when the file does not fit', async () => {
    h.state.plan = plan(96, 100);
    h.state.uploadError = rls;
    const r = await uploadSongFile('band-1', mp3(12));
    expect(r.error?.message).toBe(FULL);
  });

  it('a refusal while the file fits is the plain upload error', async () => {
    h.state.plan = plan(10, 100);
    h.state.uploadError = rls;
    expect((await uploadSongFile('band-1', mp3(12))).error?.message).not.toBe(FULL);
  });

  it('plans off or no limit: the plain upload error', async () => {
    h.state.uploadError = rls;
    h.state.plan = plan(96, 100, false);
    expect((await uploadSongFile('band-1', mp3(12))).error?.message).not.toBe(FULL);
    h.state.plan = plan(96, null);
    expect((await uploadSongFile('band-1', mp3(12))).error?.message).not.toBe(FULL);
  });

  it('a refusal that is not the storage policy is never called full', async () => {
    h.state.plan = plan(96, 100);
    h.state.uploadError = { statusCode: '413', message: 'Payload too large' };
    expect((await uploadSongFile('band-1', mp3(12))).error?.message).not.toBe(FULL);
  });

  it('an upload that goes through is untouched', async () => {
    h.state.plan = plan(96, 100);
    const r = await uploadSongFile('band-1', mp3(1));
    expect(r.error).toBeNull();
  });

  it('opens the plan sheet too, so the admin sees the way to more room (no dead end)', async () => {
    h.state.plan = plan(96, 100);
    h.state.uploadError = rls;
    const hits: unknown[] = [];
    const on = (e: Event) => hits.push((e as CustomEvent).detail);
    window.addEventListener('bw:plan-limit', on);
    try {
      await uploadSongFile('band-1', mp3(12));
    } finally {
      window.removeEventListener('bw:plan-limit', on);
    }
    expect(hits).toEqual([expect.objectContaining({ key: 'storage_mb', bandId: 'band-1' })]);
  });
});
