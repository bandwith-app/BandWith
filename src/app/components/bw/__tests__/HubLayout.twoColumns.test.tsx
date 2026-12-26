/**
 * 12-20 cases 2 and 14, the hub pages (Members, Contracts, Gear,
 * Repertoire) on an iPad held sideways or a computer:
 * - never more than two columns: with a detail open the rail (title,
 *   filters, tabs) folds away and "← Members" over the list closes it;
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

describe('hub page on a wide window (rail layout)', () => {
  it('case 2: a detail open folds the rail away, leaving list and detail, with "← Band members"', () => {
    render(<Members />);
    expect(screen.getByTestId('filters')).toBeTruthy();
    expect(screen.queryByTestId('section-back')).toBeNull();

    fireEvent.click(screen.getByText('Marta C.'));
    expect(screen.queryByTestId('filters')).toBeNull();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByTestId('members-hub').hasAttribute('data-bw-hub-folded')).toBe(true);
    const back = screen.getByTestId('section-back');
    expect(back.textContent).toContain('Band members');
    expect(back.getAttribute('aria-label')).toBe('Back to Band members');

    fireEvent.click(back);
    expect(screen.queryByTestId('detail')).toBeNull();
    expect(screen.getByTestId('filters')).toBeTruthy();
    expect(screen.getByTestId('members-hub').hasAttribute('data-bw-hub-folded')).toBe(false);
  });

  it('265: what the page keeps in reach shows over the list only while the rail is folded', () => {
    const Page: React.FC<{ open: boolean }> = ({ open }) => (
      <HubLayout
        title="Gear & kits"
        onBack={() => {}}
        extra={<div data-testid="filters">Filters</div>}
        detailOpen={open}
        onCloseDetail={() => {}}
        folded={{ action: <button type="button">Add equipment</button>, tools: <div data-testid="folded-tools">Filters</div> }}
      >
        <div data-testid="list" />
      </HubLayout>
    );
    const { rerender } = render(<Page open={false} />);
    expect(screen.queryByTestId('folded-tools')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add equipment' })).toBeNull();

    rerender(<Page open />);
    expect(screen.queryByTestId('filters')).toBeNull();
    const column = screen.getByTestId('list').parentElement!;
    expect(column.contains(screen.getByTestId('folded-tools'))).toBe(true);
    expect(column.contains(screen.getByRole('button', { name: 'Add equipment' }))).toBe(true);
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
      <HubLayout title="Repertoire" onBack={() => {}} lead={<button>My songs</button>} tabs={TABS} tab="all" onTab={() => {}} search={{ value: '', onChange: () => {}, placeholder: 'Search songs' }} extra={<div>Filters</div>}>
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
