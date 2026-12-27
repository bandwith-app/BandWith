/** Two columns: what stands beside a list until a row is tapped, and what it must not do. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';

const front = vi.hoisted(() => ({ detail: null as null | { own?: true } }));
vi.mock('@/app/nav/useNav', () => ({ useNavOptional: () => ({ top: { detail: front.detail } }) }));
import { useRestingId, useRestingTouch } from '../restingPane';

afterEach(() => {
  cleanup();
  front.detail = null;
});

type Args = Parameters<typeof useRestingId>[0];
const start: Args = { on: true, open: null, ids: ['a', 'b', 'c'], first: 'b', scope: 'songs' };
const pane = () => renderHook((p: Args) => useRestingId(p), { initialProps: start });

describe('which row it is', () => {
  it('the one asked for, and it stays while the list is read again in another order', () => {
    const { result, rerender } = pane();
    expect(result.current).toBe('b');
    rerender({ ...start, ids: ['c', 'b', 'a'], first: 'c' });
    expect(result.current).toBe('b');
  });
  it('none while a person has one open; closed, that one stays', () => {
    const { result, rerender } = pane();
    rerender({ ...start, open: 'c' });
    expect(result.current).toBeNull();
    rerender(start);
    expect(result.current).toBe('c');
  });
  it('gone from the list, or another tab: the first again; an empty list: none', () => {
    const { result, rerender } = pane();
    rerender({ ...start, ids: ['a', 'c'], first: 'a' });
    expect(result.current).toBe('a');
    rerender({ ...start, scope: 'setlists', first: 'c' });
    expect(result.current).toBe('c');
    rerender({ ...start, ids: [], first: undefined });
    expect(result.current).toBeNull();
  });
  it('the open one is not in the list any more (another band’s, deleted elsewhere): the first, unless it is kept', () => {
    const { result, rerender } = pane();
    rerender({ ...start, open: 'c' });
    rerender({ ...start, ids: ['a', 'b'], open: 'c' });
    expect(result.current).toBe('b');
    rerender({ ...start, ids: ['a', 'b'], open: 'c', keep: true });
    expect(result.current).toBeNull();
  });
  it('on one column none; a gig or a chat opened since has the column', () => {
    const { result, rerender } = pane();
    rerender({ ...start, on: false });
    expect(result.current).toBeNull();
    front.detail = {};
    rerender({ ...start });
    expect(result.current).toBeNull();
    // Home's own next gig is not someone's: it doesn't hold the column.
    front.detail = { own: true };
    rerender({ ...start });
    expect(result.current).toBe('b');
  });
});

describe('touched, it is the person’s own', () => {
  const Beside: React.FC<{ resting: boolean; onTouch: () => void }> = ({ resting, onTouch }) => {
    useRestingTouch(resting, onTouch);
    return (
      <>
        <button>Row</button>
        <div data-bw-beside=""><input aria-label="Fee" /></div>
      </>
    );
  };
  it('a touch or a key in it counts; Tab, Escape and the list don’t', () => {
    const touch = vi.fn();
    render(<Beside resting onTouch={touch} />);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Row' }));
    fireEvent.keyDown(screen.getByLabelText('Fee'), { key: 'Tab' });
    fireEvent.keyDown(screen.getByLabelText('Fee'), { key: 'Escape' });
    expect(touch).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByLabelText('Fee'), { key: '3' });
    fireEvent.pointerDown(screen.getByLabelText('Fee'));
    expect(touch).toHaveBeenCalledTimes(2);
  });
  it('a key on a button that goes as it is touched: the focus stays there, on what took its place', async () => {
    const Page: React.FC = () => {
      const [mine, setMine] = React.useState(false);
      useRestingTouch(!mine, () => setMine(true));
      return (
        <div data-bw-beside="">
          <div data-took-place data-testid="score">{mine ? <p>Page 1</p> : <button>Open the score</button>}</div>
        </div>
      );
    };
    render(<Page />);
    screen.getByRole('button', { name: 'Open the score' }).focus();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Open the score' }), { key: 'Enter' });
    expect(await screen.findByText('Page 1')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('score')));
  });
  it('already the person’s: nothing listens', () => {
    const touch = vi.fn();
    render(<Beside resting={false} onTouch={touch} />);
    fireEvent.pointerDown(screen.getByLabelText('Fee'));
    expect(touch).not.toHaveBeenCalled();
  });
});
