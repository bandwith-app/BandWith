/**
 * Block 8 "Stage and rider" (Dec 20 feedback 257, 258, 259, 260, 261, 314)
 * on the Rider & stage page. The venue sees the same stage the band sees:
 * - 257: a sheet whose save fails keeps what I typed, says so inside the
 *   sheet and offers Try again above Save.
 * - 258: sharing the link first saves the suggested stage.
 * - 259: a change after the venue agreed is said, with Send the new version.
 * - 260: the other admin's change is shown before mine is written.
 * - 261: Delete layout has Undo; New layout and the other tabs ask before
 *   dropping a half-finished edit.
 * - 314: a new layout gets its own name.
 */
import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within, waitFor, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), confirm: vi.fn(), selection: vi.fn(), success: vi.fn(), warning: vi.fn() } }));

import { AboveButtonHome, AboveButtonSlot } from '@/app/components/bw/AboveButton';
import { RiderStageContent, RiderStageScreen } from '../RiderStage';
import { RiderStageCard } from '../RiderParts';
import type { EventStageState } from '../useEventStage';
import type { EventRider } from '@/lib/services/eventStage';
import type { StageData, StagePlot } from '@/lib/stagePlot';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const FULL: StagePlot = { id: 'plot-full', name: 'Full band', widthM: 7.3, depthM: 4.9, items: [{ id: 'dr', kind: 'player', code: 'DR', label: 'Drums', x: 0.5, y: 0.2 }] };
const TRIO: StagePlot = { id: 'plot-trio', name: 'Trio', widthM: 4.9, depthM: 3.7, items: [{ id: 'vx', kind: 'player', code: 'VX', label: 'Lead vox', x: 0.5, y: 0.6 }] };
const base: StageData = {
  plots: [FULL, TRIO],
  inputs: [],
  mixer: 'XR18',
  bandBrings: ['PA'],
  venueProvides: ['Power 2× 20A'],
  venueAgreed: false,
  showInfo: { contactName: 'Leo M.' },
};
const rider: EventRider = { id: 'r1', title: 'Technical rider', version: 3, status: 'viewed', sentAt: '2026-12-01T15:00:00Z', viewedAt: null, answer: null };

const stateWith = (stage: StageData | null, more: Partial<EventStageState> = {}) =>
  ({
    stage,
    rider: null,
    isSuggestion: false,
    lineup: [],
    loading: false,
    error: null,
    units: 'imperial',
    save: vi.fn(async () => true),
    createRider: vi.fn(),
    shareRiderPdf: vi.fn(),
    shareRiderLink: vi.fn(async () => 'shared'),
    ...more,
  }) as unknown as EventStageState;

/**
 * As useEventStage behaved: a failed save puts the stage back as it was
 * (a new object), and the page underneath shows its own error.
 */
function FailingHarness({ initial, save }: { initial: StageData; save: (next: StageData) => Promise<boolean> }) {
  const [stage, setStage] = useState(initial);
  const state = stateWith(stage, {
    save: async (next: StageData) => {
      const prev = stage;
      setStage(next);
      const ok = await save(next);
      if (!ok) setStage({ ...prev });
      return ok;
    },
  });
  return <RiderStageContent state={state} isAdmin eventTitle="Rooftop Session" people={[]} canEditPlot layout="stack" />;
}

/** The page with a stage that saves (or not) like the real one. */
function Harness({ initial, save }: { initial: StageData; save: (next: StageData, from?: StageData | null) => Promise<boolean> }) {
  const [stage, setStage] = useState(initial);
  const state = stateWith(stage, {
    save: async (next: StageData, from?: StageData | null) => {
      const ok = await save(next, from);
      if (ok) setStage(next);
      return ok;
    },
  });
  return <RiderStageContent state={state} isAdmin eventTitle="Rooftop Session" people={[]} canEditPlot layout="stack" />;
}

