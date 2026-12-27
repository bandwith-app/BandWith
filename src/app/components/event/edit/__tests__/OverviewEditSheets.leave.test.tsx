/**
 * Dec 20 feedback 93, 94: the tab bar (navigation through runGuarded) asks
 * before an edit sheet's changes are lost ("Save the lineup?"), and goes on
 * after Discard or once Save saved; a Save that is off says why.
 */
import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup, within, waitFor } from '@testing-library/react';

vi.mock('@/app/components/ui/DatePicker', async (orig) => ({
  ...(await orig<typeof import('@/app/components/ui/DatePicker')>()),
  DatePicker: ({ id, value, onChange }: { id?: string; value?: string; onChange: (d: string) => void }) => (
    <input id={id} data-testid={id} value={value || ''} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock('@/app/components/ui/TimePicker', () => ({
  TimePicker: ({ id, value, onChange }: { id?: string; value?: string; onChange: (d: string) => void }) => (
    <input id={id} data-testid={id} value={value || ''} onChange={(e) => onChange(e.target.value)} />
  ),
}));
const roster = [
  { user_id: 'u1', role: 'admin', profile: { full_name: 'Leo M.' } },
  { user_id: 'u2', role: 'member', profile: { full_name: 'Marta C.' } },
];
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ bands: [], selectedBand: { id: 'b1', members: roster }, isAdmin: true }) }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(async () => ({ data: null, error: null })),
}));

import { OverviewEditSheets } from '../OverviewEditSheets';
import { runGuarded, hasUnsavedChanges } from '@/lib/unsavedGuard';

afterEach(cleanup);

const rehearsal = {
  id: 'r1', eventId: 'r1', band_id: 'b1', title: 'Weekly rehearsal', status: 'REHEARSAL', eventType: 'rehearsal',
  date: '2099-06-12', time: '19:00', timeSet: true, location: 'Studio 4', price: '0', members: [], color: '',
} as any;
const lineup = [
  { userId: 'u1', name: 'Leo M.', initials: 'LM', role: 'Vocals', status: 'confirmed', fee: 0 },
  { userId: 'u2', name: 'Marta C.', initials: 'MC', role: 'Keys', status: 'confirmed', fee: 0 },
] as any;

const Host: React.FC<{ card: 'lineup' | 'event'; api: any }> = ({ card, api }) => {
  const [open, setOpen] = useState(true);
  return (
    <>
      <span>{open ? 'sheet open' : 'sheet closed'}</span>
      <OverviewEditSheets card={open ? card : null} onClose={() => setOpen(false)} event={rehearsal} kind="rehearsal" api={api} lineup={lineup} />
    </>
  );
};
const mkApi = () => ({ saveFields: vi.fn(async () => null), saveLineup: vi.fn(async () => null as string | null), saveTasks: vi.fn() });

