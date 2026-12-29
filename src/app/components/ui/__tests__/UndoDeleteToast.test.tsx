import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { UndoDeleteToast } from '../UndoDeleteToast';
import { UserError, userMessage } from '@/lib/userError';
import { UNDO_MS, resetDeferredDeletes, scheduleDelete } from '@/lib/deferredDelete';

beforeEach(() => {
  vi.useFakeTimers();
  resetDeferredDeletes();
});
afterEach(() => {
  cleanup();
  resetDeferredDeletes();
  vi.useRealTimers();
});

const gone = (q: () => HTMLElement | null) => expect(q()).toBeNull();

const song = (result: { error: Error | null } = { error: null }) => ({
  key: 'song:s1',
  label: 'Paper Boats',
  run: vi.fn(async () => result),
  restore: vi.fn(),
});

describe('UndoDeleteToast (U2.5)', () => {
  it('says what was deleted, with Undo, and Undo puts it back', async () => {
    render(<UndoDeleteToast />);
    const d = song();
    act(() => scheduleDelete(d));
    expect(screen.getByRole('status').textContent).toContain('Deleted “Paper Boats”');
    // With the phone's larger text Undo goes under the words, as in every other toast (large-text.css).
    expect(screen.getByRole('status').hasAttribute('data-toast-act')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(d.restore).toHaveBeenCalledTimes(1);
    gone(() => screen.queryByRole('button', { name: 'Undo' }));
  });

  it('counts the 10 seconds down, then leaves once the delete is done', async () => {
    render(<UndoDeleteToast />);
    const d = song();
    act(() => scheduleDelete(d));
    expect(screen.getByRole('button', { name: 'Undo' }).textContent).toContain('10');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000);
    });
    expect(screen.getByRole('button', { name: 'Undo' }).textContent).toContain('7');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(UNDO_MS);
    });
    expect(d.run).toHaveBeenCalledTimes(1);
    gone(() => screen.queryByRole('button', { name: 'Undo' }));
  });

  it('a failed delete brings the row back and says so', async () => {
    render(<UndoDeleteToast />);
    const d = song({ error: new Error('Failed to fetch') });
    act(() => scheduleDelete(d));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(UNDO_MS);
    });
    expect(d.restore).toHaveBeenCalledTimes(1);
    const alert = screen.getByRole('alert');
    // In words, never the server's own text (316).
    expect(alert.textContent).toBe('Couldn’t delete “Paper Boats”. It’s back. Check your connection and try again.');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    gone(() => screen.queryByRole('alert'));
  });

  it('a service that words its error (kits, gear) is not said twice', async () => {
    render(<UndoDeleteToast />);
    const raw = { message: 'TypeError: Failed to fetch' };
    act(() => scheduleDelete(song({ error: new UserError(userMessage(raw, 'Could not delete the item.'), { cause: raw }) })));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(UNDO_MS);
    });
    expect(screen.getByRole('alert').textContent).toBe('Couldn’t delete “Paper Boats”. It’s back. Check your connection and try again.');
  });

  it('a reason only the service knows is kept', async () => {
    render(<UndoDeleteToast />);
    act(() => scheduleDelete(song({ error: new UserError('Only band admins can change gear kits.') })));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(UNDO_MS);
    });
    expect(screen.getByRole('alert').textContent).toBe('Couldn’t delete “Paper Boats”. It’s back. Only band admins can change gear kits.');
  });

  it('flushes when the app goes to the background', async () => {
    render(<UndoDeleteToast />);
    const d = song();
    act(() => scheduleDelete(d));
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(d.run).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  });
});
