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
const App: React.FC<{ width?: number; heading?: string }> = ({ width, heading = 'New rehearsal' }) => {
  usePageLayers();
  const [page, setPage] = useState(false);
  const [sheet, setSheet] = useState(false);
  return (
    <>
      <button onClick={() => setPage(true)}>Create</button>
      <button>Another on Home</button>
      {page && (
        <div className="bw-pane-detail" data-testid="page" {...(width ? { 'data-w': width } : {})}>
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
