/**
 * Part N: What's new cards as an existing user meets them: one card per new
 * thing, Next / Back, Skip and Done close them (the caller marks them seen),
 * Back on the first card closes, "Learn more" opens the Academy guide.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/app/components/academy/AcademySheet', () => ({
  AcademySheet: ({ target, onClose }: { target?: { article: string }; onClose: () => void }) =>
    target ? (
      <div role="dialog" aria-modal="true" aria-label="Academy">
        {target.article}
        <button onClick={onClose}>close academy</button>
      </div>
    ) : null,
}));

import { WhatsNewCards } from '../WhatsNewCards';
import { handleBackFromStack } from '@/lib/backStack';
import type { WhatsNewItem } from '@/lib/whatsNew';

const ITEMS: WhatsNewItem[] = [
  { id: 'a', title: 'Add songs faster', body: 'Start typing a title.', article: 'add-a-song' },
  { id: 'b', title: 'Yes and No always in reach', body: 'Yes and No stay at the bottom.' },
];

beforeEach(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
afterEach(cleanup);

const card = () => screen.getByRole('dialog', { name: /Add songs faster|Yes and No always in reach/ });

describe('WhatsNewCards', () => {
  it('one card at a time: Next, Back, then Done closes', () => {
    const onClose = vi.fn();
    render(<WhatsNewCards items={ITEMS} onClose={onClose} />);
    expect(card()).toHaveTextContent('Add songs faster');
    expect(card()).toHaveTextContent('New · 1 of 2');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(card()).toHaveTextContent('Yes and No always in reach');
    // No Academy guide behind this one: no link.
    expect(screen.queryByRole('button', { name: 'Learn more in the Academy' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(card()).toHaveTextContent('Add songs faster');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('Skip, the X and Back on the first card all close it', () => {
    const onClose = vi.fn();
    const { unmount } = render(<WhatsNewCards items={ITEMS} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close What’s new' }));
    expect(handleBackFromStack()).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(3);
    unmount();
  });

  it('Learn more opens the guide; closing it comes back to the same card', () => {
    render(<WhatsNewCards items={ITEMS} onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Learn more in the Academy' }));
    expect(screen.getByRole('dialog', { name: 'Academy' })).toHaveTextContent('add-a-song');
    fireEvent.click(screen.getByRole('button', { name: 'close academy' }));
    expect(card()).toHaveTextContent('Add songs faster');
  });

  it('a single card says just "New" and ends with Done', () => {
    const onClose = vi.fn();
    render(<WhatsNewCards items={[ITEMS[1]]} onClose={onClose} />);
    expect(card()).toHaveTextContent(/^New/);
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
