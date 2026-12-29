/**
 * Dec 20 feedback 23: what is typed in a rider sheet (day of show, monitor
 * mixes, who brings what) or a payout note asks before a tap outside loses
 * it, and a background refresh of the rider no longer resets it.
 * Dec 20 feedback 262: the top share icon confirms the link like the card's button.
 */
import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor, cleanup, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), confirm: vi.fn(), selection: vi.fn() } }));

import { RiderStageContent, RiderStageScreen } from '../RiderStage';
import { DayOfShowSheet } from '../DayOfShow';
import { MonitorMixesSheet } from '../MonitorMixes';
import { PayoutSheet } from '../../PayoutSheet';
import type { EventStageState } from '../useEventStage';
import type { StageData } from '@/lib/stagePlot';
import { APP_TOAST_EVENT, type AppToast } from '@/lib/appToast';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(cleanup);

const scrim = () => {
  const all = document.querySelectorAll('.bw-rail-sheet.bg-black\\/60');
  return all[all.length - 1] as HTMLElement;
};
const asked = (name = 'Save your changes?') => screen.findByRole('dialog', { name });

describe('Day of show sheet', () => {
  const Host: React.FC<{ info?: { contactName?: string } }> = ({ info }) => {
    const [open, setOpen] = useState(true);
    return (
      <>
        <span>{open ? 'sheet open' : 'sheet closed'}</span>
        <DayOfShowSheet open={open} info={info} onClose={() => setOpen(false)} onSave={vi.fn(async () => true)} />
      </>
    );
  };

  it('typed: a tap outside asks first', async () => {
    render(<Host info={{ contactName: '' }} />);
    fireEvent.change(screen.getByLabelText('Contact name'), { target: { value: 'Dana' } });
    fireEvent.click(scrim());
    await asked();
    expect(screen.getByText('sheet open')).toBeTruthy();
  });

  it('a background refresh of the rider does not reset what is typed', () => {
    const { rerender } = render(<Host info={{ contactName: '' }} />);
    fireEvent.change(screen.getByLabelText('Contact name'), { target: { value: 'Dana' } });
    rerender(<Host info={{ contactName: '' }} />);
    expect((screen.getByLabelText('Contact name') as HTMLInputElement).value).toBe('Dana');
  });
});

