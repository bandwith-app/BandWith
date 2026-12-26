// Dec 20 feedback, block 8 (cases 260, 261), the real hook under the real
// screen: each editor saves over what it opened with, a failed "Use mine" says
// so in its sheet, and "Layout deleted" goes once the layout is back.
import React from 'react';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor, act } from '@testing-library/react';
import { useEventStage } from '../useEventStage';
import { RiderStageContent } from '../RiderStage';
import { StageConflictSheet } from '../StageConflict';

const svc = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), auth: { getUser: vi.fn(async () => ({ data: { user: { id: 'me' } } })) } }));
vi.mock('@/lib/supabase', () => ({ supabase: svc }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), confirm: vi.fn(), selection: vi.fn(), success: vi.fn(), warning: vi.fn() } }));
vi.mock('@/lib/services/bandStage', () => ({
  getBandStage: vi.fn(async () => ({ data: null, error: null, available: true, mixes: true })),
  getBandTerms: vi.fn(async () => ({ data: '', error: null })),
  saveBandStage: vi.fn(),
}));

const plot = (id: string, name: string) => ({ id, name, width_m: 7.3, depth_m: 4.9, items: [{ id: `${id}i`, kind: 'player', code: 'DR', label: 'Drums', x: 0.5, y: 0.2 }] });
let db: Record<string, any>;
let offline = false;
/** The next save lands, but its reply never comes back. */
let lose = false;
/** Held, a save's reply waits for it. */
let hold: Promise<void> | null = null;
/** Marta, on her own device. */
const marta = (patch: object) => {
  db = { ...db, ...patch, revision: db.revision + 1, updated_by: 'marta' };
};

beforeEach(() => {
  // Nothing left waiting by the test before; who is signed in is known.
  localStorage.clear();
  setOfflineQueueUser('u-1');
  offline = false;
  lose = false;
  hold = null;
  db = {
    plots: [plot('a', 'Full band'), plot('b', 'Trio')], inputs: [], input_details: {}, plot_extras: {}, monitor_mixes: [], show_info: {},
    mixer: 'XR18', band_brings: ['PA'], venue_provides: ['Power'], venue_agreed: false, revision: 5, agreed_reset_at: null, updated_by: 'me',
  };
  svc.from.mockImplementation(() => {
    const q: any = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { ...db }, error: null }) };
    return q;
  });
  // An error the server answers with. With no answer at all the save waits on the device (useEventStage.b8, keptActions).
  svc.rpc.mockImplementation(async (fn: string, args: any) => {
    if (fn !== 'bw_save_event_stage') return { data: null, error: null };
    if (offline) return { data: null, error: { message: 'refused', code: 'P0001' } };
    if (args.p_expected !== db.revision) return { data: { saved: false, stage: db, by: db.updated_by, by_name: 'Marta R' }, error: null };
    db = { ...db, ...args.p_stage, revision: db.revision + 1, updated_by: 'me' };
    if (lose) {
      lose = false;
      return { data: null, error: { message: 'refused', code: 'P0001' } };
    }
    const reply = { data: { saved: true, revision: db.revision, stage: db }, error: null };
    await hold;
    return reply;
  });
});

