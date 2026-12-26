import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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
