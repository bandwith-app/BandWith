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

// The third walk (Dec 28): a tap on Stop while a song plays did nothing, and nothing said why.
describe('a tap on what is held says so', () => {
  const stop = (p: { disabled?: boolean; tap?: boolean; label?: string } = {}) => (
    <HoldButton label={p.label ?? 'Stop'} hint={p.tap ? undefined : 'Hold to stop'} disabled={p.disabled} tap={p.tap} tells onHold={onHold}><span>Stop</span></HoldButton>
  );
  const press = (ms: number) => {
    const t = t0();
    send('pointerDown', t);
    act(() => void vi.advanceTimersByTime(ms));
    send('pointerUp', t + ms);
    fireEvent.click(button(), { detail: 1 });
  };
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

  it('in the button, in place of its name, for about two seconds', () => {
    render(stop());
    expect(button()).toHaveTextContent(/^Stop$/);
    press(80);
    expect(onHold).not.toHaveBeenCalled();
    expect(button()).toHaveTextContent(/^Hold to stop$/);
    wait(1_500);
    expect(button()).toHaveTextContent(/^Hold to stop$/);
    wait(1_000);
    expect(button()).toHaveTextContent(/^Stop$/);
  });

  // On GitHub's Linux, and on the words left of the button anywhere: what was under the finger went away as it was pressed,
  // the browser said the finger had left, and the song went on.
  it.each([
    ['right after', 100],
    ['as the words are about to go', 1_900],
  ])('held on those words, %s: nothing under the finger goes away, and it stops', (_, after) => {
    for (const still of [undefined, 'bg-black']) {
      onHold.mockClear();
      const { unmount } = render(<HoldButton label="Stop" hint="Hold to stop" tells still={still} onHold={onHold}><span>Stop</span></HoldButton>);
      press(80);
      wait(after);
      const under = [...button().querySelectorAll('*')];
      send('pointerDown', t0());
      wait(650);
      expect(under.filter((el) => !el.isConnected)).toEqual([]);
      expect(button()).toHaveTextContent(/Hold to stop$/);
      wait(100);
      expect(onHold).toHaveBeenCalledTimes(1);
      expect(button()).toHaveTextContent(/^Stop$/);
      unmount();
    }
  });

  it('let go too soon again: the words stay their two seconds from then', () => {
    render(stop());
    press(80);
    wait(1_900);
    press(300);
    wait(1_500);
    expect(button()).toHaveTextContent(/^Hold to stop$/);
    wait(600);
    expect(button()).toHaveTextContent(/^Stop$/);
  });

  it('a pedal’s or a keyboard’s short press too', () => {
    render(stop());
    const t = t0();
    send('keyDown', t, { key: 'Enter' });
    send('keyUp', t + 50, { key: 'Enter' });
    expect(button()).toHaveTextContent(/^Hold to stop$/);
  });

  it('not when held, when a finger slid away, nor when the song is over meanwhile', () => {
    const { rerender } = render(stop());
    press(700);
    expect(onHold).toHaveBeenCalledTimes(1);
    expect(button()).toHaveTextContent(/^Stop$/);
    send('pointerDown', t0());
    send('pointerOut', t0() + 10);
    expect(button()).toHaveTextContent(/^Stop$/);
    press(80);
    rerender(stop({ disabled: true }));
    expect(button()).toHaveTextContent(/^Stop$/);
    rerender(stop({ tap: true }));
    press(80);
    expect(button()).toHaveTextContent(/^Stop$/);
  });
});
