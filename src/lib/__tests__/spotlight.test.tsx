// @vitest-environment jsdom
import type { CSSProperties } from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SPOT_FAILED_MS, SPOT_GRACE_MS, SPOT_LIT_MS, SPOT_LOADING_MS, SPOT_WAIT_MS, askSpot, clearSpot, lightSpot, onSpotGone, spot, spotGone, spotScope, useSpotAsk, useSpotLoaded, useSpotRead } from '../spotlight';
import { setDeviceAccount } from '../deviceAccount';

const lit = () => [...document.querySelectorAll('[data-spotlight]')].map((el) => el.textContent);
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

const Todos = ({ ids, loaded = true, scope = 'gig-1' }: { ids: string[]; loaded?: boolean | 'failed'; scope?: string }) => {
  useSpotLoaded('todo', loaded, scope);
  return (
    <div {...spotScope(scope)}>
      <section {...spot('todo')}>
        <h2>To-dos</h2>
        {ids.map((id) => <button key={id} type="button" {...spot('todo', id)}>{id}</button>)}
      </section>
    </div>
  );
};

let said: string[];
let off: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  // A tap, unless the test uses a key.
  fireEvent.pointerDown(document.body);
  said = [];
  off = onSpotGone((line) => said.push(line));
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  clearSpot();
  off();
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('spotlight', () => {
  it('lights the item for about two seconds, focuses it, then goes out', async () => {
    render(<Todos ids={['a', 'b', 'c']} />);
    act(() => askSpot({ kind: 'todo', id: 'b' }, { scope: 'gig-1' }));
    await wait(300);
    expect(lit()).toEqual(['b']);
    expect(document.activeElement?.textContent).toBe('b');
    await wait(SPOT_LIT_MS);
    expect(lit()).toEqual([]);
    expect(said).toEqual([]);
  });

  it('waits for an item that loads late, and says nothing meanwhile', async () => {
    const page = render(<Todos ids={[]} loaded={false} />);
    act(() => askSpot({ kind: 'todo', id: 'b' }, { scope: 'gig-1' }));
    await wait(SPOT_WAIT_MS + 3000);
    expect(lit()).toEqual([]);
    expect(said).toEqual([]);
    page.rerender(<Todos ids={['b']} />);
    await wait(300);
    expect(lit()).toEqual(['b']);
  });

  it('gone: one line, and the section is lit instead', async () => {
    render(<Todos ids={['a']} />);
    act(() => askSpot({ kind: 'todo', id: 'b' }, { scope: 'gig-1' }));
    await wait(SPOT_GRACE_MS - 500);
    expect(said).toEqual([]);
    await wait(1000);
    expect(said).toEqual(['This to-do is no longer there.']);
    expect(lit()).toEqual(['To-dosa']);
    await wait(SPOT_WAIT_MS);
    expect(said).toHaveLength(1);
  });

  it('a list read again within the grace shows the item: never called gone', async () => {
    const page = render(<Todos ids={['a']} />);
    act(() => askSpot({ kind: 'todo', id: 'b' }, { scope: 'gig-1' }));
    await wait(1000);
    page.rerender(<Todos ids={['a', 'b']} />);
    await wait(300);
    expect(lit()).toEqual(['b']);
    expect(said).toEqual([]);
  });

  it('with no signal an old list is never called gone', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(<Todos ids={['a']} />);
    act(() => askSpot({ kind: 'todo', id: 'b' }, { scope: 'gig-1' }));
    await wait(SPOT_GRACE_MS + 500);
    expect(said).toEqual([]);
    expect(lit()).toEqual(['To-dosa']);
  });

  it('a pop-up over the page does not use up the wait: gone is said only after its own time', async () => {
    const page = (popup: boolean) => <>{popup && <div data-bw-urgent />}<Todos ids={['a']} /></>;
    const { rerender } = render(page(false));
    act(() => askSpot({ kind: 'todo', id: 'b' }, { scope: 'gig-1' }));
    await wait(500);
    rerender(page(true));
    await wait(10_000);
    rerender(page(false));
    await wait(1500);
    expect(said).toEqual([]);
    await wait(1000);
    expect(said).toEqual(['This to-do is no longer there.']);
  });

  it('no signal and a list that could not be read: its section is lit soon, nothing is called gone', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(<Todos ids={[]} loaded="failed" />);
    act(() => askSpot({ kind: 'todo', id: 'b' }, { scope: 'gig-1' }));
    await wait(SPOT_GRACE_MS + 500);
    expect(lit()).toEqual(['To-dos']);
    expect(said).toEqual([]);
  });

  it('a read that failed with signal: the retry has its time, then the section is lit', async () => {
    const page = render(<Todos ids={[]} loaded="failed" />);
    act(() => askSpot({ kind: 'todo', id: 'b' }, { scope: 'gig-1' }));
    // Trying again and failing again doesn't start the wait over.
    await wait(3000);
    page.rerender(<Todos ids={[]} loaded={false} />);
    await wait(500);
    expect(lit()).toEqual([]);
    page.rerender(<Todos ids={[]} loaded="failed" />);
    await wait(SPOT_FAILED_MS - 3000);
    expect(lit()).toEqual(['To-dos']);
    expect(said).toEqual([]);
  });

  it('a retry that lands: the item is lit, or called gone once its grace is over', async () => {
    const page = render(<Todos ids={[]} loaded="failed" />);
    act(() => askSpot({ kind: 'todo', id: 'b' }, { scope: 'gig-1' }));
    await wait(3000);
    page.rerender(<Todos ids={['a', 'b']} />);
    await wait(300);
    expect(lit()).toEqual(['b']);
    page.rerender(<Todos ids={['a']} loaded="failed" />);
    act(() => askSpot({ kind: 'todo', id: 'b' }, { scope: 'gig-1' }));
    await wait(4000);
    page.rerender(<Todos ids={['a']} />);
    await wait(SPOT_GRACE_MS - 500);
    expect(said).toEqual([]);
    await wait(1000);
    expect(said).toEqual(['This to-do is no longer there.']);
  });

  it('a page read again for each tap, with no signal: what is here is lit, or its section, soon', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const Members = () => {
      useSpotRead('member', true, async () => false);
      return <section {...spot('member')}>Members</section>;
    };
    render(<Members />);
    act(() => askSpot({ kind: 'member', id: 'new' }));
    await wait(100);
    await wait(SPOT_GRACE_MS + 500);
    expect(lit()).toEqual(['Members']);
    expect(said).toEqual([]);
  });

  it('a screen that never loads is given up in silence', async () => {
    render(<Todos ids={[]} loaded={false} />);
    act(() => askSpot({ kind: 'todo', id: 'b' }, { scope: 'gig-1' }));
    await wait(SPOT_LOADING_MS + 500);
    expect(said).toEqual([]);
    render(<Todos ids={['b']} />);
    await wait(SPOT_LIT_MS);
    expect(lit()).not.toContain('b');
  });

  it('only the page of that gig counts, and nothing hidden', async () => {
    render(
      <>
        <Todos ids={['b']} scope="gig-2" />
        <div aria-hidden="true"><Todos ids={['b']} /></div>
      </>,
    );
    act(() => askSpot({ kind: 'todo', id: 'b' }, { scope: 'gig-1' }));
    await wait(1000);
    expect(lit()).toEqual([]);
  });

  it('the last tap wins, also on the same item', async () => {
    render(<Todos ids={['a', 'b']} />);
    act(() => askSpot({ kind: 'todo', id: 'a' }, { scope: 'gig-1' }));
    act(() => askSpot({ kind: 'todo', id: 'b' }, { scope: 'gig-1' }));
    await wait(300);
    expect(lit()).toEqual(['b']);
    await wait(1500);
    act(() => askSpot({ kind: 'todo', id: 'b' }, { scope: 'gig-1' }));
    await wait(1500);
    expect(lit()).toEqual(['b']);
  });

  it('every part that changed is lit', async () => {
    render(
      <ul>
        <li {...spot('song', 's1', 'key')}>Ab</li>
        <li {...spot('song', 's1', 'tempo')}>126</li>
        <li {...spot('song', 's1', 'duration')}>3:35</li>
        <li {...spot('song', 's1')}>September</li>
      </ul>,
    );
    act(() => askSpot({ kind: 'song', id: 's1', parts: ['key', 'tempo'] }));
    await wait(300);
    expect(lit()).toEqual(['Ab', '126']);
    // A part with no place of its own: the song.
    act(() => askSpot({ kind: 'song', id: 's1', parts: ['genres'] }));
    await wait(300);
    expect(lit()).toEqual(['September']);
  });

  it('drawn again while lit: the new element is lit', async () => {
    const page = render(<Todos key="1" ids={['b']} />);
    act(() => askSpot({ kind: 'todo', id: 'b' }, { scope: 'gig-1' }));
    await wait(300);
    page.rerender(<Todos key="2" ids={['b']} />);
    await wait(300);
    expect(lit()).toEqual(['b']);
  });

  it('the page is not moved, nor focus taken, once the reader touched it', async () => {
    const page = render(<Todos ids={[]} loaded={false} />);
    act(() => askSpot({ kind: 'todo', id: 'b' }, { scope: 'gig-1' }));
    window.dispatchEvent(new Event('pointerdown'));
    page.rerender(<Todos ids={['b']} />);
    await wait(300);
    expect(lit()).toEqual(['b']);
    expect(document.activeElement).toBe(document.body);
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  it('a list that took long still has its grace: the line is said, or the sheet it opens is lit', async () => {
    const page = render(<Todos ids={[]} loaded={false} />);
    act(() => askSpot({ kind: 'todo', id: 'x' }, { scope: 'gig-1' }));
    await wait(12_000);
    page.rerender(<Todos ids={['a']} />);
    await wait(1000);
    expect(said).toEqual([]);
    await wait(SPOT_GRACE_MS);
    expect(said).toEqual(['This to-do is no longer there.']);

    said = [];
    page.rerender(<Todos ids={[]} loaded={false} />);
    act(() => askSpot({ kind: 'todo', id: 'x' }, { scope: 'gig-1' }));
    await wait(12_000);
    page.rerender(<Todos ids={['a']} />);
    await wait(1200);
    page.rerender(<Todos ids={['a', 'x']} />);
    await wait(300);
    expect(lit()).toEqual(['x']);
    expect(said).toEqual([]);
  });

  it('a gig beside the Repertoire is left alone when the Repertoire is asked', async () => {
    const heard: (string | undefined)[] = [];
    const Gig = () => {
      heard.push(useSpotAsk('setlist', 'gig-1')?.kind);
      return <div {...spotScope('gig-1')}><section {...spot('setlist')}>gig</section></div>;
    };
    render(<Gig />);
    act(() => askSpot({ kind: 'setlist', id: 'lib-9' }));
    act(() => spotGone('setlist'));
    await wait(300);
    expect(lit()).toEqual([]);
    expect(heard.filter(Boolean)).toEqual([]);
    expect(document.activeElement).toBe(document.body);
  });

  it('a page open from before is read again for each tap, and says nothing until then', async () => {
    let answer: (ok: boolean) => void = () => {};
    const read = vi.fn(() => new Promise<boolean>((r) => { answer = r; }));
    const Files = ({ ids }: { ids: string[] }) => {
      useSpotRead('files', true, read);
      return <ul>{ids.map((id) => <li key={id} {...spot('files', undefined, id)}>{id}</li>)}</ul>;
    };
    const page = render(<Files ids={['old']} />);
    act(() => askSpot({ kind: 'files', parts: ['new'] }));
    await wait(SPOT_GRACE_MS * 2);
    expect(said).toEqual([]);
    page.rerender(<Files ids={['new', 'old']} />);
    await act(async () => answer(true));
    await wait(300);
    expect(lit()).toEqual(['new']);
    await wait(SPOT_LIT_MS);
    act(() => askSpot({ kind: 'files', parts: ['gone'] }));
    await wait(100);
    expect(read).toHaveBeenCalledTimes(2);
    await act(async () => answer(true));
    await wait(SPOT_GRACE_MS + 300);
    expect(said).toEqual(['This file is no longer there.']);
  });

  it('its action turned off (no signal): focus goes to the item', async () => {
    render(<ul><li id="row" {...spot('files', undefined, 'f1')}><button type="button" data-spot-focus disabled>Open</button></li></ul>);
    act(() => askSpot({ kind: 'files', parts: ['f1'] }));
    await wait(300);
    expect(document.activeElement?.id).toBe('row');
  });

  it('opened with a key: the frame of the focus is there too, and stays once the light is out', async () => {
    render(<Todos ids={['a', 'b']} />);
    fireEvent.keyDown(document.body, { key: 'Enter' });
    act(() => askSpot({ kind: 'todo', id: 'b' }, { scope: 'gig-1' }));
    await wait(300);
    expect(document.activeElement).toHaveTextContent('b');
    expect(document.activeElement).not.toHaveAttribute('data-spot-quiet');
    await wait(SPOT_LIT_MS);
    expect(document.activeElement).toHaveTextContent('b');
    expect(document.activeElement).not.toHaveAttribute('data-spot-quiet');
  });

  it('drawn again while lit: focus follows it, unless the reader took it', async () => {
    const page = render(<Todos key="1" ids={['a', 'b']} />);
    act(() => askSpot({ kind: 'todo', id: 'b' }, { scope: 'gig-1' }));
    await wait(300);
    page.rerender(<Todos key="2" ids={['a', 'b']} />);
    await wait(300);
    expect(document.activeElement?.textContent).toBe('b');
    window.dispatchEvent(new Event('pointerdown'));
    page.rerender(<Todos key="3" ids={['a', 'b']} />);
    await wait(300);
    expect(lit()).toEqual(['b']);
    expect(document.activeElement).toBe(document.body);
  });

  it('the urgent pop-up closed meanwhile is not the reader touching the page, and the light waits for it', async () => {
    const page = (popup: boolean) => (
      <>
        <Todos ids={['a', 'b']} />
        {popup && <div data-bw-urgent-backdrop="" />}
        {popup && <div data-bw-urgent=""><button type="button">Dismiss alert</button></div>}
      </>
    );
    const view = render(page(true));
    act(() => askSpot({ kind: 'todo', id: 'b' }, { scope: 'gig-1' }));
    await wait(SPOT_WAIT_MS + 1000);
    expect(lit()).toEqual([]);
    document.querySelector('[data-bw-urgent] button')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    document.querySelector('[data-bw-urgent-backdrop]')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    view.rerender(page(false));
    await wait(300);
    expect(lit()).toEqual(['b']);
    expect(document.activeElement?.textContent).toBe('b');
  });

  it('the page taken away while it looks or is lit (a test file that ended): both timers end, with no error', async () => {
    const ends = async () => {
      const running = vi.getTimerCount();
      expect(running).toBeGreaterThan(0);
      vi.stubGlobal('document', undefined);
      try {
        expect(() => vi.advanceTimersByTime(500)).not.toThrow();
        expect(vi.getTimerCount()).toBeLessThan(running);
      } finally {
        vi.unstubAllGlobals();
      }
    };
    act(() => askSpot({ kind: 'todo', id: 'nowhere' }));
    await ends();
    render(<Todos ids={['a']} />);
    act(() => lightSpot(document.querySelector<HTMLElement>('[data-spot-id="a"]')!));
    await ends();
  });

  it('one frame: the button with the focus shows its own only from the first key used', () => {
    render(<Todos ids={['a', 'b']} />);
    const row = document.querySelector<HTMLElement>('[data-spot-id="a"]')!;
    act(() => lightSpot(row));
    const quiet = document.activeElement!;
    expect(row.contains(quiet) || quiet.contains(row)).toBe(true);
    expect(quiet.hasAttribute('data-spot-quiet')).toBe(true);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(quiet.hasAttribute('data-spot-quiet')).toBe(true);
    fireEvent.keyDown(document.body, { key: 'Tab' });
    expect(quiet.hasAttribute('data-spot-quiet')).toBe(false);
    act(() => lightSpot(row));
    act(() => (document.activeElement as HTMLElement).blur());
    expect(document.querySelector('[data-spot-quiet]')).toBeNull();
  });

  it('a page that lights its own spot leaves the focus in an open pop-up until it is closed', async () => {
    const page = (popup: boolean) => (
      <>
        <Todos ids={['a']} />
        {popup && <div data-bw-urgent=""><button type="button">Going</button></div>}
      </>
    );
    const view = render(page(true));
    const going = document.querySelector<HTMLElement>('[data-bw-urgent] button')!;
    going.focus();
    act(() => lightSpot(document.querySelector<HTMLElement>('[data-spot-id="a"]')!));
    await wait(1000);
    expect(document.activeElement).toBe(going);
    view.rerender(page(false));
    await wait(200);
    expect(document.activeElement?.textContent).toBe('a');
    expect(lit()).toEqual(['a']);
  });

  it('the urgent pop-up comes up while it is lit: the page stays put, and its time goes on once closed', async () => {
    const H = window.innerHeight;
    let y = 0;
    const rect = (top: number, height: number) => ({ top, bottom: top + height, left: 0, right: 400, width: 400, height }) as DOMRect;
    const page = (popup: boolean) => (
      <>
        <div id="scroller" style={{ overflowY: 'auto' }}><b id="item" {...spot('todo', 'a')}>a</b></div>
        {popup && <div id="scrim" style={{ position: 'fixed' }} data-bw-urgent-backdrop="" />}
        {popup && <div data-bw-urgent="" />}
      </>
    );
    const view = render(page(false));
    const scroller = document.getElementById('scroller')!;
    const item = document.getElementById('item')!;
    Object.defineProperties(scroller, {
      scrollHeight: { value: 4000 },
      clientHeight: { value: H },
      scrollTop: { get: () => y, set: (v: number) => { y = Math.max(0, v); } },
    });
    item.getBoundingClientRect = () => rect(1500 - y, 60);
    item.scrollIntoView = () => { y = 1530 - H / 2; };
    const doc = document as { elementFromPoint?: unknown };
    doc.elementFromPoint = () => {
      const scrim = document.getElementById('scrim');
      if (scrim) scrim.getBoundingClientRect = () => rect(0, H);
      return scrim ?? item;
    };
    try {
      act(() => askSpot({ kind: 'todo', id: 'a' }));
      await wait(700);
      const at = 1500 - y;
      expect(lit()).toEqual(['a']);
      view.rerender(page(true));
      await wait(4000);
      expect(1500 - y).toBe(at);
      view.rerender(page(false));
      await wait(500);
      expect(1500 - y).toBe(at);
      expect(lit()).toEqual(['a']);
      await wait(SPOT_LIT_MS);
      expect(lit()).toEqual([]);
    } finally {
      delete doc.elementFromPoint;
    }
  });

  it('a message over the last row of a page: the message goes above the row, and stays there', async () => {
    const H = window.innerHeight;
    const rect = (top: number, height: number, left = 0, width = 400) => ({ top, bottom: top + height, left, right: left + width, width, height }) as DOMRect;
    render(
      <>
        <div id="scroller" style={{ overflowY: 'auto' }}><b id="item" {...spot('transaction', 'a')}>a</b></div>
        <div id="undo" className="bw-toast" style={{ position: 'fixed' }}>Deleted Undo 5</div>
        <div id="message" className="bw-toast" style={{ position: 'fixed' }} />
      </>,
    );
    const item = document.getElementById('item')!;
    const [undo, message] = ['undo', 'message'].map((id) => document.getElementById(id)!);
    const lift = (el: HTMLElement) => parseFloat(el.style.getPropertyValue('--bw-toast-lift')) || 0;
    Object.defineProperties(document.getElementById('scroller')!, {
      scrollHeight: { value: 4000 },
      clientHeight: { value: H },
      // The end of the page: it can't go further.
      scrollTop: { get: () => 0, set: () => {} },
    });
    item.getBoundingClientRect = () => rect(H - 150, 60);
    undo.getBoundingClientRect = () => rect(H - 140 - lift(undo), 60);
    message.getBoundingClientRect = () => rect(H - 212 - lift(message), 60);
    item.scrollIntoView = () => {};
    const doc = document as { elementFromPoint?: unknown };
    doc.elementFromPoint = (_: number, py: number) => [undo, message].find((m) => py >= m.getBoundingClientRect().top && py <= m.getBoundingClientRect().bottom) ?? item;
    try {
      act(() => askSpot({ kind: 'transaction', id: 'a' }));
      await wait(700);
      expect(lit()).toEqual(['a']);
      // Both above the row, one above the other.
      expect(undo.getBoundingClientRect().bottom).toBeLessThan(H - 150);
      expect(message.getBoundingClientRect().bottom).toBeLessThan(undo.getBoundingClientRect().top);
      // The light is out: they don't jump back over it.
      const at = message.getBoundingClientRect().top;
      await wait(SPOT_LIT_MS + 300);
      expect(lit()).toEqual([]);
      expect(message.getBoundingClientRect().top).toBe(at);
      // A delete's Undo counts down: still the same message.
      const up = lift(undo);
      undo.textContent = 'Deleted Undo 4';
      await wait(300);
      expect(lift(undo)).toBe(up);
      // Another message in the same place (React keeps the element): it starts from its own place.
      message.textContent = 'Saved';
      await wait(300);
      expect(lift(message)).toBe(0);
      expect(lift(undo)).toBeGreaterThan(0);
      // The row's page is left: nothing to keep clear of.
      item.remove();
      await wait(300);
      expect(lift(undo)).toBe(0);
    } finally {
      delete doc.elementFromPoint;
    }
  });

  it('the reader scrolls while it is lit: a message raised above the row stays where it is', async () => {
    const H = window.innerHeight;
    let y = 0;
    const rect = (top: number, height: number) => ({ top, bottom: top + height, left: 0, right: 400, width: 400, height }) as DOMRect;
    render(
      <>
        <div id="scroller" style={{ overflowY: 'auto' }}><b id="item" {...spot('transaction', 'a')}>a</b></div>
        <div id="message" className="bw-toast" style={{ position: 'fixed' }} />
      </>,
    );
    const item = document.getElementById('item')!;
    const message = document.getElementById('message')!;
    const lift = () => parseFloat(message.style.getPropertyValue('--bw-toast-lift')) || 0;
    item.getBoundingClientRect = () => rect(H - 150 - y, 60);
    message.getBoundingClientRect = () => rect(H - 140 - lift(), 60);
    item.scrollIntoView = () => {};
    act(() => askSpot({ kind: 'transaction', id: 'a' }));
    await wait(700);
    const at = lift();
    expect(at).toBeGreaterThan(0);
    window.dispatchEvent(new Event('pointerdown'));
    y = 40;
    await wait(300);
    expect(lit()).toEqual(['a']);
    expect(lift()).toBe(at);
  });

  // Run 5, phone on its side: "Marked as received" over the date, no room above it. The page went up
  // (the message over it) and down (the head over it) until the light was out.
  it('a message over an item at the top of the page: it goes under it, and the page stays still', async () => {
    const H = window.innerHeight;
    let y = 0;
    const moves: number[] = [];
    const rect = (top: number, height: number) => ({ top, bottom: top + height, left: 0, right: 400, width: 400, height }) as DOMRect;
    render(
      <>
        <div id="scroller" style={{ overflowY: 'auto' }}><b id="item" {...spot('transaction', 'a')}>a</b></div>
        <div id="head" style={{ position: 'fixed' }} />
        <div id="message" className="bw-toast" style={{ position: 'fixed' }} />
      </>,
    );
    const [item, head, message] = ['item', 'head', 'message'].map((id) => document.getElementById(id)!);
    Object.defineProperties(document.getElementById('scroller')!, {
      scrollHeight: { value: 4000 },
      clientHeight: { value: H },
      scrollTop: { get: () => y, set: (v: number) => { y = Math.max(0, v); moves.push(y); } },
    });
    const lift = () => parseFloat(message.style.getPropertyValue('--bw-toast-lift')) || 0;
    item.getBoundingClientRect = () => rect(72 - y, 135);
    // The head is lower once the page has scrolled (its tabs come in).
    head.getBoundingClientRect = () => rect(0, y > 0 ? 100 : 56);
    message.getBoundingClientRect = () => rect(180 - lift(), 66);
    item.scrollIntoView = () => {};
    const doc = document as { elementFromPoint?: unknown };
    doc.elementFromPoint = (_x: number, py: number) => [head, message].find((e) => py >= e.getBoundingClientRect().top && py <= e.getBoundingClientRect().bottom) ?? item;
    try {
      act(() => askSpot({ kind: 'transaction', id: 'a' }));
      await wait(900);
      expect(lit()).toEqual(['a']);
      const [i, m] = [item.getBoundingClientRect(), message.getBoundingClientRect()];
      expect(m.top).toBeGreaterThanOrEqual(i.bottom + 8);
      expect(i.top).toBeGreaterThanOrEqual(head.getBoundingClientRect().bottom);
      moves.length = 0;
      await wait(700);
      expect(moves).toEqual([]);
    } finally {
      delete doc.elementFromPoint;
    }
  });

  it('a player over a corner of the row: the row goes above it', async () => {
    const H = window.innerHeight;
    let y = 0;
    const rect = (top: number, height: number, left = 0, width = 400) => ({ top, bottom: top + height, left, right: left + width, width, height }) as DOMRect;
    render(
      <>
        <div id="scroller" style={{ overflowY: 'auto' }}><b id="item" {...spot('todo', 'a')}>a</b></div>
        <div id="player" style={{ position: 'fixed' }} />
      </>,
    );
    const item = document.getElementById('item')!;
    const player = document.getElementById('player')!;
    Object.defineProperties(document.getElementById('scroller')!, {
      scrollHeight: { value: 4000 },
      clientHeight: { value: H },
      scrollTop: { get: () => y, set: (v: number) => { y = Math.max(0, v); } },
    });
    item.getBoundingClientRect = () => rect(H - 80 - y, 60);
    player.getBoundingClientRect = () => rect(H - 90, 70, 300, 100);
    item.scrollIntoView = () => {};
    const doc = document as { elementFromPoint?: unknown };
    doc.elementFromPoint = (px: number, py: number) => (px >= 300 && py >= H - 90 && py <= H - 20 ? player : item);
    try {
      act(() => askSpot({ kind: 'todo', id: 'a' }));
      await wait(700);
      expect(lit()).toEqual(['a']);
      expect(item.getBoundingClientRect().bottom).toBeLessThan(H - 90);
    } finally {
      delete doc.elementFromPoint;
    }
  });

  // CI, Dec 22 (Duo as a laptop): a payment with a line more was taller, the bar fell between its middle and its end.
  it('a small bar between the middle and the bottom of a taller row: the row goes above it', async () => {
    const H = window.innerHeight;
    let y = 0;
    const rect = (top: number, height: number, left = 0, width = 400) => ({ top, bottom: top + height, left, right: left + width, width, height }) as DOMRect;
    render(
      <>
        <div id="scroller" style={{ overflowY: 'auto' }}><b id="item" {...spot('transaction', 'a')}>a</b></div>
        <div id="bar" style={{ position: 'fixed' }} />
      </>,
    );
    const item = document.getElementById('item')!;
    const bar = document.getElementById('bar')!;
    Object.defineProperties(document.getElementById('scroller')!, {
      scrollHeight: { value: 4000 },
      clientHeight: { value: H },
      scrollTop: { get: () => y, set: (v: number) => { y = Math.max(0, v); } },
    });
    item.getBoundingClientRect = () => rect(H - 112 - y, 108);
    bar.getBoundingClientRect = () => rect(H - 50, 40, 140, 120);
    item.scrollIntoView = () => {};
    const doc = document as { elementFromPoint?: unknown };
    doc.elementFromPoint = (px: number, py: number) => (px >= 140 && px <= 260 && py >= H - 50 && py <= H - 10 ? bar : item);
    try {
      act(() => askSpot({ kind: 'transaction', id: 'a' }));
      await wait(700);
      expect(lit()).toEqual(['a']);
      expect(item.getBoundingClientRect().bottom).toBeLessThan(H - 50);
    } finally {
      delete doc.elementFromPoint;
    }
  });

  it('Laptop pose: what is taller than the half that scrolls starts at its top, no first lines under the head', async () => {
    const H = window.innerHeight;
    const [from, room] = [H * 0.52, H * 0.34];
    let y = 0;
    const rect = (top: number, height: number) => ({ top, bottom: top + height, left: 0, right: 400, width: 400, height }) as DOMRect;
    render(
      <>
        <div id="head"><p id="tabs">Lyrics</p></div>
        <div id="scroller" style={{ overflowY: 'auto' }}><div id="item" {...spot('todo', 'a')}>words</div></div>
      </>,
    );
    const [head, tabs, scroller, item] = ['head', 'tabs', 'scroller', 'item'].map((id) => document.getElementById(id)!);
    Object.defineProperties(scroller, {
      scrollHeight: { value: 2000 },
      clientHeight: { value: room },
      scrollTop: { get: () => y, set: (v: number) => { y = Math.max(0, v); } },
    });
    head.getBoundingClientRect = () => rect(0, from);
    // The tabs end a little above the head's own edge.
    tabs.getBoundingClientRect = () => rect(from - 100, 60);
    scroller.getBoundingClientRect = () => rect(from, room);
    const height = H * 0.45;
    const at = () => from + 200 - y;
    item.getBoundingClientRect = () => rect(at(), height);
    item.scrollIntoView = (o) => { y = (o as ScrollIntoViewOptions).block === 'start' ? 200 : 200 + height / 2 - room / 2; };
    const doc = document as { elementFromPoint?: unknown };
    doc.elementFromPoint = (_x: number, py: number) => (py < from - 40 ? tabs : py < from ? head : py >= at() && py < at() + height ? item : scroller);
    try {
      act(() => askSpot({ kind: 'todo', id: 'a' }));
      await wait(700);
      expect(lit()).toEqual(['words']);
      expect(Math.round(at() - from)).toBeGreaterThanOrEqual(0);
      expect(at()).toBeLessThan(from + room / 3);
    } finally {
      delete doc.elementFromPoint;
    }
  });

  it('a bar stuck to an edge is always in view: the page behind it is not moved', async () => {
    render(<div {...spotScope('gig-1')}><div {...spot('answer')} data-spot-inset ref={(el) => { if (el) el.getBoundingClientRect = () => new DOMRect(0, window.innerHeight - 90, 390, 91); }}>Are you in?</div></div>);
    act(() => askSpot({ kind: 'answer' }, { scope: 'gig-1' }));
    await wait(300);
    expect(lit()).toEqual(['Are you in?']);
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  describe("the Duo's Laptop pose, a page that scrolls across the fold", () => {
    const FOLD = 300, END = 320;
    /** Where an item of this height, drawn at `at`, is once lit. */
    const litAt = async (at: number, height: number, { end = 4000, head = 0, controls = [] as [number, number, CSSProperties?][], posture = 'tabletop', deck = 0, then = async () => {} } = {}) => {
      let y = 500;
      const root = document.documentElement;
      if (posture) root.dataset.bwPosture = posture;
      root.style.setProperty('--bw-fold-top', `${FOLD}px`);
      root.style.setProperty('--bw-fold-height', `${END - FOLD}px`);
      render(<div id="scroller" style={{ overflowY: 'auto' }}><i id="bar" style={{ position: 'sticky' }} /><b id="item" {...spot('todo', 'a')}>a</b>{controls.map(([, , style], i) => <textarea key={i} data-control={i} style={style} />)}</div>);
      const item = document.getElementById('item')!;
      const scroller = document.getElementById('scroller')!;
      Object.defineProperties(scroller, {
        scrollHeight: { value: 4000 },
        clientHeight: { value: window.innerHeight },
        scrollTop: { get: () => y, set: (v: number) => { y = Math.min(end, Math.max(0, v)); } },
      });
      scroller.getBoundingClientRect = () => new DOMRect(0, deck, 400, window.innerHeight - deck);
      item.getBoundingClientRect = () => new DOMRect(0, at + 500 - y, 400, height);
      controls.forEach(([top, tall, style], i) => {
        const stuck = style?.position === 'sticky';
        document.querySelector<HTMLElement>(`[data-control="${i}"]`)!.getBoundingClientRect = () => new DOMRect(Number(style?.left ?? 0), stuck ? top : top + 500 - y, 400, tall);
      });
      const doc = document as { elementFromPoint?: unknown };
      const bar = document.getElementById('bar')!;
      bar.getBoundingClientRect = () => new DOMRect(0, 0, 400, head);
      doc.elementFromPoint = (_x: number, py: number) => (py < head ? bar : item);
      try {
        act(() => askSpot({ kind: 'todo', id: 'a' }));
        await wait(700);
        expect(lit()).toEqual(['a']);
        await then();
        return item.getBoundingClientRect();
      } finally {
        delete doc.elementFromPoint;
        delete root.dataset.bwPosture;
        root.style.removeProperty('--bw-fold-top');
        root.style.removeProperty('--bw-fold-height');
      }
    };

    it('goes whole above the fold when it fits there', async () => {
      const r = await litAt(270, 60);
      expect(r.bottom).toBeLessThanOrEqual(FOLD);
      expect(r.top).toBeGreaterThanOrEqual(0);
    });

    it('goes whole below it when it only fits there', async () => {
      const r = await litAt(200, 320);
      expect(r.top).toBeGreaterThanOrEqual(END);
      expect(r.bottom).toBeLessThanOrEqual(window.innerHeight);
    });

    it('goes below it when the page is at its end and cannot go up', async () => {
      const r = await litAt(290, 60, { end: 505 });
      expect(r.top).toBeGreaterThanOrEqual(END);
    });

    it('never goes under the head of the page: it stays across the fold instead', async () => {
      // It would fit above the fold, were it not for the head; and there is no room below for it.
      const r = await litAt(150, 270, { head: 80 });
      expect(r.top).toBeGreaterThanOrEqual(80);
    });

    it('the reply under it is off the fold too: the message, the box and Send on the same side', async () => {
      // Lit above the fold already; the box lies across it, and Send comes right after the box.
      const r = await litAt(150, 60, { controls: [[250, 60], [315, 40]] });
      // Up by what it takes for Send to end above the fold.
      expect(r.top).toBe(150 - (355 - (FOLD - 8)));
    });

    it('an item taller than the top half: under the fold, and the button over it comes down too', async () => {
      const r = await litAt(340, 320, { controls: [[290, 30]] });
      // The button starts 8 px under the fold.
      expect(r.top).toBe(340 + (END + 8 - 290));
      expect(r.bottom).toBeLessThanOrEqual(window.innerHeight);
    });

    it('the page is at its end: the reply goes under the fold instead of over it', async () => {
      const r = await litAt(150, 60, { end: 505, controls: [[250, 60], [315, 40]] });
      expect(r.top).toBe(150 + (END + 8 - 250));
      expect(r.bottom).toBeLessThanOrEqual(FOLD);
    });

    it('the page is at its end and the item would end up across the fold the other way: nothing moves', async () => {
      expect((await litAt(200, 60, { end: 505, controls: [[270, 60], [335, 40]] })).top).toBe(200);
    });

    it('they tap the reply after it landed: nothing moves under their fingers, even across the fold', async () => {
      const landed = 150 - (355 - (FOLD - 8));
      const then = async () => {
        const box = document.querySelector<HTMLElement>('[data-control="0"]')!;
        const scroller = document.getElementById('scroller')!;
        const from = scroller.scrollTop;
        fireEvent.pointerDown(box);
        box.focus();
        // The box grows while they write: now it lies across the fold, and scrolling would clear it.
        box.getBoundingClientRect = () => new DOMRect(0, 280 + from - scroller.scrollTop, 400, 60);
        await wait(700);
        expect(document.activeElement).toBe(box);
      };
      expect((await litAt(150, 60, { controls: [[250, 60], [315, 40]], then })).top).toBe(landed);
    });

    it('goes the shorter way off the fold', async () => {
      // 118 px up, or 38 px down.
      expect((await litAt(150, 60, { controls: [[290, 120]] })).top).toBe(150 + (END + 8 - 290));
    });

    it('a page that scrolls on one side of the fold only: rows cut by its edge move nothing', async () => {
      expect((await litAt(500, 60, { deck: END, controls: [[290, 30], [310, 40]] })).top).toBe(500);
    });

    it('what nobody can see on the fold moves nothing', async () => {
      for (const style of [{ visibility: 'hidden' }, { opacity: 0 }, { left: 900 }] as CSSProperties[]) {
        expect((await litAt(150, 60, { controls: [[290, 40, style]] })).top, JSON.stringify(style)).toBe(150);
        cleanup();
        clearSpot();
      }
    });

    it('a bar that stays on the fold does not stop the reply from leaving it', async () => {
      const r = await litAt(150, 60, { controls: [[290, 40, { position: 'sticky' }], [250, 60], [315, 40]] });
      expect(r.top).toBe(150 - (355 - (FOLD - 8)));
    });

    it('the keyboard leaves only the part above the fold: what is behind it moves nothing', async () => {
      const was = window.innerHeight;
      window.innerHeight = FOLD - 10;
      try {
        expect((await litAt(150, 60, { controls: [[295, 60]] })).top).toBe(150);
      } finally {
        window.innerHeight = was;
      }
    });

    it('a page with nothing to tap on the fold lands as it always did', async () => {
      expect((await litAt(150, 60, { controls: [[230, 50], [340, 40]] })).top).toBe(150);
    });

    it('no crease, no move: the same page on any other screen', async () => {
      for (const posture of ['', 'closed', 'open-flat', 'book', 'split']) {
        expect((await litAt(150, 60, { controls: [[250, 60], [315, 40]], posture })).top, posture || 'not a Duo').toBe(150);
        cleanup();
        clearSpot();
      }
    });

    it('a control across the fold that cannot leave it without hiding the item: nothing moves', async () => {
      expect((await litAt(60, 200, { controls: [[270, 200]] })).top).toBe(60);
    });

    it('stays where it is when it is taller than both sides, or off the fold already', async () => {
      expect((await litAt(20, 700)).top).toBe(20);
      cleanup();
      clearSpot();
      expect((await litAt(100, 60)).top).toBe(100);
    });
  });

  it('asked for by an account that left this device: nothing lights for the next one', async () => {
    setDeviceAccount('ada');
    const page = render(<Todos ids={[]} loaded={false} />);
    act(() => askSpot({ kind: 'todo', id: 'b' }, { scope: 'gig-1' }));
    await wait(300);
    act(() => setDeviceAccount(null));
    page.rerender(<Todos ids={['b']} />);
    await wait(1000);
    expect(lit()).toEqual([]);
    expect(said).toEqual([]);
  });

  it('Laptop pose: taller than the room between the head and the bar under it: its first lines, not its last', async () => {
    const H = window.innerHeight;
    const [headH, barTop, height] = [H * 0.52, H * 0.85, H * 0.39];
    let y = 0;
    const rect = (top: number, h: number) => ({ top, bottom: top + h, left: 0, right: 400, width: 400, height: h }) as DOMRect;
    render(
      <div id="page" style={{ overflowY: 'auto' }}>
        <div id="head" style={{ position: 'sticky' }}>Lyrics</div>
        <div id="item" {...spot('todo', 'a')}>words</div>
        <div id="bar" style={{ position: 'sticky' }}>Practice</div>
      </div>,
    );
    const [page, head, item, bar] = ['page', 'head', 'item', 'bar'].map((id) => document.getElementById(id)!);
    Object.defineProperties(page, {
      scrollHeight: { value: H * 1.4 },
      clientHeight: { value: H },
      scrollTop: { get: () => y, set: (v: number) => { y = Math.max(0, v); } },
    });
    page.getBoundingClientRect = () => rect(0, H);
    head.getBoundingClientRect = () => rect(0, headH);
    bar.getBoundingClientRect = () => rect(barTop, H - barTop);
    const at = () => H * 0.62 - y;
    item.getBoundingClientRect = () => rect(at(), height);
    // In the middle of what scrolls under the head: its end is under the bar.
    item.scrollIntoView = () => { y = H * 0.62 - (headH + H - height) / 2; };
    const doc = document as { elementFromPoint?: unknown };
    doc.elementFromPoint = (_x: number, py: number) => (py < headH ? head : py >= barTop ? bar : py >= at() && py < at() + height ? item : page);
    try {
      act(() => askSpot({ kind: 'todo', id: 'a' }));
      await wait(700);
      expect(lit()).toEqual(['words']);
      expect(at()).toBeGreaterThanOrEqual(headH);
      expect(at()).toBeLessThan(headH + 40);
    } finally {
      delete doc.elementFromPoint;
    }
  });

  it('a list that could not be read is read again, and then says it is gone', async () => {
    let ok = false;
    const Files = () => {
      useSpotRead('files', true, async () => ok);
      return null;
    };
    render(<Files />);
    act(() => askSpot({ kind: 'files', parts: ['x'] }));
    await wait(1000);
    ok = true;
    await wait(2500); // its answer is drawn once this wait ends
    await wait(SPOT_GRACE_MS + 300);
    expect(said).toEqual(['This file is no longer there.']);
  });

  it('the cards of a new version over the page: the light waits for them too', async () => {
    const page = (cards: boolean) => (<><Todos ids={['b']} />{cards && <div data-whats-new=""><button type="button">Close</button></div>}</>);
    const view = render(page(true));
    act(() => askSpot({ kind: 'todo', id: 'b' }, { scope: 'gig-1' }));
    await wait(5000);
    expect(lit()).toEqual([]);
    document.querySelector('[data-whats-new] button')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    view.rerender(page(false));
    await wait(300);
    expect(lit()).toEqual(['b']);
    expect(document.activeElement?.textContent).toBe('b');
  });

  it('a row drawn inside a button: focus goes to the button', async () => {
    render(<button type="button" id="open"><span {...spot('lineup', 'u1')}>Marta C.</span></button>);
    act(() => askSpot({ kind: 'lineup', id: 'u1' }));
    await wait(300);
    expect(lit()).toEqual(['Marta C.']);
    expect(document.activeElement?.id).toBe('open');
  });

  it('a copy hidden by its styles is not the one lit, also where checkVisibility is missing', async () => {
    const had = Object.getOwnPropertyDescriptor(Element.prototype, 'checkVisibility');
    delete (Element.prototype as { checkVisibility?: unknown }).checkVisibility;
    render(
      <>
        <div style={{ display: 'none' }}><p {...spot('details', undefined, 'time')}>hidden</p></div>
        <p {...spot('details', undefined, 'time')}>shown</p>
      </>,
    );
    act(() => askSpot({ kind: 'details', parts: ['time'] }));
    await wait(300);
    expect(lit()).toEqual(['shown']);
    if (had) Object.defineProperty(Element.prototype, 'checkVisibility', had);
  });

  it('the screen can open a sheet first, find the element itself, or say it is gone', async () => {
    const seen: (string | undefined)[] = [];
    const Page = () => {
      const ask = useSpotAsk('payout', 'gig-1');
      seen.push(ask?.id);
      return <div {...spotScope('gig-1')}>{ask && <p {...spot('payout', ask.id)}>Marta</p>}<p id="row">row</p></div>;
    };
    render(<Page />);
    act(() => askSpot({ kind: 'payout', id: 'u1' }, { scope: 'gig-1' }));
    expect(seen).toContain('u1');
    act(() => lightSpot(document.getElementById('row')!));
    expect(lit()).toEqual(['row']);
    expect(document.getElementById('row')).toBe(document.activeElement);
    act(() => askSpot({ kind: 'transaction', id: 't1' }));
    act(() => spotGone('song'));
    expect(said).toEqual([]);
    act(() => spotGone('transaction'));
    expect(said).toEqual(['This entry is no longer there.']);
  });
});
