import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SegmentedTabs } from '../SegmentedTabs';

describe('a band’s name beside a short word', () => {
  it.each([true, false])('the name is what gives way, never the word (a list of bands: %s)', (menu) => {
    render(<SegmentedTabs label="Whose songs" value="band" onChange={vi.fn()} tabs={[{ value: 'band', label: 'The Long Island Wedding Orchestra', name: true, menu }, { value: 'mine', label: 'My songs' }]} />);
    const [name, word] = screen.getAllByRole('tab');
    expect(name.className).toContain('min-w-0');
    expect(word.className).toContain('shrink-0');
  });
  it('without a name the parts stay equal', () => {
    render(<SegmentedTabs label="Repertoire" value="a" onChange={vi.fn()} tabs={[{ value: 'a', label: 'Songs' }, { value: 'b', label: 'Setlists' }]} />);
    for (const tab of screen.getAllByRole('tab')) expect(tab.className).toContain('flex-1');
  });
  it('with a count each part is as wide as its words: "Items · 16" is never cut beside "Kits · 2"', () => {
    render(<SegmentedTabs label="Gear" value="b" onChange={vi.fn()} tabs={[{ value: 'a', label: 'Next gig' }, { value: 'b', label: 'Items', count: 16 }, { value: 'c', label: 'Kits', count: 2 }]} />);
    for (const tab of screen.getAllByRole('tab')) {
      expect(tab.className).toContain('flex-auto');
      expect(tab.className).toContain('px-2');
    }
  });
});
