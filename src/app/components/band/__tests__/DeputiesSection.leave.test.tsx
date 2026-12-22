/**
 * Dec 20 feedback 215 / 23 (sub): New sub and Edit sub ask before losing what
 * was typed (X, tap outside, Back); untouched they just close.
 * 198: a delete that fails says so inside the delete confirm, with Try again.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup, act } from '@testing-library/react';

const list = vi.fn();
const save = vi.fn();
const del = vi.fn();
vi.mock('@/lib/services/deputies', () => ({
  listDeputies: (...a: unknown[]) => list(...a),
  getDeputy: vi.fn(),
  unlinkDeputy: vi.fn(),
  revokeDeputyLinks: vi.fn(),
  saveDeputy: (...a: unknown[]) => save(...a),
  deleteDeputy: (...a: unknown[]) => del(...a),
  // No gigs to come: the plain "Delete sub?" (193).
  listDeputyLiveGigs: async () => ({ data: [], error: null }),
  emailedRequests: async () => new Set<string>(),
  oldOffEmails: async () => new Map(),
  deputiesUnavailable: () => false,
}));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));

import { DeputiesSection } from '../DeputiesSection';
import { handleBackFromStack } from '@/lib/backStack';
import { RefusedError } from '@/lib/saveAction';

const nina = { id: 'd1', band_id: 'b1', name: 'Nina Park', instrument: 'Keys', phone: '(201) 555-0142', email: null, notes: null, default_fee: null, user_id: null };

beforeEach(() => {
  list.mockReset().mockResolvedValue({ data: [nina], error: null });
  save.mockReset().mockResolvedValue({ error: null });
  del.mockReset().mockResolvedValue({ error: null });
});
afterEach(cleanup);

const scrim = () => document.querySelector('.bw-rail-sheet.bg-black\\/60') as HTMLElement;
const openNew = async () => {
  render(<DeputiesSection bandId="b1" />);
  await screen.findByRole('button', { name: /Nina Park/ });
  fireEvent.click(screen.getAllByRole('button', { name: 'Add sub' })[0]);
  return screen.getByRole('dialog', { name: 'New sub' });
};

describe('New sub / Edit sub: leaving (215)', () => {
  it('untouched: a tap outside closes at once', async () => {
    await openNew();
    fireEvent.click(scrim());
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'New sub' })).toBeNull());
  });

  it('only an instrument typed: X asks "Leave without saving?", Keep editing keeps it', async () => {
    const sheet = await openNew();
    fireEvent.change(within(sheet).getByLabelText('Instrument'), { target: { value: 'Guitar' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    const ask = await screen.findByRole('dialog', { name: 'Leave without saving?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Leave without saving?' })).toBeNull());
    expect((within(sheet).getByLabelText('Instrument') as HTMLInputElement).value).toBe('Guitar');
  });

  it('a name typed: Back asks with Save, which saves and closes', async () => {
    const sheet = await openNew();
    fireEvent.change(within(sheet).getByLabelText('Name'), { target: { value: 'Sam' } });
    fireEvent.change(within(sheet).getByLabelText('Instrument'), { target: { value: 'Guitar' } });
    act(() => {
      handleBackFromStack();
    });
    const ask = await screen.findByRole('dialog', { name: 'Save your changes?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'New sub' })).toBeNull());
    expect(save).toHaveBeenCalledWith('b1', expect.objectContaining({ name: 'Sam', instrument: 'Guitar' }), undefined);
  });

  it('Edit sub: unchanged closes, changed asks and Discard closes', async () => {
    render(<DeputiesSection bandId="b1" />);
    fireEvent.click(await screen.findByRole('button', { name: /Nina Park/ }));
    let sheet = screen.getByRole('dialog', { name: 'Edit sub' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit sub' })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: /Nina Park/ }));
    sheet = screen.getByRole('dialog', { name: 'Edit sub' });
    fireEvent.change(within(sheet).getByLabelText('Usual fee'), { target: { value: '300' } });
    fireEvent.click(scrim());
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Save your changes?' })).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit sub' })).toBeNull());
    expect(save).not.toHaveBeenCalled();
  });
});

describe('deleting a sub that fails (198)', () => {
  it('says so inside the delete confirm, with Try again', async () => {
    del.mockResolvedValueOnce({ error: new TypeError('Failed to fetch') });
    render(<DeputiesSection bandId="b1" />);
    fireEvent.click(await screen.findByRole('button', { name: /Nina Park/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete sub' }));
    const confirm = screen.getByRole('dialog', { name: 'Delete sub?' });
    fireEvent.click(await within(confirm).findByRole('button', { name: 'Delete' }));
    const alert = await within(confirm).findByRole('alert');
    expect(alert.textContent).toContain('Not deleted. Check your connection and try again.');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Delete sub?' })).toBeNull());
    expect(del).toHaveBeenCalledTimes(2);
  });
});

describe('a sub this person may no longer change (219)', () => {
  const NO = 'Not saved: you’re not an admin anymore.';
  const editFee = async () => {
    render(<DeputiesSection bandId="b1" />);
    fireEvent.click(await screen.findByRole('button', { name: /Nina Park/ }));
    const sheet = screen.getByRole('dialog', { name: 'Edit sub' });
    fireEvent.change(within(sheet).getByLabelText('Usual fee'), { target: { value: '300' } });
    return sheet;
  };
  const fee = (sheet: HTMLElement) => within(sheet).getByLabelText('Usual fee') as HTMLInputElement;

  it('Save refused: says why, shows the saved fee, read-only, and closes without asking', async () => {
    save.mockResolvedValue({ error: new RefusedError(NO) });
    const sheet = await editFee();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect((await within(sheet).findByRole('alert')).textContent).toContain(NO);
    expect(fee(sheet).value).toBe('');
    expect(fee(sheet).matches(':disabled')).toBe(true);
    expect(within(sheet).queryByRole('button', { name: 'Save' })).toBeNull();
    fireEvent.click(scrim());
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit sub' })).toBeNull());
  });

  it('refused from the leave question: the question goes, the reason stays in the sheet', async () => {
    save.mockResolvedValue({ error: new RefusedError(NO) });
    const sheet = await editFee();
    fireEvent.click(scrim());
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Save your changes?' })).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save your changes?' })).toBeNull());
    expect((await within(sheet).findByRole('alert')).textContent).toContain(NO);
    expect(fee(sheet).value).toBe('');
  });

  it('a failure a retry can fix keeps the typed fee', async () => {
    save.mockResolvedValue({ error: new TypeError('Failed to fetch') });
    const sheet = await editFee();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await within(sheet).findByRole('button', { name: 'Try again' });
    expect(fee(sheet).value).toBe('300');
    expect(fee(sheet).matches(':disabled')).toBe(false);
  });
});
