// Dec 20 feedback, block 8 (case 259): Home's readiness reads the stage mark
// too, so a rider the venue agreed to before a change is not counted as agreed.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const svc = vi.hoisted(() => ({ getEventStage: vi.fn(), getEventRider: vi.fn() }));
vi.mock('@/lib/services/eventStage', async (orig) => ({ ...(await orig<object>()), ...svc }));
vi.mock('@/lib/services/eventTasks', () => ({ useEventTasks: () => ({ tasks: [], loading: false }) }));
vi.mock('@/lib/services/contracts', async (orig) => ({ ...(await orig<object>()), eventContractState: vi.fn(async () => ({ data: null, error: null })) }));

const db = vi.hoisted(() => ({ rows: [] as unknown[], columns: '' }));
vi.mock('@/lib/supabase', async (orig) => {
  const real = await orig<{ supabase: { from: (t: string) => unknown } }>();
  const from = (table: string) =>
    table === 'setlist_songs'
      ? { select: (columns: string) => { db.columns = columns; return { eq: async () => ({ data: db.rows, error: null }) }; } }
      : real.supabase.from(table);
  return { ...real, supabase: new Proxy(real.supabase, { get: (o, k) => (k === 'from' ? from : Reflect.get(o, k)) }) };
});

import { useGigReadiness } from '../useGigReadiness';

const rider = { id: 'r1', title: 'Technical rider', version: 1, status: 'viewed', sentAt: '2026-12-01T15:00:00Z', viewedAt: null, answer: { answer: 'ok', version: 1, at: '2026-12-10T15:00:00Z' } };
const stage = (agreedResetAt: string | null, venueAgreed = false) => ({
  data: { data: { plots: [], inputs: [], mixer: '', bandBrings: [], venueProvides: [], venueAgreed }, saved: true, updatedAt: null, revision: 2, agreedResetAt },
  error: null,
});
const gig = { eventId: 'gig-1', band_id: 'band-1' };
const lineup: never[] = [];

const riderLine = async () => {
  const { result } = renderHook(() => useGigReadiness(gig, lineup, true));
  await waitFor(() => expect(result.current).not.toBeNull());
  return result.current!.items.find((i) => i.key === 'rider')!;
};

beforeEach(() => {
  vi.clearAllMocks();
  svc.getEventRider.mockResolvedValue({ data: rider, error: null });
});

describe('259: Home and the stage mark', () => {
  it('a stage changed after the venue agreed is not counted as agreed', async () => {
    svc.getEventStage.mockResolvedValue(stage('2026-12-12T15:00:00Z'));
    expect(await riderLine()).toMatchObject({ state: 'changed', done: false });
  });

  it('an answer given after the change counts again', async () => {
    svc.getEventStage.mockResolvedValue(stage('2026-12-05T15:00:00Z'));
    expect(await riderLine()).toMatchObject({ state: 'agreed', done: true });
  });

  it('with no rider the stage is not read', async () => {
    svc.getEventRider.mockResolvedValue({ data: null, error: null });
    expect(await riderLine()).toMatchObject({ state: 'none' });
    expect(svc.getEventStage).not.toHaveBeenCalled();
  });
});

it('a song with only a PDF or photos has something to read on stage', async () => {
  db.rows = [
    { id: 'r1', song_id: 's1', song: { lyrics: 'Lights', chord_chart: null, chart_url: null } },
    { id: 'r2', song_id: 's2', song: { lyrics: null, chord_chart: null, chart_url: 'sb://song-files/b1/chart/2.pdf' } },
    { id: 'r3', song_id: 's3', song: { lyrics: ' ', chord_chart: null, chart_url: null } },
  ];
  svc.getEventStage.mockResolvedValue(stage(null));
  const { result } = renderHook(() => useGigReadiness({ ...gig, setlist_id: 'l1' } as never, lineup, true));
  await waitFor(() => expect(result.current?.items.find((i) => i.key === 'lyrics')).toBeTruthy());
  expect(db.columns).toContain('chart_url');
  expect(result.current!.items.find((i) => i.key === 'lyrics')).toMatchObject({ done: false, count: { done: 2, total: 3 } });
});
