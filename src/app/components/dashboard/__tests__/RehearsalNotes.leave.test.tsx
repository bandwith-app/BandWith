/**
 * Dec 20 feedback 23 (rehearsal note) and 249: a half-written note asks
 * before a tap outside loses it; notes that could not be read say so, with
 * Try again, never "No notes yet" and its New note.
 */
import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within, waitFor } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { NoteEditorSheet, RehearsalNotesSection } from '../RehearsalNotes';
import type { RehearsalNote } from '@/lib/rehearsalNotes';

afterEach(cleanup);

const blank: RehearsalNote = {
  id: '', bandId: 'b', eventId: 'e', date: '2026-11-20', sessionId: null,
  songId: null, songTitle: null, preset: null, section: null, line: null, body: null,
  scope: 'band', status: 'open', markedAtS: null, createdBy: 'u', okBy: null, okAt: null,
  createdAt: '2026-11-20T20:00:00Z', assignees: [],
} as unknown as RehearsalNote;

const Host: React.FC<{ save: (n: RehearsalNote) => void }> = ({ save }) => {
  const [open, setOpen] = useState(true);
  const controls = { userId: 'u', isAdmin: true, save, remove: vi.fn(), practised: vi.fn(), ok: vi.fn() } as never;
  return (
    <>
      <span>{open ? 'sheet open' : 'sheet closed'}</span>
      <NoteEditorSheet open={open} note={blank} controls={controls} songs={[]} members={[]} onClose={() => setOpen(false)} />
    </>
  );
};
const scrim = () => document.querySelector('.bw-rail-sheet.bg-black\\/60') as HTMLElement;

describe('rehearsal note: leaving (23)', () => {
  it('untouched: a tap outside closes', () => {
    render(<Host save={vi.fn()} />);
    fireEvent.click(scrim());
    expect(screen.getByText('sheet closed')).toBeTruthy();
  });

  it('typed: a tap outside asks; Save saves the note and closes', async () => {
    const save = vi.fn();
    render(<Host save={save} />);
    fireEvent.change(screen.getByPlaceholderText('e.g. Bridge rushes, count it in'), { target: { value: 'Bridge rushes' } });
    fireEvent.click(scrim());
    const q = await screen.findByRole('dialog', { name: 'Save your changes?' });
    expect(screen.getByText('sheet open')).toBeTruthy();
    fireEvent.click(within(q).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByText('sheet closed')).toBeTruthy());
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ body: 'Bridge rushes' }));
  });
});

describe('notes not read (249)', () => {
  it('"Couldn’t load the notes" with Try again, not "No notes yet" nor New note', () => {
    const retry = vi.fn();
    const controls = { enabled: true, notes: [], loaded: true, loadFailed: true, retry, waiting: 0, userId: 'u', isAdmin: true } as never;
    render(<RehearsalNotesSection controls={controls} songs={[]} members={[]} sheets={{ newNote: vi.fn(), setEditing: vi.fn() } as never} />);
    expect(screen.getByRole('alert').textContent).toContain('Couldn’t load the notes');
    expect(screen.queryByText('No notes yet.')).toBeNull();
    expect(screen.queryByRole('button', { name: /New note/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
