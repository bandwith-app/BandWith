import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { AllBandsList, PlaceSongRow } from '../AllBandsList';
import type { RepertoirePlace } from '../RepertoirePlaces';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { DotLine, SongLine } from '@/app/components/songs/reading/SetKey';
import { SongStateLine } from '../state';
import type { Song } from '@/lib/services/songs';

vi.mock('@/lib/useBandMarks', () => ({ useBandMarks: () => ({}) }));

afterEach(cleanup);

/** The lines of a row's words, top to bottom. */
const lines = (row: Element) => [...row.querySelector('[data-song-lines]')!.children].map((e) => e.textContent);

describe('a song in a list', () => {
  it('its key as it is written, also in a line of capitals', () => {
    const { container } = render(<p className="bw-label-xs"><SongLine artist="Hudson Line" songKey="Dm" more={['100']} /></p>);
    expect(container.textContent).toBe('Hudson Line · Dm · 100');
    expect(screen.getByText('Dm').className).toContain('normal-case');
  });

  it('title, artist, then the band with its key', () => {
    render(<PlaceSongRow song={{ id: 's', title: 'Ferry Lights', artist: 'Theo Castellan', key: 'C' } as Song} band="Velvet Static" onOpen={vi.fn()} />);
    expect(lines(screen.getByRole('button'))).toEqual(['Ferry Lights', 'Theo Castellan', 'Velvet Static · C']);
  });

  it('what is missing leaves no line and no words of its own', () => {
    const of = (over: object, band?: string) => {
      render(<PlaceSongRow song={{ id: 's', title: 'Ferry Lights', ...over } as Song} band={band} onOpen={vi.fn()} />);
      const said = lines(screen.getByRole('button'));
      cleanup();
      return said;
    };
    expect(of({ artist: 'Theo Castellan' }, 'Velvet Static')).toEqual(['Ferry Lights', 'Theo Castellan', 'Velvet Static']);
    expect(of({ key: 'C' }, 'Velvet Static')).toEqual(['Ferry Lights', 'Velvet Static · C']);
    expect(of({ artist: 'Theo Castellan' })).toEqual(['Ferry Lights', 'Theo Castellan']);
    expect(of({})).toEqual(['Ferry Lights']);
  });
});

describe('All: title, artist, then where it is with its key', () => {
  const of = (id: string, band_id: string, key: string | null = 'E', status = 'ready') => ({ id, band_id, title: 'Porch Song', artist: 'Theo Castellan', key, status }) as Song;
  const third = (row: { mine: Song | null; bands: Song[] }) => {
    const places = { bands: [{ id: 'vs' }, { id: 'no' }], lists: { vs: { songs: [], setlists: [] }, no: { songs: [], setlists: [] } }, one: [row], mineId: 'me', openBand: null, nameOf: (id: string) => ({ vs: 'Velvet Static', no: 'Night Owls' })[id] ?? '', refresh: vi.fn() };
    render(<AllBandsList places={places as unknown as RepertoirePlace} view="songs" query="" onClear={vi.fn()} openId={null} onOpen={vi.fn()} />);
    const [title, artist, where, ...more] = lines(screen.getByTestId('rep-other-row'));
    expect([title, artist, more]).toEqual(['Porch Song', 'Theo Castellan', []]);
    const items = [...document.querySelectorAll('[data-song-place]')].map((e) => e.textContent);
    expect(where).toBe(items.join(''));
    cleanup();
    return items;
  };

  it('one band, or only mine', () => {
    expect(third({ mine: null, bands: [of('v', 'vs')] })).toEqual(['Velvet Static · E']);
    expect(third({ mine: of('m', 'me'), bands: [] })).toEqual(['Only you · E']);
  });

  it('the same key everywhere is said once, at the end', () => {
    expect(third({ mine: of('m', 'me'), bands: [of('v', 'vs')] })).toEqual(['My version', 'Velvet Static · E']);
    expect(third({ mine: null, bands: [of('n', 'no'), of('v', 'vs')] })).toEqual(['Night Owls', 'Velvet Static · E']);
    expect(third({ mine: of('m', 'me'), bands: [of('n', 'no'), of('v', 'vs')] })).toEqual(['My version', 'Night Owls', 'Velvet Static · E']);
  });

  it('different keys: each with its own', () => {
    expect(third({ mine: null, bands: [of('n', 'no', 'A'), of('v', 'vs', 'G')] })).toEqual(['Night Owls · A', 'Velvet Static · G']);
    // Mine also says how far it is from the bands' key; from two different ones it is far from neither.
    const mine = 'My version · A +2A, 2 semitones up from G';
    expect(third({ mine: of('m', 'me', 'A'), bands: [of('v', 'vs', 'G')] })).toEqual([mine, 'Velvet Static · G']);
    expect(third({ mine: of('m', 'me', 'A'), bands: [of('n', 'no', 'G'), of('v', 'vs', 'G')] })).toEqual([mine, 'Night Owls · G', 'Velvet Static · G']);
    expect(third({ mine: of('m', 'me', 'A'), bands: [of('n', 'no', 'G'), of('v', 'vs', 'C')] })[0]).toBe('My version · A');
  });

  it('a key only some of them have never reads as everyone’s: the ones without go last', () => {
    expect(third({ mine: null, bands: [of('n', 'no', null), of('v', 'vs', 'G')] })).toEqual(['Velvet Static · G', 'Night Owls']);
    expect(third({ mine: null, bands: [of('n', 'no', null), of('v', 'vs', null)] })).toEqual(['Night Owls', 'Velvet Static']);
  });

  it('Suggested comes after the key, and is about its own band', () => {
    expect(third({ mine: null, bands: [of('v', 'vs', 'G', 'suggested')] })).toEqual(['Velvet Static · G · Suggested']);
    expect(third({ mine: null, bands: [of('n', 'no', 'G'), of('v', 'vs', 'G', 'suggested')] })).toEqual(['Night Owls · G', 'Velvet Static · G · Suggested']);
  });
});

describe('My songs: title, artist, then where it stands with the key', () => {
  it('Only you, and the key', () => {
    const { container } = render(<SongStateLine links={[]} song={{ key: 'C' } as never} songKey="C" />);
    expect(container.textContent).toBe('Only you · C');
  });
  it('in another key than the band it comes from: by how much', () => {
    const link = { id: 'l', band_id: 'vs', band_name: 'Velvet Static', base: { key: 'C' }, song: { key: 'C' }, member: true, proposal: null, files: null };
    const { container } = render(<SongStateLine links={[link as never]} song={{ key: 'D' } as never} songKey="D" />);
    expect(container.textContent).toMatch(/Velvet Static · D \+2/);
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
