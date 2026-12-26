import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BarTitle } from '../BarTitle';
import { SegmentedTabs } from '../SegmentedTabs';

// Dec 26, "every section like the best ones": a tablet had three kinds of tabs (underlined in Repertoire
// and Chat, a pill with no check on the gig, small pills in the reader). There is one: the black pill
// with its check, 44 px tall.
describe('one kind of tabs', () => {
  it('fit: as wide as its words, scrolling where there is no room, with the check on the one open', () => {
    const onChange = vi.fn();
    render(<SegmentedTabs variant="fit" label="Gig" value="a" onChange={onChange} tabs={[{ value: 'a', label: 'Overview' }, { value: 'b', label: 'Setlist', count: 12 }]} />);
    const list = screen.getByRole('tablist', { name: 'Gig' });
    expect(list.className).toMatch(/\bw-fit\b/);
    expect(list.className).toMatch(/\boverflow-x-auto\b/);
    const open = screen.getByRole('tab', { selected: true });
    expect(open.className).toContain('min-h-11');
    expect(open.querySelector('svg')).not.toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /Setlist/ }));
    expect(onChange).toHaveBeenCalledWith('b');
  });

  it('no page draws its own', () => {
    const root = join(process.cwd(), 'src/app');
    const files = (readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx') && !f.includes('__tests__'));
    // Live is its own world; the song's page and its editor have their own bar (confirmed); Gear and the
    // stage layouts are changed with their pages. The hub's rail is a column, not a row.
    const ownBar = /^components\/(dashboard\/Stage|songs\/|bw\/(SegmentedTabs|HubLayout)|event\/rider\/RiderParts|ui\/SongViews)|^views\/InventoryView/;
    expect(files.filter((f) => !ownBar.test(f) && readFileSync(join(root, f), 'utf8').includes('role="tab"'))).toEqual([]);
  });
});

// The same day: the page with nothing open yet had four looks (a huge "PICK A CHAT", "YOUR BAND, SIDE BY
// SIDE" over "BANDWITH · DUO", a sentence at the bottom, an icon in the middle).
describe('one empty second page', () => {
  it('is one sentence that says what to tap, everywhere', () => {
    const read = (f: string) => readFileSync(join(process.cwd(), 'src/app', f), 'utf8');
    for (const f of ['AuthenticatedApp.tsx', 'components/bw/HubLayout.tsx', 'components/notifications/NotificationDetailModal.tsx']) expect(read(f)).toContain('<EmptyPane>');
    expect(read('AuthenticatedApp.tsx')).not.toMatch(/BandWith · Duo|side by side'\)/);
  });
});

describe('a page’s title beside Back', () => {
  it('has two whole lines before anything is cut', () => {
    render(<BarTitle>Auftritt ohne Band bearbeiten</BarTitle>);
    const title = screen.getByRole('heading', { level: 1 });
    expect(title.className).toMatch(/\bline-clamp-2\b/);
    expect(title.className).not.toMatch(/\btruncate\b/);
  });
  it('no page cuts its own', () => {
    const root = join(process.cwd(), 'src/app');
    const files = (readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx') && !f.includes('__tests__'));
    // Live has its own bar.
    const cut = files.filter((f) => !/dashboard\/Stage|duo\/modes\/FloorWedge/.test(f) && /<h1\b[^>]*\bclassName="[^"]*\btruncate\b/.test(readFileSync(join(root, f), 'utf8')));
    expect(cut).toEqual([]);
  });
  it('starts on the same line as what is under it, on a wide screen too', () => {
    // The side margin inside the column (px-4 + max-w-xl) moves the content 16 px in from its title.
    const root = join(process.cwd(), 'src/app');
    const files = (readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx') && !f.includes('__tests__'));
    const shifted = files.filter((f) => {
      const src = readFileSync(join(root, f), 'utf8');
      return /<BarTitle\b/.test(src) && /className="(?=[^"]*\bpx-4\b)[^"]*max-w-(?:xl|\[700px\])[\s"]/.test(src);
    });
    expect(shifted).toEqual([]);
  });
});
