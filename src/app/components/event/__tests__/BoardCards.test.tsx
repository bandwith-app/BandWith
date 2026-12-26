import React, { useState } from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { BoardCards } from '../BoardCards';

afterEach(cleanup);
const Nothing = () => null;
const Counter = () => {
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>count {n}</button>;
};
const cards = (
  <>
    {false}
    <section>One</section>
    <>
      <section>Two</section>
      <Nothing />
    </>
    <section className="flex [column-span:all]">Across</section>
  </>
);

describe('BoardCards', () => {
  // Safari carried the last card's margin over the column break: the second column started 24 px lower.
  it('on the board every card has its gap inside its own box, never as a margin', () => {
    render(<BoardCards board>{cards}</BoardCards>);
    for (const name of ['One', 'Two']) {
      const box = screen.getByText(name).parentElement!;
      expect(box.hasAttribute('data-board-card')).toBe(true);
      expect(box.children).toHaveLength(1);
      expect(box.className).toMatch(/:pb-6/);
      expect(box.className).not.toMatch(/\bm[bty]-/);
    }
  });
  it('a card that draws nothing leaves no gap', () => {
    const { container } = render(<BoardCards board>{cards}</BoardCards>);
    const empty = [...container.querySelectorAll('[data-board-card]')].filter((b) => !b.childNodes.length);
    expect(empty).toHaveLength(1);
    expect(empty[0].className).toMatch(/empty:hidden/);
  });
  it('a full-width row stays a row of the page itself: inside a box it could not span the columns', () => {
    render(<BoardCards board>{cards}</BoardCards>);
    expect(screen.getByText('Across').parentElement!.closest('[data-board-card]')).toBeNull();
  });
  it('one column (phones, the other tabs): the boxes are not there for the layout, and nothing typed is lost between the two', () => {
    const { rerender } = render(<BoardCards board={false}><Counter /></BoardCards>);
    expect(screen.getByRole('button').parentElement!.className).toBe('contents');
    fireEvent.click(screen.getByRole('button'));
    rerender(<BoardCards board><Counter /></BoardCards>);
    expect(screen.getByRole('button').textContent).toBe('count 1');
  });
});
