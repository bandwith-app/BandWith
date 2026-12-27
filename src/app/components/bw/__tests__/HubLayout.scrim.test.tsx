/** A tap on the dimmed list (tablet upright): it opens a row or a tab, never presses what acts at once (Send, Mark as signed, "…"). */
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { elementUnderScrim } from '../HubLayout';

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