describe('260: an editor saves with the stage it opened with', () => {
  it('another admin\'s change arriving while the sheet is open is not counted as mine', async () => {
    const save = vi.fn(async (_n: StageData, _from?: StageData | null) => true);
    let push: (s: StageData) => void = () => {};
    function Live() {
      const [stage, setStage] = useState(base);
      push = setStage;
      const state = stateWith(stage, { save });
      return <RiderStageContent state={state} isAdmin eventTitle="Rooftop Session" people={[]} canEditPlot layout="stack" />;
    }
    render(<Live />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit who brings what' }));
    // Marta's save lands on screen (a conflict shows their stage).
    act(() => push({ ...base, mixer: 'X32' }));
    const sheet = screen.getByRole('dialog', { name: 'Who brings what' });
    fireEvent.change(within(sheet).getByRole('textbox', { name: /BAND BRINGS/ }), { target: { value: 'PA\nLights' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'SAVE' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0][1]).toMatchObject({ mixer: base.mixer });
  });
});

describe('257: a sheet that could not save keeps my text', () => {
  it('"Who brings what": the typed lines stay, with the error and Try again above Save in the sheet', async () => {
    const save = vi.fn(async (_n: StageData) => false);
    render(<FailingHarness initial={base} save={save} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit who brings what' }));
    const sheet = screen.getByRole('dialog', { name: 'Who brings what' });
    const brings = within(sheet).getByRole('textbox', { name: /BAND BRINGS/ });
    fireEvent.change(brings, { target: { value: 'PA\nDrums: Marta' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'SAVE' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    // Still open, still my text.
    const again = screen.getByRole('dialog', { name: 'Who brings what' });
    expect((within(again).getByRole('textbox', { name: /BAND BRINGS/ }) as HTMLTextAreaElement).value).toBe('PA\nDrums: Marta');
    const alert = within(again).getByRole('alert');
    expect(alert.textContent).toContain('Not saved. Your text is here.');
    const retry = within(again).getByRole('button', { name: 'Try again' });
    const saveBtn = within(again).getByRole('button', { name: 'SAVE' });
    // Try again sits above Save.
    expect(retry.compareDocumentPosition(saveBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(retry);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save.mock.calls[1][0]).toMatchObject({ bandBrings: ['PA', 'Drums: Marta'] });
  });

  it('"Day of show": the new contact stays after a failed save', async () => {
    const save = vi.fn(async (_n: StageData) => false);
    render(<FailingHarness initial={base} save={save} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit day of show' }));
    const sheet = screen.getByRole('dialog', { name: 'Day of show' });
    fireEvent.change(within(sheet).getByLabelText('Contact name'), { target: { value: 'Marta C.' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'SAVE' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const again = screen.getByRole('dialog', { name: 'Day of show' });
    expect((within(again).getByLabelText('Contact name') as HTMLInputElement).value).toBe('Marta C.');
    expect(within(again).getByRole('alert').textContent).toContain('Not saved. Your text is here.');
    expect(within(again).getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('the error goes when I change the text, and a saved sheet closes', async () => {
    let ok = false;
    const save = vi.fn(async (_n: StageData) => ok);
    render(<FailingHarness initial={base} save={save} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit who brings what' }));
    let sheet = screen.getByRole('dialog', { name: 'Who brings what' });
    fireEvent.change(within(sheet).getByRole('textbox', { name: /VENUE PROVIDES/ }), { target: { value: 'Power\nTwo wedges' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'SAVE' }));
    await waitFor(() => expect(within(screen.getByRole('dialog', { name: 'Who brings what' })).getByRole('alert')).toBeTruthy());
    sheet = screen.getByRole('dialog', { name: 'Who brings what' });
    ok = true;
    fireEvent.click(within(sheet).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Who brings what' })).toBeNull());
  });
});

describe('258: sharing the link saves the suggested stage first', () => {
  it('says "Stage saved. Link shared" when the stage was only a suggestion', async () => {
    const shareRiderLink = vi.fn(async () => 'shared');
    render(
      <RiderStageContent
        state={stateWith(base, { isSuggestion: true, rider, shareRiderLink } as Partial<EventStageState>)}
        isAdmin
        eventTitle="Rooftop Session"
        people={[]}
        canEditPlot
        layout="stack"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /SHARE LINK WITH THE VENUE/ }));
    await waitFor(() => expect(shareRiderLink).toHaveBeenCalled());
    expect(await screen.findByText('Stage saved. Link shared')).toBeTruthy();
  });
});

describe('259: "Venue agreed" holds for the version the venue agreed to', () => {
  it('a change after the agreement says so and offers to send the new version', async () => {
    const sendNewVersion = vi.fn(async () => 'shared');
    const agreedBefore: EventRider = { ...rider, answer: { answer: 'ok', version: 3, at: '2026-12-10T15:00:00Z', name: 'Dana W.', role: 'Venue manager', note: null } };
    render(
      <RiderStageContent
        state={stateWith({ ...base, venueAgreed: false }, { rider: agreedBefore, changedAfterAgreed: true, sendNewVersion } as Partial<EventStageState>)}
        isAdmin
        eventTitle="Rooftop Session"
        people={[]}
        canEditPlot
        layout="stack"
      />,
    );
    expect(screen.getAllByText('Changed after the venue agreed').length).toBeGreaterThan(0);
    // Never "agreed" for a stage the venue has not seen.
    expect(screen.queryByText('VENUE AGREED')).toBeNull();
    expect(screen.queryByText('LOOKS GOOD')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Send the new version' }));
    await waitFor(() => expect(sendNewVersion).toHaveBeenCalled());
  });

  it.each([['Brooklyn Bowl', 'The new version, to Brooklyn Bowl'], [undefined, 'The new version, to the venue']])('at the page’s foot what is sent, and to whom, stays beside Send, with the phone’s text enlarged too (%s)', (venueName, about) => {
    const agreedBefore: EventRider = { ...rider, answer: { answer: 'ok', version: 3, at: '2026-12-10T15:00:00Z', name: 'Dana W.', role: 'Venue manager', note: null } };
    const Page = () => {
      const [foot, setFoot] = React.useState<HTMLElement | null>(null);
      return (
        <AboveButtonHome>
          <main><AboveButtonSlot /></main>
          <RiderStageContent
            state={stateWith({ ...base, venueAgreed: false }, { rider: agreedBefore, changedAfterAgreed: true, sendNewVersion: vi.fn() } as Partial<EventStageState>)}
            isAdmin eventTitle="Rooftop Session" venueName={venueName} people={[]} canEditPlot layout="stack" foot={foot}
          />
          <footer ref={setFoot} />
        </AboveButtonHome>
      );
    };
    document.body.classList.add('bw-large-text');
    try {
      render(<Page />);
      expect(screen.getByRole('contentinfo').textContent).toBe(`${about}Send`);
      expect(screen.getByRole('main')).toHaveTextContent('');
    } finally {
      document.body.classList.remove('bw-large-text');
    }
  });

  it('the share icon at the top sends the new version too', async () => {
    const sendNewVersion = vi.fn(async () => 'shared');
    const shareRiderLink = vi.fn(async () => 'shared');
    render(
      <RiderStageScreen
        state={stateWith({ ...base, venueAgreed: false }, { rider, changedAfterAgreed: true, sendNewVersion, shareRiderLink } as Partial<EventStageState>)}
        isAdmin
        eventTitle="Rooftop Session"
        people={[]}
        canEditPlot
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Share rider link' }));
    await waitFor(() => expect(sendNewVersion).toHaveBeenCalled());
    expect(shareRiderLink).not.toHaveBeenCalled();
  });

  it('the gig overview card says so too', () => {
    const agreedBefore: EventRider = { ...rider, answer: { answer: 'ok', version: 3, at: '2026-12-10T15:00:00Z', name: 'Dana W.', role: 'Venue manager', note: null } };
    render(<RiderStageCard rider={agreedBefore} stage={base} changed onOpen={vi.fn()} />);
    expect(screen.getByText('Changed after the venue agreed')).toBeTruthy();
    expect(screen.queryByText(/Approved by/)).toBeNull();
  });

  it('while changed, the plain share link sends the new version (the old link shows the old answer)', async () => {
    const sendNewVersion = vi.fn(async () => 'shared');
    const shareRiderLink = vi.fn(async () => 'shared');
    const agreedBefore: EventRider = { ...rider, answer: { answer: 'ok', version: 3, at: '2026-12-10T15:00:00Z', name: 'Dana W.', role: 'Venue manager', note: null } };
    render(
      <RiderStageContent
        state={stateWith({ ...base, venueAgreed: false }, { rider: agreedBefore, changedAfterAgreed: true, sendNewVersion, shareRiderLink } as Partial<EventStageState>)}
        isAdmin
        eventTitle="Rooftop Session"
        people={[]}
        canEditPlot
        layout="stack"
      />,
    );
    fireEvent.click(screen.getAllByRole('button', { name: /SHARE LINK|^SHARE$/ })[0]);
    await waitFor(() => expect(sendNewVersion).toHaveBeenCalled());
    expect(shareRiderLink).not.toHaveBeenCalled();
  });
});

describe('260: two admins on the same stage', () => {
  const theirs: StageData = { ...base, mixer: 'X32', bandBrings: ['PA', 'Lights'] };
  const mine: StageData = { ...base, venueProvides: ['Power 2× 20A', 'Two wedges'] };
  it('the second save shows who changed it, with See both and Use mine', async () => {
    const resolveConflict = vi.fn(async () => true);
    render(
      <RiderStageContent
        state={stateWith(base, { conflict: { by: 'u-marta', byName: 'Marta Reyes', byMe: false, mine, theirs }, resolveConflict } as Partial<EventStageState>)}
        isAdmin
        eventTitle="Rooftop Session"
        people={[]}
        canEditPlot
        layout="stack"
      />,
    );
    const sheet = screen.getByRole('dialog', { name: 'Marta changed the stage' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'See both' }));
    // Both versions of what differs: Marta's mixer and list, my line.
    expect(within(sheet).getAllByText('X32').length).toBeGreaterThan(0);
    expect(within(sheet).getAllByText('XR18').length).toBeGreaterThan(0);
    expect(within(sheet).getAllByText(/Two wedges/).length).toBeGreaterThan(0);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Use mine' }));
    await waitFor(() => expect(resolveConflict).toHaveBeenCalledWith('mine'));
  });

  it('the plot editor left open under a sheet\'s conflict still asks over what changed meanwhile', async () => {
    let rev = 4;
    const calls: Array<[StageData, StageData | null | undefined, number | null | undefined]> = [];
    function Live() {
      const [conflict, setConflict] = useState<EventStageState['conflict']>(null);
      const state = stateWith(base, {
        conflict,
        storedRevision: () => rev,
        save: async (next: StageData, from?: StageData | null, expected?: number | null) => {
          calls.push([next, from, expected]);
          if (calls.length === 1) {
            setConflict({ by: 'u-marta', byName: 'Marta Reyes', byMe: false, mine, theirs });
            return false;
          }
          return true;
        },
        resolveConflict: async () => {
          // Keep theirs: the hook moves to Marta's revision.
          rev = 5;
          setConflict(null);
          return true;
        },
      } as Partial<EventStageState>);
      return <RiderStageContent state={state} isAdmin eventTitle="Rooftop Session" people={[]} canEditPlot layout="stack" />;
    }
    render(<Live />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit the stage plot' }));
    fireEvent.change(screen.getByLabelText('Layout name'), { target: { value: 'Full band XL' } });
    fireEvent.click(screen.getByRole('button', { name: 'Edit who brings what' }));
    const brings = screen.getByRole('dialog', { name: 'Who brings what' });
    fireEvent.change(within(brings).getByRole('textbox', { name: /BAND BRINGS/ }), { target: { value: 'PA\nLights' } });
    fireEvent.click(within(brings).getByRole('button', { name: 'SAVE' }));
    const sheet = await screen.findByRole('dialog', { name: 'Marta changed the stage' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Keep theirs' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Marta changed the stage' })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: /SAVE PLOT/ }));
    await waitFor(() => expect(calls.length).toBe(2));
    // Over the revision the editor opened with, not Marta's: the server asks.
    expect(calls[1][2]).toBe(4);
  });

  it('a conflict from a sheet keeps unsaved plot changes open', async () => {
    function Live() {
      const [conflict, setConflict] = useState<EventStageState['conflict']>(null);
      const state = stateWith(base, {
        conflict,
        save: async () => {
          setConflict({ by: 'u-marta', byName: 'Marta Reyes', byMe: false, mine, theirs });
          return false;
        },
        resolveConflict: async () => {
          setConflict(null);
          return true;
        },
      } as Partial<EventStageState>);
      return <RiderStageContent state={state} isAdmin eventTitle="Rooftop Session" people={[]} canEditPlot layout="stack" />;
    }
    render(<Live />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit the stage plot' }));
    fireEvent.change(screen.getByLabelText('Layout name'), { target: { value: 'Full band XL' } });
    fireEvent.click(screen.getByRole('button', { name: 'Edit who brings what' }));
    const brings = screen.getByRole('dialog', { name: 'Who brings what' });
    fireEvent.change(within(brings).getByRole('textbox', { name: /BAND BRINGS/ }), { target: { value: 'PA\nLights' } });
    fireEvent.click(within(brings).getByRole('button', { name: 'SAVE' }));
    const sheet = await screen.findByRole('dialog', { name: 'Marta changed the stage' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Use mine' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Marta changed the stage' })).toBeNull());
    expect((screen.getByLabelText('Layout name') as HTMLInputElement).value).toBe('Full band XL');
  });
});

describe('261 + 314: stage layouts change calmly', () => {
  const editFull = (save = vi.fn(async (_n: StageData, _from?: StageData | null) => true)) => {
    render(<Harness initial={base} save={save} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit the stage plot' }));
    return save;
  };

  it('Delete layout can be undone', async () => {
    const save = editFull();
    fireEvent.click(screen.getByRole('button', { name: /DELETE LAYOUT/ }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect((save.mock.calls[0][0] as StageData).plots.map((p) => p.name)).toEqual(['Trio']);
    expect(await screen.findByText('Layout deleted')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect((save.mock.calls[1][0] as StageData).plots.map((p) => p.name)).toEqual(['Full band', 'Trio']);
  });

  it('+ New layout with a half-finished rename asks first and saves nothing by itself', async () => {
    const save = editFull();
    fireEvent.change(screen.getByLabelText('Layout name'), { target: { value: 'Full ba' } });
    fireEvent.click(screen.getByRole('button', { name: '+ NEW LAYOUT' }));
    const ask = await screen.findByRole('dialog', { name: 'Save your changes?' });
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(within(ask).getByRole('button', { name: /Discard/i }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const names = (save.mock.calls[0][0] as StageData).plots.map((p) => p.name);
    // The rename was dropped; the new layout has its own name (314).
    expect(names).toEqual(['Full band', 'Trio', 'Trio 2']);
    expect((screen.getByLabelText('Layout name') as HTMLInputElement).value).toBe('Trio 2');
  });

  it('260: after Save from "Save your changes?", the next layout starts from the saved stage', async () => {
    const save = editFull(vi.fn(async (_n: StageData, _from?: StageData | null) => true));
    fireEvent.change(screen.getByLabelText('Layout name'), { target: { value: 'Full band XL' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Trio' }));
    const ask = await screen.findByRole('dialog', { name: 'Save your changes?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    await waitFor(() => expect((screen.getByLabelText('Layout name') as HTMLInputElement).value).toBe('Trio'));
    fireEvent.change(screen.getByLabelText('Layout name'), { target: { value: 'Trio acoustic' } });
    fireEvent.click(screen.getByRole('button', { name: /SAVE PLOT/ }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    // Mine is measured from the stage with Full band XL saved, not from before it.
    expect((save.mock.calls[1][1] as StageData).plots.map((p) => p.name)).toEqual(['Full band XL', 'Trio']);
  });

  it('the other layout tabs respond while editing', async () => {
    const save = editFull();
    fireEvent.click(screen.getByRole('tab', { name: 'Trio' }));
    expect((screen.getByLabelText('Layout name') as HTMLInputElement).value).toBe('Trio');
    // With a change on screen, it asks first.
    fireEvent.change(screen.getByLabelText('Layout name'), { target: { value: 'Trio acoustic' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Full band' }));
    const ask = await screen.findByRole('dialog', { name: 'Save your changes?' });
    fireEvent.click(within(ask).getByRole('button', { name: /Keep editing/i }));
    expect((screen.getByLabelText('Layout name') as HTMLInputElement).value).toBe('Trio acoustic');
    expect(save).not.toHaveBeenCalled();
  });

  it('314: a new layout gets the next free name, which I can change', async () => {
    const save = vi.fn(async (_n: StageData) => true);
    render(<Harness initial={{ ...base, plots: [FULL] }} save={save} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit the stage plot' }));
    fireEvent.click(screen.getByRole('button', { name: '+ NEW LAYOUT' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect((save.mock.calls[0][0] as StageData).plots.map((p) => p.name)).toEqual(['Full band', 'Trio']);
    await act(async () => {});
    // From Trio, the next one is "Trio 2".
    fireEvent.click(screen.getByRole('button', { name: '+ NEW LAYOUT' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect((save.mock.calls[1][0] as StageData).plots.map((p) => p.name)).toContain('Trio 2');
    const name = screen.getByLabelText('Layout name') as HTMLInputElement;
    expect(name.value).toBe('Trio 2');
    fireEvent.change(name, { target: { value: 'Trio unplugged' } });
    expect(name.value).toBe('Trio unplugged');
  });
});
