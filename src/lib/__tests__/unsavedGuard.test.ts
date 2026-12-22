import { describe, expect, it, vi } from 'vitest';
import { registerUnsavedGuard, runGuarded, type Guard } from '@/lib/unsavedGuard';

describe('runGuarded', () => {
  it('runs the action at once when no screen has unsaved changes', () => {
    const action = vi.fn();
    runGuarded(action);
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('hands the action to the screen with changes, which runs it after asking', () => {
    let pending: (() => void) | null = null;
    const remove = registerUnsavedGuard((proceed) => {
      pending = proceed;
      return true;
    });
    const action = vi.fn();
    runGuarded(action);
    expect(action).not.toHaveBeenCalled();
    pending!();
    expect(action).toHaveBeenCalledTimes(1);
    remove();
    runGuarded(action);
    expect(action).toHaveBeenCalledTimes(2);
  });

  it('asks only the most recent guard', () => {
    const first = vi.fn(() => true);
    const second = vi.fn(() => true);
    const r1 = registerUnsavedGuard(first);
    const r2 = registerUnsavedGuard(second);
    runGuarded(() => {});
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    r1();
    r2();
  });

  it('a move that asks twice never asks again the form it already answered, still fading out; a new one is asked', () => {
    const asked: string[] = [];
    const wizard = registerUnsavedGuard((proceed) => { asked.push('wizard'); proceed(); return true; });
    const answered = new Set<Guard>();
    runGuarded(() => {}, undefined, answered);
    const opened = vi.fn();
    runGuarded(opened, undefined, answered);
    expect(asked).toEqual(['wizard']);
    expect(opened).toHaveBeenCalledTimes(1);

    // Typed in another form while the move was reading: that one asks.
    const other = registerUnsavedGuard(() => { asked.push('other'); return true; });
    const later = vi.fn();
    runGuarded(later, undefined, answered);
    expect(asked).toEqual(['wizard', 'other']);
    expect(later).not.toHaveBeenCalled();
    other();

    // The next move starts over: the form still open is asked.
    runGuarded(() => {});
    expect(asked).toEqual(['wizard', 'other', 'wizard']);
    wizard();
  });
});
