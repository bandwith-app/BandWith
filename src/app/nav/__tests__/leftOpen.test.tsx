import React, { useState } from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AnimatePresence, motion } from 'motion/react';
import { NavProvider, useNavStore, type Nav } from '../useNav';
import { layerIn } from '../navModel';
import { hasLeftOpen, leftScroll, useLeftOpen, useLeftScroll } from '../leftOpen';

/** Walk 11, K3: Back on a page a notification took the place of finds what was open in it, not its list. */

let nav: Nav;
let pick: (id: string | null) => void;
const Members: React.FC<{ band: string; read: boolean }> = ({ band, read }) => {
  const [person, setPerson] = useState<string | null>(null);
  const [tab, setTab] = useState('all');
  useLeftOpen('members', 'person', person, setPerson, { scope: band, ready: read });
  useLeftOpen('members', 'tab', tab, setTab, { inList: true });
  pick = (id) => {
    setPerson(id);
    setTab(id ? 'band' : 'all');
  };
  return (
    <div data-testid="members" {...leftScroll('members', `person ${person}`)}>
      {person ?? 'list'} {tab}
    </div>
  );
};
const App: React.FC<{ two?: boolean; band?: string; read?: boolean }> = ({ two = false, band = 'b1', read = true }) => {
  nav = useNavStore('Home');
  nav.twoPane.current = two;
  useLeftScroll(nav);
  return <NavProvider value={nav}>{layerIn(nav.top, 'members') && <Members band={band} read={read} />}</NavProvider>;
};
const shown = () => screen.queryByTestId('members')?.textContent ?? null;
const go = (f: () => void) => act(f);

afterEach(cleanup);

for (const two of [false, true])
  describe(two ? 'two columns' : 'one column', () => {
    it('the same person and tab are there after another page took its place', () => {
      render(<App two={two} />);
      go(() => nav.openHub('members'));
      go(() => pick('Nina'));
      go(() => nav.openHub('deputy'));
      expect(shown()).toBeNull();
      go(() => nav.back());
      expect(shown()).toBe('Nina band');
    });

    it('closed by the person, or opened anew from the menu: the list', () => {
      render(<App two={two} />);
      go(() => nav.openHub('members'));
      go(() => pick('Nina'));
      go(() => pick(null));
      go(() => nav.openHub('deputy'));
      go(() => nav.back());
      expect(shown()).toBe('list all');
      go(() => pick('Nina'));
      go(() => nav.go('Settings', { force: true }));
      go(() => nav.openHub('members'));
      expect(shown()).toBe('list all');
    });

    it('waits for what it needs, and leaves alone what was opened meanwhile', () => {
      const { rerender } = render(<App two={two} />);
      go(() => nav.openHub('members'));
      go(() => pick('Nina'));
      go(() => nav.openHub('deputy'));
      rerender(<App two={two} read={false} />);
      go(() => nav.back());
      expect(shown()).toBe('list band');
      go(() => pick('Rob'));
      rerender(<App two={two} read />);
      expect(shown()).toBe('Rob band');
    });

    it('another band’s person is never looked for', () => {
      const { rerender } = render(<App two={two} />);
      go(() => nav.openHub('members'));
      go(() => pick('Nina'));
      go(() => nav.openHub('deputy'));
      rerender(<App two={two} band="b2" />);
      go(() => nav.back());
      expect(shown()).toBe('list band');
    });

    it('the same page asked for as a step of its own shows its list; Back, the person', () => {
      render(<App two={two} />);
      go(() => nav.openHub('members'));
      expect(hasLeftOpen(nav, 'members', ['person'])).toBe(false);
      go(() => pick('Nina'));
      expect(hasLeftOpen(nav, 'members', ['person'])).toBe(true);
      go(() => {
        nav.openHub('members', undefined, { step: true });
        pick(null);
      });
      expect(shown()).toBe('list all');
      go(() => nav.back());
      expect(shown()).toBe('Nina band');
    });

    it('the page is scrolled where it was', async () => {
      render(<App two={two} />);
      const tall = (el: HTMLElement) => {
        Object.defineProperty(el, 'scrollHeight', { value: 3000, configurable: true });
        Object.defineProperty(el, 'clientHeight', { value: 600, configurable: true });
      };
      go(() => nav.openHub('members'));
      go(() => pick('Nina'));
      tall(screen.getByTestId('members'));
      screen.getByTestId('members').scrollTop = 740;
      go(() => nav.openHub('deputy'));
      const real = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight')!;
      Object.defineProperty(Element.prototype, 'scrollHeight', { value: 3000, configurable: true });
      try {
        go(() => nav.back());
        await waitFor(() => expect(screen.getByTestId('members').scrollTop).toBe(740));
      } finally {
        Object.defineProperty(Element.prototype, 'scrollHeight', real);
      }
    });

    it('what is read after the page is drawn, over the place, doesn’t push it away', async () => {
      render(<App two={two} />);
      go(() => nav.openHub('members'));
      go(() => pick('Nina'));
      const before = screen.getByTestId('members');
      Object.defineProperty(before, 'scrollHeight', { value: 3000, configurable: true });
      before.scrollTop = 740;
      go(() => nav.openHub('deputy'));
      // Drawn again without the gigs, which are over the place and come a second later.
      let tall = 2000;
      const real = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight')!;
      Object.defineProperty(Element.prototype, 'scrollHeight', { get: () => tall, configurable: true });
      try {
        go(() => nav.back());
        const page = screen.getByTestId('members');
        await waitFor(() => expect(page.scrollTop).toBe(740));
        await new Promise((r) => setTimeout(r, 900));
        // The browser keeps the same words on screen as something grows over them.
        tall = 3000;
        page.scrollTop = 1740;
        await waitFor(() => expect(page.scrollTop).toBe(740));
        // All of it is there: from then on it is nobody's but the person's.
        await new Promise((r) => setTimeout(r, 600));
        page.scrollTop = 300;
        await new Promise((r) => setTimeout(r, 100));
        expect(page.scrollTop).toBe(300);
      } finally {
        Object.defineProperty(Element.prototype, 'scrollHeight', real);
      }
    });
  });

