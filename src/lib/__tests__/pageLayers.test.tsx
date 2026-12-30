/**
 * 2.0: a full page that opens over another. Before, Tab and a screen reader walked on
 * into the page behind (41 controls of Home on a phone), nothing said a page had opened,
 * and closing it left the focus nowhere.
 */
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { usePageLayers } from '../pageLayers';
import { useFocusTrap } from '../focusTrap';
import { anyLayerOpen } from '@/app/hooks/useLayerOpen';
import { useHeldForPage } from '../stageSong';

// jsdom has no layout: a page is as wide as its data-w says, else the window.
const size = (name: 'offsetWidth' | 'offsetHeight', of: (el: HTMLElement) => number) =>
  Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get(this: HTMLElement) { return of(this); } });
beforeEach(() => {
  size('offsetWidth', (el) => Number(el.dataset.w ?? window.innerWidth));
  size('offsetHeight', () => window.innerHeight);
});
afterEach(() => {
  cleanup();
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).offsetWidth;
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).offsetHeight;
  vi.restoreAllMocks();
});

const Sheet: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const ref = React.useRef<HTMLDivElement | null>(null);
  useFocusTrap(ref, true);
  return <div ref={ref} role="dialog" aria-label="Sheet" tabIndex={-1}><button onClick={onClose}>Close sheet</button></div>;
};
const App: React.FC<{ width?: number; heading?: string; beside?: boolean }> = ({ width, heading = 'New rehearsal', beside }) => {
  usePageLayers();
  const [page, setPage] = useState(false);
  const [sheet, setSheet] = useState(false);
  return (
    <>
      <button onClick={() => setPage(true)}>Create</button>
      <button>Another on Home</button>
      {page && (
        <div className="bw-pane-detail" data-testid="page" {...(width ? { 'data-w': width } : {})} {...(beside ? { 'data-bw-beside': '' } : {})}>
          {heading && <h1>{heading}</h1>}
          <button onClick={() => setPage(false)}>Back</button>
          <button onClick={() => setSheet(true)}>Hours</button>
        </div>
      )}
      {sheet && <Sheet onClose={() => setSheet(false)} />}
    </>
  );
};
const at = () => document.activeElement;
const button = (name: string) => screen.getByRole('button', { name });
const open = async () => {
  button('Create').focus();
  fireEvent.click(button('Create'));
  const page = await screen.findByTestId('page');
  await waitFor(() => expect(page.hasAttribute('data-bw-page')).toBe(true));
  return page;
};
const tab = (shiftKey = false) => fireEvent.keyDown(at() ?? document.body, { key: 'Tab', shiftKey });

describe('a page that covers the one it opened over', () => {
  it('is announced as a dialog by its title, and takes the focus', async () => {
    render(<App />);
    const page = await open();
    expect(screen.getByRole('dialog', { name: 'New rehearsal' })).toBe(page);
    expect(page.getAttribute('aria-modal')).toBe('true');
    expect(at()).toBe(page);
  });

  it('Tab goes round in it, never to what is behind', async () => {
    render(<App />);
    await open();
    button('Hours').focus();
    tab();
    expect(at()).toBe(button('Back'));
    tab(true);
    expect(at()).toBe(button('Hours'));
  });

  it('closed, the focus is back on what opened it', async () => {
    render(<App />);
    await open();
    button('Back').focus();
    fireEvent.click(button('Back'));
    await waitFor(() => expect(at()).toBe(button('Create')));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a sheet opened from it is on top, and gives the focus back to the page', async () => {
    render(<App />);
    await open();
    button('Hours').focus();
    fireEvent.click(button('Hours'));
    await waitFor(() => expect(at()).toBe(screen.getByRole('dialog', { name: 'Sheet' })));
    tab(true);
    expect(at()).toBe(button('Close sheet'));
    fireEvent.click(button('Close sheet'));
    await waitFor(() => expect(at()).toBe(button('Hours')));
    tab();
    expect(at()).toBe(button('Back'));
  });

  it('with no title yet it has no role without a name; the title that comes gives it', async () => {
    const { rerender } = render(<App heading="" />);
    fireEvent.click(button('Create'));
    const page = await screen.findByTestId('page');
    await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
    expect(page.hasAttribute('role')).toBe(false);
    rerender(<App heading="Hudson Valley Wedding" />);
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Hudson Valley Wedding' })).toBe(page));
  });

  it('is still a page for what waits for a sheet to close', async () => {
    render(<App />);
    await open();
    expect(anyLayerOpen()).toBe(false);
    fireEvent.click(button('Hours'));
    expect(anyLayerOpen()).toBe(true);
  });
});

