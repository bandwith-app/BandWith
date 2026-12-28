/** 307 (owner, Dec 22): what a gig doesn't need, saved one check at a time from Show readiness. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';

const save = vi.fn();
vi.mock('@/lib/services/eventEdits', () => ({ saveEventFields: (...a: unknown[]) => save(...a), saveLineupEdit: vi.fn(), saveTasksEdit: vi.fn() }));
const nights = vi.fn();
const upcoming = vi.fn();
vi.mock('@/lib/services/nightsNeeds', () => ({ setNightsNeed: (...a: unknown[]) => nights(...a), upcomingNights: (...a: unknown[]) => upcoming(...a) }));
const appToast = vi.fn();
const dismiss = vi.fn();
vi.mock('@/lib/appToast', () => ({ showAppToast: (...a: unknown[]) => appToast(...a), dismissAppToast: (id?: string) => id && dismiss(id) }));
vi.mock('@/lib/services/rehearsalSkip', () => ({ moveRehearsalDateOnly: vi.fn() }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => null }));
vi.mock('@/lib/haptics', () => ({ haptic: { confirm: vi.fn(), tap: vi.fn() } }));
const sync = vi.fn(async (_b: string) => true);
vi.mock('@/lib/gigNeeds', async (real) => ({ ...(await real<typeof import('@/lib/gigNeeds')>()), syncGigNeeds: (b: string) => sync(b) }));

import { useOverviewEdit } from '../useOverviewEdit';

const onToast = vi.fn();
const setup = (notNeeded?: string[]) =>
  renderHook(() => {
    const [event, setEvent] = useState({ eventId: 'e1', band_id: 'b1', title: 'Friday at Harbor Bar', seriesId: 's1', notNeeded } as any);
    const api = useOverviewEdit({ event, kind: 'gig' as any, openedAs: null, onPatched: (p) => setEvent((e: any) => ({ ...e, ...p })), onToast, reloadMembers: vi.fn() });
    return { api, event, refresh: (notNeeded: string[]) => setEvent((e: any) => ({ ...e, notNeeded })) };
  });
const edits = () => save.mock.calls.map((c) => c[1]);

beforeEach(() => {
  let toasts = 0;
  appToast.mockReset().mockImplementation(() => `t${++toasts}`);
  dismiss.mockReset();
  upcoming.mockReset().mockResolvedValue(['e1', 'e2', 'e3']);
  nights.mockReset().mockImplementation(async (ids: string[]) => ({ changed: ids, failed: [] }));
  onToast.mockReset();
  save.mockReset().mockImplementation(async (_id: string, e: { updates: { not_needed: string[] } }) => ({ error: null, row: { not_needed: e.updates.not_needed } }));
});

// The walk: adding it counts for the next gigs of the kind too, and that is said where it happens.
describe('what is added here is for the next ones too', () => {
  const said = 'Your next gigs of this kind will ask for it too.';
  beforeEach(() => localStorage.clear());

  it('the band’s choices are read when the page opens', () => {
    setup();
    expect(sync).toHaveBeenCalledWith('b1');
  });

  it('added: it says so, once; skipped or taken back: it doesn’t', async () => {
    const { result } = setup(['rider', 'contract']);
    await act(async () => void (await result.current.api.saveNeeded('rider', true)));
    expect(onToast).toHaveBeenCalledWith(said, 'info');
    onToast.mockReset();
    await act(async () => void (await result.current.api.saveNeeded('rider', false)));
    await act(async () => void (await result.current.api.saveNeeded('rider', true)));
    expect(onToast).not.toHaveBeenCalled();
  });
});

describe('leaving a check out', () => {
  it('shows at once, says it only on the row, and what was there before goes with it', async () => {
    const { result } = setup();
    let done!: Promise<unknown>;
    act(() => void (done = result.current.api.saveNeeded('rider', false)));
    expect(result.current.event.notNeeded).toEqual(['rider']);
    await act(async () => expect(await done).toBe(true));
    expect(edits()).toEqual([{ updates: { not_needed: ['rider'] }, opened: { not_needed: [] } }]);
    expect(onToast).not.toHaveBeenCalled();
  });

  it('two taps in a row: sent in order, the second over the first, and neither is lost on screen', async () => {
    let first!: (v: unknown) => void;
    save.mockImplementationOnce(() => new Promise((r) => (first = r)));
    const { result } = setup();
    let both!: Promise<unknown[]>;
    act(() => void (both = Promise.all([result.current.api.saveNeeded('rider', false), result.current.api.saveNeeded('contract', false)])));
    expect(result.current.event.notNeeded).toEqual(['rider', 'contract']);
    await act(async () => void (await Promise.resolve()));
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => {
      first({ error: null, row: { not_needed: ['rider'] } });
      await both;
    });
    expect(result.current.event.notNeeded).toEqual(['rider', 'contract']);
    expect(edits()[1]).toEqual({ updates: { not_needed: ['rider', 'contract'] }, opened: { not_needed: ['rider'] } });
  });

  it('not saved: only that check goes back, and it says so', async () => {
    save.mockResolvedValueOnce({ error: new Error('no') });
    const { result } = setup(['contract']);
    await act(async () => expect(await result.current.api.saveNeeded('rider', false)).toBe(false));
    expect(result.current.event.notNeeded).toEqual(['contract']);
    expect(onToast).toHaveBeenCalledWith(expect.any(String), 'error');
  });

  it('no signal: kept, and it says it goes out later', async () => {
    save.mockResolvedValueOnce({ error: null, offline: true });
    const { result } = setup(['rider']);
    await act(async () => expect(await result.current.api.saveNeeded('rider', true)).toBe(true));
    expect(result.current.event.notNeeded).toEqual([]);
    expect(onToast).toHaveBeenCalledWith('Saved offline · Will sync when connected', 'info');
  });

  it('another admin left one out meanwhile: shown as the server has it', async () => {
    save.mockResolvedValueOnce({ error: null, row: { not_needed: ['lyrics', 'rider'] } });
    const { result } = setup();
    await act(async () => void (await result.current.api.saveNeeded('rider', false)));
    expect(result.current.event.notNeeded).toEqual(['rider', 'lyrics']);
  });
});

describe('on all the upcoming nights of a residency', () => {
  it('Undo is for the nights that tap changed, never for one skipped before', async () => {
    nights.mockResolvedValueOnce({ changed: ['e1', 'e3'], failed: [] });
    const { result } = setup();
    await act(async () => expect(await result.current.api.saveNeeded('rider', false, 'upcoming')).toBe(true));
    expect(upcoming).toHaveBeenCalledWith('s1', 'b1', 'e1');
    expect(result.current.event.notNeeded).toEqual(['rider']);
    await act(async () => void (await result.current.api.saveNeeded('rider', true, 'undo')));
    expect(nights.mock.calls[1]).toEqual([['e1', 'e3'], 'rider', true]);
    expect(result.current.event.notNeeded).toEqual([]);
  });

  it('another night was not saved: says how many, and Try again sends only those', async () => {
    nights.mockResolvedValueOnce({ changed: ['e1', 'e3'], failed: ['e2'] });
    const { result } = setup();
    await act(async () => expect(await result.current.api.saveNeeded('rider', false, 'upcoming')).toBe('some'));
    expect(result.current.event.notNeeded).toEqual(['rider']);
    const [text, type, action] = appToast.mock.calls[0];
    expect([text, type, action.label]).toEqual(['Not saved on 1 of 3 nights.', 'error', 'Try again']);
    await act(async () => void (await action.onClick()));
    expect(nights.mock.calls[1]).toEqual([['e2'], 'rider', false]);
    expect(appToast).toHaveBeenLastCalledWith('Saved on every night.', 'success');
    await act(async () => void (await result.current.api.saveNeeded('rider', true, 'undo')));
    expect([...nights.mock.calls[2][0]].sort()).toEqual(['e1', 'e2', 'e3']);
  });

  it('this night was not saved, or the nights could not be read: not shown as skipped', async () => {
    nights.mockResolvedValueOnce({ changed: ['e2'], failed: ['e1', 'e3'] });
    const { result } = setup();
    await act(async () => expect(await result.current.api.saveNeeded('rider', false, 'upcoming')).toBe(false));
    expect(result.current.event.notNeeded).toEqual([]);
    expect(onToast).toHaveBeenLastCalledWith('Not saved on 2 of 3 nights.', 'error');
    upcoming.mockRejectedValueOnce(new Error('offline'));
    await act(async () => expect(await result.current.api.saveNeeded('rider', false, 'upcoming')).toBe(false));
    expect(result.current.event.notNeeded).toEqual([]);
  });

  it('an Undo that failed keeps its nights: the next one takes them all back', async () => {
    const { result } = setup();
    await act(async () => void (await result.current.api.saveNeeded('rider', false, 'upcoming')));
    nights.mockResolvedValueOnce({ changed: [], failed: ['e1', 'e2', 'e3'] });
    await act(async () => expect(await result.current.api.saveNeeded('rider', true, 'undo')).toBe(false));
    expect(result.current.event.notNeeded).toEqual(['rider']);
    await act(async () => expect(await result.current.api.saveNeeded('rider', true, 'undo')).toBe(true));
    expect([...nights.mock.calls[2][0]].sort()).toEqual(['e1', 'e2', 'e3']);
    expect(result.current.event.notNeeded).toEqual([]);
  });

  it('Undo calls off the "Try again" still on screen: it can’t skip those nights again', async () => {
    nights.mockResolvedValueOnce({ changed: ['e1', 'e3'], failed: ['e2'] });
    const { result } = setup();
    await act(async () => void (await result.current.api.saveNeeded('rider', false, 'upcoming')));
    await act(async () => void (await result.current.api.saveNeeded('rider', true, 'undo')));
    expect(dismiss).toHaveBeenCalledWith('t1');
    await act(async () => void (await appToast.mock.calls[0][2].onClick()));
    expect(nights).toHaveBeenCalledTimes(2);
  });

  it('…and so does Bring back on the page opened again', async () => {
    nights.mockResolvedValueOnce({ changed: ['e1', 'e3'], failed: ['e2'] });
    const first = setup();
    await act(async () => void (await first.result.current.api.saveNeeded('rider', false, 'upcoming')));
    first.unmount();
    const again = setup(['rider']);
    await act(async () => void (await again.result.current.api.saveNeeded('rider', true, 'upcoming')));
    await act(async () => void (await appToast.mock.calls[0][2].onClick()));
    expect(nights).toHaveBeenCalledTimes(2);
  });

  it('Undo while "Try again" is on its way waits for it, and takes those nights back too', async () => {
    nights.mockResolvedValueOnce({ changed: ['e1', 'e3'], failed: ['e2'] });
    const { result } = setup();
    await act(async () => void (await result.current.api.saveNeeded('rider', false, 'upcoming')));
    let land!: (v: unknown) => void;
    nights.mockImplementationOnce(() => new Promise((r) => (land = r)));
    await act(async () => {
      const retry = appToast.mock.calls[0][2].onClick();
      await Promise.resolve();
      const undo = result.current.api.saveNeeded('rider', true, 'undo');
      await Promise.resolve();
      land({ changed: ['e2'], failed: [] });
      await Promise.all([retry, undo]);
    });
    expect([...nights.mock.calls[2][0]].sort()).toEqual(['e1', 'e2', 'e3']);
  });

  it('this night failed, others went in: Skip again on all, and Undo takes back both', async () => {
    nights.mockResolvedValueOnce({ changed: ['e2'], failed: ['e1', 'e3'] }).mockResolvedValueOnce({ changed: ['e1', 'e3'], failed: [] });
    const { result } = setup();
    await act(async () => void (await result.current.api.saveNeeded('rider', false, 'upcoming')));
    await act(async () => void (await result.current.api.saveNeeded('rider', false, 'upcoming')));
    await act(async () => void (await result.current.api.saveNeeded('rider', true, 'undo')));
    expect([...nights.mock.calls[2][0]].sort()).toEqual(['e1', 'e2', 'e3']);
  });

  it('the list refreshed while it was saving: still shown as skipped once saved', async () => {
    let land!: (v: unknown) => void;
    nights.mockImplementationOnce(() => new Promise((r) => (land = r)));
    const { result } = setup();
    await act(async () => {
      const saving = result.current.api.saveNeeded('rider', false, 'upcoming');
      await new Promise((r) => setTimeout(r));
      result.current.refresh([]);
      land({ changed: ['e1', 'e2', 'e3'], failed: [] });
      await saving;
    });
    expect(result.current.event.notNeeded).toEqual(['rider']);
  });

  it('another admin left one out on this night while it was saving: theirs shows too', async () => {
    let land!: (v: unknown) => void;
    nights.mockImplementationOnce(() => new Promise((r) => (land = r)));
    const { result } = setup();
    let saving!: Promise<unknown>;
    act(() => void (saving = result.current.api.saveNeeded('rider', false, 'upcoming')));
    await act(async () => void (await new Promise((r) => setTimeout(r))));
    act(() => result.current.refresh(['contract']));
    await act(async () => {
      land({ changed: ['e1', 'e2', 'e3'], failed: [] });
      await saving;
    });
    expect([...result.current.event.notNeeded].sort()).toEqual(['contract', 'rider']);
  });

  it('"Try again" on its way from a page since closed: Bring back on the one opened again lands after it', async () => {
    nights.mockResolvedValueOnce({ changed: ['e1', 'e3'], failed: ['e2'] });
    const first = setup();
    await act(async () => void (await first.result.current.api.saveNeeded('rider', false, 'upcoming')));
    let land!: (v: unknown) => void;
    nights.mockImplementationOnce(() => new Promise((r) => (land = r)));
    act(() => void appToast.mock.calls[0][2].onClick());
    await act(async () => void (await new Promise((r) => setTimeout(r))));
    first.unmount();
    const again = setup(['rider']);
    await act(async () => {
      const back = again.result.current.api.saveNeeded('rider', true, 'upcoming');
      await new Promise((r) => setTimeout(r));
      expect(nights).toHaveBeenCalledTimes(2);
      land({ changed: ['e2'], failed: [] });
      await back;
    });
    expect(nights.mock.calls[2]).toEqual([['e1', 'e2', 'e3'], 'rider', true]);
  });

  it('Undo tapped while the skip is still being saved: the check never goes back to skipped', async () => {
    let land!: (v: unknown) => void;
    let landUndo!: (v: unknown) => void;
    nights.mockImplementationOnce(() => new Promise((r) => (land = r))).mockImplementationOnce(() => new Promise((r) => (landUndo = r)));
    const { result } = setup();
    let undo!: Promise<unknown>;
    act(() => void result.current.api.saveNeeded('rider', false, 'upcoming'));
    await act(async () => void (await new Promise((r) => setTimeout(r))));
    act(() => void (undo = result.current.api.saveNeeded('rider', true, 'undo')));
    await act(async () => {
      land({ changed: ['e1', 'e2', 'e3'], failed: [] });
      await new Promise((r) => setTimeout(r));
    });
    expect(nights).toHaveBeenCalledTimes(2);
    expect(result.current.event.notNeeded).toEqual([]);
    await act(async () => {
      landUndo({ changed: ['e1', 'e2', 'e3'], failed: [] });
      await undo;
    });
    expect(result.current.event.notNeeded).toEqual([]);
  });

  it('a skip still being saved from a page since closed: Bring back on the one opened again waits for it', async () => {
    let land!: (v: unknown) => void;
    nights.mockImplementationOnce(() => new Promise((r) => (land = r)));
    const first = setup();
    act(() => void first.result.current.api.saveNeeded('rider', false, 'upcoming'));
    await act(async () => void (await new Promise((r) => setTimeout(r))));
    first.unmount();
    const again = setup(['rider']);
    await act(async () => {
      const back = again.result.current.api.saveNeeded('rider', true, 'upcoming');
      await new Promise((r) => setTimeout(r));
      expect(nights).toHaveBeenCalledTimes(1);
      land({ changed: ['e1', 'e2', 'e3'], failed: [] });
      await back;
    });
    expect(nights).toHaveBeenCalledTimes(2);
  });
});
