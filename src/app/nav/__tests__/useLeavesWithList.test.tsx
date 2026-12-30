import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useLeavesWithList } from '../useLeavesWithList';
import { registerUnsavedGuard } from '@/lib/unsavedGuard';

// Two columns: a page outside the navigation model stood on over whatever was tapped next in the list (owner, Dec 29).
const Beside: React.FC<{ onClose: () => void; ownRow?: boolean }> = ({ onClose, ownRow }) => {
  useLeavesWithList(true, onClose, { ownRow });
  return (
    <div className="bw-pane-detail">
      <h2>Files</h2>
      <button>Inside</button>
    </div>
  );
};
const App: React.FC<{ onRow?: (besideOpen: boolean) => void; ownRow?: boolean }> = ({ onRow, ownRow }) => {
  const [open, setOpen] = useState(true);
  return (
    <>
      <div className="bw-nav-bar"><button>Menu</button></div>
      <button onClick={() => onRow?.(!!document.querySelector('.bw-pane-detail'))}><span>Row</span></button>
      <button aria-current="true">Its row</button>
      <button role="tab" aria-selected="true">This tab</button>
      <button role="tab" aria-selected="false">Tab</button>
      <button aria-pressed="false">Filter</button>
      <button aria-expanded="false">More</button>
      <button data-keeps-beside="">Export</button>
      <button disabled>Off</button>
      <div className="bw-hub-shell" role="dialog"><button>Song</button><div role="dialog"><button>Question</button></div></div>
      {open && <Beside ownRow={ownRow} onClose={() => setOpen(false)} />}
      {!open && <button onClick={() => setOpen(true)}>Open again</button>}
    </>
  );
};
const files = () => screen.queryByText('Files');

describe('useLeavesWithList', () => {
  beforeEach(() => document.documentElement.setAttribute('data-bw-two-pane', ''));
  afterEach(() => document.documentElement.removeAttribute('data-bw-two-pane'));

  it('a row tapped in the list: the page beside it is gone before the row does what it does', () => {
    const onRow = vi.fn();
    render(<App onRow={onRow} />);
    fireEvent.click(screen.getByText('Row'));
    expect(files()).toBeNull();
    expect(onRow).toHaveBeenCalledTimes(1);
    expect(onRow).toHaveBeenCalledWith(false);
    // Opened again, it leaves again.
    fireEvent.click(screen.getByText('Open again'));
    expect(files()).not.toBeNull();
    fireEvent.click(screen.getByText('Row'));
    expect(files()).toBeNull();
  });

  it.each(['This tab', 'Filter', 'More', 'Export', 'Off', 'Question', 'Inside', 'Menu'])('%s leaves it there', (name) => {
    render(<App />);
    fireEvent.click(screen.getByText(name));
    expect(files()).not.toBeNull();
  });

  it('its own row leaves it there; a page over the one that is lit goes, and the lit one is seen again', () => {
    const { unmount } = render(<App ownRow />);
    fireEvent.click(screen.getByText('Its row'));
    expect(files()).not.toBeNull();
    unmount();
    render(<App />);
    fireEvent.click(screen.getByText('Its row'));
    expect(files()).toBeNull();
  });

  it('another tab brings its own page: it goes, but never what is being typed', () => {
    const { unmount } = render(<App />);
    fireEvent.click(screen.getByText('Tab'));
    expect(files()).toBeNull();
    unmount();
    const off = registerUnsavedGuard(() => true);
    render(<App />);
    fireEvent.click(screen.getByText('Tab'));
    expect(files()).not.toBeNull();
    off();
  });

  it('the list page is a dialog itself: its rows count', () => {
    render(<App />);
    fireEvent.click(screen.getByText('Song'));
    expect(files()).toBeNull();
  });

  it('one column: nothing changes', () => {
    document.documentElement.removeAttribute('data-bw-two-pane');
    render(<App />);
    fireEvent.click(screen.getByText('Row'));
    expect(files()).not.toBeNull();
  });

  it('something typed in it: asks first, and the row does its thing only once', () => {
    const onRow = vi.fn();
    let go: (() => void) | null = null;
    let off = () => {};
    off = registerUnsavedGuard((proceed) => {
      go = () => { off(); proceed(); };
      return true;
    });
    render(<App onRow={onRow} />);
    fireEvent.click(screen.getByText('Row'));
    expect(files()).not.toBeNull();
    expect(onRow).not.toHaveBeenCalled();
    React.act(() => go!());
    expect(files()).toBeNull();
    expect(onRow).toHaveBeenCalledTimes(1);
    expect(onRow).toHaveBeenCalledWith(false);
  });
});