describe('a page with the phone’s menu under it (Band)', () => {
  it('is one of the menu’s own: no dialog, and the menu is part of its Tab round', async () => {
    const nav = document.createElement('nav');
    nav.className = 'bw-nav-bar';
    nav.innerHTML = '<button>Home tab</button>';
    document.body.append(nav);
    (document as unknown as { elementFromPoint: () => Element }).elementFromPoint = () => nav.firstElementChild!;
    try {
      render(<App />);
      button('Create').focus();
      fireEvent.click(button('Create'));
      const page = await screen.findByTestId('page');
      await waitFor(() => expect(at()).toBe(page));
      expect(page.hasAttribute('role')).toBe(false);
      tab(true);
      expect(at()).toBe(button('Home tab'));
      tab();
      expect(at()).toBe(button('Back'));
    } finally {
      nav.remove();
      delete (document as unknown as Record<string, unknown>).elementFromPoint;
    }
  });
});

describe('a page beside another (tablet, computer, Duo book)', () => {
  it('has its name and the focus, and holds nobody in', async () => {
    render(<App width={400} />);
    const page = await open();
    expect(screen.getByRole('dialog', { name: 'New rehearsal' })).toBe(page);
    expect(page.hasAttribute('aria-modal')).toBe(false);
    expect(at()).toBe(page);
    button('Another on Home').focus();
    expect(tab()).toBe(true); // not prevented: the browser moves on
    button('Back').focus();
    fireEvent.click(button('Back'));
    await waitFor(() => expect(at()).toBe(button('Create')));
  });
});

describe('a page in the other half of a full page (tablet, computer: a contract\u2019s gigs beside the contracts)', () => {
  it('Tab goes on in it, then round both, never behind; neither is modal', async () => {
    const Two: React.FC = () => {
      usePageLayers();
      const [list, setList] = useState(false);
      const [gigs, setGigs] = useState(false);
      const [sheet, setSheet] = useState(false);
      return (
        <>
          <button onClick={() => setList(true)}>Open contracts</button>
          {list && (
            <div className="bw-pane-hub" data-testid="list">
              <h1>Contracts</h1>
              <button>Search</button>
              <button onClick={() => setGigs(true)}>New contract</button>
            </div>
          )}
          {gigs && (
            <div className="bw-pane-detail" data-testid="gigs" data-w={400} role="region" aria-label="Which gig is it for?" tabIndex={-1}>
              <button>First gig</button>
              <button onClick={() => setSheet(true)}>Second gig</button>
              <button onClick={() => setGigs(false)}>Close gigs</button>
            </div>
          )}
          {sheet && <Sheet onClose={() => setSheet(false)} />}
        </>
      );
    };
    // The pane is over the list's right half; the list shows its own controls.
    const doc = document as unknown as { elementFromPoint?: () => Element | null };
    doc.elementFromPoint = () => document.querySelector('[data-testid="gigs"] button') ?? document.querySelector('[data-testid="list"] button');
    try {
      render(<Two />);
      fireEvent.click(button('Open contracts'));
      const list = await screen.findByTestId('list');
      await waitFor(() => expect(list.getAttribute('aria-modal')).toBe('true'));
      button('New contract').focus();
      fireEvent.click(button('New contract'));
      const gigs = await screen.findByTestId('gigs');
      await waitFor(() => expect(at()).toBe(gigs));
      expect(tab()).toBe(true); // the browser moves on, into the gigs
      expect(at()).toBe(gigs);
      button('Close gigs').focus();
      tab();
      expect(at()).toBe(button('Search'));
      tab(true);
      expect(at()).toBe(button('Close gigs'));
      button('New contract').focus();
      tab();
      expect(at()).toBe(button('First gig'));
      expect(list.hasAttribute('aria-modal')).toBe(false);

      // A sheet over both: Tab stays in it, and closed, the focus is back where it was.
      doc.elementFromPoint = () => screen.queryByRole('button', { name: 'Close sheet' }) ?? document.querySelector('[data-testid="gigs"] button') ?? document.querySelector('[data-testid="list"] button');
      button('Second gig').focus();
      fireEvent.click(button('Second gig'));
      await waitFor(() => expect(at()?.closest('[role="dialog"]')).toBe(screen.getByRole('dialog', { name: 'Sheet' })));
      expect(tab()).toBe(true); // the browser moves on, into the sheet
      button('Close sheet').focus();
      tab();
      expect(at()).toBe(button('Close sheet'));
      fireEvent.click(button('Close sheet'));
      await waitFor(() => expect(at()).toBe(button('Second gig')));
      expect(tab()).toBe(true); // on, among the gigs
      button('Close gigs').focus();
      tab();
      expect(at()).toBe(button('Search'));

      // The gigs closed: the focus is back on what opened them, and the list alone holds it again.
      button('Close gigs').focus();
      fireEvent.click(button('Close gigs'));
      await waitFor(() => expect(at()).toBe(button('New contract')));
      await waitFor(() => expect(list.getAttribute('aria-modal')).toBe('true'));
      tab();
      expect(at()).toBe(button('Search'));
    } finally {
      delete doc.elementFromPoint;
    }
  });
});

