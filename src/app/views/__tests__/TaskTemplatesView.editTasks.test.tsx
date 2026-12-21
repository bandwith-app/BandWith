/**
 * Settings > To-do lists (12-20).
 * 238: editing a list, a task's text is corrected where it is (no remove and
 *      type again) and tasks are put in order (drag, or the keyboard on the
 *      grip); Save keeps both.
 * 240: a default list says it is one, one line explains what admins and
 *      members can do, and admins get "Edit a copy".
 * Made-up band (New York).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/haptics', () => ({
  haptic: {
    tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn(),
    pickUp: vi.fn(), dragTick: vi.fn(), drop: vi.fn(),
  },
}));
const lists = vi.hoisted(() => {
  const club = {
    id: 'tt-club', band_id: 'band-1', name: 'Club gig', description: 'Load-in and soundcheck', category: 'other', is_default: true, created_at: '',
    tasks: [
      { id: 'c1', title: 'Pack the truck', dueOffset: -1, required: true },
      { id: 'c2', title: 'Soundcheck', dueOffset: 0, required: false },
    ],
  };
  const wedding = {
    id: 'tt-wed', band_id: 'band-1', name: 'Wedding', description: '', category: 'wedding', is_default: false, created_at: '',
    tasks: [
      { id: 'w1', title: 'Pack teh truck', dueOffset: -1, required: true },
      { id: 'w2', title: 'Soundcheck', dueOffset: 0, required: false },
    ],
  };
  return { club, wedding };
});
const svc = vi.hoisted(() => ({
  updateTemplate: vi.fn(async (id: string, input: any) => ({ data: { ...lists.wedding, ...input, id }, error: null })),
  duplicateTemplate: vi.fn(async (tpl: any) => ({ data: { ...tpl, id: 'tt-copy', name: `${tpl.name} (Copy)`, is_default: false }, error: null })),
}));
vi.mock('@/lib/services/taskTemplates', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/taskTemplates')>()),
  listTemplates: vi.fn(async () => ({ data: [lists.club, lists.wedding], error: null })),
  updateTemplate: svc.updateTemplate,
  duplicateTemplate: svc.duplicateTemplate,
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { TaskTemplatesView } from '../TaskTemplatesView';

// Whole screens render here: slow on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const LINE = 'Admins add lists to gigs. Default lists can’t be deleted.';

describe('238: a task is corrected and moved', () => {
  it('tap the text to correct it, move Soundcheck up, Save keeps both', async () => {
    render(<TaskTemplatesView onBack={() => {}} bandId="band-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Wedding' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));

    const first = (await screen.findByDisplayValue('Pack teh truck')) as HTMLInputElement;
    fireEvent.change(first, { target: { value: 'Pack the truck' } });
    fireEvent.keyDown(screen.getByRole('button', { name: 'Reorder Soundcheck' }), { key: 'ArrowUp' });

    fireEvent.click(screen.getByRole('button', { name: /Save changes/ }));
    await waitFor(() => expect(svc.updateTemplate).toHaveBeenCalledTimes(1));
    const [, input] = svc.updateTemplate.mock.calls[0] as unknown as [string, { tasks: { id: string; title: string; required?: boolean }[] }];
    expect(input.tasks.map((t) => t.title)).toEqual(['Soundcheck', 'Pack the truck']);
    expect(input.tasks[1]).toMatchObject({ id: 'w1', required: true });
  });
});

describe('240: default lists explain themselves', () => {
  it('the card and the open list say “Default list”; the line explains; admins can Edit a copy', async () => {
    render(<TaskTemplatesView onBack={() => {}} bandId="band-1" />);
    expect((await screen.findAllByText('Default list')).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText('Club gig'));
    expect(await screen.findByText(LINE)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Edit a copy' }));
    await waitFor(() => expect(svc.duplicateTemplate).toHaveBeenCalledTimes(1));
    expect((svc.duplicateTemplate.mock.calls[0] as unknown as [{ id: string }])[0].id).toBe('tt-club');
    // The copy opens in the editor.
    expect(await screen.findByDisplayValue('Club gig (Copy)')).toBeTruthy();
  });

  it('an admin’s own list opens with Edit', async () => {
    render(<TaskTemplatesView onBack={() => {}} bandId="band-1" />);
    fireEvent.click(await screen.findByRole('heading', { name: 'Wedding' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    expect(await screen.findByDisplayValue('Pack teh truck')).toBeTruthy();
  });

  it('a member reads the explanation instead of nothing', async () => {
    render(<TaskTemplatesView onBack={() => {}} bandId="band-1" canEdit={false} />);
    fireEvent.click(await screen.findByText('Club gig'));
    expect(await screen.findByText(LINE)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit a copy' })).toBeNull();
    expect(screen.queryByRole('button', { name: /use this list/i })).toBeNull();
  });
});
