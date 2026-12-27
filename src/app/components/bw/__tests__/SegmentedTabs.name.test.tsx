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

it('a row that slides shows the picked one whole when it fits, the air beside it gives way', () => {
  const sizes = { offsetLeft: 190, offsetWidth: 280, clientWidth: 300 };
  const was = (Object.keys(sizes) as (keyof typeof sizes)[]).map((k) => {
    const own = Object.getOwnPropertyDescriptor(HTMLElement.prototype, k) ?? Object.getOwnPropertyDescriptor(Element.prototype, k);
    Object.defineProperty(HTMLElement.prototype, k, { configurable: true, get(this: HTMLElement) { return k === 'offsetLeft' && this.getAttribute('role') === 'tablist' ? 0 : sizes[k]; } });
    return [k, own] as const;
  });
  const { container } = render(<SegmentedTabs variant="chips" label="Whose songs" value="b" onChange={() => {}} tabs={[{ value: 'a', label: 'My songs' }, { value: 'b', label: 'Velvet Static' }]} />);
  // 280 of 300: from 180 to 480, the picked one from 190 to 470. With 16 px kept on its left it ended at 474.
  expect(container.querySelector('[role="tablist"]')!.scrollLeft).toBe(180);
  for (const [k, own] of was) {
    if (own) Object.defineProperty(HTMLElement.prototype, k, own);
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[k];
  }
});