it('the tablet turned: the list drawn again under a song leaves the focus on the song', async () => {
  const Turned: React.FC = () => {
    usePageLayers();
    const [flat, setFlat] = useState(false);
    return (
      <>
        <button onClick={() => setFlat(true)}>Turn</button>
        <div key={String(flat)} className="bw-hub-shell" data-testid={flat ? 'flat' : 'upright'}><h1>Repertoire</h1><button>Search</button></div>
        <div className="bw-pane-detail" data-testid="song" data-w={400} tabIndex={-1}><h1>Night train</h1><button>Edit</button></div>
      </>
    );
  };
  const doc = document as unknown as { elementFromPoint?: () => Element | null };
  doc.elementFromPoint = () => document.querySelector('[data-testid="song"] button');
  try {
    render(<Turned />);
    await waitFor(() => expect(screen.getByTestId('upright').hasAttribute('data-bw-page')).toBe(true));
    act(() => screen.getByTestId('song').focus());
    fireEvent.click(button('Turn'));
    await waitFor(() => expect(screen.getByTestId('flat').hasAttribute('data-bw-page')).toBe(true));
    expect(at()).toBe(screen.getByTestId('song'));
  } finally {
    delete doc.elementFromPoint;
  }
});

it('folded, the page being typed in and its list each fill the window: the field keeps the focus, and the keyboard', async () => {
  // The Duo's two halves become one screen: the list is drawn again under the page, which was beside it.
  const Folded: React.FC = () => {
    usePageLayers();
    const [folded, setFolded] = useState(false);
    const w = folded ? {} : { 'data-w': 400 };
    return (
      <>
        <div key={String(folded)} className="bw-hub-shell" data-testid={folded ? 'one' : 'half'} {...w} style={{ zIndex: 70 }}><h1>Contracts</h1><button onClick={() => setFolded(true)}>Fold</button></div>
        <div className="bw-pane-detail" data-testid="form" {...w} style={{ zIndex: 100 }}><h1>New contract</h1><button>Back</button><input aria-label="Title" /></div>
      </>
    );
  };
  const doc = document as unknown as { elementFromPoint?: () => Element | null };
  doc.elementFromPoint = () => document.querySelector('[data-testid="form"] button');
  try {
    render(<Folded />);
    await waitFor(() => expect(screen.getByTestId('form').hasAttribute('data-bw-page')).toBe(true));
    const title = screen.getByLabelText('Title');
    act(() => title.focus());
    const left = vi.fn();
    title.addEventListener('blur', left);
    fireEvent.click(button('Fold'));
    await waitFor(() => expect(screen.getByTestId('one').hasAttribute('data-bw-page')).toBe(true));
    await waitFor(() => expect(screen.getByTestId('form').getAttribute('aria-modal')).toBe('true'));
    expect(left).not.toHaveBeenCalled();
    expect(at()).toBe(title);
  } finally {
    delete doc.elementFromPoint;
  }
});

