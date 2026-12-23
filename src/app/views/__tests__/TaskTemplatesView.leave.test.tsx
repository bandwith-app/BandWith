/**
 * Dec 20 feedback 237 (Back closed the whole To-do lists page and the list
 * typed was lost), 271 (a failed save stays by the button with Try again)
 * and 316 (no server text, in the app's words).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within, act } from '@testing-library/react';

const insertResult = vi.fn();
const updateResult = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: async () => ({ data: [], error: null }) }),
      insert: () => ({ select: () => ({ single: () => insertResult() }) }),
      update: () => ({ eq: () => ({ select: async () => updateResult() }) }),
    }),
  },
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/services/taskTemplates', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/taskTemplates')>()),
  listTemplates: vi.fn(async () => ({
    data: [{ id: 'tt-1', band_id: 'band-1', name: 'Club gig', description: '', category: 'other', tasks: [{ id: 't1', title: 'Load in', required: true }], is_default: false, created_at: '' }],
    error: null,
  })),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { TaskTemplatesView } from '../TaskTemplatesView';
import { listTemplates } from '@/lib/services/taskTemplates';
import { handleBackFromStack } from '@/lib/backStack';

afterEach(cleanup);
beforeEach(() => insertResult.mockReset());

const openNewList = async (onBack = vi.fn()) => {
  render(<TaskTemplatesView onBack={onBack} bandId="band-1" />);
  await screen.findByText('Club gig');
  fireEvent.click(screen.getByRole('button', { name: /new to-do list/i }));
  await screen.findByLabelText('List name');
  return onBack;
};
const typeList = () => {
  fireEvent.change(screen.getByLabelText('List name'), { target: { value: 'Festival' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Add a to-do' }), { target: { value: 'Pack the truck' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
};
const back = () =>
  act(() => {
    handleBackFromStack();
  });

describe('To-do list form: leaving (237)', () => {
  it('untouched: Back closes only the form, the page stays', async () => {
    const onBack = await openNewList();
    back();
    await waitFor(() => expect(screen.queryByLabelText('List name')).toBeNull());
    expect(screen.queryByText('Save this list?')).toBeNull();
    expect(onBack).not.toHaveBeenCalled();
    expect(screen.getByText('Club gig')).toBeTruthy();
  });

  it('typed: Back asks "Save this list?"; Keep editing keeps it; Discard closes only the form', async () => {
    const onBack = await openNewList();
    typeList();
    back();
    const question = await screen.findByRole('dialog', { name: 'Save this list?' });
    expect(within(question).getByRole('button', { name: 'Save' })).toBeTruthy();
    fireEvent.click(within(question).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save this list?' })).toBeNull());
    expect(screen.getByLabelText('List name')).toHaveValue('Festival');
    expect(screen.getByText('Pack the truck')).toBeTruthy();
    back();
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Save this list?' })).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.queryByLabelText('List name')).toBeNull());
    expect(onBack).not.toHaveBeenCalled();
  });

  it('Save in the question saves the list and closes the form', async () => {
    insertResult.mockResolvedValueOnce({
      data: { id: 'tt-2', band_id: 'band-1', name: 'Festival', description: null, category: 'other', tasks: [{ id: 'x', title: 'Pack the truck', required: true }], is_default: false, created_at: '' },
      error: null,
    });
    await openNewList();
    typeList();
    back();
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Save this list?' })).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByLabelText('List name')).toBeNull());
    expect(screen.getByText('Festival')).toBeTruthy();
  });
});

describe('To-do list form: nothing typed is lost', () => {
  it('the app closed with a list half written: it is there on opening New to-do list again', async () => {
    const one = render(<TaskTemplatesView onBack={vi.fn()} bandId="band-1" userId="u1" />);
    await screen.findByText('Club gig');
    fireEvent.click(screen.getByRole('button', { name: /new to-do list/i }));
    await screen.findByLabelText('List name');
    typeList();
    one.unmount();
    render(<TaskTemplatesView onBack={vi.fn()} bandId="band-1" userId="u1" />);
    await screen.findByText('Club gig');
    fireEvent.click(screen.getByRole('button', { name: /new to-do list/i }));
    expect(await screen.findByLabelText('List name')).toHaveValue('Festival');
    expect(screen.getByText('Pack the truck')).toBeTruthy();
    back();
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Save this list?' })).getByRole('button', { name: 'Discard' }));
    fireEvent.click(await screen.findByRole('button', { name: /new to-do list/i }));
    expect(await screen.findByLabelText('List name')).toHaveValue('');
  });

  it('Save with something missing says what, by its field', async () => {
    await openNewList();
    fireEvent.click(screen.getByRole('button', { name: 'Save list' }));
    expect(screen.getByLabelText('List name')).toHaveAccessibleDescription('Give the list a name.');
    expect(document.activeElement).toBe(screen.getByLabelText('List name'));
    fireEvent.change(screen.getByLabelText('List name'), { target: { value: 'Festival' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save list' }));
    expect(screen.getByText('Add at least one to-do.')).toBeTruthy();
    expect(insertResult).not.toHaveBeenCalled();
  });
});

describe('To-do list form: saving (271, 316)', () => {
  it('a refused save stays by the button in words, with Ask an admin; nothing typed is lost', async () => {
    insertResult.mockResolvedValueOnce({ data: null, error: { message: 'new row violates row-level security policy', code: '42501' } });
    await openNewList();
    typeList();
    fireEvent.click(screen.getByRole('button', { name: 'Save list' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Only band admins can do this.');
    expect(alert.textContent).not.toMatch(/row-level|policy/);
    expect(screen.getByLabelText('List name')).toHaveValue('Festival');
    insertResult.mockResolvedValueOnce({
      data: { id: 'tt-2', band_id: 'band-1', name: 'Festival', description: null, category: 'other', tasks: [{ id: 'x', title: 'Pack the truck', required: true }], is_default: false, created_at: '' },
      error: null,
    });
    // Hub review of 316: a permission refusal offers Ask an admin; retrying it never helps.
    expect(within(alert).getByRole('button', { name: 'Ask an admin' })).toBeTruthy();
    expect(within(alert).queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});

describe('a list this person may no longer change (219)', () => {
  const edit = async () => {
    render(<TaskTemplatesView onBack={vi.fn()} bandId="band-1" />);
    await screen.findByText('Club gig');
    fireEvent.click(screen.getByRole('button', { name: /^Actions for/ }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }));
    fireEvent.change(await screen.findByLabelText('List name'), { target: { value: 'Festival' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    return screen.findByRole('alert');
  };
  const name = () => screen.getByLabelText('List name') as HTMLInputElement;

  it('no row changed: the saved name, read-only, no Save, Ask an admin; Back closes without asking', async () => {
    updateResult.mockReturnValue({ data: [], error: null });
    const alert = await edit();
    expect(within(alert).getByRole('button', { name: 'Ask an admin' })).toBeTruthy();
    expect(name().value).toBe('Club gig');
    expect(name().matches(':disabled')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    // Nor its order: the drag was not a control the read-only form stops.
    expect(screen.getByText('Load in')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Reorder/ })).toBeNull();
    back();
    await waitFor(() => expect(screen.queryByLabelText('List name')).toBeNull());
  });

  it('a failure a retry can fix keeps what was typed', async () => {
    updateResult.mockReturnValue({ data: null, error: new TypeError('Failed to fetch') });
    const alert = await edit();
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(name().value).toBe('Festival');
    expect(name().matches(':disabled')).toBe(false);
  });
});

// Audit Dec 22 (M3)
it('the band switched while its lists were on their way: they never land under the other', async () => {
  const list = (id: string, name: string) => ({ data: [{ id, band_id: id, name, description: '', category: 'other', tasks: [], is_default: false, created_at: '' }], error: null });
  let late: (v: unknown) => void = () => {};
  vi.mocked(listTemplates)
    .mockImplementationOnce(() => new Promise((r) => (late = r)) as never)
    .mockResolvedValueOnce(list('tt-9', 'Rooftop set') as never);
  const { rerender } = render(<TaskTemplatesView onBack={() => {}} bandId="band-1" />);
  rerender(<TaskTemplatesView onBack={() => {}} bandId="band-2" />);
  await screen.findByText('Rooftop set');
  await act(async () => late(list('tt-1', 'Club gig')));
  expect(screen.queryByText('Club gig')).toBeNull();
});
