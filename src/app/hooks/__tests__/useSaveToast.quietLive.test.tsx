import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, render, renderHook } from '@testing-library/react';

const haptic = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), confirm: vi.fn(), delete: vi.fn() }));
vi.mock('@/lib/haptics', () => ({ haptic }));

import { useSaveToast } from '../useSaveToast';
import { useBeOnStage } from '@/lib/onStage';
import { noteArrived } from '@/lib/quietLive';

const Live = () => {
  useBeOnStage();
  return (
    <div className="bw-stage">
      <button>Next song</button>
    </div>
  );
};

/** Quiet Live (owner, Dec 26): nothing covers Live, and nothing is lost. */
describe('useSaveToast, Quiet Live', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.values(haptic).forEach((f) => f.mockClear());
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('during Live no toast shows or vibrates; after it the errors do, then how many arrived', () => {
    const open = vi.fn();
    const { result } = renderHook(() => useSaveToast(open));
    const live = render(<Live />);
    act(() => result.current[1]({ message: 'Saved', type: 'success' }));
    act(() => result.current[1]({ message: 'Not saved.', type: 'error' }));
    noteArrived({ message_id: 'm1', chat_id: 'c1' });
    noteArrived({ message_id: 'm1', chatId: 'c1' }, 'again');
    noteArrived({}, 'n1');
    expect(result.current[0]).toBeNull();
    expect(haptic.error).not.toHaveBeenCalled();
    act(() => live.unmount());
    expect(result.current[0]?.message).toBe('Not saved.');
    act(() => result.current[1](null));
    act(() => vi.advanceTimersByTime(300));
    expect(result.current[0]?.message).toBe('2 notifications arrived while you played');
    result.current[0]?.action?.onClick();
    expect(open).toHaveBeenCalledWith(false);
    act(() => result.current[1](null));
    act(() => vi.advanceTimersByTime(300));
    expect(result.current[0]).toBeNull();
  });

  it('only chat messages: one line, and it opens the chats; none: no line', () => {
    const open = vi.fn();
    const { result } = renderHook(() => useSaveToast(open));
    let live = render(<Live />);
    noteArrived({ message_id: 'm1', chat_id: 'c1' });
    act(() => live.unmount());
    expect(result.current[0]?.message).toBe('1 notification arrived while you played');
    result.current[0]?.action?.onClick();
    expect(open).toHaveBeenCalledWith(true);
    act(() => result.current[1](null));
    live = render(<Live />);
    act(() => live.unmount());
    act(() => vi.advanceTimersByTime(300));
    expect(result.current[0]).toBeNull();
  });

  it('one on screen when Live opens waits too', () => {
    const { result } = renderHook(() => useSaveToast());
    act(() => result.current[1]({ message: 'Undo it?', type: 'info', action: { label: 'Undo', onClick: () => {} } }));
    const live = render(<Live />);
    expect(result.current[0]).toBeNull();
    act(() => live.unmount());
    expect(result.current[0]?.message).toBe('Undo it?');
  });

  it('one of Live’s own still up when Live closes: what waited comes after it, none is lost', () => {
    const { result } = renderHook(() => useSaveToast());
    const live = render(<Live />);
    act(() => result.current[1]({ message: 'Not saved.', type: 'error' }));
    act(() => result.current[1]({ message: 'Couldn’t send it.', type: 'error' }));
    act(() => result.current[1]({ message: 'Couldn’t save your order.', type: 'error', inLive: true }));
    act(() => live.unmount());
    const seen: (string | undefined)[] = [];
    for (let i = 0; i < 4; i++) {
      seen.push(result.current[0]?.message);
      act(() => result.current[1](null));
      act(() => vi.advanceTimersByTime(300));
    }
    expect(seen).toEqual(['Couldn’t save your order.', 'Not saved.', 'Couldn’t send it.', undefined]);
  });

  /** What shows after Live, one after the other. */
  const afterLive = (result: { current: ReturnType<typeof useSaveToast> }) => {
    const seen: string[] = [];
    while (result.current[0] && seen.length < 20) {
      seen.push(result.current[0].message);
      act(() => result.current[1](null));
      act(() => vi.advanceTimersByTime(300));
    }
    return seen;
  };

  it('more than five waiting: the oldest that isn’t an error goes, an error never', () => {
    const { result } = renderHook(() => useSaveToast());
    const live = render(<Live />);
    const come = (type: 'error' | 'info', ...messages: string[]) => messages.forEach((message) => act(() => result.current[1]({ message, type })));
    come('error', 'E1');
    come('info', 'I1', 'I2', 'I3', 'I4', 'I5');
    come('error', 'E2', 'E3', 'E4', 'E5', 'E6');
    come('info', 'I6');
    act(() => live.unmount());
    expect(afterLive(result)).toEqual(['E1', 'E2', 'E3', 'E4', 'E5', 'E6']);
  });

  it('the same error again and again shows once; two that each have their own Try again both do', () => {
    const { result } = renderHook(() => useSaveToast());
    const live = render(<Live />);
    act(() => result.current[1]({ message: 'Song added', type: 'info' }));
    for (let i = 0; i < 8; i++) act(() => result.current[1]({ message: 'Not saved.', type: 'error' }));
    for (let i = 0; i < 2; i++) act(() => result.current[1]({ message: 'Not sent.', type: 'error', action: { label: 'Try again', onClick: () => {} } }));
    act(() => live.unmount());
    expect(afterLive(result)).toEqual(['Song added', 'Not saved.', 'Not sent.', 'Not sent.']);
  });

  it('the same error, closed by the id of its last one (a sheet says it now): it doesn’t come back after Live', () => {
    const { result } = renderHook(() => useSaveToast());
    const live = render(<Live />);
    for (const id of ['t1', 't2']) act(() => result.current[1]({ id, message: 'Not saved.', type: 'error' }));
    act(() => result.current[1]((cur) => (cur?.id === 't2' ? null : cur)));
    act(() => live.unmount());
    expect(afterLive(result)).toEqual([]);
  });

  it('Live’s own answer shows over it', () => {
    const { result } = renderHook(() => useSaveToast());
    render(<Live />);
    act(() => result.current[1]({ message: 'Couldn’t save your order.', type: 'error', inLive: true }));
    expect(result.current[0]?.message).toBe('Couldn’t save your order.');
  });

  it('beside Live (two columns), what answers a tap there shows', () => {
    const { result } = renderHook(() => useSaveToast());
    render(<Live />);
    render(<button data-testid="beside">Save</button>);
    act(() => void document.querySelector('[data-testid=beside]')!.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    act(() => result.current[1]({ message: 'Saved', type: 'success' }));
    expect(result.current[0]?.message).toBe('Saved');
    act(() => result.current[1](null));
    act(() => vi.advanceTimersByTime(11_000));
    act(() => result.current[1]({ message: 'Someone joined', type: 'info' }));
    expect(result.current[0]).toBeNull();
  });
});
