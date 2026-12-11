import React from 'react';
import { createPortal } from 'react-dom';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';
import { useCardOpen } from '../useCardOpen';

/**
 * Owner, 11 Dec: a card that leads to a detail opens on a tap anywhere on
 * it, not only on its button. The controls inside keep their own action and
 * never open the card as well; a scroll or a swipe over the card never opens
 * it; the card is reachable and pressable by keyboard.
 */

afterEach(cleanup);

const Card: React.FC<{
  onOpen: () => void;
  onShare?: () => void;
  asButton?: boolean;
  portal?: boolean;
}> = ({ onOpen, onShare, asButton, portal }) => {
  const card = useCardOpen(onOpen, { asButton, label: 'Open Summer Gala' });
  return (
    <article data-testid="card" {...card}>
      <h3>Summer Gala</h3>
      <p data-testid="body">Sat Dec 20 · Brooklyn Bowl</p>
      {!asButton && (
        <>
          <button type="button" data-card-primary onClick={onOpen}>
            Open
          </button>
          <button type="button" onClick={onShare}>
            Share
          </button>
          <a href="https://maps.example.com" onClick={(e) => e.preventDefault()}>Directions</a>
          <input aria-label="Note" />
        </>
      )}
      {portal &&
        createPortal(
          <button type="button" data-testid="portal-item">
            Menu item
          </button>,
          document.body,
        )}
    </article>
  );
};

describe('useCardOpen: the whole card opens its detail', () => {
  it('a tap on the card body opens it', () => {
    const onOpen = vi.fn();
    render(<Card onOpen={onOpen} />);
    fireEvent.click(screen.getByTestId('body'));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('the Open button opens it once, not twice', () => {
    const onOpen = vi.fn();
    render(<Card onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('another button, a link or a field inside keeps its own action and never opens the card', () => {
    const onOpen = vi.fn();
    const onShare = vi.fn();
    render(<Card onOpen={onOpen} onShare={onShare} />);
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    fireEvent.click(screen.getByRole('link', { name: 'Directions' }));
    fireEvent.click(screen.getByRole('textbox', { name: 'Note' }));
    expect(onShare).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('a click from a layer portalled out of the card (a menu) never opens it', () => {
    const onOpen = vi.fn();
    render(<Card onOpen={onOpen} portal />);
    fireEvent.click(screen.getByTestId('portal-item'));
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('a scroll or a swipe that starts on the card never opens it', () => {
    const onOpen = vi.fn();
    render(<Card onOpen={onOpen} />);
    const body = screen.getByTestId('body');
    fireEvent.pointerDown(body, { clientX: 100, clientY: 200, pointerId: 1 });
    fireEvent.pointerMove(body, { clientX: 100, clientY: 160, pointerId: 1 });
    fireEvent.pointerUp(body, { clientX: 100, clientY: 160, pointerId: 1 });
    fireEvent.click(body);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('a tap with a small wobble still opens it', () => {
    const onOpen = vi.fn();
    render(<Card onOpen={onOpen} />);
    const body = screen.getByTestId('body');
    fireEvent.pointerDown(body, { clientX: 100, clientY: 200, pointerId: 1 });
    fireEvent.pointerMove(body, { clientX: 103, clientY: 204, pointerId: 1 });
    fireEvent.pointerUp(body, { clientX: 103, clientY: 204, pointerId: 1 });
    fireEvent.click(body);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('shows a pressed state while the card body is held, not while an inner button is', () => {
    render(<Card onOpen={vi.fn()} />);
    const card = screen.getByTestId('card');
    fireEvent.pointerDown(screen.getByTestId('body'), { clientX: 1, clientY: 1, pointerId: 1 });
    expect(card).toHaveAttribute('data-pressed', 'true');
    fireEvent.pointerUp(screen.getByTestId('body'), { pointerId: 1 });
    expect(card).not.toHaveAttribute('data-pressed');
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Share' }), { clientX: 1, clientY: 1, pointerId: 1 });
    expect(card).not.toHaveAttribute('data-pressed');
  });

  it('a double tap opens it once', () => {
    const onOpen = vi.fn();
    render(<Card onOpen={onOpen} />);
    fireEvent.click(screen.getByTestId('body'));
    fireEvent.click(screen.getByTestId('body'));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('with no control inside, the card is a button: focusable, named, Enter and Space open it', () => {
    const onOpen = vi.fn();
    render(<Card onOpen={onOpen} asButton />);
    const card = screen.getByRole('button', { name: 'Open Summer Gala' });
    expect(card).toHaveAttribute('tabindex', '0');
    fireEvent.keyDown(card, { key: 'Enter' });
    expect(onOpen).toHaveBeenCalledTimes(1);
    vi.useFakeTimers();
    vi.advanceTimersByTime(1000);
    fireEvent.keyDown(card, { key: ' ' });
    vi.useRealTimers();
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('with controls inside, the card is not a button itself (no nested buttons): its Open button carries the keyboard', () => {
    render(<Card onOpen={vi.fn()} />);
    const card = screen.getByTestId('card');
    expect(card).not.toHaveAttribute('role');
    expect(card).not.toHaveAttribute('tabindex');
    expect(card).toHaveAttribute('data-card-open');
  });

  it('with no handler, the card is inert', () => {
    const Inert = () => {
      const card = useCardOpen(undefined);
      return <div data-testid="inert" {...card}>x</div>;
    };
    render(<Inert />);
    expect(screen.getByTestId('inert')).not.toHaveAttribute('data-card-open');
  });
});
