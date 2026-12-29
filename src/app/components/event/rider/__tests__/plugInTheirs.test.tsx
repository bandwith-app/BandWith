// "Add to the list" for a musician who chose their own setup, and a pick that doesn't save (review of 2.1, 2 and 3). Made-up people.
import React, { useState } from 'react';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';

type Row = { user_id: string; instrument: string; picks: string[]; set_by: string };
// The server, as 361 answers: another choice than theirs is refused, the same one writes the list alone.
const db = vi.hoisted(() => ({ rows: [] as Row[], inputs: [] as { id: string; source: string }[], rpc: vi.fn() }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({ select: () => ({ eq: async () => ({ data: table === 'band_plug_ins' ? db.rows.map((r) => ({ ...r })) : [], error: null }) }) }),
    rpc: (_: string, args: Record<string, unknown>) => db.rpc(args),
  },
}));
vi.mock('@/lib/services/bandStage', async (orig) => ({ ...(await orig<typeof import('@/lib/services/bandStage')>()), getBandStage: async () => ({ data: { stage: asStageData({ plots: [], inputs: db.inputs }) }, updatedAt: 'v1', error: null }) }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), confirm: vi.fn(), selection: vi.fn(), success: vi.fn(), warning: vi.fn() } }));

import { PlugInCard } from '../PlugIn';
import { usePlugIns } from '../usePlugIns';
import { asStageData, type StageData } from '@/lib/stagePlot';

const LEO = '00000000-0000-4000-8000-000000000001';
const SAM = '00000000-0000-4000-8000-000000000002';
const lineup = [{ id: LEO, name: 'Leo', instrument: 'Bass' }, { id: SAM, name: 'Sam', instrument: 'Guitar, Keys' }];
const bass = { id: 'm.00000001.bass.bass', source: 'Bass', mic: 'DI', kind: 'di', who: 'Leo' };
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

beforeEach(() => {
  db.rows = [{ user_id: LEO, instrument: 'bass', picks: ['di'], set_by: 'self' }, { user_id: SAM, instrument: 'guitar', picks: ['stereo'], set_by: 'self' }];
  db.inputs = [bass];
  db.rpc.mockReset().mockImplementation(async (a: { p_user_id: string; p_instrument: string; p_picks: string[]; p_inputs: typeof db.inputs | null }) => {
    const theirs = db.rows.find((r) => r.user_id === a.p_user_id && r.instrument === a.p_instrument && r.set_by === 'self');
    if (theirs && !same(theirs.picks, a.p_picks)) return { data: 'theirs', error: null };
    if (a.p_inputs) db.inputs = a.p_inputs;
    return { data: 'ok', error: null };
  });
});

const AsAdmin = () => {
  const [stage, setStage] = useState<StageData>(asStageData({ plots: [], inputs: [bass] }));
  const plug = usePlugIns({ bandId: 'b1', lineup, userId: LEO, onStage: setStage });
  return <PlugInCard plug={plug} stage={stage} userId={LEO} isAdmin onList={async () => true} />;
};
const row = () => screen.getByRole('button', { name: /Sam · .*Guitar/ });
const open = async () => {
  render(<AsAdmin />);
  await waitFor(() => expect(row().textContent).toContain("Sam's choice"));
  fireEvent.click(row());
};

describe('an admin and a musician who chose their own setup', () => {
  it('Add to the list puts their channels on it, and the choice stays theirs', async () => {
    await open();
    expect(row().textContent).toContain('NOT ON THE LIST');
    fireEvent.click(screen.getByRole('button', { name: 'Add to the list' }));
    // Theirs from the first moment: no choices appear for the admin to change.
    expect(row().textContent).toContain("Sam's choice");
    expect(screen.queryByRole('radiogroup')).toBeNull();
    await waitFor(() => expect(row().textContent).toContain('2 CH'));
    expect(db.inputs.map((c) => c.source)).toEqual(['Bass', 'Guitar L', 'Guitar R']);
    expect(row().textContent).toContain("Sam's choice");
    expect(screen.queryByRole('button', { name: 'Add to the list' })).toBeNull();
    expect(screen.queryByText(/in the meantime/)).toBeNull();
  });

  it('when Sam has just chosen another, it stays, it shows, and it can be added', async () => {
    await open();
    db.rows = db.rows.map((r) => (r.user_id === SAM ? { ...r, picks: ['mono'] } : r));
    fireEvent.click(screen.getByRole('button', { name: 'Add to the list' }));
    await waitFor(() => expect(row().textContent).toContain('Pedalboard or modeler, mono'));
    expect(screen.getByText('Sam answered in the meantime: their choice stays.')).toBeTruthy();
    expect(db.inputs).toEqual([bass]);
    fireEvent.click(screen.getByRole('button', { name: 'Add to the list' }));
    await waitFor(() => expect(row().textContent).toContain('1 CH'));
    expect(db.inputs.map((c) => c.source)).toEqual(['Bass', 'Guitar']);
    expect(screen.queryByText(/in the meantime/)).toBeNull();
  });
});

describe('picks one after the other, on the musician’s phone', () => {
  const mine = async () => {
    db.rows = [];
    const hook = renderHook(() => usePlugIns({ bandId: 'b1', lineup, userId: SAM }));
    await waitFor(() => expect(hook.result.current.available).toBe(true));
    const part = (key: string) => hook.result.current.parts.find((p) => p.userId === SAM && p.key === key)!;
    return { part, pick: (key: string, id: string) => hook.result.current.pick(part(key), [id]) };
  };
  const fails = async () => ({ data: null, error: { message: 'offline' } });

  it('one that fails takes back only its own instrument', async () => {
    const { part, pick } = await mine();
    db.rpc.mockImplementationOnce(fails);
    await act(async () => {
      expect(await Promise.all([pick('guitar', 'stereo'), pick('keys', 'two')])).toEqual(['failed', 'ok']);
    });
    expect(part('guitar').by).toBeUndefined();
    expect(part('keys')).toMatchObject({ picks: ['two'], by: 'self' });
  });

  it('one that fails doesn’t cover the next one on the same instrument', async () => {
    const { part, pick } = await mine();
    db.rpc.mockImplementationOnce(fails);
    await act(async () => {
      const first = pick('guitar', 'stereo');
      await Promise.all([first, pick('guitar', 'mono')]);
    });
    expect(part('guitar')).toMatchObject({ picks: ['mono'], by: 'self' });
  });

  it('two that fail go back to the last one saved', async () => {
    const { part, pick } = await mine();
    await act(async () => void (await pick('guitar', 'amp')));
    db.rpc.mockImplementation(fails);
    let first!: Promise<unknown>;
    // Two taps, the second over the first as shown.
    act(() => void (first = pick('guitar', 'stereo')));
    await act(async () => void (await Promise.all([first, pick('guitar', 'mono')])));
    expect(part('guitar')).toMatchObject({ picks: ['amp'], by: 'self' });
  });
});
