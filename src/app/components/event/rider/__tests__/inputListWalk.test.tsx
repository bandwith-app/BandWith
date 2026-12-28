// The people walk on the input list (12-28). Made-up people.
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({ getBandStage: vi.fn(), getBandTerms: vi.fn(), saveBandStage: vi.fn(), saveBandTerms: vi.fn() }));
vi.mock('@/lib/services/bandStage', async (orig) => ({ ...(await orig<typeof import('@/lib/services/bandStage')>()), ...api }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), confirm: vi.fn(), selection: vi.fn(), success: vi.fn(), warning: vi.fn() } }));

import { useBandRider } from '../useBandRider';
import { PlugInCard } from '../PlugIn';
import { asStageData } from '@/lib/stagePlot';
import { partsOf } from '@/lib/plugIn';
import type { PlugIns } from '../usePlugIns';

const amp = { id: 'm.00000002.guitar.guitaramp', source: 'Guitar amp', mic: 'Mic', kind: 'mic', who: 'Ana' };
const di = { id: 'm.00000002.guitar.guitarl', source: 'Guitar L', mic: 'DI', kind: 'di', who: 'Ana' };
const read = (inputs: object[]) => ({ data: { stage: asStageData({ plots: [], inputs }), terms: '' }, error: null, available: true, mixes: true });
const lineup = [{ id: '00000000-0000-4000-8000-000000000001', name: 'Leo', instrument: 'Guitar' }];

describe('a musician’s pick while the admin has the band rider open', () => {
  it('stays when the admin then changes something else', async () => {
    api.getBandStage.mockResolvedValueOnce(read([amp])).mockResolvedValue(read([di]));
    api.getBandTerms.mockResolvedValue({ data: '', error: null });
    api.saveBandStage.mockResolvedValue({ error: null });
    const hook = renderHook(() => useBandRider({ bandId: 'b1', lineup, units: 'imperial' }));
    await waitFor(() => expect(hook.result.current.state.saved).toBe(true));
    await act(async () => {
      await hook.result.current.state.save({ ...hook.result.current.state.stage!, mixer: 'XR18' });
    });
    const sent = api.saveBandStage.mock.calls[0][1].stage;
    expect(sent.mixer).toBe('XR18');
    expect(sent.inputs.map((c: { source: string }) => c.source)).toEqual(['Guitar L']);
  });
});

describe('Write it again over a list made before', () => {
  const stage = asStageData({ plots: [], inputs: [{ id: 'h1', source: 'My loop', mic: 'DI', kind: 'di', who: '' }] });
  const plug = { lineup, parts: partsOf(lineup), asked: new Set<string>(), available: true, loading: false, failed: false, reload: vi.fn(), pick: vi.fn(), ask: vi.fn() } as unknown as PlugIns;

  it('asks before it replaces anything', async () => {
    const onList = vi.fn().mockResolvedValue(true);
    render(<PlugInCard plug={plug} stage={stage} userId={lineup[0].id} isAdmin onList={onList} />);
    fireEvent.click(screen.getByRole('button', { name: 'Write it again' }));
    expect(onList).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Replace the list' }));
    });
    expect(onList).toHaveBeenCalledTimes(1);
  });

  it('a member is not told that every gig starts from their choice', () => {
    render(<PlugInCard plug={plug} stage={stage} userId={lineup[0].id} isAdmin={false} />);
    expect(screen.getByText(/An admin can write it again/)).toBeTruthy();
    expect(screen.queryByText(/every new gig starts from here/)).toBeNull();
  });
});
