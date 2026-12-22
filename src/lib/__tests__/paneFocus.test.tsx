/** Dec 22: a page beside another takes the focus and gives it back; folding the device leaves it alone. */
import React, { useRef } from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, screen, waitFor } from '@testing-library/react';
import { usePaneFocus } from '../paneFocus';

const Page: React.FC<{ which: string | null; beside?: boolean }> = ({ which, beside = true }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  usePaneFocus(ref, !!which, beside, which);
  return (
    <>
      <button>A</button>
      <button>B</button>
      {which && (
        <div key={which} ref={ref} tabIndex={-1} data-testid={which}>
          <input aria-label="field" />
        </div>
      )}
    </>
  );
};
const at = () => document.activeElement;
afterEach(cleanup);

describe('usePaneFocus', () => {
  it('another page in its place: the focus goes to it, then back to what opened that one', async () => {
    const { rerender } = render(<Page which={null} />);
    screen.getByText('A').focus();
    rerender(<Page which="a" />);
    await waitFor(() => expect(at()).toBe(screen.getByTestId('a')));
    screen.getByText('B').focus();
    rerender(<Page which="b" />);
    await waitFor(() => expect(at()).toBe(screen.getByTestId('b')));
    rerender(<Page which={null} />);
    expect(at()).toBe(screen.getByText('B'));
  });

  it('folded while typing: the focus stays in the field', async () => {
    const { rerender } = render(<Page which={null} />);
    screen.getByText('A').focus();
    rerender(<Page which="a" />);
    await waitFor(() => expect(at()).toBe(screen.getByTestId('a')));
    screen.getByLabelText('field').focus();
    rerender(<Page which="a" beside={false} />);
    expect(at()).toBe(screen.getByLabelText('field'));
  });

  it('opened over the list, then unfolded and closed: back to what opened it', async () => {
    const { rerender } = render(<Page which={null} beside={false} />);
    screen.getByText('A').focus();
    rerender(<Page which="a" beside={false} />);
    await new Promise((r) => setTimeout(r, 50));
    screen.getByLabelText('field').focus();
    rerender(<Page which="a" />);
    expect(at()).toBe(screen.getByLabelText('field'));
    rerender(<Page which={null} />);
    expect(at()).toBe(screen.getByText('A'));
  });

  it('one page: left to the focus trap', async () => {
    render(<Page which={null} beside={false} />);
    screen.getByText('A').focus();
    cleanup();
    render(<Page which="a" beside={false} />);
    await new Promise((r) => setTimeout(r, 50));
    expect(at()).toBe(document.body);
  });
});