const LEO = { name: 'Leo M.', instrument: 'drums' };
const ANA = { name: 'Ana P.', instrument: 'bass' };
function App({ lineup = [] }: { lineup?: { name: string; instrument: string }[] }) {
  const state = useEventStage({ eventId: 'g', bandId: 'b', eventTitle: 'Gig', lineup, isAdmin: true });
  return state.saved ? <RiderStageContent state={state} isAdmin eventTitle="Gig" people={[]} canEditPlot layout="stack" /> : null;
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const button = (name: string) => screen.getAllByRole('button', { name })[0];
const click = async (name: string) => {
  await act(async () => { fireEvent.click(button(name)); });
  await settle();
};
const question = () => screen.queryByRole('dialog', { name: /changed the stage|changed on another screen/ });
/** The question closes with an animation. */
const gone = () => waitFor(() => expect(question()).toBeNull());
const saveBrings = async (value: string) => {
  await click('Edit who brings what');
  const sheet = screen.getByRole('dialog', { name: 'Who brings what' });
  fireEvent.change(within(sheet).getByRole('textbox', { name: /BAND BRINGS/ }), { target: { value } });
  await act(async () => { fireEvent.click(within(sheet).getByRole('button', { name: 'SAVE' })); });
  await settle();
};
const open = async (lineup?: { name: string; instrument: string }[]) => {
  const view = render(<App lineup={lineup} />);
  await waitFor(() => button('Edit the stage plot'));
  return view;
};
const renameInPlotEditor = async (name: string) => {
  await click('Edit the stage plot');
  fireEvent.change(screen.getByRole('textbox', { name: 'Layout name' }), { target: { value: name } });
};

describe('260: unsaved plot changes open, sheets saved on top', () => {
  it('after a conflict, a sheet opened again saves without asking', async () => {
    await open();
    await renameInPlotEditor('Big');
    marta({ mixer: 'X32' });
    await saveBrings('PA\nLights');
    expect(question()).not.toBeNull();
    await click('Keep theirs');
    await saveBrings('PA\nAmps');
    await gone();
    expect(db.band_brings).toEqual(['PA', 'Amps']);
    // Nor about my own save, the next time.
    await saveBrings('PA\nAmps\nLights');
    await gone();
    expect(db.band_brings).toEqual(['PA', 'Amps', 'Lights']);
    expect(db.mixer).toBe('X32');
  });

  it('a sheet saved with nobody else around leaves the plot editor saving without a question', async () => {
    await open();
    await renameInPlotEditor('Big');
    await saveBrings('PA\nLights');
    await click('SAVE PLOT');
    await gone();
    expect(db.plots[0].name).toBe('Big');
    expect(db.band_brings).toEqual(['PA', 'Lights']);
  });
});

describe("260: my sheet's save never moves the plot editor past another admin's layout", () => {
  const keys = { id: 'keys', kind: 'player', code: 'KY', label: 'Keys', x: 0.1, y: 0.4 };
  /** Marta moves the drums and adds keys on the layout I have open. */
  const martaMovesDrums = () => {
    const full = plot('a', 'Full band');
    marta({ plots: [{ ...full, items: [{ ...full.items[0], x: 0.9 }, keys] }, plot('b', 'Trio')] });
  };
  /** SAVE PLOT asks, and her layout stays, whether I then decide or not. */
  const savePlotKeepsHers = async () => {
    await click('SAVE PLOT');
    expect(question()).not.toBeNull();
    expect(db.plots[0].items).toMatchObject([{ label: 'Drums', x: 0.9 }, { label: 'Keys', x: 0.1 }]);
    await click('Keep theirs');
    expect(db.plots[0].items).toMatchObject([{ label: 'Drums', x: 0.9 }, { label: 'Keys', x: 0.1 }]);
  };

  it('a sheet saved with nothing changed', async () => {
    await open();
    await renameInPlotEditor('Big');
    martaMovesDrums();
    await saveBrings('PA');
    await gone();
    await savePlotKeepsHers();
  });

  it('a sheet retried after a lost reply', async () => {
    await open();
    await renameInPlotEditor('Big');
    lose = true;
    await saveBrings('PA\nLights');
    martaMovesDrums();
    const sheet = screen.getByRole('dialog', { name: 'Who brings what' });
    await act(async () => { fireEvent.click(within(sheet).getByRole('button', { name: 'Try again' })); });
    await settle();
    await gone();
    await savePlotKeepsHers();
  });
});

describe("260: my sheet's save and my own layout, as this screen wrote it", () => {
  // A riser added before a wedge: stored apart, it reads back after it.
  it('retried after a lost reply, leaves SAVE PLOT saving without a question', async () => {
    await open();
    await click('Edit the stage plot');
    const gear = within(screen.getByRole('group', { name: 'Add gear' }));
    await act(async () => { fireEvent.click(gear.getByRole('button', { name: 'Riser' })); });
    await act(async () => { fireEvent.click(gear.getByRole('button', { name: 'Wedge' })); });
    await click('SAVE PLOT');
    await renameInPlotEditor('Big');
    lose = true;
    await saveBrings('PA\nLights');
    const sheet = screen.getByRole('dialog', { name: 'Who brings what' });
    await act(async () => { fireEvent.click(within(sheet).getByRole('button', { name: 'Try again' })); });
    await settle();
    await click('SAVE PLOT');
    await gone();
    expect(db.plots[0].name).toBe('Big');
  });
});

describe('260: a save with no sheet open leaves nothing behind for the next one', () => {
  const savePlotAs = async (name: string) => {
    await renameInPlotEditor(name);
    await click('SAVE PLOT');
  };

  it('BUILD FROM LINEUP, the plot, then the lineup changes: no question about my own saves', async () => {
    const view = await open([LEO]);
    await click('BUILD FROM LINEUP');
    await savePlotAs('Big');
    view.rerender(<App lineup={[LEO, ANA]} />);
    await settle();
    await click('KEEP THIS LIST');
    await gone();
    expect(db.revision).toBe(8);
  });

  it('the same after a sheet closed while it was still saving', async () => {
    const view = await open([LEO]);
    await click('BUILD FROM LINEUP');
    let reply = () => {};
    hold = new Promise((done) => { reply = done; });
    await saveBrings('PA\nLights');
    const sheet = screen.getByRole('dialog', { name: 'Who brings what' });
    await act(async () => { fireEvent.click(within(sheet).getAllByRole('button', { name: 'Close' })[0]); });
    await settle();
    hold = null;
    reply();
    await settle();
    await savePlotAs('Big');
    view.rerender(<App lineup={[LEO, ANA]} />);
    await settle();
    await click('KEEP THIS LIST');
    await gone();
    expect(db.revision).toBe(9);
  });

  it('the same after "Use mine" of a BUILD FROM LINEUP', async () => {
    const view = await open([LEO]);
    marta({ mixer: 'X32' });
    await click('BUILD FROM LINEUP');
    await click('Use mine');
    await gone();
    await savePlotAs('Big');
    view.rerender(<App lineup={[LEO, ANA]} />);
    await settle();
    await click('KEEP THIS LIST');
    await gone();
    expect(db.mixer).toBe('X32');
  });
});

describe('260: "Use mine" that fails', () => {
  it('says so inside the sheet, with Try again, which saves', async () => {
    await open();
    marta({ mixer: 'X32' });
    await saveBrings('PA\nLights');
    offline = true;
    await click('Use mine');
    const alert = within(question()!).getByRole('alert');
    expect(alert.textContent).toContain('Could not save the changes.');
    offline = false;
    await act(async () => { fireEvent.click(within(alert).getByRole('button', { name: 'Try again' })); });
    await settle();
    await gone();
    expect(db.band_brings).toEqual(['PA', 'Lights']);
  });

  it('a newer change met by "Use mine" asks anew, with no old error', async () => {
    await open();
    marta({ mixer: 'X32' });
    await saveBrings('PA\nLights');
    offline = true;
    await click('Use mine');
    offline = false;
    marta({ mixer: 'SQ5' });
    await click('Use mine');
    expect(question()).not.toBeNull();
    expect(within(question()!).queryByRole('alert')).toBeNull();
  });
});

describe('260: a suggestion nobody edited, met by a saved stage', () => {
  const side = (mixer: string) => ({ plots: [], inputs: [], mixer, bandBrings: [], venueProvides: [], venueAgreed: false });
  const ask = (mineChanged: string[]) => {
    const conflict = { mine: side(''), theirs: side('X32'), mineChanged, byName: 'Marta R', by: 'marta', byMe: false, revision: 1 };
    render(<StageConflictSheet conflict={conflict as never} busy={false} onClose={vi.fn()} onUseMine={vi.fn()} onUseTheirs={vi.fn()} />);
  };
  it('has nothing of mine to use: only theirs is offered', () => {
    ask([]);
    expect(screen.queryByRole('button', { name: 'Use mine' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Keep theirs' })).not.toBeNull();
  });
  it('one thing edited: mine is offered', () => {
    ask(['mixer']);
    expect(screen.queryByRole('button', { name: 'Use mine' })).not.toBeNull();
  });
});

describe('261 and 314: the plot comes back into view after a tap at the bottom of its editor', () => {
  const seen = vi.fn();
  beforeEach(() => {
    seen.mockClear();
    Element.prototype.scrollIntoView = function (this: Element) { seen(this.closest('section')?.getAttribute('aria-label')); };
  });
  it('Delete layout: with "Layout deleted" and Undo', async () => {
    await open();
    await click('Edit the stage plot');
    expect(seen).not.toHaveBeenCalled();
    await click('DELETE LAYOUT');
    expect(screen.queryByText('Layout deleted')).not.toBeNull();
    expect(seen.mock.calls).toEqual([['Stage plot']]);
  });
  it('scrolls to a box that is always laid out: the head is empty, and hidden, with one layout left', async () => {
    const hidden = vi.fn();
    Element.prototype.scrollIntoView = function (this: Element) { hidden(this.className.includes('empty:hidden') && !this.childNodes.length); };
    await open();
    await click('Edit the stage plot');
    await click('DELETE LAYOUT');
    expect(hidden.mock.calls).toEqual([[false]]);
  });
  it('New layout: with its name', async () => {
    await open();
    await click('Edit the stage plot');
    await click('+ NEW LAYOUT');
    expect(seen.mock.calls).toEqual([['Stage plot']]);
  });
});

describe('261: "Layout deleted" and the layout coming back', () => {
  it('goes once "Use mine" has put the layout back', async () => {
    await open();
    await click('Edit the stage plot');
    await click('DELETE LAYOUT');
    expect(screen.queryByText('Layout deleted')).not.toBeNull();
    marta({ mixer: 'X32' });
    await click('Undo');
    expect(question()).not.toBeNull();
    // Still offered: nothing is back yet.
    expect(screen.queryByText('Layout deleted')).not.toBeNull();
    await click('Use mine');
    expect(db.plots.map((p: any) => p.name).sort()).toEqual(['Full band', 'Trio']);
    expect(screen.queryByText('Layout deleted')).toBeNull();
  });
});
