/**
 * Plan R3: who the venue calls on the day, doors and curfew, on the Rider &
 * stage page. Admins fill them in; everyone in the band sees them; they go
 * on the tech pack PDF and the venue's page.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), confirm: vi.fn(), selection: vi.fn() } }));

import { RiderStageContent } from '../RiderStage';
import type { EventStageState } from '../useEventStage';
import type { StageData } from '@/lib/stagePlot';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const base: StageData = { plots: [], inputs: [], mixer: '', bandBrings: [], venueProvides: [], venueAgreed: false };
const stateWith = (stage: StageData, save = vi.fn(async (_next: StageData) => true)) =>
  ({
    stage,
    rider: null,
    isSuggestion: false,
    lineup: [],
    loading: false,
    error: null,
    save,
    createRider: vi.fn(),
    shareRiderPdf: vi.fn(),
    shareRiderLink: vi.fn(),
  }) as unknown as EventStageState;

const day = () => within(screen.getByRole('region', { name: 'Day of show' }));

describe('day of show on the Rider & stage page', () => {
  it('shows the contact with a call link, doors and curfew', () => {
    const stage = { ...base, showInfo: { contactName: 'Leo M.', contactRole: 'Band leader', contactPhone: '+1 (914) 555-0142', doors: '17:30', curfew: '00:30' } };
    render(<RiderStageContent state={stateWith(stage)} isAdmin={false} eventTitle="Gig" people={[]} canEditPlot={false} layout="stack" />);
    expect(day().getByText('Leo M.')).toBeTruthy();
    expect(day().getByText('Band leader')).toBeTruthy();
    const call = day().getByRole('link', { name: 'Call Leo M.' });
    expect(call.getAttribute('href')).toBe('tel:+19145550142');
    expect(day().getByText('5:30 PM')).toBeTruthy();
    expect(day().getByText('12:30 AM')).toBeTruthy();
    expect(day().queryByRole('button', { name: 'Edit day of show' })).toBeNull();
  });

  it('members see nothing when the band left it empty; admins get a hint and EDIT', () => {
    const { unmount } = render(<RiderStageContent state={stateWith(base)} isAdmin={false} eventTitle="Gig" people={[]} canEditPlot={false} layout="stack" />);
    expect(screen.queryByRole('region', { name: 'Day of show' })).toBeNull();
    unmount();
    render(<RiderStageContent state={stateWith(base)} isAdmin eventTitle="Gig" people={[]} canEditPlot={false} layout="stack" />);
    expect(day().getByText("Who the venue calls on the day, and the times the gig doesn't have.")).toBeTruthy();
    expect(day().getByRole('button', { name: 'Edit day of show' })).toBeTruthy();
  });

  it('an admin fills in the contact and the times and saves them with the stage', async () => {
    const save = vi.fn(async (_next: StageData) => true);
    render(<RiderStageContent state={stateWith(base, save)} isAdmin eventTitle="Gig" people={[]} canEditPlot={false} layout="stack" />);
    fireEvent.click(day().getByRole('button', { name: 'Edit day of show' }));
    fireEvent.change(screen.getByLabelText('Contact name'), { target: { value: ' Leo M. ' } });
    fireEvent.change(screen.getByLabelText('Role (e.g. Band leader)'), { target: { value: 'Band leader' } });
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '+1 914 555 0142' } });
    fireEvent.change(screen.getByLabelText('Doors'), { target: { value: '19:30' } });
    fireEvent.change(screen.getByLabelText('Curfew'), { target: { value: '23:45' } });
    fireEvent.click(screen.getByRole('button', { name: 'SAVE' }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0][0]).toMatchObject({
      showInfo: { contactName: 'Leo M.', contactRole: 'Band leader', contactPhone: '+1 914 555 0142', doors: '19:30', curfew: '23:45' },
    });
  });
});
