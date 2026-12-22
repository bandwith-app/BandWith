import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { CountInRoomArea, setCountInStrip } from '../countInRoom';

const song = (songId: string, running: boolean, light = true) => (
  <CountInRoomArea songId={songId} running={running} light={light} accent="#fff">
    <p data-line="0:0">First</p>
    <p data-line="0:1">Second</p>
  </CountInRoomArea>
);
const room = (c: HTMLElement) => (c.firstElementChild as HTMLElement).style.paddingTop;
const up = () => act(() => setCountInStrip({ songId: 'a', bottom: 100 }));
const go = () => act(() => setCountInStrip(null));
const stop = () => act(() => setCountInStrip(null, true));

afterEach(() => {
  cleanup();
  setCountInStrip(null);
});

describe('the room under the count-in strip', () => {
  it('the song counted in: room from the first count, kept at GO, gone when the song stops', () => {
    const { container, rerender } = render(song('a', false));
    up();
    expect(room(container)).toBe('112px');
    rerender(song('a', true));
    go();
    expect(room(container)).toBe('112px');
    rerender(song('a', false));
    expect(room(container)).toBe('');
  });

  // Review of the draft PR: these jumped back up at GO.
  it.each([
    ['another song (a member on their own)', 'b'],
    ['the song counted in, with follow off', 'a'],
  ])('%s: nothing moves at GO; another song starts at the top', (_, id) => {
    const { container, rerender } = render(song(id, false));
    up();
    expect(room(container)).toBe('112px');
    go();
    expect(room(container)).toBe('112px');
    rerender(song('c', false));
    expect(room(container)).toBe('');
  });

  it('Stop or Hide before GO: the room goes with the strip', () => {
    const { container } = render(song('a', false));
    up();
    stop();
    expect(room(container)).toBe('');
  });

  it('only the song counted in is lit, and not where the moving highlight is hidden', () => {
    const { container, rerender } = render(song('b', false));
    const lit = () => container.querySelector('[data-count-first]')?.textContent ?? null;
    up();
    expect(lit()).toBeNull();
    rerender(song('a', false, false));
    expect(lit()).toBeNull();
    rerender(song('a', false));
    expect(lit()).toBe('First');
    go();
    expect(lit()).toBeNull();
  });
});
