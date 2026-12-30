import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useLeavesWithList } from '../useLeavesWithList';
import { registerUnsavedGuard } from '@/lib/unsavedGuard';

// Two columns: a page outside the navigation model stood on in front of whatever was tapped next in the list
// (owner, Dec 29). What a tap opened decides, never what was tapped: everything else leaves the page there.
const Beside: React.FC<{ onClose: () => void; ownRow?: boolean; typed?: boolean }> = ({ onClose, ownRow, typed }) => {
  useLeavesWithList(true, onClose, { ownRow, typed });
  return (
    <div className="bw-pane-detail" role="dialog">
      <h2>Files</h2>
      <button>Inside</button>
    </div>
  );
};
const download = () => {
  const a = document.createElement('a');
  a.href = '#x';
  a.download = 'quote.pdf';
  document.body.appendChild(a);
  a.click();
  a.remove();
};
const App: React.FC<{ ownRow?: boolean; typed?: boolean }> = ({ ownRow, typed }) => {
  const [open, setOpen] = useState(true);
  const [at, setAt] = useState('');
  const [menu, setMenu] = useState(false);
  const page = (k: string) => () => setAt(k);
  return (
    <>
      <div className="bw-nav-bar"><button>Menu item</button></div>
      <div className="bw-duo-rail"><button onClick={page('rail')}>Rail</button></div>
      <div className="bw-hub-shell" role="dialog">
        <button aria-current={at === 'lit' || undefined} onClick={page('lit')}>Row that lights</button>
        <button onClick={page('page')}>Row with a page</button>
        <button onClick={() => window.setTimeout(page('page'), 1500)}>Slow row</button>
        <button aria-current="true">Its row</button>
        <button>Play</button>
        <button aria-haspopup="dialog" onClick={() => setMenu(true)}>…</button>
        <button onClick={download}>Export</button>
      </div>
      {menu && <div role="menu"><button onClick={page('page')}>Edit</button><button>Copy</button></div>}
      <div role="region"><button>Pause</button></div>
      <div className="bw-toast"><button>Undo</button></div>
      {(at === 'page' || at === 'rail') && <div className="bw-pane-detail" key={at}>Next page</div>}
      {open && <Beside ownRow={ownRow} typed={typed} onClose={() => setOpen(false)} />}
      {!open && <button onClick={() => { setAt(''); setOpen(true); }}>Open again</button>}
    </>
  );
};
const files = () => screen.queryByText('Files');
const tap = (name: string, ms = 400) => {
  fireEvent.click(screen.getByText(name));
  act(() => void vi.advanceTimersByTime(ms));
};

describe('useLeavesWithList', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.documentElement.setAttribute('data-bw-two-pane', '');
  });
  afterEach(() => {
    vi.useRealTimers();
    document.documentElement.removeAttribute('data-bw-two-pane');
  });

  it.each(['Row that lights', 'Row with a page'])('%s: the page in front of it goes', (name) => {
    render(<App ownRow />);
    tap(name);
    expect(files()).toBeNull();
    // Opened again, it leaves again.
    tap('Open again');
    expect(files()).not.toBeNull();
    tap(name);
    expect(files()).toBeNull();
  });

  it('a page read first (a slow signal): it goes when that one is there', () => {
    render(<App />);
    tap('Slow row', 1000);
    expect(files()).not.toBeNull();
    act(() => void vi.advanceTimersByTime(600));
    act(() => void vi.advanceTimersByTime(200));
    expect(files()).toBeNull();
  });

  it.each(['Play', '…', 'Export', 'Pause', 'Undo', 'Inside', 'Menu item', 'Rail'])('%s opens nothing beside the list: it stays', (name) => {
    render(<App />);
    tap(name, 9000);
    expect(files()).not.toBeNull();
  });

  it('a row\'s "…": what is picked in it decides', () => {
    render(<App />);
    tap('…');
    tap('Copy');
    expect(files()).not.toBeNull();
    tap('…');
    tap('Edit');
    expect(files()).toBeNull();
  });

  it('something tapped in it after a row that opened nothing: what it opens is its own', () => {
    render(<App />);
    fireEvent.click(screen.getByText('Slow row'));
    tap('Inside', 3000);
    expect(files()).not.toBeNull();
  });

  it('its own row leaves it there; a page over the one that is lit goes, and the lit one is seen again', () => {
    const { unmount } = render(<App ownRow />);
    tap('Its row');
    expect(files()).not.toBeNull();
    unmount();
    render(<App />);
    tap('Its row');
    expect(files()).toBeNull();
  });

  it('one column: nothing changes', () => {
    document.documentElement.removeAttribute('data-bw-two-pane');
    render(<App />);
    tap('Row with a page');
    expect(files()).not.toBeNull();
  });

  it('something typed in it: asks first; a page nobody types in never asks about something else', () => {
    let go: (() => void) | null = null;
    const ask = vi.fn();
    const off = registerUnsavedGuard((proceed) => {
      ask();
      go = () => { off(); proceed(); };
      return true;
    });
    const { unmount } = render(<App />);
    tap('Row with a page');
    expect(files()).toBeNull();
    expect(ask).not.toHaveBeenCalled();
    unmount();
    render(<App typed />);
    tap('Row with a page');
    expect(files()).not.toBeNull();
    expect(ask).toHaveBeenCalledTimes(1);
    act(() => { go!(); vi.advanceTimersByTime(50); });
    expect(files()).toBeNull();
    expect(ask).toHaveBeenCalledTimes(1);
  });
});
