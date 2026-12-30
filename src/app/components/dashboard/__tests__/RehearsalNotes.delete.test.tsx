/**
 * Case 62 (12-20 feedback, L-B9): one tap on Delete removed a rehearsal note
 * for the whole band, with no question and no Undo, and a tap outside with
 * new text dropped it. Now the note goes with "Note deleted · Undo", and
 * closing with changed text asks first.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within, waitFor, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

const lockNow = vi.hoisted(() => ({ on: false, waiting: null as (() => unknown) | null }));
vi.mock('@/lib/liveLock', async (orig) => ({
  ...(await orig<object>()),
  lockGate: (proceed?: () => unknown) => (lockNow.on && (lockNow.waiting = proceed ?? null), lockNow.on),
}));
import { NoteEditorSheet } from '../RehearsalNotes';
import { UndoDeleteToast } from '@/app/components/ui/UndoDeleteToast';
import { flushDeletes, resetDeferredDeletes } from '@/lib/deferredDelete';
import { isNoteHidden } from '@/app/components/event/hiddenNotes';
import type { RehearsalNote } from '@/lib/rehearsalNotes';

const note: RehearsalNote = {
  id: 'n1', bandId: 'b', eventId: 'e', date: '2026-12-20', sessionId: null,
  songId: 's1', songTitle: 'Ferry Lights', preset: null, section: null, line: null, body: 'Start on the bass',
  scope: 'band', status: 'open', markedAtS: null, createdBy: 'u', okBy: null, okAt: null,
  createdAt: '2026-12-20T20:00:00Z', assignees: [],
};

const setup = () => {
  const controls = { userId: 'u', isAdmin: true, save: vi.fn(), remove: vi.fn(), practised: vi.fn(), ok: vi.fn() };
  const onClose = vi.fn();
  render(
    <>
      <NoteEditorSheet open note={note} controls={controls as never} songs={[{ songId: 's1', title: 'Ferry Lights', lyrics: null }]} members={[]} onClose={onClose} />
      <UndoDeleteToast />
    </>,
  );
  return { controls, onClose };
};

beforeEach(() => resetDeferredDeletes());
afterEach(() => {
  cleanup();
  resetDeferredDeletes();
});

describe('Deleting a rehearsal note: it goes, with Undo (case 62)', () => {
  it('Delete: the note leaves the lists at once, "Note deleted · Undo"; Undo brings it back and nothing is deleted', async () => {
    const { controls, onClose } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onClose).toHaveBeenCalled();
    expect(isNoteHidden('n1')).toBe(true);
    const toast = await screen.findByTestId('undo-delete-toast');
    expect(toast).toHaveTextContent('Note deleted');
    expect(controls.remove).not.toHaveBeenCalled();
    fireEvent.click(within(toast).getByRole('button', { name: 'Undo' }));
    expect(isNoteHidden('n1')).toBe(false);
    await act(() => flushDeletes());
    expect(controls.remove).not.toHaveBeenCalled();
  });

  it('when the time is up it is deleted for the band', async () => {
    const { controls } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await act(() => flushDeletes());
    expect(controls.remove).toHaveBeenCalledWith('n1');
  });

  it('closing with changed text asks first', async () => {
    const { onClose, controls } = setup();
    const sheet = screen.getByRole('dialog', { name: /Edit note/ });
    fireEvent.change(within(sheet).getByRole('textbox'), { target: { value: 'Start on the drums' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close sheet' }));
    expect(onClose).not.toHaveBeenCalled();
    const q = await screen.findByRole('dialog', { name: /Save your changes\?/ });
    fireEvent.click(within(q).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(controls.save).not.toHaveBeenCalled();
  });
});

describe('the note editor, open when the lock came', () => {
  it('neither saves nor deletes until the unlock', async () => {
    const { controls } = setup();
    const sheet = screen.getByRole('dialog', { name: /Edit note/ });
    fireEvent.change(within(sheet).getByRole('textbox'), { target: { value: 'Start on the drums' } });
    lockNow.on = true;
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save note' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Delete' }));
    await act(() => flushDeletes());
    expect(controls.save).not.toHaveBeenCalled();
    expect(controls.remove).not.toHaveBeenCalled();
    expect(screen.queryByTestId('undo-delete-toast')).toBeNull();
    lockNow.on = false;
  });
});
