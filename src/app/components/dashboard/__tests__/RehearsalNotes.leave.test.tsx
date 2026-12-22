/**
 * Dec 20 feedback 23 (rehearsal note) and 249: a half-written note asks
 * before a tap outside loses it; notes that could not be read say so, with
 * Try again, never "No notes yet" and its New note.
 */
import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen, cleanup, fireEvent, within, waitFor } from '@testing-library/react';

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

// Final audit M7, Opus review: with the device full a note is sent at once, and that can be slow.
describe('a note still being sent', () => {
  const box = () => screen.getByPlaceholderText('e.g. Bridge rushes, count it in');

  it('a tap outside waits for it: the sheet stays until it is sent', async () => {
    let done: (ok: boolean) => void = () => {};
    render(<Host save={(() => new Promise<boolean>((r) => (done = r))) as never} />);
    fireEvent.change(box(), { target: { value: 'Bridge rushes' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
    fireEvent.click(scrim());
    expect(screen.queryByRole('dialog', { name: 'Save your changes?' })).toBeNull();
    expect(screen.getByText('sheet open')).toBeTruthy();
    await act(async () => done(true));
    await waitFor(() => expect(screen.getByText('sheet closed')).toBeTruthy());
  });

  it('nothing can be typed meanwhile, and after 10 seconds the sheet can be left', async () => {
    vi.useFakeTimers();
    try {
      render(<Host save={(() => new Promise<boolean>(() => {})) as never} />);
      fireEvent.change(box(), { target: { value: 'Bridge rushes' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
      expect(box()).toBeDisabled();
      await act(async () => vi.advanceTimersByTime(10_000));
      fireEvent.click(scrim());
      await act(async () => vi.advanceTimersByTime(500));
      // Only ways out that work: Save would wait for the same send.
      const q = screen.getAllByRole('dialog').find((d) => within(d).queryByRole('button', { name: /Discard/ }))!;
      expect(within(q).queryByRole('button', { name: 'Save' })).toBeNull();
      fireEvent.click(within(q).getByRole('button', { name: /Discard/ }));
      await act(async () => vi.advanceTimersByTime(500));
      expect(screen.getByText('sheet closed')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(['Discard', 'Keep editing'])('the question’s own Save is slow: after 10 seconds %s works', async (way) => {
    vi.useFakeTimers();
    try {
      let done: (ok: boolean) => void = () => {};
      render(<Host save={(() => new Promise<boolean>((r) => (done = r))) as never} />);
      fireEvent.change(box(), { target: { value: 'Bridge rushes' } });
      fireEvent.click(scrim());
      await act(async () => vi.advanceTimersByTime(500));
      const q = () => screen.getAllByRole('dialog').find((d) => within(d).queryByRole('button', { name: /Discard/ }))!;
      fireEvent.click(within(q()).getByRole('button', { name: 'Save' }));
      await act(async () => vi.advanceTimersByTime(9_000));
      expect(within(q()).getByRole('button', { name: way })).toBeDisabled();
      await act(async () => vi.advanceTimersByTime(1_500));
      fireEvent.click(within(q()).getByRole('button', { name: way }));
      await act(async () => vi.advanceTimersByTime(500));
      expect(screen.getByText(way === 'Discard' ? 'sheet closed' : 'sheet open')).toBeTruthy();
      // Its answer, later, closes nothing and the words are still there.
      await act(async () => done(true));
      await act(async () => vi.advanceTimersByTime(500));
      if (way === 'Keep editing') expect(box()).toHaveValue('Bridge rushes');
      expect(screen.getByText(way === 'Discard' ? 'sheet closed' : 'sheet open')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('another note opened meanwhile: it stays open with its words, and its Save saves it', async () => {
    const ends: Array<(ok: boolean) => void> = [];
    const save = vi.fn((_n: RehearsalNote) => new Promise<boolean>((r) => ends.push(r)));
    const onClose = vi.fn();
    const controls = { userId: 'u', isAdmin: true, save, remove: vi.fn(), practised: vi.fn(), ok: vi.fn() } as never;
    const at = (note: RehearsalNote) => <NoteEditorSheet open note={note} controls={controls} songs={[]} members={[]} onClose={onClose} />;
    const view = render(at(blank));
    fireEvent.change(box(), { target: { value: 'Bridge rushes' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
    view.rerender(at({ ...blank, date: '2026-11-27' }));
    fireEvent.change(box(), { target: { value: 'Softer ending' } });
    await act(async () => ends[0](true));
    expect(onClose).not.toHaveBeenCalled();
    expect(box()).toHaveValue('Softer ending');
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
    expect(save.mock.calls.map(([n]) => n.body)).toEqual(['Bridge rushes', 'Softer ending']);
    expect(save.mock.calls[1][0].id).not.toBe(save.mock.calls[0][0].id);
    await act(async () => ends[1](true));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
