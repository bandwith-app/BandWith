import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within, act } from '@testing-library/react';

// Round 4 (coordinator): changes the server refused for their own account
// (liveOutbox's refused list) were kept but shown nowhere, as good as lost.
// Settings › Offline & sync lists them: Copy and Remove each, a visible
// message when the clipboard fails. Made-up note (New York).

vi.mock('@/lib/livePackStore', () => ({
  LIVE_PACK_CHANGED: 'bw:live-pack-changed',
  listPacks: vi.fn(async () => []),
  deleteAllPacks: vi.fn(async () => {}),
}));
vi.mock('@/lib/livePackFiles', () => ({ packFilesSize: vi.fn(async () => 0) }));
vi.mock('@/lib/livePackStatus', () => ({ saveProfileChoice: vi.fn(async () => undefined) }));
const titles = vi.hoisted(() => ({ getSongTitles: vi.fn(async (_ids: string[]) => ({ s1: 'Autumn Leaves', s2: 'Blue Bossa' }) as Record<string, string>) }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<typeof import('@/lib/services/songs')>()), getSongTitles: titles.getSongTitles }));

import { OfflineLiveSection } from '../OfflineLiveSection';
import { readRefusedLiveOps, REFUSED_LIMIT } from '@/lib/liveOutbox';
import de from '@/lib/i18n/locales/de';
import es from '@/lib/i18n/locales/es';
import fr from '@/lib/i18n/locales/fr';
import it_ from '@/lib/i18n/locales/it';
import pt from '@/lib/i18n/locales/pt';

const refuse = (ops: unknown[]) => localStorage.setItem('bw:live_refused:u-1', JSON.stringify(ops));
const note = { kind: 'note', id: 'n1', songId: 's1', anchor: { type: 'song' }, body: 'Watch the drummer before the bridge' };
const suggestion = { kind: 'suggestion', id: 'g1', row: { band_id: 'b1', song_id: 's1', kind: 'note', proposed: { note: 'Slower intro on Empire State' } } };

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Settings › Offline & sync: a setlist’s key (330)', () => {
  const key = { kind: 'setKey', rowId: 'r1', title: 'Ferry Lights', set: 'Rooftop set', own: 'C', was: null, key: 'Eb', why: 'refused', reason: 'changed' };
  const show = (ops: unknown[]) => {
    localStorage.setItem('bw:live_refused:actions:u-1', JSON.stringify(ops));
    render(<OfflineLiveSection userId="u-1" />);
    return within(screen.getByRole('region', { name: 'Changes not saved' }));
  };
  it('somebody else’s is said, with Use mine or Keep theirs', () => {
    const list = show([{ ...key, theirs: null }]);
    expect(list.getByText(/^Key in this setlist: E♭, Ferry Lights/)).toBeTruthy();
    expect(list.getByText('This was changed elsewhere too, so yours wasn’t saved. Now it’s: Ferry Lights · C')).toBeTruthy();
    expect(list.getByRole('button', { name: /^Use mine/ })).toBeTruthy();
    expect(list.getByRole('button', { name: /^Keep theirs/ })).toBeTruthy();
  });
  it('no longer in that setlist: only Remove', () => {
    const list = show([key]);
    expect(list.getByText('Someone changed this setlist meanwhile, so yours wasn’t saved.')).toBeTruthy();
    expect(list.queryByRole('button', { name: /Use mine|Try again/ })).toBeNull();
    expect(list.getByRole('button', { name: /^Remove/ })).toBeTruthy();
  });
});