it('folded with a sheet open: the list drawn again under it leaves the focus in the sheet', async () => {
  // Gear on the Duo: the item beside the list becomes a sheet, still coming up from the bottom.
  const Gear: React.FC = () => {
    usePageLayers();
    const [folded, setFolded] = useState(false);
    const [sheet, setSheet] = useState(false);
    return (
      <>
        <button onClick={() => setSheet(true)}>Item</button>
        {folded && <div className="bw-pane-hub" data-testid="one" style={{ zIndex: 70 }}><h1>Gear</h1><button>Search</button></div>}
        {sheet && <div style={{ position: 'fixed', zIndex: 110 }}><Sheet onClose={() => setFolded(true)} /></div>}
      </>
    );
  };
  const doc = document as unknown as { elementFromPoint?: () => Element | null };
  doc.elementFromPoint = () => document.querySelector('[data-testid="one"] button') ?? document.body;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ left: 0, right: 100, top: 0, bottom: 40, width: 100, height: 40, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect);
  try {
    render(<Gear />);
    fireEvent.click(button('Item'));
    const sheet = screen.getByRole('dialog', { name: 'Sheet' });
    await waitFor(() => expect(sheet.contains(at())).toBe(true));
    fireEvent.click(button('Close sheet'));
    await waitFor(() => expect(screen.getByTestId('one').hasAttribute('data-bw-page')).toBe(true));
    expect(sheet.contains(at())).toBe(true);
  } finally {
    delete doc.elementFromPoint;
  }
});

it('a full page that slides in over another one takes the focus, though the one behind is still in sight', async () => {
  // A narrow window: New quote, then the band's prices; a gig's page, then its chat.
  const Prices: React.FC = () => {
    usePageLayers();
    const [prices, setPrices] = useState(false);
    return (
      <>
        <div className="bw-pane-detail" data-testid="quote"><h1>New quote</h1><button onClick={() => setPrices(true)}>Edit prices</button></div>
        {prices && <div className="bw-pane-detail" data-testid="prices"><h1>Prices</h1><button>Save</button></div>}
      </>
    );
  };
  // Its first frame is off the screen's right side: every point shows the quote.
  const doc = document as unknown as { elementFromPoint?: () => Element | null };
  doc.elementFromPoint = () => document.querySelector('[data-testid="quote"] button');
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const left = this.closest('[data-testid="prices"]') ? window.innerWidth : 0;
    return { left, right: left + 100, top: 0, bottom: 40, width: 100, height: 40, x: left, y: 0, toJSON: () => ({}) } as DOMRect;
  });
  try {
    render(<Prices />);
    await waitFor(() => expect(screen.getByTestId('quote').hasAttribute('data-bw-page')).toBe(true));
    act(() => button('Edit prices').focus());
    fireEvent.click(button('Edit prices'));
    const prices = await screen.findByTestId('prices');
    await waitFor(() => expect(prices.hasAttribute('data-bw-page')).toBe(true));
    expect(at()).toBe(prices);
  } finally {
    delete doc.elementFromPoint;
  }
});

it('a row’s page beside its own list leaves the focus on the row (two columns)', async () => {
  render(<App width={window.innerWidth / 2} beside />);
  await open();
  await act(() => new Promise((r) => setTimeout(r, 50)));
  expect(at()).toBe(button('Create'));
});

