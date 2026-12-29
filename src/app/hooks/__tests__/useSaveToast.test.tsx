import { useEffect } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { confirm: vi.fn(), delete: vi.fn() } }));

import { useSaveToast } from '../useSaveToast';
import { useSheetUp } from '@/lib/sheetsUp';

/**
 * A toast set just as the last one's time runs out stays on screen. The last
 * one's timer used to clear whatever was showing: when it fired after the new
 * toast was set but before its effect replaced the timer, the new toast went
 * away at once (CI on #432: "Quote confirmed as Gig!" 5 s after "Back to a
 * quote" never showed).
 */
describe('useSaveToast', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('goes away by itself after its time', () => {
    const { result } = renderHook(() => useSaveToast());
    act(() => result.current[1]({ message: 'Saved', type: 'success' }));
    act(() => vi.advanceTimersByTime(4999));
    expect(result.current[0]?.message).toBe('Saved');
    act(() => vi.advanceTimersByTime(1));
    expect(result.current[0]).toBeNull();
  });

  it('a toast set as the last one times out stays', () => {
    const { result } = renderHook(() => useSaveToast());
    act(() => result.current[1]({ message: 'Back to a quote', type: 'info' }));
    act(() => vi.advanceTimersByTime(4999));
    // The new toast and the old timer in the same turn, before effects run.
    act(() => {
      result.current[1]({ message: 'Quote confirmed as Gig!', type: 'success', duration: 8000 });
      vi.advanceTimersByTime(1);
    });
    expect(result.current[0]?.message).toBe('Quote confirmed as Gig!');
    act(() => vi.advanceTimersByTime(7999));
    expect(result.current[0]?.message).toBe('Quote confirmed as Gig!');
    act(() => vi.advanceTimersByTime(1));
    expect(result.current[0]).toBeNull();
  });

  // Dec 20 feedback 271: a refused save's message was gone after 5 s.
  it('271: an error stays until it is closed or replaced', () => {
    const { result } = renderHook(() => useSaveToast());
    act(() => result.current[1]({ message: 'Not saved.', type: 'error' }));
    act(() => vi.advanceTimersByTime(60_000));
    expect(result.current[0]?.message).toBe('Not saved.');
    act(() => result.current[1]({ message: 'Saved', type: 'success' }));
    expect(result.current[0]?.message).toBe('Saved');
  });

  it('an error that gives its own time still goes after it', () => {
    const { result } = renderHook(() => useSaveToast());
    act(() => result.current[1]({ message: 'Offline', type: 'error', duration: 6000 }));
    act(() => vi.advanceTimersByTime(6000));
    expect(result.current[0]).toBeNull();
  });

  // B7 (walk of Dec 27): "Rehearsal created · Open" lay over a row of Options.
  describe('a sheet opens over the page', () => {
    const page = () => renderHook(({ sheet }: { sheet: boolean }) => { useSheetUp(sheet); return useSaveToast(); }, { initialProps: { sheet: false } });

    it('the message leaves, and is not back when the sheet closes', () => {
      const { result, rerender } = page();
      act(() => result.current[1]({ message: 'Saved', type: 'success' }));
      act(() => vi.advanceTimersByTime(1000));
      rerender({ sheet: true });
      expect(result.current[0]).toBeNull();
      rerender({ sheet: false });
      expect(result.current[0]).toBeNull();
    });

    // Review: the answer's Undo is taken back by comparing the message itself; a copy came back after the sheet.
    it('it is the same message there and back: taken back while aside or after, it is gone', () => {
      const undo = { message: 'You’re in', type: 'info' as const, duration: 8000, action: { label: 'Undo', onClick: vi.fn() } };
      for (const when of ['aside', 'back'] as const) {
        const { result, rerender, unmount } = page();
        act(() => result.current[1]({ ...undo }));
        const shown = result.current[0]!;
        act(() => vi.advanceTimersByTime(1000));
        rerender({ sheet: true });
        const takeBack = () => act(() => result.current[1]((cur) => (cur === shown ? null : cur)));
        if (when === 'aside') takeBack();
        rerender({ sheet: false });
        if (when === 'back') takeBack();
        expect(result.current[0], when).toBeNull();
        unmount();
      }
    });

    it('one with Undo is back for the time it had left, and closed by its id it is not', () => {
      const { result, rerender } = page();
      const undo = { id: 't1', message: 'Gig canceled', type: 'success' as const, action: { label: 'Undo', onClick: vi.fn() } };
      act(() => result.current[1](undo));
      act(() => vi.advanceTimersByTime(3000));
      rerender({ sheet: true });
      expect(result.current[0]).toBeNull();
      act(() => vi.advanceTimersByTime(2000));
      rerender({ sheet: false });
      expect(result.current[0]?.message).toBe('Gig canceled');
      act(() => vi.advanceTimersByTime(2999));
      expect(result.current[0]).not.toBeNull();
      act(() => vi.advanceTimersByTime(2));
      expect(result.current[0]).toBeNull();

      act(() => result.current[1]({ ...undo, id: 't2' }));
      act(() => vi.advanceTimersByTime(1000));
      rerender({ sheet: true });
      act(() => result.current[1]((cur) => (cur?.id === 't2' ? null : cur)));
      rerender({ sheet: false });
      expect(result.current[0]).toBeNull();
    });

    it('an error waits under the sheet; what comes with the sheet, or while it is up, shows', () => {
      const { result, rerender } = page();
      act(() => result.current[1]({ message: 'Not saved.', type: 'error' }));
      act(() => vi.advanceTimersByTime(1000));
      rerender({ sheet: true });
      expect(result.current[0]).toBeNull();
      act(() => vi.advanceTimersByTime(60_000));
      rerender({ sheet: false });
      expect(result.current[0]?.message).toBe('Not saved.');
      act(() => result.current[1](null));
      rerender({ sheet: true });
      act(() => result.current[1]({ message: 'Copied', type: 'success' }));
      expect(result.current[0]?.message).toBe('Copied');
    });

    // Case 194 on the book Duo: "Saved. 4 people told" and the "Tell Noa" sheet are set in one turn. On a
    // slow device the toast's age was taken after the sheet had drawn: taken for an old one, and never read.
    it('a message set in the same turn as the sheet that opens stays, however long the screen takes', () => {
      const { result, rerender } = renderHook(({ sheet }: { sheet: boolean }) => {
        useSheetUp(sheet);
        const toast = useSaveToast();
        // Half a second goes by in the effects, after the sheet is up.
        useEffect(() => { if (sheet) vi.advanceTimersByTime(500); }, [sheet]);
        return toast;
      }, { initialProps: { sheet: false } });
      act(() => vi.advanceTimersByTime(5000));
      act(() => {
        result.current[1]({ message: 'Saved. 4 people told', type: 'success' });
        rerender({ sheet: true });
      });
      expect(result.current[0]?.message).toBe('Saved. 4 people told');
    });
  });
});
