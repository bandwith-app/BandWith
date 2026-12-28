import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageV2Transport } from '../StageV2';
import { StopButton } from '../StageRegiaTransport';
import type { TransportState } from '@/lib/liveTransport';

// The bar with Stop beside the main button, from stopped to playing (review of Dec 27).

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const off = vi.fn();
const bar = (kind: 'play' | 'count' | 'playing' | 'paused', onStop = off) => {
  const state = (kind === 'play' ? { kind: 'play' } : kind === 'paused' ? { kind: 'paused' } : { kind: 'going', counting: kind === 'count' }) as TransportState;
  const going = state.kind === 'going';
  return (
    <StageV2Transport
      state={state} canPrev canNext onPrev={off} onNext={off} onPlay={off} onPause={off} onResume={off} onFollow={off} onStayOwn={off} accent="#D5FB46"
      play={{ label: 'Play', spoken: 'Play the song' }}
      beside={<StopButton counting={kind === 'count'} off={!going} onStop={onStop} main={going} />}
    />
  );
};
const play = () => screen.getByRole('button', { name: 'Play the song' });
const stop = () => document.querySelector<HTMLButtonElement>('[data-main-room] ~ button')!;

describe('the keyboard goes on from Play to Stop', () => {
  it('Play had it: Stop has it in the count-in', () => {
    const { rerender } = render(bar('play'));
    act(() => play().focus());
    rerender(bar('count'));
    expect(document.activeElement).toBe(stop());
    rerender(bar('playing'));
    expect(document.activeElement).toBe(stop());
  });

  it('Play was tapped, or the keyboard is elsewhere: it isn’t moved', () => {
    const { rerender } = render(bar('play'));
    fireEvent.pointerDown(play());
    act(() => play().focus());
    fireEvent.pointerUp(play());
    rerender(bar('count'));
    expect(document.activeElement).not.toBe(stop());
    rerender(bar('play'));
    act(() => screen.getByRole('button', { name: 'Next song' }).focus());
    rerender(bar('count'));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Next song' }));
  });

  it.each(['Enter', ' '])('the key that pressed Play, still held, never stops the count-in; a new press does (%j)', (key) => {
    const onStop = vi.fn();
    const { rerender } = render(bar('play', onStop));
    act(() => play().focus());
    rerender(bar('count', onStop));
    // The browser clicks a button for a key it isn't told to leave alone.
    expect(fireEvent.keyDown(stop(), { key, repeat: true })).toBe(false);
    expect(fireEvent.keyUp(stop(), { key })).toBe(false);
    expect(onStop).not.toHaveBeenCalled();
    fireEvent.keyDown(stop(), { key });
    fireEvent.keyDown(stop(), { key, repeat: true });
    expect(onStop).toHaveBeenCalledOnce();
  });

  it('while it plays Stop is still held, by key too', () => {
    vi.useFakeTimers();
    const onStop = vi.fn();
    render(bar('playing', onStop));
    fireEvent.keyDown(stop(), { key: 'Enter' });
    fireEvent.keyUp(stop(), { key: 'Enter' });
    act(() => void vi.advanceTimersByTime(1000));
    expect(onStop).not.toHaveBeenCalled();
    fireEvent.keyDown(stop(), { key: 'Enter' });
    act(() => void vi.advanceTimersByTime(1000));
    expect(onStop).toHaveBeenCalledOnce();
  });
});

describe('Stop never moves', () => {
  // Its row wrapped by what the main button said: "EINZÄHLEN" at 200% sent Stop over it.
  it('the main button keeps the room of all it says; only the narrowest bar may put Stop over it, whatever it says', () => {
    const { rerender } = render(bar('play'));
    const rooms = () => [...document.querySelectorAll('[data-play-room]')].map((x) => x.textContent);
    const row = () => stop().parentElement!.className;
    expect(rooms()).toEqual(['Play', 'Pause', 'Count-in', 'Playing']);
    expect(row()).toMatch(/@max-\[300px\]:flex-wrap-reverse/);
    expect(row()).not.toMatch(/(^| )flex-wrap/);
    // A rehearsal's Pause: its room is kept where Stop may go over it; elsewhere it has room, and large text never sends Stop under it.
    expect(document.querySelectorAll('[data-play-room]')[1].className).toMatch(/@min-\[300px\]:hidden/);
    expect(stop().parentElement).toHaveAttribute('data-one-row');
    // On a row of its own (the closed Duo on its side) Stop is as tall as every button of the bar must be: 56 px.
    expect(stop().className).toMatch(/(^| )min-h-14( |$)/);
    rerender(bar('count'));
    expect(rooms()).toEqual(['Play', 'Pause', 'Count-in', 'Playing']);
    expect(row()).toMatch(/@max-\[300px\]:flex-wrap-reverse/);
    expect(row()).not.toMatch(/(^| )flex-wrap/);
  });

  it('paused is marked, for the narrow bar to leave out a Stop that is off', () => {
    const { rerender } = render(bar('playing'));
    expect(document.querySelector('[data-with-stop][data-paused]')).toBeNull();
    rerender(bar('paused'));
    expect(document.querySelector('[data-with-stop][data-paused] [data-main-room] + button:disabled')).toBe(stop());
  });
});

describe('Following, Follow and Back in one place', () => {
  it('Follow turns into Back under the finger: the second tap of a double one is not for it', () => {
    const onFollow = vi.fn();
    const at = (state: TransportState) => <StageV2Transport state={state} canPrev canNext onPrev={off} onNext={off} onPlay={off} onFollow={onFollow} onStayOwn={off} accent="#D5FB46" />;
    const { rerender } = render(at({ kind: 'follow' } as TransportState));
    rerender(at({ kind: 'back', until: Date.now() + 10_000 } as TransportState));
    fireEvent.click(screen.getByRole('button', { name: /Back to the band now/ }));
    expect(onFollow).not.toHaveBeenCalled();
  });
});