describe('a form over the page beside the list, in the same column', () => {
  it('that page can’t be reached until the form goes, and the focus is back on what opened it', async () => {
    const Two: React.FC = () => {
      usePageLayers();
      const [form, setForm] = useState(false);
      return (
        <>
          <button>Row</button>
          <div className="bw-pane-detail" data-testid="doc" data-w="700" data-bw-beside="" style={{ zIndex: 72 }}><h1>Spring gala</h1><button onClick={() => setForm(true)}>Edit</button></div>
          {form && <div className="bw-pane-detail" data-testid="form" data-w="700" style={{ zIndex: 100 }}><h1>Edit document</h1><button onClick={() => setForm(false)}>Done</button></div>}
        </>
      );
    };
    render(<Two />);
    const doc = screen.getByTestId('doc');
    button('Edit').focus();
    fireEvent.click(button('Edit'));
    await waitFor(() => expect(doc.hasAttribute('inert')).toBe(true));
    expect(at()).toBe(screen.getByTestId('form'));
    expect(screen.getByTestId('form').hasAttribute('inert')).toBe(false);
    fireEvent.click(button('Done'));
    await waitFor(() => expect(doc.hasAttribute('inert')).toBe(false));
    await waitFor(() => expect(at()).toBe(button('Edit')));
  });
  it('put in front again with no new page (a song over its setlist): the other one is the one under', async () => {
    const Two: React.FC = () => {
      usePageLayers();
      return (
        <>
          <div className="bw-pane-detail" data-testid="song" data-w="700" style={{ zIndex: 72 }}><h1>Song</h1><button>Play</button></div>
          <div className="bw-pane-detail" data-testid="set" data-w="700" style={{ zIndex: 80 }}><h1>Setlist</h1><button>Edit</button></div>
        </>
      );
    };
    render(<Two />);
    const [song, set] = [screen.getByTestId('song'), screen.getByTestId('set')];
    await waitFor(() => expect(song.hasAttribute('inert')).toBe(true));
    song.style.zIndex = '81';
    await waitFor(() => expect(set.hasAttribute('inert')).toBe(true));
    expect(song.hasAttribute('inert')).toBe(false);
  });
  it('pages in columns of their own are both reached', async () => {
    const Two: React.FC = () => {
      usePageLayers();
      return (
        <>
          <div className="bw-hub-shell" data-testid="list" data-w="400"><h1>Members</h1><button>Row</button></div>
          <div className="bw-pane-detail" data-testid="doc" data-w="700" data-bw-beside=""><h1>Leo</h1><button>Edit</button></div>
        </>
      );
    };
    render(<Two />);
    await waitFor(() => expect(screen.getByTestId('doc').hasAttribute('data-bw-page')).toBe(true));
    expect(document.querySelector('[inert]')).toBeNull();
  });
});

it.each([['the full screen', { 'data-regia-full': '' }], ['the halves of the Duo as a laptop', { className: 'bw-fold-split--stage' }]])(
  'a sheet opened from the stage manager’s screen over Live (%s) gives the focus back to its button, not to Live behind',
  async (_, over) => {
    const Stage: React.FC = () => {
      usePageLayers();
      const [live, setLive] = useState(false);
      const [sheet, setSheet] = useState(false);
      return (
        <>
          <button onClick={() => setLive(true)}>Create</button>
          {live && <div className="bw-pane-detail" data-testid="page"><h1>Live</h1><button>Exit Live</button></div>}
          {live && <div {...over}><button onClick={() => setSheet(true)}>Options</button></div>}
          {sheet && <Sheet onClose={() => setSheet(false)} />}
        </>
      );
    };
    render(<Stage />);
    await open();
    button('Options').focus();
    fireEvent.click(button('Options'));
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Sheet' }).contains(at())).toBe(true));
    fireEvent.click(button('Close sheet'));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Sheet' })).toBeNull());
    await waitFor(() => expect(at()).toBe(button('Options')));
  },
);

