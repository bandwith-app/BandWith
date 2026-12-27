/**
 * Held to stop, on a phone that is busy: the finger was down for a second, but its lift was waiting in line before the
 * timer, and nothing happened (Dec 27). How long it was held is what the events themselves say.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { HoldButton } from '../StageRegia';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const onHold = vi.fn();
beforeEach(() => onHold.mockClear());
const ui = (p: { label?: string; disabled?: boolean; tap?: boolean } = {}) => (
  <HoldButton label={p.label ?? 'Stop'} disabled={p.disabled} tap={p.tap} onHold={onHold}>Stop</HoldButton>
);
const button = () => screen.getByRole('button');
type Kind = 'pointerDown' | 'pointerUp' | 'pointerOut' | 'pointerCancel' | 'keyDown' | 'keyUp';
/** The event as it happened at `at`, whenever the page gets to it (no timer runs in between). */
const send = (kind: Kind, at: number, init: object = {}) => {
  const e = createEvent[kind](button(), init);
  Object.defineProperty(e, 'timeStamp', { value: at });
  fireEvent(button(), e);
};
const t0 = () => performance.now();

describe('a hold is as long as the finger was down', () => {
  it('lifted after the time, before the timer had its turn: it acts, once', () => {
    render(ui());
    const t = t0();
    send('pointerDown', t);
    send('pointerUp', t + 1000);
    fireEvent.click(button(), { detail: 1 });
    expect(onHold).toHaveBeenCalledTimes(1);
    act(() => void vi.advanceTimersByTime(2000));
    expect(onHold).toHaveBeenCalledTimes(1);
  });

  it('the timer had its turn: the lift does not act again', () => {
    render(ui());
    const t = t0();
    send('pointerDown', t);
    act(() => void vi.advanceTimersByTime(700));
    expect(onHold).toHaveBeenCalledTimes(1);
    send('pointerUp', t + 1000);
    expect(onHold).toHaveBeenCalledTimes(1);
  });

  it('a short press does nothing', () => {
    render(ui());
    const t = t0();
    send('pointerDown', t);
    send('pointerUp', t + 600);
    act(() => void vi.advanceTimersByTime(2000));
    expect(onHold).not.toHaveBeenCalled();
  });

  it.each(['pointerOut', 'pointerCancel'] as const)('the finger off the button, or the system took it (%s): nothing', (kind) => {
    render(ui());
    const t = t0();
    send('pointerDown', t);
    send(kind, t + 300);
    send('pointerUp', t + 1000);
    expect(onHold).not.toHaveBeenCalled();
  });

  it.each([['another thing to hold for', { label: 'Turn off' }], ['off', { disabled: true }]])('now it is %s: nothing', (_, now) => {
    const { rerender } = render(ui());
    const t = t0();
    send('pointerDown', t);
    rerender(ui(now));
    send('pointerUp', t + 1000);
    rerender(ui());
    send('pointerUp', t + 1100);
    expect(onHold).not.toHaveBeenCalled();
  });

  it('pressed while it was off, heard once it was on: the time before does not count', () => {
    const { rerender } = render(ui({ disabled: true }));
    act(() => void vi.advanceTimersByTime(1000));
    rerender(ui());
    const on = t0();
    send('pointerDown', on - 900);
    send('pointerUp', on + 100);
    expect(onHold).not.toHaveBeenCalled();
  });

  it('a key let go is not the finger’s lift, and ends its hold', () => {
    render(ui());
    const t = t0();
    send('pointerDown', t);
    send('keyUp', t + 1000, { key: 'Enter' });
    send('pointerUp', t + 1000);
    expect(onHold).not.toHaveBeenCalled();
  });

  it.each(['Enter', ' '])('a key (%j) is the same: held it acts once, tapped it does not', (key) => {
    render(ui());
    const t = t0();
    send('keyDown', t, { key });
    send('keyUp', t + 200, { key });
    expect(onHold).not.toHaveBeenCalled();
    send('keyDown', t + 1000, { key });
    send('keyUp', t + 2000, { key });
    expect(onHold).toHaveBeenCalledTimes(1);
    act(() => void vi.advanceTimersByTime(2000));
    expect(onHold).toHaveBeenCalledTimes(1);
  });

  it('where a tap is enough, a long one acts once', () => {
    render(ui({ tap: true }));
    const t = t0();
    send('pointerDown', t);
    send('pointerUp', t + 1000);
    fireEvent.click(button(), { detail: 1 });
    expect(onHold).toHaveBeenCalledTimes(1);
  });
});
