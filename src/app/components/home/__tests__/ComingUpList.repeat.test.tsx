import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ComingUpList } from '../ComingUpList';

// 250 + owner rule 12-15: a residency night in Coming up carries BandWith's
// own repeat icon, never a text glyph (↻ shows as an emoji box on iOS).
describe('Coming up · residency night', () => {
  it('shows the repeat icon and no glyph', () => {
    render(
      <ComingUpList
        items={[
          { key: 'a', kind: 'gig', title: 'Blue Note', meta: 'Residency · 9 PM', date: '2099-12-18', onOpen: vi.fn(), repeat: true },
          { key: 'b', kind: 'gig', title: 'Brooklyn Bowl', meta: '8 PM', date: '2099-12-20', onOpen: vi.fn() },
        ]}
      />,
    );
    expect(screen.getAllByTestId('coming-up-repeat')).toHaveLength(1);
    expect(document.body.textContent).not.toMatch(/[↻↗✓✕★⚠]/);
  });
});

const SOURCES = import.meta.glob<string>(['/src/app/components/residency/*.tsx', '/src/app/views/HomeView.tsx', '/src/app/views/EventsView.tsx', '/src/app/components/home/ComingUpList.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('residency screens use no glyph icons', () => {
  it('no ↻ in the residency code, Home or the calendar list', () => {
    const files = Object.entries(SOURCES);
    expect(files.length).toBeGreaterThan(4);
    expect(files.filter(([, text]) => text.includes('↻')).map(([f]) => f)).toEqual([]);
  });
});
