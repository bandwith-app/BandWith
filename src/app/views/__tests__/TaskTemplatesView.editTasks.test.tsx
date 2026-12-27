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
import { render, cleanup, screen, fireEvent, waitFor, act, within } from '@testing-library/react';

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

const toasts = vi.hoisted(() => ({ last: null as null | { onClick: () => void } }));
vi.mock('@/lib/appToast', () => ({ dismissAppToast: () => {}, showAppToast: (_m: string, _t: string, action?: { onClick: () => void }) => { toasts.last = action ?? null; return ''; } }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { undoDelete } from '@/lib/deferredDelete';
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
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Who and when: Pack teh truck' }));
    const first = screen.getByRole('textbox', { name: 'To-do' }) as HTMLInputElement;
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
    expect((await screen.findAllByText(/Default list/)).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText('Club gig'));
    expect(await screen.findByText(LINE)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Edit a copy' }));
    await waitFor(() => expect(svc.duplicateTemplate).toHaveBeenCalledTimes(1));
    expect((svc.duplicateTemplate.mock.calls[0] as unknown as [{ id: string }])[0].id).toBe('tt-club');
    // The copy opens in the editor.
    expect(await screen.findByDisplayValue('Club gig (Copy)')).toBeTruthy();
  });

  it('an admin’s own list opens to be changed or used, at once', async () => {
    render(<TaskTemplatesView onBack={() => {}} bandId="band-1" />);
    fireEvent.click(await screen.findByRole('heading', { name: 'Wedding' }));
    expect(await screen.findByDisplayValue('Wedding')).toBeTruthy();
    expect(screen.getByText('Pack teh truck')).toBeTruthy();
  });

  it('its menu never changes the original', async () => {
    render(<TaskTemplatesView onBack={() => {}} bandId="band-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Club gig' }));
    expect(within(await screen.findByRole('dialog', { name: 'Options' })).getAllByRole('button').map((x) => x.textContent).filter(Boolean)).toEqual(['Use on a gig', 'Edit a copy']);
  });

  it('a member reads the explanation instead of nothing', async () => {
    render(<TaskTemplatesView onBack={() => {}} bandId="band-1" canEdit={false} />);
    fireEvent.click(await screen.findByText('Club gig'));
    expect(await screen.findByText(LINE)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit a copy' })).toBeNull();
    expect(screen.queryByRole('button', { name: /use on a gig/i })).toBeNull();
  });
});

describe('a list is used and changed from one page', () => {
  const people = [{ id: 'jonah', name: 'Jonah R.' }];
  const openWedding = async () => {
    render(<TaskTemplatesView onBack={() => {}} bandId="band-1" people={people} events={[{ id: 'g1', title: 'Hudson Valley Wedding', date: '2099-06-06', kind: 'gig' }]} />);
    fireEvent.click(await screen.findByRole('heading', { name: 'Wedding' }));
  };

  it('nothing changed: its button puts it on a gig, the next gigs right there', async () => {
    await openWedding();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Choose gig: Use on a gig' }));
    expect(await screen.findByRole('button', { name: /Hudson Valley Wedding/ })).toBeTruthy();
  });

  it('who does it each time and when are kept in the list; new ones are not Required, with no day', async () => {
    await openWedding();
    const field = await screen.findByRole('textbox', { name: 'Add a to-do' });
    fireEvent.change(field, { target: { value: 'Bring the PA' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Jonah R.' }));
    fireEvent.click(screen.getByRole('button', { name: '1 week before' }));
    fireEvent.change(field, { target: { value: 'Call the couple' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(svc.updateTemplate).toHaveBeenCalledTimes(1));
    const tasks = (svc.updateTemplate.mock.calls[0] as unknown as [string, { tasks: any[] }])[1].tasks;
    expect(tasks[2]).toMatchObject({ title: 'Bring the PA', who: ['jonah'], dueOffset: -7, required: false });
    expect(tasks[3]).toMatchObject({ title: 'Call the couple', required: false });
    expect(tasks[3].dueOffset).toBeUndefined();
  });

  it('a to-do taken out comes back where it was', async () => {
    await openWedding();
    fireEvent.click(await screen.findByRole('button', { name: 'Who and when: Pack teh truck' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Pack teh truck' }));
    expect(screen.queryByText('Pack teh truck')).toBeNull();
    act(() => toasts.last!.onClick());
    expect(screen.getAllByRole('button', { name: /^Reorder/ }).map((x) => x.getAttribute('aria-label'))).toEqual(['Reorder Pack teh truck', 'Reorder Soundcheck']);
  });
});

describe('a list deleted', () => {
  it('goes at once, with Undo; nothing is deleted until its time is over', async () => {
    render(<TaskTemplatesView onBack={() => {}} bandId="band-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Wedding' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.queryByRole('heading', { name: 'Wedding' })).toBeNull();
    act(() => void undoDelete('todo-list:tt-wed'));
    expect(screen.getAllByRole('heading', { level: 3 }).map((x) => x.textContent)).toEqual(['Club gig', 'Wedding']);
  });
});
