// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SPOT_GRACE_MS, SPOT_LIT_MS, SPOT_LOADING_MS, SPOT_WAIT_MS, askSpot, clearSpot, lightSpot, onSpotGone, spot, spotGone, spotScope, useSpotAsk, useSpotLoaded } from '../spotlight';

const lit = () => [...document.querySelectorAll('[data-spotlight]')].map((el) => el.textContent);
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

const Todos = ({ ids, loaded = true, scope = 'gig-1' }: { ids: string[]; loaded?: boolean; scope?: string }) => {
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
    await wait(SPOT_WAIT_MS + 500);
    expect(said).toEqual([]);
    expect(lit()).toEqual(['To-dosa']);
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
