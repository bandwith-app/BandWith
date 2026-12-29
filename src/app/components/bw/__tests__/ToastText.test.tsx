/**
 * Case 311 (review of afc1c9806): the same words twice in a row must reach a
 * screen reader twice. A live region announces a change to its content, so
 * each toast needs its own text node, even with the same words.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ToastActions, ToastText, toastIdOf } from '../ToastText';

describe('ToastText', () => {
  it('the same words in a new toast replace the node (announced again)', () => {
    const first = { message: 'Saved', type: 'success' };
    const second = { message: 'Saved', type: 'success' };
    const { container, rerender } = render(<div role="status"><ToastText toast={first} /></div>);
    const before = container.querySelector('span');
    rerender(<div role="status"><ToastText toast={second} /></div>);
    const after = container.querySelector('span');
    expect(after?.textContent).toBe('Saved');
    expect(after).not.toBe(before);
    expect(container.querySelectorAll('span')).toHaveLength(1);
  });

  it('the same toast re-rendered keeps its node (not read twice)', () => {
    const toast = { message: 'Saved', type: 'success' };
    const { container, rerender } = render(<div role="status"><ToastText toast={toast} /></div>);
    const before = container.querySelector('span');
    rerender(<div role="status"><ToastText toast={toast} /></div>);
    expect(container.querySelector('span')).toBe(before);
    expect(toastIdOf(toast)).toBe(toastIdOf(toast));
  });
});

// Walk C8: from the event's own page a "no" had Undo only; from Home's row it had "Add a note" too.
describe('ToastActions', () => {
  it('a no has Undo and "Add a note": each closes the toast and does its own', () => {
    const [undo, note, close] = [vi.fn(), vi.fn(), vi.fn()];
    render(<ToastActions toast={{ action: { label: 'Undo', onClick: undo }, more: { label: 'Add a note', onClick: note } }} close={close} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add a note' }));
    expect([note.mock.calls.length, undo.mock.calls.length, close.mock.calls.length]).toEqual([1, 0, 1]);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalledTimes(1);
  });
  it('as tall as their words, on two lines too ("Notiz hinzufügen", walk 10 H4)', () => {
    const { container } = render(<ToastActions toast={{ action: { label: 'Rückgängig', onClick: () => {} }, more: { label: 'Notiz hinzufügen', onClick: () => {} } }} close={() => {}} />);
    expect(container.querySelector('[data-toast-buttons]')).not.toBeNull();
    for (const b of screen.getAllByRole('button')) expect(b.className).toMatch(/(?=.*\bmin-h-8\b)(?=.*\bpy-1\b)(?=.*overflow-wrap:break-word)/);
  });
  it('nothing to do: no buttons', () => {
    const { container } = render(<ToastActions toast={{}} close={() => {}} />);
    expect(container.innerHTML).toBe('');
  });
});
