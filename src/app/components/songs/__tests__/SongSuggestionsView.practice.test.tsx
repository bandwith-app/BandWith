import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

/** 371: a member suggests the band practices a song. The admin answers on the sheet that asks, over the list. */
type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ admin: true, rows: [] as Row[], me: 'admin-1' }));
vi.mock('@/lib/supabase', () => {
  const b: Record<string, unknown> = {};
  b.select = () => b;
  b.in = () => Promise.resolve({ data: [{ id: 's1', title: 'Ferry Lights', artist: 'The Hudson Line', key: 'G', status: 'ready' }], error: null });
  const channel = { on: () => channel, subscribe: () => channel };
  return { supabase: { from: () => b, channel: () => channel, removeChannel: vi.fn() }, isDemoMode: false };
});
vi.mock('@/lib/services/songSuggestions', async (orig) => {
  const of = (o: { status?: string | string[] }) => db.rows.filter((r) => [o.status].flat().includes(r.status as string));
  return {
    ...(await orig<typeof import('@/lib/services/songSuggestions')>()),
    listSongSuggestions: async (_b: string, o: { status?: string | string[] }) => ({ data: of(o), error: null }),
    countSongSuggestions: async (_b: string, o: { status: string | string[] }) => of(o).length,
    getSongSuggestion: async () => ({ data: null, error: null }),
    reviewSongSuggestion: async (s: { id: string }) => {
      db.rows = db.rows.map((r) => (r.id === s.id ? { ...r, status: 'rejected' } : r));
      return { status: 'rejected', error: null };
    },
  };
});
vi.mock('@/lib/services/bands', async (real) => ({ ...(await real<object>()), getBandMembersForChat: async () => ({ data: [{ id: 'u-sam', full_name: 'Sam Ortiz' }, { id: 'u-marta', full_name: 'Marta Cole' }], error: null }) }));
vi.mock('@/app/components/event/useBandNotes', () => ({ bandNotesChanged: () => undefined, useBandNotes: () => ({ notes: [], add: () => true }) }));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: { id: 'b1', name: 'Velvet Static' }, bands: [], isAdmin: db.admin }), useOptionalBand: () => ({ selectedBand: { id: 'b1' }, isAdmin: db.admin }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: db.me } }), useOptionalAuth: () => ({ user: { id: db.me } }) }));

import { SongSuggestionsView } from '../SongSuggestionsView';
import { noteIdeasSent, writeOutbox, type NoteOp } from '@/lib/rehearsalNotesOutbox';
import { closeSongSuggestions, notifySuggestionsChanged, openSongSuggestions, songSuggestionsOpen } from '@/lib/services/songSuggestions';

const idea = (id: string, by: string, name: string, over: Row = {}): Row => ({
  id, band_id: 'b1', song_id: 's1', song_title: 'Ferry Lights', kind: 'practice', proposed: {}, original: {}, message: 'The ending', status: 'pending', reason: null, applied: null,
  created_by: by, created_at: `2026-12-1${id.slice(1)}T15:00:00Z`, reviewed_by: null, reviewed_at: null, author: { id: by, full_name: name }, reviewer: null, ...over,
});
afterEach(() => {
  act(() => closeSongSuggestions());
  cleanup();
  Object.assign(db, { admin: true, me: 'admin-1' });
});
const openAll = (s: Parameters<typeof openSongSuggestions>[0] = {}) => {
  render(<SongSuggestionsView />);
  act(() => openSongSuggestions(s));
};
const sheet = () => screen.findByRole('dialog', { name: /Ask to practice/ });

