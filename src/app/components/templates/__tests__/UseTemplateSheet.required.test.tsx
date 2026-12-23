/**
 * Case 239 (12-20): "Use this list" on a gig the band already has. The list's
 * Required tasks stay required on the gig (they were saved as plain rows).
 * Made-up band (New York).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
const svc = vi.hoisted(() => ({
  listEventTasks: vi.fn(async () => ({ data: [], error: null })),
  syncEventTasks: vi.fn(async () => ({ error: null })),
}));
vi.mock('@/lib/services/eventTasks', async (orig) => ({ ...(await orig<object>()), ...svc }));

import { UseTemplateSheet } from '../UseTemplateSheet';

// Whole screens render here: slow on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const template = {
  id: 'tt-rehearsal', band_id: 'band-1', name: 'Before every rehearsal', description: '', category: 'rehearsal', is_default: true, created_at: '',
  tasks: [
    { id: 't1', title: 'Book the room', dueOffset: -7, required: true },
    { id: 't2', title: 'Update click tracks', dueOffset: -1, required: false },
  ],
} as any;

describe('239: Use this list → an existing gig', () => {
  it('the Required task is saved required', async () => {
    const onAdded = vi.fn();
    render(
      <UseTemplateSheet
        open
        onClose={() => {}}
        template={template}
        events={[{ id: 'g-wed', title: 'Hudson Valley Wedding', date: '2099-06-06', kind: 'gig' }]}
        bandId="band-1"
        onNew={() => {}}
        onAdded={onAdded}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Hudson Valley Wedding/ }));
    await waitFor(() => expect(svc.syncEventTasks).toHaveBeenCalledTimes(1));
    const drafts = (svc.syncEventTasks.mock.calls[0] as unknown as [string, any[]])[1];
    expect(drafts[0]).toMatchObject({ title: 'Book the room', required: true });
    expect(drafts[1]).toMatchObject({ title: 'Update click tracks', required: false });
  });

  it('whoever does it each time comes along; whoever left the band does not; Undo takes out just these', async () => {
    const onAdded = vi.fn();
    const list = { ...template, tasks: [{ id: 't1', title: 'Book the room', who: ['jonah', 'gone'] }] };
    render(
      <UseTemplateSheet
        open onClose={() => {}} template={list} bandId="band-1" onNew={() => {}} onAdded={onAdded} people={[{ id: 'jonah', name: 'Jonah R.' }]}
        events={[{ id: 'g-wed', title: 'Hudson Valley Wedding', date: '2099-06-06', kind: 'gig' }]}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Hudson Valley Wedding/ }));
    await waitFor(() => expect(onAdded).toHaveBeenCalledTimes(1));
    const calls = svc.syncEventTasks.mock.calls as unknown as [string, any[], string, string[]][];
    expect(calls[0][1][0].assigneeIds).toEqual(['jonah']);
    await onAdded.mock.calls[0][1]();
    expect(calls[1]).toEqual(['g-wed', [], '2099-06-06', [calls[0][1][0].clientId]]);
  });
});