describe('one way out and one button (2.0)', () => {
  it.each(['lineup', 'event'] as const)('%s: the X and Save, no Cancel beside them', (card) => {
    render(<Host card={card} api={mkApi()} />);
    expect(screen.getAllByRole('button', { name: 'Close' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    const save = screen.getByRole('button', { name: 'Save' });
    // The page's main button: as wide as the page, large words.
    expect(save.className).toContain('w-full');
    expect(save.closest('.grid')).toBeNull();
  });

  it('the X with a change asks first, and Keep editing keeps what was typed', async () => {
    render(<Host card="event" api={mkApi()} />);
    fireEvent.change(screen.getByLabelText('Session title'), { target: { value: 'Rooftop set, new songs' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    const q = await screen.findByRole('dialog', { name: 'Save your changes?' });
    fireEvent.click(within(q).getByRole('button', { name: 'Keep editing' }));
    expect(screen.getByText('sheet open')).toBeTruthy();
    expect((screen.getByLabelText('Session title') as HTMLInputElement).value).toBe('Rooftop set, new songs');
  });

  it('the X with nothing changed closes at once', async () => {
    render(<Host card="event" api={mkApi()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.getByText('sheet closed')).toBeTruthy());
  });
});

describe('edit sheets and navigation (94)', () => {
  it('lineup changed: the tab bar asks "Save the lineup?"; Discard closes and goes', async () => {
    render(<Host card="lineup" api={mkApi()} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marta C.' }));
    expect(hasUnsavedChanges()).toBe(true);
    const go = vi.fn();
    act(() => runGuarded(go));
    const q = await screen.findByRole('dialog', { name: 'Save the lineup?' });
    expect(go).not.toHaveBeenCalled();
    fireEvent.click(within(q).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(go).toHaveBeenCalledTimes(1));
    expect(screen.getByText('sheet closed')).toBeTruthy();
  });

  it('Save saves, then the navigation goes on', async () => {
    const api = mkApi();
    render(<Host card="lineup" api={api} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marta C.' }));
    const go = vi.fn();
    act(() => runGuarded(go));
    const q = await screen.findByRole('dialog', { name: 'Save the lineup?' });
    await act(async () => {
      fireEvent.click(within(q).getByRole('button', { name: 'Save' }));
    });
    expect(api.saveLineup).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(go).toHaveBeenCalledTimes(1));
  });

  it('Keep editing stays, and the navigation does not happen', async () => {
    render(<Host card="lineup" api={mkApi()} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marta C.' }));
    const go = vi.fn();
    const cancel = vi.fn();
    act(() => runGuarded(go, cancel));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Save the lineup?' })).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(cancel).toHaveBeenCalledTimes(1));
    expect(go).not.toHaveBeenCalled();
    expect(screen.getByText('sheet open')).toBeTruthy();
  });
});

describe('a move during the sheet\'s own Save (shared pieces: busy)', () => {
  it('waits with no question, and goes on once saved', async () => {
    let finish: (v: string | null) => void = () => {};
    const api = { ...mkApi(), saveLineup: vi.fn(() => new Promise<string | null>((r) => { finish = r; })) };
    render(<Host card="lineup" api={api} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marta C.' }));
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Save' }).slice(-1)[0]); });
    expect(api.saveLineup).toHaveBeenCalledTimes(1);
    const go = vi.fn();
    act(() => runGuarded(go));
    expect(screen.queryByRole('dialog', { name: 'Save the lineup?' })).toBeNull();
    expect(go).not.toHaveBeenCalled();
    await act(async () => { finish(null); });
    await waitFor(() => expect(go).toHaveBeenCalledTimes(1));
    expect(screen.getByText('sheet closed')).toBeTruthy();
  });

  it('review: X during the Save does not close the sheet; a failed save keeps it open with the edits', async () => {
    let finish: (v: string | null) => void = () => {};
    const api = { ...mkApi(), saveLineup: vi.fn(() => new Promise<string | null>((r) => { finish = r; })) };
    render(<Host card="lineup" api={api} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marta C.' }));
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Save' }).slice(-1)[0]); });
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    expect(screen.queryByText('sheet closed')).toBeNull();
    await act(async () => { finish('Not saved'); });
    expect(screen.queryByText('sheet closed')).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Marta C.' })).toBeTruthy();
  });
});

describe('Save off says why (93)', () => {
  it('roster with nobody: "Pick at least one person to save."', () => {
    render(<Host card="lineup" api={mkApi()} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Leo M.' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marta C.' }));
    expect(screen.getByText('Pick at least one person to save.')).toBeTruthy();
  });

  it('with the phone’s text enlarged it stays beside Save', () => {
    document.body.classList.add('bw-large-text');
    try {
      render(<Host card="lineup" api={mkApi()} />);
      fireEvent.click(screen.getByRole('checkbox', { name: 'Leo M.' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'Marta C.' }));
      const why = screen.getByText('Pick at least one person to save.');
      expect(why.closest('[data-above-button-slot]')).toBeNull();
      expect(why.parentElement!.contains(screen.getByRole('button', { name: 'Save' }))).toBe(true);
    } finally {
      document.body.classList.remove('bw-large-text');
    }
  });

  it('title emptied: "Add a title to save."', () => {
    render(<Host card="event" api={mkApi()} />);
    fireEvent.change(screen.getByLabelText('Session title'), { target: { value: '' } });
    expect(screen.getByText('Add a title to save.')).toBeTruthy();
  });
});
