import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within, act } from '@testing-library/react';

/**
 * Block 8, case 264 (12-20 feedback): New kit with no gear on the list said
 * "Add items to your gear list first" with no way to do it; the same words
 * showed when the gear list had failed to load. Now the first item is typed right
 * there (owner, Dec 22), and "Couldn't load your gear" with Try again when the read failed.
 */

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { KitEditorSheet } from '../KitSheets';
import { installKeyboardDismissOnTouch } from '@/lib/keyboardDismiss';

afterEach(cleanup);

const base = { open: true, kit: null, initialItemIds: [], inventory: [], saving: false, error: null, onClose: vi.fn(), onSave: vi.fn(), onAddNew: vi.fn(async () => 'new-1') };

describe('264 · New kit with no gear on the list', { timeout: 30_000 }, () => {
  it('says to type the first thing; Enter adds it, never saves the kit', async () => {
    render(<KitEditorSheet {...base} />);
    const sheet = screen.getByRole('dialog', { name: /New kit/ });
    expect(sheet).toHaveTextContent('Type the first thing you take');
    const field = within(sheet).getByLabelText('Find or add gear');
    fireEvent.change(field, { target: { value: 'SM58 x4' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    await waitFor(() => expect(within(sheet).getByText('1 selected')).toBeTruthy());
    expect(base.onAddNew).toHaveBeenCalledWith(expect.objectContaining({ name: 'SM58', quantity: 4, category: 'Microphones' }));
    expect(base.onSave).not.toHaveBeenCalled();
  });

  it('a quantity read wrong: the line as typed is one tap away', async () => {
    base.onAddNew.mockClear();
    render(<KitEditorSheet {...base} />);
    fireEvent.change(screen.getByLabelText('Find or add gear'), { target: { value: 'Rack x2' } });
    expect(screen.getByRole('button', { name: /Add “Rack” ?×2/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Add “Rack x2”.*As you typed it/ }));
    await waitFor(() => expect(base.onAddNew).toHaveBeenCalledWith(expect.objectContaining({ name: 'Rack x2', quantity: 1 })));
  });

  it('not added: the reason by the field, what was typed is still there, Try again sends it', async () => {
    base.onAddNew.mockReset();
    base.onAddNew.mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValueOnce('new-2');
    render(<KitEditorSheet {...base} />);
    const field = screen.getByLabelText('Find or add gear');
    fireEvent.change(field, { target: { value: 'DI box' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No signal: not added yet. What you typed is still here.');
    expect(field).toHaveValue('DI box');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByText('1 selected')).toBeTruthy());
    expect(field).toHaveValue('');
  });

  const stand = { id: 'i1', band_id: 'b1', name: 'Snare stand', category: 'Stands', quantity: 1, status: 'available', created_at: '2026-11-01T00:00:00Z' } as never;

  it('Enter never takes something that only looks like it: the choices come to the front', () => {
    base.onAddNew.mockClear();
    render(<KitEditorSheet {...base} inventory={[stand]} />);
    const field = screen.getByLabelText('Find or add gear');
    fireEvent.change(field, { target: { value: 'Snare' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(screen.getByText('0 selected')).toBeTruthy();
    expect(base.onAddNew).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox', { name: /Snare stand/ })).toHaveFocus();
    expect(screen.getByRole('button', { name: /Add “Snare”/ })).toBeTruthy();
    fireEvent.change(field, { target: { value: 'snare stand' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(screen.getByText('1 selected')).toBeTruthy();
  });

  it('typed and not added: leaving asks; a word that only filters does not', async () => {
    const onClose = vi.fn();
    render(<KitEditorSheet {...base} inventory={[stand]} onClose={onClose} />);
    const sheet = screen.getByRole('dialog', { name: /New kit/ });
    const field = within(sheet).getByLabelText('Find or add gear');
    fireEvent.change(field, { target: { value: 'Loop pedal' } });
    fireEvent.click(within(sheet).getAllByRole('button', { name: 'Close' })[0]);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Keep editing' }));
    fireEvent.change(field, { target: { value: 'snare' } });
    fireEvent.click(within(sheet).getAllByRole('button', { name: 'Close' })[0]);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  const typeIn = (value: string) => fireEvent.change(screen.getByLabelText('Find or add gear'), { target: { value } });
  const enter = () => fireEvent.keyDown(screen.getByLabelText('Find or add gear'), { key: 'Enter' });
  const club = { id: 'k1', band_id: 'b1', name: 'Club', notes: null, created_at: '2026-11-01T00:00:00Z' };

  it('Save of the leave question, and the button: what is still in the field goes in the kit too', async () => {
    base.onAddNew.mockReset();
    base.onAddNew.mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValue('new-3');
    const onSave = vi.fn(async () => true);
    render(<KitEditorSheet {...base} kit={club} onSave={onSave} />);
    typeIn('DI box');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    // Not added: the kit isn't saved without it.
    expect(await screen.findByRole('alert')).toHaveTextContent('No signal: not added yet.');
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Save Club?' })).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ name: 'Club', notes: '', itemIds: ['new-3'] }));
  });

  it('one that fails while the next is typed stays, with its name, until Try again or Leave out', async () => {
    base.onAddNew.mockReset();
    const fail: (() => void)[] = [];
    base.onAddNew.mockImplementation(() => new Promise<string>((_, no) => fail.push(() => no(new Error('Failed to fetch')))));
    const onForgetNew = vi.fn();
    render(<KitEditorSheet {...base} onForgetNew={onForgetNew} />);
    typeIn('DI box');
    enter();
    typeIn('Sax');
    fail[0]();
    const kept = await screen.findByRole('list', { name: 'Not added yet' });
    typeIn('Sax s');
    expect(kept).toHaveTextContent('DI box');
    // Try again sends that one, and leaves what is being typed alone.
    base.onAddNew.mockResolvedValueOnce('new-4');
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByText('1 selected')).toBeTruthy());
    expect(base.onAddNew).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'DI box' }));
    expect(screen.getByLabelText('Find or add gear')).toHaveValue('Sax s');
    expect(screen.queryByRole('list', { name: 'Not added yet' })).toBeNull();
    enter();
    typeIn('Tuba');
    fail[1]();
    fireEvent.click(await screen.findByRole('button', { name: 'Leave out Sax s' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onForgetNew).toHaveBeenCalledOnce();
  });

  it('Try again with one listed and one in the field: both go, and what is typed meanwhile stays', async () => {
    base.onAddNew.mockReset();
    const sent: { ok: (id: string) => void; no: () => void }[] = [];
    base.onAddNew.mockImplementation(() => new Promise<string>((ok, no) => sent.push({ ok, no: () => no(new Error('Failed to fetch')) })));
    const answer = async (n: number, id?: string) => {
      await waitFor(() => expect(sent.length).toBeGreaterThan(n));
      await act(async () => (id ? sent[n].ok(id) : sent[n].no()));
    };
    render(<KitEditorSheet {...base} />);
    typeIn('DI box');
    enter();
    typeIn('Sax');
    await answer(0);
    enter();
    await answer(1);
    expect(screen.getByLabelText('Find or add gear')).toHaveValue('Sax');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    typeIn('Tuba');
    await answer(2, 'a');
    await answer(3, 'b');
    expect(screen.getByText('2 selected')).toBeTruthy();
    expect(screen.getByLabelText('Find or add gear')).toHaveValue('Tuba');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('one that failed, typed again and added: it is that one, not a second', async () => {
    base.onAddNew.mockReset();
    let no!: () => void;
    base.onAddNew.mockImplementationOnce(() => new Promise<string>((_, r) => (no = () => r(new Error('Failed to fetch'))))).mockResolvedValue('new-5');
    render(<KitEditorSheet {...base} />);
    typeIn('DI box');
    enter();
    typeIn('Sax');
    await act(async () => no());
    typeIn('di box');
    enter();
    await waitFor(() => expect(screen.getByText('1 selected')).toBeTruthy());
    expect(screen.queryByRole('list', { name: 'Not added yet' })).toBeNull();
    expect(base.onAddNew).toHaveBeenCalledTimes(2);
  });

  it.each(['Snare stand', 'Snare stand x2'])('Save with “%s” typed, and it is in the gear: it goes in the kit', async (text) => {
    base.onAddNew.mockReset();
    const onSave = vi.fn(async () => true);
    render(<KitEditorSheet {...base} kit={club} inventory={[stand]} onSave={onSave} />);
    typeIn(text);
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ name: 'Club', notes: '', itemIds: ['i1'] }));
    expect(base.onAddNew).not.toHaveBeenCalled();
  });

  it('ticked or unticked by hand: what is in the field was only a search, and Save adds nothing by itself', async () => {
    base.onAddNew.mockReset();
    const onSave = vi.fn(async () => true);
    const gear = [{ ...(stand as object), id: 'i1', name: 'Snare' }, { ...(stand as object), id: 'i2', name: 'Snare stand' }] as never[];
    const saved = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
      await waitFor(() => expect(onSave).toHaveBeenCalled());
      const { itemIds } = (onSave.mock.calls[0] as unknown as [{ itemIds: string[] }])[0];
      onSave.mockClear();
      cleanup();
      return itemIds;
    };
    // Found by its whole name and taken out: it stays out.
    render(<KitEditorSheet {...base} kit={club} inventory={gear} initialItemIds={['i1', 'i2']} onSave={onSave} />);
    typeIn('Snare');
    fireEvent.click(screen.getByRole('checkbox', { name: /^Snare(?! stand)/ }));
    expect(await saved()).toEqual(['i2']);
    // Another one picked from what was found.
    render(<KitEditorSheet {...base} kit={club} inventory={gear} onSave={onSave} />);
    typeIn('Snare');
    fireEvent.click(screen.getByRole('checkbox', { name: /Snare stand/ }));
    expect(await saved()).toEqual(['i2']);
    // With a quantity: no new item in the band's gear.
    render(<KitEditorSheet {...base} kit={club} inventory={[gear[1]]} onSave={onSave} />);
    typeIn('Snare x4');
    fireEvent.click(screen.getByRole('checkbox', { name: /Snare stand/ }));
    expect(await saved()).toEqual(['i2']);
    expect(base.onAddNew).not.toHaveBeenCalled();
  });

  it('not added, another one ticked by hand, then found in the gear: it still goes in; unticked by hand it does not', async () => {
    base.onAddNew.mockReset();
    base.onAddNew.mockRejectedValue(new Error('Failed to fetch'));
    const clip = { ...(stand as object), id: 'i2', name: 'Snare stand clip' } as never;
    for (const [taps, itemIds] of [[0, ['i2', 'i1']], [2, ['i2']]] as const) {
      const onSave = vi.fn(async () => true);
      const { rerender } = render(<KitEditorSheet {...base} kit={club} inventory={[clip]} onSave={onSave} />);
      typeIn('Snare stand');
      fireEvent.click(screen.getByRole('button', { name: /^Add “Snare stand”/ }));
      await screen.findByRole('alert');
      fireEvent.click(screen.getByRole('checkbox', { name: /clip/ }));
      rerender(<KitEditorSheet {...base} kit={club} inventory={[clip, stand]} onSave={onSave} />);
      for (let i = 0; i < taps; i++) fireEvent.click(screen.getByRole('checkbox', { name: /^Snare stand(?! clip)/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
      await waitFor(() => expect(onSave).toHaveBeenCalled());
      const sent = (onSave.mock.calls[0] as unknown as [{ itemIds: string[] }])[0].itemIds;
      expect([...sent].sort()).toEqual([...itemIds].sort());
      cleanup();
    }
  });

  it('found in the gear since, and the kit not saved: no old error about adding it, never sent again', async () => {
    base.onAddNew.mockReset();
    base.onAddNew.mockRejectedValue(new Error('Failed to fetch'));
    const onSave = vi.fn(async () => false);
    const { rerender } = render(<KitEditorSheet {...base} kit={club} onSave={onSave} />);
    typeIn('Snare stand');
    enter();
    await screen.findByRole('alert');
    rerender(<KitEditorSheet {...base} kit={club} inventory={[stand]} onSave={onSave} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ name: 'Club', notes: '', itemIds: ['i1'] }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(base.onAddNew).toHaveBeenCalledOnce();
  });

  it('while Save adds what was typed, nothing else can be changed; not added, it all opens again', async () => {
    base.onAddNew.mockReset();
    let no!: () => void;
    base.onAddNew.mockImplementationOnce(() => new Promise<string>((_, r) => (no = () => r(new Error('Failed to fetch')))));
    render(<KitEditorSheet {...base} kit={club} />);
    typeIn('DI box');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(screen.getByLabelText(/Kit name/)).toBeDisabled();
    await act(async () => no());
    expect(screen.getByLabelText(/Kit name/)).toBeEnabled();
    await waitFor(() => expect(screen.getByLabelText('Find or add gear')).toHaveFocus());
  });

  it('as typed, not added: Enter sends the same again, and Try again leaves the iPhone keyboard open', async () => {
    base.onAddNew.mockReset();
    base.onAddNew.mockRejectedValue(new Error('Failed to fetch'));
    const hide = vi.fn();
    const off = installKeyboardDismissOnTouch({ hide, platform: 'ios' });
    render(<KitEditorSheet {...base} />);
    typeIn('Rack x2');
    fireEvent.click(screen.getByRole('button', { name: /As you typed it/ }));
    const retry = within(await screen.findByRole('alert')).getByRole('button', { name: 'Try again' });
    fireEvent.touchStart(retry);
    fireEvent.touchEnd(retry);
    fireEvent.click(retry);
    await waitFor(() => expect(base.onAddNew).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByLabelText('Find or add gear')).toHaveValue('Rack x2'));
    await act(async () => new Promise((r) => setTimeout(r, 20)));
    off();
    expect(hide).not.toHaveBeenCalled();
    enter();
    await waitFor(() => expect(base.onAddNew).toHaveBeenCalledTimes(3));
    expect(base.onAddNew.mock.calls.map((c) => (c as unknown as [{ name: string }])[0].name)).toEqual(['Rack x2', 'Rack x2', 'Rack x2']);
  });

  it('with a quantity too, Enter asks when something looks like it', () => {
    base.onAddNew.mockReset();
    render(<KitEditorSheet {...base} inventory={[{ ...(stand as object), id: 'i2', name: 'Shure SM58' } as never]} />);
    typeIn('SM58 x4');
    enter();
    expect(base.onAddNew).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox', { name: /Shure SM58/ })).toHaveFocus();
  });

  it('the gear list failed to load: Couldn’t load your gear, Try again; no field to add to', () => {
    const onRetry = vi.fn();
    render(<KitEditorSheet {...base} inventoryFailed onRetryInventory={onRetry} />);
    const sheet = screen.getByRole('dialog', { name: /New kit/ });
    expect(within(sheet).queryByLabelText('Find or add gear')).toBeNull();
    const alert = within(sheet).getByRole('alert');
    expect(alert).toHaveTextContent("Couldn't load your gear");
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