describe('a member suggests the band practices a song (371)', () => {
  it('two members, one song: one row with both names, still two suggestions as everywhere else; Not now answers both and the list is there', async () => {
    db.rows = [idea('g2', 'u-marta', 'Marta Cole'), idea('g1', 'u-sam', 'Sam Ortiz')];
    openAll();
    const list = await screen.findByRole('list', { name: 'Suggestions' });
    expect(within(list).getAllByRole('button')).toHaveLength(1);
    expect(list.textContent).toContain('Marta Cole and Sam Ortiz');
    expect(list.textContent).toContain('To practice');
    expect(screen.getByRole('button', { name: /^Waiting/ }).textContent).toMatch(/2$/);
    fireEvent.click(within(list).getByRole('button'));
    const s = await sheet();
    // The list stays under it: no page of its own.
    expect(screen.queryByRole('heading', { name: 'Ferry Lights', level: 1 })).toBeNull();
    fireEvent.click(await within(s).findByRole('button', { name: 'Not now' }));
    expect(await screen.findByText('Nothing to review')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Ask to practice/ })).toBeNull());
    expect(db.rows.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect(songSuggestionsOpen()).toBe(true);
  });

  it('answered by another admin, or replaced, while it is open: the sheet stays, with what is there now', async () => {
    db.rows = [idea('g1', 'u-sam', 'Sam Ortiz')];
    openAll();
    fireEvent.click(within(await screen.findByRole('list', { name: 'Suggestions' })).getByRole('button'));
    const s = await sheet();
    await within(s).findByDisplayValue('The ending');
    db.rows = [idea('g2', 'u-sam', 'Sam Ortiz', { message: 'The bridge' })];
    act(() => notifySuggestionsChanged());
    expect(await within(await sheet()).findByDisplayValue('The bridge')).toBeTruthy();
    db.rows = [{ ...db.rows[0], status: 'accepted' }];
    act(() => notifySuggestionsChanged());
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Not now' })).toBeNull());
    fireEvent.click(within(await sheet()).getByRole('button', { name: 'Close' }));
    expect(await screen.findByText('Nothing to review')).toBeTruthy();
  });

  it('from its notification: the sheet at once, and closing it goes back to where it was tapped', async () => {
    db.rows = [idea('g1', 'u-sam', 'Sam Ortiz')];
    const leave = vi.fn();
    openAll({ suggestionId: 'g1', leave });
    const s = await sheet();
    expect(await within(s).findByText('Sam Ortiz suggests the band practices it.')).toBeTruthy();
    fireEvent.click(within(s).getByRole('button', { name: 'Close' }));
    expect(leave).toHaveBeenCalledTimes(1);
    expect(songSuggestionsOpen()).toBe(false);
  });

  it('its author reads it as sent, with their words, and can take it back; no before and after', async () => {
    Object.assign(db, { admin: false, me: 'u-sam' });
    db.rows = [idea('g1', 'u-sam', 'Sam Ortiz')];
    openAll({ suggestionId: 'g1' });
    expect(await screen.findByText('The ending')).toBeTruthy();
    expect(screen.getByText('To practice')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Withdraw suggestion' })).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Before and after' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Not now' })).toBeNull();
  });

  it('answered: an admin reads it as any other, with no way to answer again', async () => {
    db.rows = [idea('g1', 'u-sam', 'Sam Ortiz', { status: 'accepted' })];
    openAll({ suggestionId: 'g1' });
    expect(await screen.findByText('Accepted')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^(Accept|Send)/ })).toBeNull();
  });

  it('said yes on this device with no signal: not waiting any more, nor while it goes nor after, whatever the list read before says; refused, it waits again', async () => {
    db.rows = [idea('k1', 'u-sam', 'Sam Ortiz')];
    const ask = { kind: 'save', note: { id: 'n1', bandId: 'b1', songId: 's1', ideas: ['k1'], assignees: [] }, before: [], isNew: true } as unknown as NoteOp;
    openAll();
    expect(await screen.findByRole('list', { name: 'Suggestions' })).toBeTruthy();
    act(() => void writeOutbox('admin-1', [ask]));
    expect(await screen.findByText('Nothing to review')).toBeTruthy();
    // Refused for good: out of what waits to be sent, and nobody answered it.
    act(() => void writeOutbox('admin-1', []));
    expect(await screen.findByRole('list', { name: 'Suggestions' })).toBeTruthy();
    act(() => void writeOutbox('admin-1', [ask]));
    // Sent. The server's list is still the old one.
    act(() => {
      noteIdeasSent(['k1']);
      writeOutbox('admin-1', []);
      notifySuggestionsChanged();
    });
    expect(await screen.findByText('Nothing to review')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Suggestions' })).toBeNull();
  });
});
