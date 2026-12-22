/** Messages sit above the bar at the bottom of the page on screen (Dec 20 feedback 115, 298). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { useToastClear } from '../useToastClear';

/** A bar `h` high, `under` px above the bottom of the screen (a tab bar under it). */
const Bar = ({ h, under = 0 }: { h: number; under?: number }) => <div ref={useToastClear()} data-h={h} data-under={under} />;
const clear = () => document.documentElement.style.getPropertyValue('--bw-answer-bar-h');

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const h = Number(this.dataset.h ?? 0);
    return new DOMRect(0, window.innerHeight - Number(this.dataset.under ?? 0) - h, 300, h);
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('useToastClear', () => {
  it('gives the room of the last bar opened, and the one under it when that closes', () => {
    const page = render(<Bar h={90} />);
    expect(clear()).toBe('90px');
    const over = render(<Bar h={140} />);
    expect(clear()).toBe('140px');
    over.unmount();
    expect(clear()).toBe('90px');
    page.unmount();
    expect(clear()).toBe('');
  });

  it('counts the tab bar under it (a tablet held upright)', () => {
    render(<Bar h={100} under={80} />);
    expect(clear()).toBe('180px');
  });

  it('a bar not shown in this pose takes nothing', () => {
    render(<Bar h={0} under={80} />);
    expect(clear()).toBe('0px');
  });
});
