/** A tap on the dimmed list (tablet upright): it opens a row or a tab, never presses what acts at once (Send, Mark as signed, "…"). */
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { HubLayout, elementUnderScrim } from '../HubLayout';
import { NavProvider, useNavStore, type Nav } from '@/app/nav/useNav';
import { layerIn } from '@/app/nav/navModel';
import { useHubWaits, waitsUnder } from '@/lib/restingPane';

const doc = document as unknown as { elementFromPoint?: () => Element | null };
afterEach(() => {
  cleanup();
  delete doc.elementFromPoint;
});

it('rows, tabs and the menu; not the buttons of a row, nor New', () => {
  render(
    <>
      <div className="bw-hub-shell"><button role="tab" aria-selected="false">Kits</button><button role="tab" aria-selected="true">Items</button><button>Category</button></div>
      <div className="bw-hub-list">
        <button role="tab" aria-selected="false">Riders</button>
        <button role="tab" aria-selected="true">Contracts</button>
        <button data-hub-row aria-current="true">Open one</button>
        <button data-hub-row><span>Another</span></button>
        <button>Send</button>
        <button>Mark as signed</button>
        <button aria-label="Actions">…</button>
        <button>New contract</button>
      </div>
      <nav className="bw-nav-bar"><button>Calendar</button></nav>
      <button data-testid="scrim" />
    </>,
  );
  const under = (text: string) => {
    doc.elementFromPoint = () => screen.getByText(text);
    return elementUnderScrim(screen.getByTestId('scrim'), 1, 1)?.textContent ?? null;
  };
  expect(['Riders', 'Another', 'Calendar'].map(under)).toEqual(['Riders', 'Another', 'Calendar']);
  // The hub's own tabs are in its head, over the list.
  expect(['Kits', 'Items', 'Category'].map(under)).toEqual(['Kits', null, null]);
  expect(['Contracts', 'Open one', 'Send', 'Mark as signed', '…', 'New contract'].map(under)).toEqual([null, null, null, null, null, null]);
});

/** A notification's chat or gig over somebody's page: it is in front, and a tap beside it goes back to that page. */
it('something opened since: what the page has open waits under it, and the tap on the dimmed list is a Back', () => {
  let nav!: Nav;
  const closed = vi.fn();
  const Person = () => <div data-testid="person" {...waitsUnder(useHubWaits('members'))} />;
  const App = () => {
    nav = useNavStore('Home');
    nav.twoPane.current = false;
    return (
      <NavProvider value={nav}>
        {layerIn(nav.top, 'members') && (
          <>
            <HubLayout hub="members" title="Members" onBack={() => {}} detailOpen onCloseDetail={closed}>rows</HubLayout>
            <Person />
          </>
        )}
      </NavProvider>
    );
  };
  render(<App />);
  act(() => nav.openHub('members'));
  const waits = () => screen.getByTestId('person').hasAttribute('data-bw-waits');
  expect(waits()).toBe(false);
  for (const id of ['chat', 'event'] as const) {
    act(() => nav.openDetail(id, { id: 'x' }));
    expect(waits()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(nav.top.detail).toBeFalsy();
    expect(waits()).toBe(false);
    expect(closed).not.toHaveBeenCalled();
  }
  doc.elementFromPoint = () => null;
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(closed).toHaveBeenCalledWith(false);
});