describe('Day of show sheet: Save from the question (23 + 257)', () => {
  it('fails: nothing closes, and back in the sheet the text is there with Try again', async () => {
    const onClose = vi.fn();
    const onSave = vi.fn(async () => false);
    render(<DayOfShowSheet open info={{ contactName: '' }} onClose={onClose} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText('Contact name'), { target: { value: 'Dana' } });
    fireEvent.click(scrim());
    const q = await asked();
    fireEvent.click(within(q).getByRole('button', { name: 'Save' }));
    expect(await within(q).findByRole('alert')).toBeTruthy();
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ contactName: 'Dana' }));
    fireEvent.click(within(q).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save your changes?' })).toBeNull());
    expect((screen.getByLabelText('Contact name') as HTMLInputElement).value).toBe('Dana');
    expect(screen.getByText('Not saved. Your text is here.')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('Monitor mixes sheet', () => {
  it('a mix written: a tap outside asks first', async () => {
    const onClose = vi.fn();
    render(<MonitorMixesSheet open mixes={[]} plots={[]} inputs={[]} people={[]} onClose={onClose} onSave={vi.fn(async () => true)} />);
    fireEvent.click(screen.getByRole('button', { name: 'ADD MIX' }));
    fireEvent.change(screen.getByLabelText('Mix 1: who'), { target: { value: 'Leo' } });
    fireEvent.click(scrim());
    await asked();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('Who brings what sheet', () => {
  const base: StageData = { plots: [], inputs: [], mixer: '', bandBrings: ['Drum kit'], venueProvides: [], venueAgreed: false };
  const stateWith = (stage: StageData) =>
    ({
      stage, rider: null, isSuggestion: false, lineup: [], loading: false, error: null,
      save: vi.fn(async () => true), createRider: vi.fn(), shareRiderPdf: vi.fn(), shareRiderLink: vi.fn(),
    }) as unknown as EventStageState;

  it('typed, then the stage refreshes: the text stays, and a tap outside asks', async () => {
    const props = { isAdmin: true, eventTitle: 'Harbor Lights', people: [], canEditPlot: true };
    const { rerender } = render(<RiderStageContent {...props} layout="stack" state={stateWith(base)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit who brings what' }));
    const area = () => screen.getAllByRole('textbox')[0] as HTMLTextAreaElement;
    fireEvent.change(area(), { target: { value: 'Drum kit\nBass amp' } });
    rerender(<RiderStageContent {...props} layout="stack" state={stateWith({ ...base })} />);
    expect(area().value).toBe('Drum kit\nBass amp');
    fireEvent.click(scrim());
    await asked();
  });
});

describe('Payout sheet', () => {
  it('a note typed: a tap outside asks (no Save: saving marks it paid)', async () => {
    const onClose = vi.fn();
    render(<PayoutSheet open onClose={onClose} who="Marta C." amount="$250.00" today="2026-12-01" onConfirm={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Note (optional)'), { target: { value: 'Sent after the gig' } });
    fireEvent.click(scrim());
    const q = await asked('Leave without saving?');
    expect(within(q).queryByRole('button', { name: 'Save' })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('top share icon (262)', () => {
  it('the link copied: the same confirmation as the card button', async () => {
    const seen: string[] = [];
    const on = (e: Event) => seen.push((e as CustomEvent<AppToast>).detail.message);
    window.addEventListener(APP_TOAST_EVENT, on);
    const state = {
      stage: null, rider: { id: 'r1' }, isSuggestion: false, lineup: [], loading: false, error: null,
      save: vi.fn(), createRider: vi.fn(), shareRiderPdf: vi.fn(), shareRiderLink: vi.fn(async () => 'copied'),
    } as unknown as EventStageState;
    render(<RiderStageScreen state={state} isAdmin eventTitle="Harbor Lights" people={[]} canEditPlot onClose={vi.fn()} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Share rider link' }));
    });
    await waitFor(() => expect(seen).toContain('Link copied. The venue sees the rider without an account.'));
    window.removeEventListener(APP_TOAST_EVENT, on);
  });

  it('changed after the venue agreed (259): the new version goes out, and it says so', async () => {
    const seen: string[] = [];
    const on = (e: Event) => seen.push((e as CustomEvent<AppToast>).detail.message);
    window.addEventListener(APP_TOAST_EVENT, on);
    const shareRiderLink = vi.fn(async () => 'copied');
    const state = {
      stage: null, rider: { id: 'r1', sentAt: '2026-11-20T10:00:00Z' }, isSuggestion: false, lineup: [], loading: false, error: null,
      changedAfterAgreed: true, sendNewVersion: vi.fn(async () => 'copied'),
      save: vi.fn(), createRider: vi.fn(), shareRiderPdf: vi.fn(), shareRiderLink,
    } as unknown as EventStageState;
    render(<RiderStageScreen state={state} isAdmin eventTitle="Harbor Lights" people={[]} canEditPlot onClose={vi.fn()} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Share rider link' }));
    });
    await waitFor(() => expect(seen).toContain('New version ready. Link copied. The venue sees the rider without an account.'));
    expect(shareRiderLink).not.toHaveBeenCalled();
    window.removeEventListener(APP_TOAST_EVENT, on);
  });
});

// Ninth walk F2: the header's Back dropped unsaved stage plot changes without asking.
describe('header Back on Rider & stage', () => {
  const stage: StageData = { plots: [{ id: 'p1', name: 'Full band', widthM: 6, depthM: 4, items: [] }], inputs: [], mixer: '', bandBrings: [], venueProvides: [], venueAgreed: false };
  const state = {
    stage, rider: null, isSuggestion: false, lineup: [], loading: false, error: null,
    save: vi.fn(async () => true), createRider: vi.fn(), shareRiderPdf: vi.fn(), shareRiderLink: vi.fn(),
  } as unknown as EventStageState;
  const open = () => {
    const onClose = vi.fn();
    render(<RiderStageScreen state={state} isAdmin eventTitle="Harbor Lights" people={[]} canEditPlot onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit the stage plot' }));
    return onClose;
  };

  it('a change in the plot: it asks, and Discard leaves', async () => {
    const onClose = open();
    fireEvent.change(screen.getByLabelText('Layout name'), { target: { value: 'Full band XL' } });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    const q = await asked();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(within(q).getByRole('button', { name: /Discard/ }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('nothing changed: Back just leaves', () => {
    const onClose = open();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onClose).toHaveBeenCalled();
  });
});
