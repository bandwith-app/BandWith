import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';

/**
 * New rehearsal, its tasks (12-20):
 * 236: a task typed in the field but not "Add"-ed is saved with the rehearsal
 *      (phone steps and the wide one-page form), not lost.
 * 235: each task can be given to one or more members ("Who does it?").
 * 239: a to-do list's Required stays on its task.
 * Made-up band (New York).
 */
const roster = [
  { user_id: 'u1', role: 'admin', is_active: true, profile: { full_name: 'Leo M.' } },
  { user_id: 'u2', role: 'member', is_active: true, profile: { full_name: 'Marta C.' } },
  { user_id: 'u3', role: 'member', is_active: true, profile: { full_name: 'Jonah R.' } },
];
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members: roster }, bands: [], isAdmin: true }),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/supabase', () => {
  const result = Promise.resolve({ data: null, error: null });
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? result.then.bind(result) : chain),
    apply: () => chain,
  });
  return { supabase: chain };
});
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: [], error: null })),
  getSetlists: vi.fn(async () => ({ data: [], error: null })),
  getSetlist: vi.fn(async () => ({ data: null, error: null })),
  getSetlistSongIds: vi.fn(async () => ({ data: [], error: null })),
}));
vi.mock('@/app/components/ui/DatePicker', async (orig) => ({
  ...(await orig<typeof import('@/app/components/ui/DatePicker')>()),
  DatePicker: ({ id, value }: { id?: string; value?: string }) => <input id={id} data-testid={id} value={value || ''} readOnly />,
}));
vi.mock('@/lib/services/eventTasks', () => ({ listEventTasks: vi.fn(async () => ({ data: [], error: null })) }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(() => new Promise(() => {})),
}));
vi.mock('@/app/components/ui/VenueAutocomplete', () => ({
  VenueAutocomplete: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="Location / studio" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
const drafts = vi.hoisted(() => ({ save: vi.fn(), del: vi.fn() }));
vi.mock('@/lib/wizardDrafts', async (orig) => ({
  ...(await orig<typeof import('@/lib/wizardDrafts')>()),
  saveEventDraft: drafts.save,
  deleteEventDraft: drafts.del,
}));

import { RehearsalCreationWizard } from '../RehearsalCreationWizard';

// The whole wizard renders several times per test: slow on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  document.documentElement.removeAttribute('data-bw-wide');
});

/** Phone steps: to the last step, with its Prep tasks card open. */
async function toTasks(props: Partial<React.ComponentProps<typeof RehearsalCreationWizard>> = {}) {
  const onCreate = vi.fn(async () => true);
  render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={onCreate} {...props} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
  fireEvent.change(screen.getByLabelText('Location / studio'), { target: { value: 'Blackbox Studios, Queens' } });
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
  fireEvent.click(await screen.findByRole('button', { name: /^Prep to-dos/ }));
  return onCreate;
}
const sentTasks = (onCreate: ReturnType<typeof vi.fn>) => (onCreate.mock.calls[0] as any[])[0].tasks as any[];

describe('236: the task typed but not added', () => {
  it('phone: Create rehearsal saves it', async () => {
    const onCreate = await toTasks();
    fireEvent.change(screen.getByRole('textbox', { name: 'Add a to-do' }), { target: { value: 'Bring the new mics' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create rehearsal' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(sentTasks(onCreate).map((t) => t.text)).toEqual(['Bring the new mics']);
  });

  it('phone: shown as added once the rehearsal is sent', async () => {
    await toTasks({ onCreate: vi.fn(async () => false) });
    fireEvent.change(screen.getByRole('textbox', { name: 'Add a to-do' }), { target: { value: 'Bring the new mics' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create rehearsal' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Who and when: Bring the new mics' })).toBeTruthy());
    expect((screen.getByRole('textbox', { name: 'Add a to-do' }) as HTMLInputElement).value).toBe('');
  });

  it('wide one-page form: Schedule rehearsal saves it', async () => {
    document.documentElement.setAttribute('data-bw-wide', '');
    const onCreate = vi.fn(async () => true);
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={onCreate} />);
    fireEvent.change(await screen.findByLabelText('Location / studio'), { target: { value: 'Blackbox Studios, Queens' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Add a to-do' }), { target: { value: 'Bring the fog machine' } });
    fireEvent.click(screen.getByRole('button', { name: 'Schedule rehearsal' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(sentTasks(onCreate).map((t) => t.text)).toEqual(['Bring the fog machine']);
  });
});

describe('235: who does it', () => {
  it('a task added in New rehearsal is given to Jonah', async () => {
    const onCreate = await toTasks();
    fireEvent.change(screen.getByRole('textbox', { name: 'Add a to-do' }), { target: { value: 'Bring the PA' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Who' })).getByRole('button', { name: 'Jonah R.' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'When' })).getByRole('button', { name: 'On the day' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create rehearsal' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(sentTasks(onCreate)[0]).toMatchObject({ text: 'Bring the PA', assignedTo: ['u3'], dueOffset: 0 });
  });
});

describe('239: Required from a to-do list', () => {
  it('“Use this list” → New rehearsal keeps Required on the task', async () => {
    const onCreate = await toTasks({
      initialTasks: [
        { title: 'Book the room', dueOffset: -7, required: true },
        { title: 'Update click tracks', dueOffset: -1, required: false },
      ] as any,
    });
    expect(screen.getAllByText(/Required/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Create rehearsal' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(sentTasks(onCreate)[0]).toMatchObject({ text: 'Book the room', required: true });
    expect(sentTasks(onCreate)[1]).toMatchObject({ text: 'Update click tracks', required: false });
  });
});
