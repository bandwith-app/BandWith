// The device can't store the draft: "added to the draft" was said anyway.
import React from 'react';
import { it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
import { UseTemplateSheet } from '../UseTemplateSheet';
import { saveEventDraft } from '@/lib/wizardDrafts';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

it('the tasks can’t be stored with the draft: it says so and the sheet stays', () => {
  saveEventDraft({ id: 'd1', userId: 'u1', bandId: 'b1', title: 'Wedding Gig', eventType: 'club', state: { tasks: [] } });
  const onAdded = vi.fn();
  render(
    <UseTemplateSheet open onClose={vi.fn()} template={{ id: 't1', name: 'Load-in', tasks: [{ title: 'Pack the van' }] } as any} events={[]} userId="u1" bandId="b1" onNew={vi.fn()} onAdded={onAdded} />,
  );
  fireEvent.click(screen.getByText('An existing gig, rehearsal or quote'));
  vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
  fireEvent.click(screen.getByText('Wedding Gig'));
  expect(onAdded).not.toHaveBeenCalled();
  expect(screen.getByRole('alert').textContent).toBe('Could not add the tasks. Try again.');
});
