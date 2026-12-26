import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { PlaceSongRow } from '../AllBandsList';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { DotLine, SongLine } from '@/app/components/songs/reading/SetKey';
import type { Song } from '@/lib/services/songs';

afterEach(cleanup);

describe('a song in a list', () => {
  it('its key as it is written, also in a line of capitals', () => {
    const { container } = render(<p className="bw-label-xs"><SongLine artist="Hudson Line" songKey="Dm" more={['100']} /></p>);
    expect(container.textContent).toBe('Hudson Line · Dm · 100');
    expect(screen.getByText('Dm').className).toContain('normal-case');
  });

  it('with no artist and no key it says so', () => {
    render(<PlaceSongRow song={{ id: 's', title: 'Ferry Lights' } as Song} onOpen={vi.fn()} />);
    expect(screen.getByText('Unknown artist')).toBeTruthy();
  });
});

describe('whose songs', () => {
  it('a band’s name is never cut: it takes the room there is, then a second line', () => {
    render(<SegmentedTabs label="Whose songs" value="band" onChange={vi.fn()} tabs={[{ value: 'band', label: 'The Hudson Valley Wedding Collective', name: true }, { value: 'mine', label: 'My songs' }]} />);
    const name = screen.getByText('The Hudson Valley Wedding Collective');
    expect(name.className).not.toContain('truncate');
    expect(name.className).toContain('whitespace-normal');
    expect(screen.getByRole('tab', { name: 'My songs' }).className).toContain('shrink-0');
  });
});

describe('facts on a narrow line', () => {
  it('read in order with a dot between, none before the first, nothing for what is missing', () => {
    const { container } = render(<DotLine facts={['Nora Whitfield', null, <SongLine key="k" songKey="Dm" more={['88']} />]} />);
    expect(container.textContent).toBe('Nora Whitfield · Dm · 88');
  });
});