it('a page that comes back shorter than it was: the place is written once, not over every scroll after it', async () => {
  const real = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight')!;
  let tall = 3000;
  Object.defineProperty(Element.prototype, 'scrollHeight', { get: () => tall, configurable: true });
  try {
    render(<App />);
    go(() => nav.openHub('members'));
    screen.getByTestId('members').scrollTop = 740;
    go(() => nav.openHub('deputy'));
    tall = 2000;
    go(() => nav.back());
    const page = screen.getByTestId('members');
    await waitFor(() => expect(page.scrollTop).toBe(740));
    await new Promise((r) => setTimeout(r, 600));
    // Scrolled by something that says nothing (a row brought into view): left there.
    page.scrollTop = 120;
    await new Promise((r) => setTimeout(r, 150));
    expect(page.scrollTop).toBe(120);
  } finally {
    Object.defineProperty(Element.prototype, 'scrollHeight', real);
  }
});

it('two columns: a list scrolled while a page over the place stood beside it stays where it is', async () => {
  document.documentElement.setAttribute('data-bw-two-pane', '');
  const tall = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight')!;
  const rects = Element.prototype.getClientRects;
  Object.defineProperty(Element.prototype, 'scrollHeight', { value: 3000, configurable: true });
  Element.prototype.getClientRects = () => [{}] as unknown as DOMRectList;
  try {
    render(<App two />);
    go(() => nav.openHub('members'));
    screen.getByTestId('members').scrollTop = 40;
    go(() => nav.openHub('pricing', 'rates', { over: true }));
    screen.getByTestId('members').scrollTop = 420;
    go(() => nav.close('pricing'));
    await new Promise((done) => setTimeout(done, 120));
    expect(screen.getByTestId('members').scrollTop).toBe(420);
  } finally {
    Object.defineProperty(Element.prototype, 'scrollHeight', tall);
    Element.prototype.getClientRects = rects;
    document.documentElement.removeAttribute('data-bw-two-pane');
  }
});

it('two columns: under a gig opened since, the person waits for it to go', () => {
  render(<App two />);
  go(() => nav.openHub('members'));
  go(() => pick('Nina'));
  go(() => nav.openDetail('event', { id: 'g1' }));
  go(() => nav.openHub('deputy'));
  go(() => nav.back());
  expect(shown()).toBe('list band');
  go(() => nav.back());
  expect(shown()).toBe('Nina band');
});

/** Quotes is drawn anew at each opening, the one before still fading out: it hands nothing to the new one. */
it('a page fading out writes nothing under the opening that takes its place: asked for again, the list', () => {
  const List: React.FC = () => {
    const [open, setOpen] = useState<string | null>(null);
    useLeftOpen('members', 'person', open, setOpen);
    pick = setOpen;
    return <motion.div exit={{ opacity: 0 }} data-testid="page">{open ?? 'list'}</motion.div>;
  };
  const Fading: React.FC = () => {
    nav = useNavStore('Home');
    return (
      <NavProvider value={nav}>
        <AnimatePresence>{layerIn(nav.top, 'members') && <List key={nav.top.hub!.key} />}</AnimatePresence>
      </NavProvider>
    );
  };
  render(<Fading />);
  go(() => nav.openHub('members'));
  go(() => pick('Nina'));
  go(() => nav.openHub('members', undefined, { step: true }));
  const pages = screen.getAllByTestId('page');
  expect(pages[pages.length - 1].textContent).toBe('list');
});
