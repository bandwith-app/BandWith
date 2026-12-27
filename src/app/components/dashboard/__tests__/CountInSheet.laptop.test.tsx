import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

const pose = vi.hoisted(() => ({ laptop: true }));
vi.mock('@/app/components/duo/FoldSplit', async (orig) => ({ ...(await orig<object>()), useLaptopPose: () => pose.laptop }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), selection: vi.fn() } }));

import { CountInSheet } from '../StageCountIn';

// The Duo folded like a laptop: only the title was on the upright half, every option under the fold (Dec 26).
describe('Count-in options in Laptop pose', () => {
  afterEach(() => {
    cleanup();
    pose.laptop = true;
  });
  const sheet = (over: Partial<React.ComponentProps<typeof CountInSheet>> = {}) => <CountInSheet open onClose={vi.fn()} {...over} />;
  const upright = () => document.querySelector<HTMLElement>('.bw-fold-form > :first-child')!;

  it('the count as the band sees it is big on the upright half, and follows the choice under it', () => {
    const view = render(sheet({ style: { value: 'down', set: vi.fn() } }));
    expect(upright()).toHaveTextContent('Count-in');
    expect(upright()).toHaveTextContent('4 3 2 1');
    expect(upright().contains(screen.getByRole('switch', { name: /Vibrate on every beat/ }))).toBe(false);
    view.rerender(sheet({ style: { value: 'up', set: vi.fn() } }));
    expect(upright()).toHaveTextContent('1 2 3 4');
  });

  it('a member who can’t change it sees the band’s count too', () => {
    render(sheet({ counts: 'up' }));
    expect(upright()).toHaveTextContent('1 2 3 4');
    expect(screen.queryByRole('group', { name: 'How the band counts' })).toBeNull();
  });

  it('every other screen: the options start right under the title', () => {
    pose.laptop = false;
    render(sheet({ style: { value: 'down', set: vi.fn() } }));
    expect(upright()).not.toHaveTextContent('4 3 2 1');
  });
});