describe('Settings › Offline & sync: changes the band refused', () => {
  it('lists each refused change, read as a status', () => {
    refuse([note, suggestion]);
    render(<OfflineLiveSection userId="u-1" />);
    const list = screen.getByRole('region', { name: 'Changes not saved' });
    expect(within(list).getByRole('status').textContent).toMatch(/weren.t saved/i);
    expect(within(list).getByText('Watch the drummer before the bridge')).toBeTruthy();
    expect(within(list).getByText('Slower intro on Empire State')).toBeTruthy();
    expect(within(list).getByRole('button', { name: 'Copy change: Watch the drummer before the bridge' })).toBeTruthy();
    expect(within(list).getByRole('button', { name: 'Remove change: Slower intro on Empire State' })).toBeTruthy();
  });

  it('a gig not deleted because of what came in it meanwhile: it says what', () => {
    refuse([{ kind: 'action', what: 'delete', eventId: 'g1', title: 'Rooftop Session', reason: 'changed', since: { todos: ['Rent a second monitor'], setlist: true }, mutation: { type: 'delete_event', payload: {} } }]);
    render(<OfflineLiveSection userId="u-1" />);
    expect(screen.getByText('New to-dos on it: Rent a second monitor. Someone changed its setlist. So it wasn’t deleted. Check it, then decide.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Delete anyway/ })).toBeTruthy();
  });

  it('Copy puts the text on the clipboard; Remove takes it off this phone', async () => {
    refuse([note, suggestion]);
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    render(<OfflineLiveSection userId="u-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy change: Watch the drummer before the bridge' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('Watch the drummer before the bridge'));
    expect(await screen.findByText('Copied')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove change: Watch the drummer before the bridge' }));
    await waitFor(() => expect(screen.queryByText('Watch the drummer before the bridge')).toBeNull());
    expect(readRefusedLiveOps('u-1')).toEqual([suggestion]);
  });

  it('the clipboard fails: says so, the text stays', async () => {
    refuse([note]);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn(async () => { throw new Error('blocked'); }) } });
    render(<OfflineLiveSection userId="u-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy change: Watch the drummer before the bridge' }));
    expect(await screen.findByText(/couldn.t copy this change/i)).toBeTruthy();
    expect(screen.getByText('Watch the drummer before the bridge')).toBeTruthy();
  });

  it('an expense another admin corrected too: what it is now, and the two choices', () => {
    refuse([{ kind: 'action', what: 'expense', eventId: 'g1', title: 'Rooftop Session', words: 'Parking: $45', theirs: { words: 'Parking: $60', row: {} }, reason: 'changed', rid: 'r1', mutation: { type: 'add_expense', payload: {} } }]);
    render(<OfflineLiveSection userId="u-1" />);
    const list = screen.getByRole('region', { name: 'Changes not saved' });
    expect(within(list).getByText('Parking: $45 · Rooftop Session')).toBeTruthy();
    expect(within(list).getByText('This was changed elsewhere too, so yours wasn’t saved. Now it’s: Parking: $60')).toBeTruthy();
    expect(within(list).getByText('Use mine')).toBeTruthy();
    expect(within(list).getByText('Keep theirs')).toBeTruthy();
    expect(within(list).queryByText('Remove')).toBeNull();
  });

  it('nothing refused: nothing shown', () => {
    render(<OfflineLiveSection userId="u-1" />);
    expect(screen.queryByRole('region', { name: 'Changes not saved' })).toBeNull();
  });

  // Round 5 (Codex MINOR): a suggestion with only a chord chart copies the chart.
  it('a chord-chart suggestion copies its chords, not a label', async () => {
    const chart = {
      v: 1, source: 'ireal', title: 'Empire State', key: 'C',
      sections: [{ label: 'A', bars: [{ chords: ['C^7'] }, { chords: ['A-7', 'D7'] }] }],
    };
    refuse([{ kind: 'suggestion', id: 'g2', row: { band_id: 'b1', song_id: 's1', kind: 'chords', proposed: { chord_chart: chart } } }]);
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    render(<OfflineLiveSection userId="u-1" />);
    fireEvent.click(screen.getByRole('button', { name: /^Copy change:/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    const copied = writeText.mock.calls[0][0] as string;
    expect(copied).toMatch(/Empire State/);
    expect(copied).toMatch(/Cmaj7/);
    expect(copied).toMatch(/Am7/);
  });

  // Round 5 (Codex MINOR): never silent: a full list says so.
  it('a full list says it is full', () => {
    refuse(Array.from({ length: REFUSED_LIMIT }, (_, i) => ({ ...note, id: `n${i}` })));
    render(<OfflineLiveSection userId="u-1" />);
    expect(screen.getByText(/this list is full/i)).toBeTruthy();
  });

  // Round 5 (Claude MINOR 3): removed by a stable id, never by position.
  const noteB = { ...note, id: 'n2', body: 'Count in the last chorus' };
  it('Remove takes off that change, even after the list changed in another tab', () => {
    refuse([note, noteB]);
    render(<OfflineLiveSection userId="u-1" />);
    // Another tab removed the first one; this tab has not heard yet.
    refuse([noteB]);
    fireEvent.click(screen.getByRole('button', { name: 'Remove change: Watch the drummer before the bridge' }));
    expect(readRefusedLiveOps('u-1').map((o) => (o as { id?: string }).id)).toEqual(['n2']);
  });

  it('follows changes made in another tab (storage event)', async () => {
    refuse([note, noteB]);
    render(<OfflineLiveSection userId="u-1" />);
    refuse([noteB]);
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'bw:live_refused:u-1' }));
    });
    await waitFor(() => expect(screen.queryByText('Watch the drummer before the bridge')).toBeNull());
    expect(screen.getByText('Count in the last chorus')).toBeTruthy();
  });

  it('Remove can be undone; focus moves to the next change', async () => {
    refuse([note, noteB]);
    render(<OfflineLiveSection userId="u-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove change: Watch the drummer before the bridge' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Copy change: Count in the last chorus' }));
    expect(screen.getByText('Change removed.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(readRefusedLiveOps('u-1').map((o) => (o as { id?: string }).id)).toEqual(['n1', 'n2']);
    expect(await screen.findByText('Watch the drummer before the bridge')).toBeTruthy();
  });

  it('removing the last change: focus goes to Undo', () => {
    refuse([note]);
    render(<OfflineLiveSection userId="u-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove change: Watch the drummer before the bridge' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Undo' }));
  });

  // Round 5 (Claude MINOR 4): an order shows its songs.
  it('a setlist order shows its songs, in the new order', async () => {
    refuse([{
      kind: 'order', setlistId: 'sl1',
      rows: [
        { id: 'r2', setlist_id: 'sl1', song_id: 's2', position: 0, set_number: 1 },
        { id: 'r1', setlist_id: 'sl1', song_id: 's1', position: 1, set_number: 1 },
      ],
      before: [{ songId: 's1', setNumber: 1 }, { songId: 's2', setNumber: 1 }],
    }]);
    render(<OfflineLiveSection userId="u-1" />);
    expect(await screen.findByText(/1\. Blue Bossa\s+2\. Autumn Leaves/)).toBeTruthy();
  });

  // Round 5 (Claude MINOR 5): "Copied" is announced, not only drawn.
  it('"Copied" is announced in the polite region', async () => {
    refuse([note]);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn(async () => {}) } });
    render(<OfflineLiveSection userId="u-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy change: Watch the drummer before the bridge' }));
    await waitFor(() => {
      const live = [...document.querySelectorAll('[aria-live="polite"]')].map((e) => e.textContent).join(' ');
      expect(live).toMatch(/copied/i);
    });
  });

  // Round 6 (Codex B1): an undo belongs to the account that removed it.
  it("an undo never crosses to another account: after a switch it is gone, and B's list is untouched", () => {
    refuse([note]);
    localStorage.setItem('bw:live_refused:u-2', JSON.stringify([noteB]));
    const { rerender } = render(<OfflineLiveSection userId="u-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove change: Watch the drummer before the bridge' }));
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
    rerender(<OfflineLiveSection userId="u-2" />);
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(readRefusedLiveOps('u-2').map((o) => (o as { id?: string }).id)).toEqual(['n2']);
    expect(readRefusedLiveOps('u-1')).toEqual([]);
  });

  // Round 6 (Codex B4): a gig setlist edited offline that met a newer one.
  it('a gig setlist kept after a conflict shows why and its songs', async () => {
    refuse([{ kind: 'gigSetlist', eventId: 'e1', setlistId: 'sl1', songs: [{ song_id: 's2', set_number: 1 }, { song_id: 's1', set_number: 1 }], reason: 'changed' }]);
    render(<OfflineLiveSection userId="u-1" />);
    expect(await screen.findByText(/someone else changed it meanwhile[\s\S]*1\. Blue Bossa\s+2\. Autumn Leaves/i)).toBeTruthy();
  });
});

// The words over the list are over every row: they name no button that one of the rows doesn't have.
describe('Settings › Offline & sync: what is said over the list is true of each row', () => {
  const HEADING = 'These changes weren’t saved: someone changed the same thing, or they didn’t go through. Choose what to do with each one.';
  const FULL = 'This list is full. Choose what to do with some of them, so new ones can be kept.';
  const LABELS = ['Copy', 'Remove', 'Undo', 'Try again', 'Use mine', 'Keep theirs', 'Delete anyway', 'Cancel it anyway'];
  const mutation = { type: 'x', payload: {} };
  const action = { kind: 'action', eventId: 'g1', title: 'Rooftop Session', mutation };
  const gone = { kind: 'delete', key: 'song:s1', what: 'song', ids: ['s1'], title: 'Autumn Leaves' };
  const key = { kind: 'setKey', rowId: 'r1', title: 'Ferry Lights', set: 'Rooftop set', own: 'C', was: null, key: 'Eb' };
  const song = { kind: 'repertoire', what: 'songEdit', bandId: 'b1', itemId: 's1', title: 'Autumn Leaves', words: 'Tempo: 120', mutation: { type: 'edit_song', payload: {} } };
  const rows: [string, Record<string, unknown>, string[]][] = [
    ['a note', note, ['Copy', 'Remove']],
    ['a suggestion', suggestion, ['Copy', 'Remove']],
    ['a pencil', { kind: 'marks', songId: 's1', set: {}, del: [] }, ['Copy', 'Try again', 'Remove']],
    ['a song changed twice', { ...song, reason: 'changed' }, ['Copy', 'Use mine', 'Keep theirs']],
    ['a key changed twice', { ...key, reason: 'changed', theirs: null }, ['Copy', 'Use mine', 'Keep theirs']],
    ['a key gone from the setlist', { ...key, reason: 'changed' }, ['Copy', 'Remove']],
    ['a key refused', key, ['Copy', 'Try again', 'Remove']],
    ['a song to delete, changed', { ...gone, reason: 'changed' }, ['Copy', 'Delete anyway', 'Remove']],
    ['a song to delete, refused', gone, ['Copy', 'Try again', 'Remove']],
    ['a gig to cancel, changed', { ...action, what: 'cancel', reason: 'changed' }, ['Copy', 'Cancel it anyway', 'Remove']],
    ['an expense corrected twice', { ...action, what: 'expense', words: 'Parking: $45', theirs: { words: 'Parking: $60', row: {} }, reason: 'changed' }, ['Copy', 'Use mine', 'Keep theirs']],
    ['a stage changed twice', { ...action, what: 'stage', reason: 'changed' }, ['Copy', 'Remove']],
    ['a gig canceled meanwhile', { kind: 'eventChange', action: 'update', eventId: 'g1', title: 'Rooftop Session', fields: ['start time 9:00 PM'], reason: 'cancelled' }, ['Copy', 'Remove']],
  ];
  const said = (list: HTMLElement) => [within(list).getByRole('status').textContent ?? '', within(list).queryByText(/this list is full/i)?.textContent ?? ''].join(' ');
  /** The buttons a sentence speaks of: by the verb, "copy what you need", "remove them". */
  const named = (text: string) => LABELS.filter((l) => new RegExp(`\\b${l.split(' ')[0]}\\b`, 'i').test(text));

  it.each(rows)('%s: its buttons, and nothing promised over it that it has not', (_name, op, buttons) => {
    // The list full of it, so both sentences show.
    refuse(Array.from({ length: REFUSED_LIMIT }, (_, i) => ({ ...op, rid: `r${i}` })));
    render(<OfflineLiveSection userId="u-1" />);
    const list = screen.getByRole('region', { name: 'Changes not saved' });
    const row = list.querySelector('li')!;
    const has = within(row).getAllByRole('button').map((b) => b.textContent);
    expect(has).toEqual(buttons);
    expect(said(list)).toBe(`${HEADING} ${FULL}`);
    for (const l of named(said(list))) expect(has).toContain(l);
  });

  // Review of Dec 26: put on a gig, or its items changed, after it was deleted here: it says that, not only "changed".
  const USED = 'It’s now used in {list}, so it wasn’t deleted. Check it, then decide.';
  const INSIDE = 'Someone changed what’s in it meanwhile, so it wasn’t deleted. Check it, then decide.';
  it.each([
    ['put on a gig and in a setlist', { by: ['Harbor Hall (Jan 9)', 'Late set'] }, /^It’s now used in Harbor Hall \(Jan 9\) and Late set, so it wasn’t deleted\./],
    ['its items changed', { inside: true }, /^Someone changed what’s in it meanwhile, so it wasn’t deleted\./],
    ['its own row changed', undefined, /^Someone changed it meanwhile, so it wasn’t deleted\./],
  ])('something to delete, %s: says why, with Delete anyway', (_name, since, why) => {
    refuse([{ ...gone, rid: 'r1', reason: 'changed', ...(since ? { since } : {}) }]);
    render(<OfflineLiveSection userId="u-1" />);
    const row = within(screen.getByRole('region', { name: 'Changes not saved' }).querySelector('li')!);
    expect(row.getByText(why)).toBeTruthy();
    expect(row.getByRole('button', { name: /^Delete anyway/ })).toBeTruthy();
  });
  it.each(Object.entries({ de, es, fr, it: it_, pt }) as [string, Record<string, string>][])('%s: why it wasn’t deleted, with the list in it', (_lang, words) => {
    expect(words[USED]).toContain('{list}');
    expect(words[INSIDE]).toBeTruthy();
  });

  it('the old sentence would not have passed', () => {
    expect(named('Copy what you need, then remove them.')).toEqual(['Copy', 'Remove']);
  });

  it.each(Object.entries({ de, es, fr, it: it_, pt }) as [string, Record<string, string>][])('%s: no button’s name in either sentence', (_lang, words) => {
    for (const sentence of [HEADING, FULL]) {
      expect(words[sentence]).toBeTruthy();
      for (const l of LABELS) expect(words[sentence].toLowerCase()).not.toContain(words[l].toLowerCase());
    }
  });

  it('the last one taken out: only that, with Undo, and no heading over an empty list', () => {
    refuse([note]);
    render(<OfflineLiveSection userId="u-1" />);
    fireEvent.click(screen.getByRole('button', { name: /^Remove change/ }));
    const list = within(screen.getByRole('region', { name: 'Changes not saved' }));
    expect(list.queryByText(HEADING)).toBeNull();
    expect(list.getByText('Change removed.')).toBeTruthy();
    expect(list.getByRole('button', { name: 'Undo' })).toBeTruthy();
  });
});
