/**
 * One row for a song, in every list (owner, Dec 26): title, then artist, then the band (where there
 * is one) with the key, and how far it is from the song's own ("D +2"). A new list draws its songs
 * with SongWords or SongFactsRow, or is named here with the reason it can't.
 */
import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SongWords } from '@/app/components/strong/SongRows';
import { SetBlocks } from '@/app/components/ui/SetBlocks';
import { SongChecklistSheet } from '@/app/components/songs/SongChecklistSheet';
import { setsFromGigSongs } from '@/app/components/event/GigSetlistEditor';
import { setsFromSetlistSongs } from '@/lib/setlistSets';

const FILES = import.meta.glob<string>(['/src/app/**/*.tsx', '!/src/app/**/__tests__/**'], { eager: true, query: '?raw', import: 'default' });

/** A song's title written on the page: `{song.title}`, not a prop (`title={song.title}`) nor a string (`${song.title}`). */
const DRAWN = /[^=$\w]\{\(?(?:song|s|row\.song)\??\.(?:title|titleAtSnapshot)(?:\s*(?:\|\||\?\?)[^}]*)?\}/;
/** What says the artist and the key under it. */
const WHOLE = /<(?:SongWords|SongFactsRow|ArtistKey|SongKey|KeyTag)\b/;

const EXCEPTIONS: Record<string, string> = {
  'songs/SongLiveSection.tsx': 'not a song: a step to get it ready for Live',
  'songs/SongSuggestionsView.tsx': 'one song on its own page; its list uses SongFactsRow',
  'songs/reading/SetlistParts.tsx': 'the next song, alone and large, with its key beside it',
  'songs/reading/SongReading.tsx': 'the page of one song: its key is the control beside the title',
  'ui/MiniPlayer.tsx': 'what is playing, not a list',
  'duo/modes/FloorWedgeMode.tsx': 'the song being played, not a list',
  'songs/CatalogSuggestions.tsx': 'songs to fill a form from: no band plays them yet, so there is no key; title and artist',
  'dashboard/RehearsalSession.tsx': 'what was played, saved as titles only',
  'dashboard/RehearsalNotes.tsx': 'chips: which song a note is about',
  'rehearsal/RehearsalPollModal.tsx': 'chips: songs already picked, to take one away',
};
const short = (path: string) => path.replace('/src/app/components/', '').replace('/src/app/', '');

afterEach(cleanup);

describe('every list of songs', () => {
  it('says title, artist and key, or is named with its reason', () => {
    const bare = Object.entries(FILES)
      .filter(([, src]) => DRAWN.test(src) && !WHOLE.test(src))
      .map(([path]) => short(path))
      .filter((p) => !EXCEPTIONS[p]);
    expect(bare).toEqual([]);
  });

  it('has no exception left for a list that is gone', () => {
    const drawn = Object.entries(FILES).filter(([, src]) => DRAWN.test(src)).map(([path]) => short(path));
    expect(Object.keys(EXCEPTIONS).filter((p) => !drawn.includes(p))).toEqual([]);
  });
});

const order = (row: HTMLElement, ...words: string[]) => {
  const text = row.textContent ?? '';
  const at = words.map((w) => text.indexOf(w));
  expect(at.every((n) => n >= 0), `${words.join(' / ')} in "${text}"`).toBe(true);
  expect([...at].sort((a, b) => a - b)).toEqual(at);
};

describe('a setlist while it is edited', () => {
  it('a gig: the key it is played in, with its semitones', () => {
    const sets = setsFromGigSongs([
      { id: 'r1', songId: 'a', setNumber: 1, title: 'Hudson Line', artist: 'The Night Owls', key: 'D', ownKey: 'C' },
      { id: 'r2', songId: 'b', setNumber: 1, title: 'Paper Moon Road', artist: 'June Avery', key: 'Eb' },
    ]);
    render(<SetBlocks sets={sets} canEdit onReorder={vi.fn()} onRemoveSong={vi.fn()} />);
    const [one, two] = within(screen.getByRole('list', { name: 'Setlist' })).getAllByRole('listitem');
    order(one, 'Hudson Line', 'The Night Owls', 'D', '+2');
    order(two, 'Paper Moon Road', 'June Avery', 'E');
    expect(two.querySelector('[data-moved]')).toBeNull();
  });

  it('a new gig from a saved setlist: the same row, and the key to save is still only the one of the setlist', () => {
    const [set] = setsFromSetlistSongs(
      [
        { song_id: 'a', set_number: 1, position: 1, key: 'D', song: { title: 'Hudson Line', artist: 'The Night Owls', key: 'C' } },
        { song_id: 'b', set_number: 1, position: 2, song: { title: 'Paper Moon Road', artist: 'June Avery', key: 'G' } },
      ],
      (n) => `Set ${n}`,
    );
    expect(set.songs.map((s) => s.key)).toEqual(['D', undefined]);
    render(<SetBlocks sets={[set]} canEdit onReorder={vi.fn()} />);
    const [one, two] = within(screen.getByRole('list', { name: 'Setlist' })).getAllByRole('listitem');
    order(one, 'Hudson Line', 'The Night Owls', 'D', '+2');
    order(two, 'Paper Moon Road', 'June Avery', 'G');
  });
});

it('songs to add or delete: the key as it is written everywhere', () => {
  render(<SongChecklistSheet open onClose={vi.fn()} title="Import song list" rows={[{ id: '1', title: 'Hudson Line', artist: 'The Night Owls', songKey: 'Ebm' }]} initiallyChecked actionLabel={(n) => `Add ${n}`} onConfirm={vi.fn()} />);
  const row = screen.getByRole('checkbox', { name: /Hudson Line/ });
  order(row, 'Hudson Line', 'The Night Owls', 'E');
  expect(row.textContent).not.toContain('Ebm');
});

describe('a key is never alone on a line', () => {
  const lines = (el: React.ReactElement) => [...render(el).container.querySelector('[data-song-lines]')!.children] as HTMLElement[];

  it('nothing else to say: by the artist, held to their last word, on one line fewer', () => {
    const [, artist, ...more] = lines(<SongWords title="Copper Sky" artist="The Late Trains" songKey="Bb" own="Ab" />);
    expect(more).toEqual([]);
    expect(artist.textContent).toMatch(/^The Late Trains\u00a0·\u00a0B♭/);
    // In the text, not a box: a line can't break before it.
    expect(artist.querySelector('[data-moved="2"]')!.className).not.toMatch(/inline-flex/);
    // Still the artist's words on their own, for whoever looks for them.
    expect(within(artist).getByText('The Late Trains')).toBeTruthy();
  });

  it('with a tempo, a genre or a band the key opens the third line, as before', () => {
    for (const more of [{ bpm: 96 }, { state: 'Funk' }, { where: <span>Velvet Static · G</span> }]) {
      const all = lines(<SongWords title="Copper Sky" artist="The Late Trains" songKey="G" {...more} />);
      expect(all).toHaveLength(3);
      expect(all[1].textContent).toBe('The Late Trains');
      cleanup();
    }
  });
});
