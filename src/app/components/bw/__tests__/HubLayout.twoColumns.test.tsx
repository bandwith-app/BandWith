/**
 * 12-20 cases 2 and 14, the hub pages (Members, Contracts, Gear,
 * Repertoire) on an iPad held sideways or a computer:
 * - two columns, always (owner, Dec 27): the list with its title, tabs and filters, and what is
 *   open beside it; one page when there is nothing to open;
 * - another tab closes the detail of the tab before.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

const layout = { wide: true, rail: false, twoPane: true, navDock: 'left' as 'left' | 'bottom' };
vi.mock('@/lib/deviceRegions', async (orig) => ({
  ...(await orig<typeof import('@/lib/deviceRegions')>()),
  useRailLayout: () => layout,
}));
vi.mock('@/app/components/duo/FoldSplit', () => ({ useLaptopPose: () => false }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { HubLayout } from '../HubLayout';
import { PillButton } from '../Form';
import { registerUnsavedGuard } from '@/lib/unsavedGuard';

afterEach(cleanup);

const TABS = [
  { key: 'all', label: 'Everyone' },
  { key: 'subs', label: 'Subs' },
];

const Members: React.FC<{ closeDetailOnTab?: boolean }> = ({ closeDetailOnTab }) => {
  const [tab, setTab] = React.useState('all');
  const [open, setOpen] = React.useState<string | null>(null);
  return (
    <HubLayout
      hub="gear"
      data-testid="members-hub"
      title="Band members"
      onBack={() => {}}
      tabs={TABS}
      tab={tab}
      onTab={setTab}
      extra={<div data-testid="filters">Filters</div>}
      detailOpen={!!open}
      onCloseDetail={() => setOpen(null)}
      closeDetailOnTab={closeDetailOnTab}
    >
      <button type="button" onClick={() => setOpen('marta')}>Marta C.</button>
      {open && <div data-testid="detail">{open}</div>}
    </HubLayout>
  );
};

const Page: React.FC<Partial<React.ComponentProps<typeof HubLayout>>> = (props) => (
  <HubLayout hub="gear" data-testid="members-hub" title="Gear" onBack={() => {}} primary={(variant) => <PillButton variant={variant}>Add</PillButton>} {...props}>
    <button type="button" data-hub-row>One</button>
    <button type="button" data-hub-row>Two</button>
  </HubLayout>
);
const hub = () => screen.getByTestId('members-hub');

describe('hub page on a wide window (rail layout)', () => {
  it('two columns: a detail open leaves the list with its title, tabs, search and filters, and no other way back', () => {
    render(<Members />);
    fireEvent.click(screen.getByText('Marta C.'));
    const column = document.querySelector('.bw-hub-column')!;
    for (const el of [screen.getByRole('heading', { name: 'Band members' }), screen.getByRole('tablist'), screen.getByTestId('filters'), screen.getByText('Marta C.')])
      expect(column.contains(el)).toBe(true);
    // The list and the room of what is open: nothing else.
    expect(screen.getByTestId('members-hub').children).toHaveLength(2);
    expect(screen.queryByTestId('section-back')).toBeNull();
  });

  it('nothing to open: the list keeps its column, the right one says what to start, with the one action', () => {
    const { rerender } = render(<Page emptyDetail="Pick someone to see their gigs." />);
    const slot = () => document.querySelector<HTMLElement>('.bw-hub-detail-slot')!;
    expect(hub().children).toHaveLength(2);
    expect(slot().querySelector('[data-start-page]')!.textContent).toContain('Pick someone to see their gigs.');
    const add = screen.getByRole('button', { name: 'Add' });
    expect(add.dataset.variant).toBe('primary');
    expect(slot().contains(add)).toBe(true);
    rerender(<Page detailOpen />);
    expect(slot().querySelector('[data-start-page]')).toBeNull();
    expect(screen.getByRole('button', { name: 'Add' }).dataset.variant).toBe('outline');
  });

  it('the list still being read: its shape beside it, never a sentence', () => {
    render(<Page waiting emptyDetail="Pick someone to see their gigs." />);
    expect(screen.queryByText('Pick someone to see their gigs.')).toBeNull();
    expect(document.querySelector('.bw-hub-detail-slot')!.children.length).toBeGreaterThan(0);
  });

  it('Down and Up go from row to row, and stop at the ends', () => {
    render(<Page detailOpen />);
    const [one, two] = [screen.getByText('One'), screen.getByText('Two')];
    one.focus();
    fireEvent.keyDown(one, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(two);
    fireEvent.keyDown(two, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(two);
    fireEvent.keyDown(two, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(one);
  });

  it('Back asks first about what is typed beside the list', () => {
    const onBack = vi.fn();
    let leave = () => {};
    const release = registerUnsavedGuard((proceed) => ((leave = proceed), true));
    render(<Page detailOpen onBack={onBack} />);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).not.toHaveBeenCalled();
    leave();
    expect(onBack).toHaveBeenCalledOnce();
    release();
  });

  it('the head is short, the list is what the page is for: whose it is beside Back, one button for the choice, the totals at the end', () => {
    const head = {
      overline: 'Velvet Static',
      context: '19 songs · 1 h 4 min',
      lead: <div data-testid="chips">Chips</div>,
      search: { value: '', onChange: () => {}, placeholder: 'Search songs' },
    };
    const { rerender } = render(<Page detailOpen {...head} />);
    const row = document.querySelector('.bw-hub-top')!;
    const list = document.querySelector('.bw-hub-list')!;
    expect(row.textContent).toContain('Velvet Static');
    expect(screen.getAllByText('Velvet Static')).toHaveLength(1);
    const total = screen.getByText('1 h 4 min').closest('p')!;
    expect(list.contains(total)).toBe(true);
    expect(screen.getByText('Two').compareDocumentPosition(total) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The search is on its own, so it can stay while the title, the tabs and the filters go up with the list.
    const search = document.querySelector('[data-hub-search]')!;
    expect(search.parentElement).toBe(document.querySelector('.bw-hub-column'));
    expect(search.className).toContain('sticky');
    expect(search.querySelector('input')).toBeTruthy();

    // A choice of whose songs: one button there, in place of the row of chips.
    rerender(<Page detailOpen {...head} place={<button type="button">Whose songs</button>} />);
    expect(document.querySelector('.bw-hub-top')!.contains(screen.getByText('Whose songs'))).toBe(true);
    expect(screen.queryByTestId('chips')).toBeNull();
  });

  it('upright the head is as it was: the chips, the totals under the title', () => {
    layout.navDock = 'bottom';
    try {
      render(<Page context="19 songs" lead={<div data-testid="chips">Chips</div>} place={<button type="button">Whose songs</button>} />);
      expect(screen.getByTestId('chips')).toBeTruthy();
      expect(screen.queryByText('Whose songs')).toBeNull();
      expect(document.querySelector('.bw-hub-list')!.contains(screen.getByText('19 songs'))).toBe(false);
    } finally {
      layout.navDock = 'left';
    }
  });

  it('portrait keeps its slide-over: nothing folds', () => {
    layout.navDock = 'bottom';
    try {
      render(<Members />);
      fireEvent.click(screen.getByText('Marta C.'));
      expect(screen.getByTestId('filters')).toBeTruthy();
      expect(screen.queryByTestId('section-back')).toBeNull();
    } finally {
      layout.navDock = 'left';
    }
  });
});

describe('another tab closes the detail (case 14)', () => {
  it('Everyone → Subs with Marta open closes Marta', () => {
    // Portrait, where the tabs stay on screen beside an open detail.
    layout.navDock = 'bottom';
    try {
      render(<Members />);
      fireEvent.click(screen.getByText('Marta C.'));
      expect(screen.getByTestId('detail')).toBeTruthy();
      fireEvent.click(screen.getByRole('tab', { name: 'Subs' }));
      expect(screen.queryByTestId('detail')).toBeNull();
      expect(screen.getByRole('tab', { name: 'Subs' }).getAttribute('aria-selected')).toBe('true');
    } finally {
      layout.navDock = 'left';
    }
  });

  it('the same tab again keeps the detail', () => {
    layout.navDock = 'bottom';
    try {
      render(<Members />);
      fireEvent.click(screen.getByText('Marta C.'));
      fireEvent.click(screen.getByRole('tab', { name: 'Everyone' }));
      expect(screen.getByTestId('detail')).toBeTruthy();
    } finally {
      layout.navDock = 'left';
    }
  });

  it('a page that guards its own detail opts out', () => {
    layout.navDock = 'bottom';
    try {
      render(<Members closeDetailOnTab={false} />);
      fireEvent.click(screen.getByText('Marta C.'));
      fireEvent.click(screen.getByRole('tab', { name: 'Subs' }));
      expect(screen.getByTestId('detail')).toBeTruthy();
    } finally {
      layout.navDock = 'left';
    }
  });
});

describe('whose page it is', () => {
  afterEach(() => void Object.assign(layout, { wide: true, rail: false, twoPane: true, navDock: 'left' }));
  it.each([
    ['tablet held upright', { wide: true, rail: false, twoPane: false, navDock: 'bottom' as const }],
    ['Duo held like a book', { wide: false, rail: true, twoPane: true, navDock: 'left' as const }],
  ])('%s: chosen before the tabs, the search and the filters it decides', (_n, window) => {
    Object.assign(layout, window);
    render(
      <HubLayout hub="repertoire" title="Repertoire" onBack={() => {}} lead={<button>My songs</button>} tabs={TABS} tab="all" onTab={() => {}} search={{ value: '', onChange: () => {}, placeholder: 'Search songs' }} extra={<div>Filters</div>}>
        <p>List</p>
      </HubLayout>,
    );
    const lead = screen.getByText('My songs');
    for (const after of [screen.getByRole('tablist'), screen.getByRole('searchbox'), screen.getByText('Filters'), screen.getByText('List')])
      expect(lead.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('hub page in one column (iPad upright)', () => {
  it('Back’s row stays at the top while the list scrolls, and has the name', () => {
    layout.navDock = 'bottom';
    render(<Members />);
    layout.navDock = 'left';
    const row = screen.getByRole('button', { name: 'Back' }).closest('.bw-hub-top')!;
    expect(row.classList.contains('sticky')).toBe(true);
    expect(row.textContent).toContain('Band members');
    expect(row.contains(screen.getByRole('heading', { name: 'Band members' }))).toBe(false);
  });
});

describe('the open Duo held like a book', () => {
  afterEach(() => Object.assign(layout, { wide: true, rail: false }));
  it('one lime at a time: with something on the right page, the list’s own button is outlined', () => {
    Object.assign(layout, { wide: false, rail: true });
    render(<Page detailOpen />);
    expect(screen.getByRole('button', { name: 'Add' }).dataset.variant).toBe('outline');
  });
});