describe('back on a page that is scrolled, as the one in front closes', () => {
  // Band files or New gig from a notification: the person's page is drawn again beneath, then the one in front goes.
  const Two: React.FC = () => {
    usePageLayers();
    const [step, setStep] = useState(0);
    return (
      <>
        <button data-testid="next" onClick={() => setStep((s) => s + 1)}>Next</button>
        {step >= 1 && (
          <div className="bw-pane-detail" data-testid="person" style={{ zIndex: 72 }}>
            <h1>Jonah R.</h1>
            <button>Back</button>
          </div>
        )}
        {step < 2 && (
          <div className="bw-pane-detail" data-testid="files" style={{ zIndex: 74 }}>
            <h1>Band files</h1>
          </div>
        )}
      </>
    );
  };
  const frames = () => act(() => new Promise<void>((r) => setTimeout(r, 60)));
  for (const out of [true, false])
    it(out ? 'its first button is over the top: the page has the focus' : 'its first button is in sight: it has the focus', async () => {
      const scrolled = vi.fn();
      Object.defineProperty(Element.prototype, 'scrollIntoView', { value: scrolled, configurable: true, writable: true });
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        const top = this.textContent === 'Back' ? (out ? -152 : 8) : 0;
        const height = this.tagName === 'BUTTON' ? 44 : window.innerHeight;
        return { top, bottom: top + height, left: 0, right: 300, width: 300, height, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
      });
      try {
        render(<Two />);
        await frames();
        fireEvent.click(screen.getByTestId('next'));
        await frames();
        fireEvent.click(screen.getByTestId('next'));
        await frames();
        expect(at()).toBe(out ? screen.getByTestId('person') : button('Back'));
        expect(scrolled).not.toHaveBeenCalled();
      } finally {
        delete (Element.prototype as unknown as Record<string, unknown>).scrollIntoView;
      }
    });
});

// The offline bar comes and goes with the next page: a section's own pages (a setlist's, a song's) are pages too.
describe('what waits for the next page', () => {
  const App: React.FC<{ value: boolean; song: boolean; w?: string }> = ({ value, song, w }) => {
    usePageLayers();
    const { shown } = useHeldForPage(value, 'Band|repertoire');
    return (
      <>
        <p>{shown ? 'bar' : 'no bar'}</p>
        <div className="bw-pane-hub"><h2>Repertoire</h2></div>
        {song && <div className="bw-pane-detail" data-w={w}><h2>Valerie</h2></div>}
      </>
    );
  };
  // An iPad upright shows a strip of the list, dimmed, under it.
  it.each([['a phone', undefined], ['an iPad upright', '700']])('%s: a song opened over its list, and the way back', async (_, w) => {
    const view = render(<App value song={false} w={w} />);
    await waitFor(() => expect(screen.getByText('Repertoire').closest('[role="dialog"]')).not.toBeNull());
    view.rerender(<App value={false} song={false} />);
    expect(screen.getByText('bar')).toBeInTheDocument();
    view.rerender(<App value={false} song w={w} />);
    await waitFor(() => expect(screen.getByText('no bar')).toBeInTheDocument());
    view.rerender(<App value song w={w} />);
    expect(screen.getByText('no bar')).toBeInTheDocument();
    view.rerender(<App value song={false} />);
    await waitFor(() => expect(screen.getByText('bar')).toBeInTheDocument());
  });
  it('a date picker over a form: the same page, open and closed', async () => {
    const view = render(<App value song />);
    await waitFor(() => expect(screen.getByText('Valerie').closest('[role="dialog"]')).not.toBeNull());
    const shown = screen.getByText(/bar$/).textContent;
    view.rerender(<App value={false} song />);
    view.container.setAttribute('aria-hidden', 'true');
    view.container.setAttribute('data-aria-hidden', 'true');
    const picker = document.body.appendChild(document.createElement('div'));
    picker.className = 'bw-pane-detail';
    await act(async () => void (await new Promise((r) => setTimeout(r, 120))));
    expect(screen.getByText(/bar$/).textContent).toBe(shown);
    picker.remove();
  });
  it('beside its list (tablet, computer): the list stays where it is', async () => {
    document.documentElement.setAttribute('data-bw-two-pane', '');
    const view = render(<App value song={false} />);
    await waitFor(() => expect(screen.getByText('Repertoire').closest('[role="dialog"]')).not.toBeNull());
    view.rerender(<App value={false} song w="400" />);
    await act(async () => void (await new Promise((r) => setTimeout(r, 120))));
    expect(screen.getByText('bar')).toBeInTheDocument();
    document.documentElement.removeAttribute('data-bw-two-pane');
  });
});
