import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

// Dec 20 feedback, cases 44 and 305: the iReal Pro forum opened on its home
// page (not on the title), a playlist took one song per tap and closed, and
// a playlist opened already filtered on the song's title ("No songs match").
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
const forum = vi.hoisted(() => ({ browse: vi.fn(async (..._a: unknown[]) => null as string | null) }));
vi.mock('@/lib/irealForum', async (orig) => ({ ...(await orig<typeof import('@/lib/irealForum')>()), browseIrealForum: forum.browse }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { ChordImportSheet } from '../ChordImportSheet';
import { irealForumSearchUrl } from '@/lib/irealForum';
import { scrambleMusic, type SongChart } from '@/lib/ireal';

// Made-up charts (NY area), no real song.
const PLAIN = '{*AT44C^7 A-7 |D-7 G7 |N1E-7 A7 }|N2D-7 G7 |C6 |x Z';
const songField = (title: string, key: string, style: string) => [title, 'Doe Jane', '', style, key, '', scrambleMusic(PLAIN), 'Jazz-Medium Swing', '120', '1'].join('=');
const playlist = (name: string, ...songs: string[]) => `irealb://${encodeURIComponent([...songs, name].join('==='))}`;
const LIST = playlist(
  'Hudson Book',
  songField('Harbor Lights', 'G', 'Ballad'),
  songField('Autumn in Queens', 'F', 'Medium Swing'),
  songField('Harbor Lights (live)', 'A', 'Swing'),
  songField('Night Train to Yonkers', 'Bb', 'Bossa Nova'),
);

afterEach(() => {
  cleanup();
  forum.browse.mockReset();
});

const pasteLink = (link: string) => {
  const box = screen.getByLabelText('iReal Pro link');
  fireEvent.paste(box, { clipboardData: { getData: () => link } });
};

describe('iReal Pro: a playlist opens whole (305)', () => {
  it('shows every song, not the ones matching the title, and never "No songs match"', () => {
    render(<ChordImportSheet open onClose={() => {}} onPick={() => {}} title="Ferry Lights" />);
    pasteLink(LIST);
    expect(screen.queryByText('No songs match.')).toBeNull();
    expect((screen.getByRole('textbox', { name: 'Find a song' }) as HTMLInputElement).value).toBe('');
    for (const name of ['Harbor Lights', 'Autumn in Queens', 'Harbor Lights (live)', 'Night Train to Yonkers']) expect(screen.getByText(name)).toBeTruthy();
  });
});

describe('iReal Pro: the forum opens on the title, several songs come in at once (44)', () => {
  it('the forum search is the forum’s own search page for the title', () => {
    expect(irealForumSearchUrl('Harbor Lights')).toBe('https://forums.irealpro.com/search/search?keywords=Harbor%20Lights');
    expect(irealForumSearchUrl('  ')).toBe('https://forums.irealpro.com/');
  });

  it('opens the forum already searching the typed title', async () => {
    render(<ChordImportSheet open onClose={() => {}} onPick={() => {}} title="Harbor Lights" />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /iReal Pro forum/ })));
    expect(forum.browse).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'Harbor Lights');
  });

  it('web: no "right-click, Copy Link" steps', () => {
    render(<ChordImportSheet open onClose={() => {}} onPick={() => {}} title="Harbor Lights" />);
    expect(document.body.textContent).not.toMatch(/right-click|Copy Link/i);
  });

  it('adding songs: the songs matching the title are ticked; "Import 2 songs" brings both in together', () => {
    const onPickMany = vi.fn((_c: SongChart[]) => {});
    const onClose = vi.fn();
    render(<ChordImportSheet open onClose={onClose} onPick={() => {}} onPickMany={onPickMany} title="Harbor Lights" />);
    pasteLink(LIST);
    const box = (name: RegExp) => screen.getByRole('checkbox', { name });
    expect(box(/^Harbor Lights ?Doe/).getAttribute('aria-checked')).toBe('true');
    expect(box(/^Harbor Lights \(live\)/).getAttribute('aria-checked')).toBe('true');
    expect(box(/^Autumn in Queens/).getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Import 2 songs' }));
    expect(onPickMany).toHaveBeenCalledTimes(1);
    expect(onPickMany.mock.calls[0][0].map((c) => c.title)).toEqual(['Harbor Lights', 'Harbor Lights (live)']);
    expect(onClose).toHaveBeenCalled();
  });

  it('ticks and unticks: the button counts them', () => {
    render(<ChordImportSheet open onClose={() => {}} onPick={() => {}} onPickMany={() => {}} title="" />);
    pasteLink(LIST);
    expect(screen.queryByRole('button', { name: /^Import \d+ songs?$/ })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: /^Autumn in Queens/ }));
    expect(screen.getByRole('button', { name: 'Import 1 song' })).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: /^Night Train to Yonkers/ }));
    expect(screen.getByRole('button', { name: 'Import 2 songs' })).toBeTruthy();
  });
});
