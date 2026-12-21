/** Messages sit above the bar at the bottom of the page on screen (Dec 20 feedback 115, 298). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { useToastClear } from '../useToastClear';

const Bar = ({ h }: { h: number }) => <div ref={useToastClear()} data-h={h} />;
const clear = () => document.documentElement.style.getPropertyValue('--bw-answer-bar-h');

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return Number(this.dataset.h ?? 0);
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('useToastClear', () => {
  it('gives the height of the last bar opened, and the one under it when that closes', () => {
    const page = render(<Bar h={90} />);
    expect(clear()).toBe('90px');
    const over = render(<Bar h={140} />);
    expect(clear()).toBe('140px');
    over.unmount();
    expect(clear()).toBe('90px');
    page.unmount();
    expect(clear()).toBe('');
  });
});
