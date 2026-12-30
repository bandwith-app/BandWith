import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { leaveForNotice, useLeavesWithList } from '../useLeavesWithList';
import { useSystemBack } from '@/lib/backStack';
import { registerUnsavedGuard } from '@/lib/unsavedGuard';

let place = 'Home||||';
vi.mock('../useNav', async (real) => ({ ...(await real<typeof import('../useNav')>()), placeOnScreen: () => place }));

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
  const [drawn, setDrawn] = useState(0);
  const [sheet, setSheet] = useState(false);
  useSystemBack(sheet, () => {
    setSheet(false);
    return true;
  });
  const page = (k: string) => () => setAt(k);
  return (
    <>
      <div className="bw-nav-bar"><button>Menu item</button></div>
      <div className="bw-duo-rail"><button onClick={page('rail')}>Rail</button><button data-tour="create" onClick={() => setMenu(true)}><span>New</span></button></div>
      <div className="bw-hub-shell" role="dialog">
        <button aria-current={at === 'lit' || undefined} onClick={page('lit')}>Row that lights</button>
        <button onClick={page('page')}>Row with a page</button>
        <button onClick={() => window.setTimeout(page('page'), 1500)}>Slow row</button>
        <button aria-current="true">Its row</button>
        <button>Play</button>
        <button aria-haspopup="dialog" onClick={() => setMenu(true)}>…</button>
        <button onClick={download}>Export</button>
        <button onClick={() => setDrawn((n) => n + 1)}>Clear search</button>
        <button key={drawn} aria-current="true">Row drawn anew</button>
      </div>
      {menu && <div role="menu"><button onClick={page('page')}>Edit</button><button>Copy</button></div>}
      <button onClick={() => setSheet(true)}>Hold</button>
      {sheet && <div role="dialog" ref={(el) => { if (el) el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect; }}>Ask</div>}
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

  it.each(['Play', '…', 'Export', 'Clear search', 'Pause', 'Undo', 'Inside', 'Menu item', 'Rail'])('%s opens nothing beside the list: it stays', (name) => {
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

  it('read for longer than the watch lasts: what is picked in the "…" still counts', () => {
    render(<App />);
    tap('…', 12000);
    tap('Edit');
    expect(files()).toBeNull();
  });

  it('a page the list\'s "…" opened, then a sheet nobody tapped for (the plan\'s limit): what is picked there is not the list\'s doing', () => {
    render(<App />);
    tap('Row with a page');
    expect(files()).toBeNull();
    tap('…');
    tap('Open again');
    expect(files()).not.toBeNull();
    // The sheet stands there with no new tap in the list since the page opened.
    tap('Edit');
    expect(files()).not.toBeNull();
  });
  it('Back from a page in front of it ("Back to the quote") returns to it; a row that opens another place does not leave it there', () => {
    place = 'Home|1|||';
    render(<App />);
    place = 'Home|1|||2';
    screen.getByText('Play').addEventListener('click', () => { place = 'Home|1|||'; }, { once: true });
    tap('Play');
    expect(files()).not.toBeNull();
    screen.getByText('Play').addEventListener('click', () => { place = 'Home|3|||'; }, { once: true });
    tap('Play');
    expect(files()).toBeNull();
    place = 'Home||||';
  });
  it('a "…" of the page itself opens a page of its own over it: it stays', () => {
    render(<App />);
    tap('…');
    tap('Inside');
    tap('Edit');
    expect(files()).not.toBeNull();
  });

  it('a sheet that opened under it is seen: it goes; one in front of it leaves it there', () => {
    let front: Element | null = null;
    document.elementFromPoint = () => front;
    const { unmount } = render(<App />);
    front = files()!.parentElement;
    tap('Hold');
    expect(files()).toBeNull();
    unmount();
    render(<App />);
    front = null;
    tap('Hold');
    expect(files()).not.toBeNull();
    delete (document as Partial<Document>).elementFromPoint;
  });

  it('the "+" of the Duo\'s side bar: what is picked in it counts', () => {
    render(<App />);
    tap('New');
    tap('Edit');
    expect(files()).toBeNull();
  });

  it('"Keep editing" over a sheet that opened under it: that sheet closes', () => {
    const off = registerUnsavedGuard((_, cancel) => { cancel(); return true; });
    render(<App typed />);
    document.elementFromPoint = () => files()!.parentElement;
    tap('Hold');
    expect(files()).not.toBeNull();
    expect(screen.queryByText('Ask')).toBeNull();
    off();
    delete (document as Partial<Document>).elementFromPoint;
  });

  it('two pages of the same form: asked once, and both go', () => {
    let go: (() => void) | null = null;
    const ask = vi.fn();
    const off = registerUnsavedGuard((proceed) => {
      ask();
      go = () => { off(); proceed(); };
      return true;
    });
    const outer = vi.fn();
    const Outer: React.FC = () => {
      useLeavesWithList(true, outer, { typed: true });
      return null;
    };
    render(<><App typed /><Outer /></>);
    tap('Row with a page');
    expect(ask).toHaveBeenCalledTimes(1);
    act(() => { go!(); vi.advanceTimersByTime(50); });
    expect(files()).toBeNull();
    expect(outer).toHaveBeenCalledTimes(1);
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

describe('a notification’s page is about to open', () => {
  const Page: React.FC<{ onClose: () => void; ofTheModel?: boolean }> = ({ onClose, ofTheModel }) => {
    useLeavesWithList(true, onClose, { ofTheModel });
    return null;
  };

  it('what is drawn over the app goes; a page of the navigation model stays, so Back returns to it', () => {
    const drawn = vi.fn();
    const model = vi.fn();
    render(<><Page onClose={drawn} /><Page onClose={model} ofTheModel /></>);
    act(() => leaveForNotice());
    expect(drawn).toHaveBeenCalledTimes(1);
    expect(model).not.toHaveBeenCalled();
  });
});

describe('a page only read, closed for a notification', () => {
  it('leaveForNotice gives what opens it again, saying what was shown; nothing when none was', () => {
    const opened: string[] = [];
    const Read: React.FC = () => {
      const [doc, setDoc] = useState<string | null>('Valerie');
      useLeavesWithList(!!doc, () => setDoc(null), { back: () => doc && opened.push(doc) });
      return <p>{doc ?? 'closed'}</p>;
    };
    const view = render(<Read />);
    let back: (() => void) | null = null;
    act(() => {
      back = leaveForNotice();
    });
    expect(screen.getByText('closed')).toBeTruthy();
    (back as unknown as () => void)();
    expect(opened).toEqual(['Valerie']);
    expect(leaveForNotice()).toBeNull();
    view.unmount();
  });
});
