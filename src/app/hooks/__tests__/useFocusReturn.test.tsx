import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFocusReturn } from '../useFocusReturn';

let host: HTMLElement;
let row: HTMLButtonElement;
let elsewhere: HTMLButtonElement;
beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<section tabindex="-1"><button>row</button></section><button>elsewhere</button>';
  host = document.querySelector('section')!;
  [row, elsewhere] = [...document.querySelectorAll('button')];
});
afterEach(() => vi.useRealTimers());

const start = () => renderHook(({ covered }) => useFocusReturn(host, covered), { initialProps: { covered: false } });

describe('useFocusReturn', () => {
  it('goes back to the row that opened it', () => {
    const { rerender } = start();
    row.click();
    rerender({ covered: true });
    rerender({ covered: false });
    expect(document.activeElement).toBe(row);
  });

  it('the row is gone: the section itself', () => {
    const { rerender } = start();
    row.click();
    rerender({ covered: true });
    row.remove();
    rerender({ covered: false });
    expect(document.activeElement).toBe(host);
  });

  it('waits for a button that is leaving (the Duo rail’s Back)', () => {
    const { rerender } = start();
    row.click();
    rerender({ covered: true });
    elsewhere.focus();
    rerender({ covered: false });
    expect(document.activeElement).toBe(elsewhere);
    elsewhere.remove();
    act(() => void vi.advanceTimersByTime(500));
    expect(document.activeElement).toBe(row);
  });

  it('never takes it from where the person has gone', () => {
    const { rerender } = start();
    row.click();
    rerender({ covered: true });
    elsewhere.focus();
    rerender({ covered: false });
    act(() => void vi.advanceTimersByTime(500));
    expect(document.activeElement).toBe(elsewhere);
  });

  it('a gig that takes a while to open (weak signal) still goes back to its row', () => {
    const { rerender } = start();
    row.click();
    vi.advanceTimersByTime(6000);
    rerender({ covered: true });
    vi.advanceTimersByTime(60_000);
    rerender({ covered: false });
    expect(document.activeElement).toBe(row);
  });

  it('something else tapped before it is covered: that is what opened it, not the row', () => {
    const { rerender } = start();
    row.click();
    vi.advanceTimersByTime(500);
    elsewhere.click();
    rerender({ covered: true });
    rerender({ covered: false });
    expect(document.activeElement).toBe(document.body);
  });

  it('closing it with a tap outside the section keeps the row', () => {
    const { rerender } = start();
    row.click();
    rerender({ covered: true });
    elsewhere.click();
    rerender({ covered: false });
    expect(document.activeElement).toBe(row);
  });

  it('a press that opened nothing (Try again) is not returned to when something else closes', () => {
    const { rerender } = start();
    row.click();
    vi.advanceTimersByTime(20_000);
    rerender({ covered: true });
    rerender({ covered: false });
    expect(document.activeElement).toBe(document.body);
  });
});
