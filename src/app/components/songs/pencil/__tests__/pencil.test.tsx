import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ write: null as unknown, role: 'member', instrument: 'Guitar', notes: [] as unknown[] }));
/** The server: no signal, unless a test says what it answers. */
vi.mock('@/lib/supabase', () => {
  const chain = (doing: string): unknown => new Proxy({}, { get: (_, k) => (k === 'then' ? (ok: (v: unknown) => void) => ok(doing === 'write' && db.write ? { data: null, error: db.write } : { data: null, error: { message: 'TypeError: Failed to fetch' } }) : () => chain(k === 'upsert' ? 'write' : doing)) });
  return { supabase: { from: () => chain('read') }, isDemoMode: false, getSessionOfflineSafe: async () => ({ session: { user: { id: 'me' } } }) };
});
vi.mock('@/lib/sessionUser', async (orig) => ({ ...(await orig<object>()), sessionUserId: async () => 'me' }));
vi.mock('@/lib/BandContext', () => {
  const ctx = () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members: [{ user_id: 'me', instrument: db.instrument }] }, isAdmin: false });
  return { useBand: ctx, useOptionalBand: ctx };
});
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
const gone = vi.hoisted(() => vi.fn(async () => ({ error: null })));
vi.mock('@/lib/services/personalLayer', async (orig) => ({ ...(await orig<object>()), usePersonalLayer: () => ({ notes: db.notes, files: [] }), deletePersonalNote: gone }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<object>()), getSongUsage: vi.fn(async () => ({ setlists: [], gigs: [] })) }));
// Every word 50 px wide, each line 60 px under the one before: there is no layout here.
vi.mock('@/lib/songPage/drawnWords', async (orig) => {
  const real = await orig<typeof import('@/lib/songPage/drawnWords')>();
  return {
    ...real,
    spotsOf: (root: Element, lyrics: string) => {
      const seen: string[] = [];
      return real.spotsOf(root, lyrics).map(({ a }) => {
        const l = a.slice(0, a.lastIndexOf('|'));
        if (!seen.includes(l)) seen.push(l);
        return { a, r: new DOMRect(Number(a.slice(a.lastIndexOf('|') + 1)) * 50, seen.indexOf(l) * 60, 44, 24) };
      });
    },
  };
});

import { SongPage, type SongPageProps } from '../../SongPage';
import { PersonalLayerSheets } from '../../PersonalLayer';
import type { Song } from '@/lib/services/songs';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';
import { flushDeletes, resetDeferredDeletes } from '@/lib/deferredDelete';
import { handleBackFromStack } from '@/lib/backStack';
import { __resetMyMarks, bandMarksOf, marksOf, sendMarks, writeMarks } from '@/lib/songPage/myMarks';
import { keepRefused } from '@/lib/liveOutbox';
import { MARKS_MAX, type PencilMark } from '@/lib/songPage/pencil';

const song = { id: 'song-1', band_id: 'band-1', title: 'Harbor Lights', artist: 'Nora Whitfield', key: 'G', bpm: 88, status: 'ready', priority: 'normal', lyrics: 'Harbor lights are low\nEvery boat is home' } as unknown as Song;
const show = (over: Partial<SongPageProps> = {}) =>
  render(
    <>
      <SongPage {...({ song, isAdmin: false, pane: false, onClose: vi.fn(), onPlay: vi.fn(), onOpenChart: vi.fn(), onEdit: vi.fn(), onSuggestChange: vi.fn(), onSetStatus: vi.fn(), onDelete: vi.fn(), onOpenExternal: vi.fn(), ...over } as SongPageProps)} />
      <PersonalLayerSheets />
    </>,
  );
const page = () => screen.getByTestId('song-reading');
const hand = () => page().querySelector<HTMLElement>('[data-pencil-hand]')!;
const bar = () => page().querySelector<HTMLElement>('[data-pencil-bar]')!;
const help = () => bar().querySelector('[data-pencil-help]')!.textContent;
const take = () => {
  fireEvent.click(page().querySelector('[data-way-in]')!, { detail: 1 });
  fireEvent.click(within(page()).getByRole('button', { name: 'My pencil' }), { detail: 1 });
};
const tool = (name: string) => fireEvent.click(within(bar()).getByRole('button', { name }), { detail: 1 });
/** The middle of a word. */
const at = (line: number, word: number) => ({ clientX: word * 50 + 22, clientY: line * 60 + 12 });
const finger = { pointerId: 1, isPrimary: true, pointerType: 'touch', button: 0 };
const pull = (...pts: { clientX: number; clientY: number }[]) => {
  fireEvent.pointerDown(hand(), { ...finger, ...pts[0] });
  pts.slice(1).forEach((p) => fireEvent.pointerMove(hand(), { ...finger, ...p }));
  fireEvent.pointerUp(hand(), { ...finger, ...pts[pts.length - 1] });
};
const tap = (p: { clientX: number; clientY: number }) => {
  pull(p);
  if (page().querySelector('[data-pencil-hand]')) fireEvent.click(hand(), { detail: 1, ...p });
};
const kinds = () => marksOf('song-1').map((m) => m.k);
const inked = (k: string) => page().querySelectorAll(`[data-song-body] [data-mark="${k}"]`).length;

class PointerEventHere extends MouseEvent {
  pointerId: number;
  isPrimary: boolean;
  pointerType: string;
  constructor(type: string, o: PointerEventInit = {}) {
    super(type, o);
    this.pointerId = o.pointerId ?? 0;
    this.isPrimary = !!o.isPrimary;
    this.pointerType = o.pointerType ?? '';
  }
}
beforeEach(() => {
  vi.stubGlobal('PointerEvent', PointerEventHere);
  localStorage.clear();
  localStorage.setItem('bw-song-page-v2', 'on');
  localStorage.setItem('bw-song-menus', JSON.stringify({ opened: 2, songs: [] }));
  __resetMyMarks();
  setDeviceAccount('me');
  Object.assign(db, { write: null, instrument: 'Guitar', notes: [] });
  resetDeferredDeletes();
  gone.mockClear();
});
afterEach(() => {
  cleanup();
  __resetMyMarks();
  __resetDeviceAccount?.();
  resetDeferredDeletes();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('my pencil in hand', () => {
  it('its bar takes the menu’s place; a tap writes, the same tap rubs it out, Undo brings it back; Done puts it down and what was written stays', () => {
    show();
    take();
    expect(page().querySelector('[data-main-row]')).toBeNull();
    expect(within(bar()).getByRole('button', { name: 'Circle' })).toHaveAttribute('aria-pressed', 'true');
    expect(help()).toBe('Tap a word, or pull over several. Only you see it.');
    tap(at(0, 1));
    expect(kinds()).toEqual(['circle']);
    expect(inked('circle')).toBe(1);
    tap(at(0, 1));
    expect(kinds()).toEqual([]);
    tool('Undo');
    expect(kinds()).toEqual(['circle']);
    tool('Done');
    expect(page().querySelector('[data-pencil-bar]')).toBeNull();
    expect(page().querySelector('[data-pencil-hand]')).toBeNull();
    expect(inked('circle')).toBe(1);
  });
  it('is over the bars with a sign on them too, which stand over the others: a tap there writes', () => {
    show();
    take();
    // ChordChartPage lifts such a bar to z-[1]; a finger on it has to find the pencil.
    expect(hand()).toHaveClass('z-[2]');
  });
  it('who sings starts with the breath, who plays has Stop in its place', () => {
    db.instrument = 'Vocals';
    show();
    take();
    expect(within(bar()).getByRole('button', { name: 'Breath' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(bar()).queryByRole('button', { name: 'Stop' })).toBeNull();
  });
  it('a pull goes over several words, in the color chosen', () => {
    show();
    take();
    tool('Marker');
    tool('Blue');
    pull(at(0, 0), at(0, 1), at(0, 2));
    expect(marksOf('song-1')).toMatchObject([{ k: 'marker', t: 'b', a: 'harbor lights are low|0|0', to: 'harbor lights are low|0|2' }]);
  });
  it('what is on a marker is written again on it, to be read in black on the dark page: never the chord in the middle of a word; rubbed out, it goes', () => {
    show({ song: { ...song, lyrics: '[G]Harbor lights a[D]re low\nEvery boat is home' } as Song });
    take();
    tool('Marker');
    pull(at(0, 1), at(0, 2));
    const again = () => [...page().querySelectorAll<HTMLElement>('[data-again] > span')].map((e) => e.dataset.t).join('|');
    expect(again()).toBe('lights|a|re');
    // Not a second time for who looks for the words, or hears them.
    expect(page().querySelector('[data-again]')).toHaveTextContent('');
    fireEvent.click(within(bar()).getByRole('button', { name: 'Undo' }));
    expect(again()).toBe('');
  });
  it('Text: typed on the page as it is written; the page tapped, it is kept; tapped again it can be changed, and emptied it goes', () => {
    show();
    take();
    tool('Text');
    tap(at(1, 1));
    const field = within(bar()).getByRole('textbox', { name: 'What to write' });
    expect(field).toHaveAttribute('maxlength', '28');
    fireEvent.change(field, { target: { value: 'head voice' } });
    expect(page().querySelector('[data-mark="text"]')).toHaveTextContent('head voice|');
    expect(kinds()).toEqual([]);
    tap(at(0, 3));
    expect(marksOf('song-1')).toMatchObject([{ k: 'text', t: 'head voice' }]);
    expect(within(bar()).queryByRole('textbox')).toBeNull();
    tap(at(1, 1));
    fireEvent.change(within(bar()).getByRole('textbox'), { target: { value: '' } });
    fireEvent.click(within(bar()).getByRole('button', { name: 'Rub out' }));
    expect(kinds()).toEqual([]);
  });
  it('the tools follow the width of their own bar, not the window’s (a song beside its list, half a Duo)', () => {
    show();
    take();
    const tools = page().querySelector('[data-pencil-tools="named"]')!;
    expect(tools.parentElement!.className).toContain('@container/pencil');
    const all = [tools, ...tools.querySelectorAll('button')].map((e) => e.className).join(' ');
    expect(all).toContain('/pencil:grid-cols-8');
    expect(all).not.toMatch(/(^|\s)(min-\[|max-\[|sm:|md:|lg:)/);
  });
  it('Done with words half typed keeps them', () => {
    show();
    take();
    tool('Text');
    tap(at(1, 1));
    fireEvent.change(within(bar()).getByRole('textbox'), { target: { value: 'softly' } });
    tool('Done');
    expect(marksOf('song-1')).toMatchObject([{ k: 'text', t: 'softly' }]);
  });
  it('Draw: one finger draws; a second one moves the page, and what the first had begun isn’t written', () => {
    show();
    take();
    tool('Draw');
    pull({ clientX: 10, clientY: 30 }, { clientX: 40, clientY: 34 }, { clientX: 90, clientY: 30 });
    expect(marksOf('song-1')).toMatchObject([{ k: 'draw' }]);
    fireEvent.pointerDown(hand(), { ...finger, clientX: 10, clientY: 90 });
    fireEvent.pointerMove(hand(), { ...finger, clientX: 60, clientY: 94 });
    fireEvent.pointerDown(hand(), { ...finger, pointerId: 2, isPrimary: false, clientX: 200, clientY: 90 });
    fireEvent.pointerUp(hand(), { ...finger, clientX: 60, clientY: 94 });
    fireEvent.pointerUp(hand(), { ...finger, pointerId: 2, isPrimary: false, clientX: 200, clientY: 90 });
    expect(kinds()).toEqual(['draw']);
  });
  it('the eraser pulled takes everything it goes over, in one step back', () => {
    show();
    take();
    tap(at(0, 0));
    tap(at(0, 1));
    tool('Hold');
    tap(at(0, 2));
    tool('Eraser');
    pull(at(0, 0), at(0, 3));
    expect(kinds()).toEqual([]);
    expect(help()).toBe('Nothing left to rub out here.');
    tool('Undo');
    expect(kinds().sort()).toEqual(['circle', 'circle', 'hold']);
  });
  it('from the keyboard: arrows choose the word and say it, Enter writes', () => {
    show();
    take();
    fireEvent.keyDown(hand(), { key: 'ArrowRight' });
    fireEvent.keyDown(hand(), { key: 'ArrowRight' });
    fireEvent.keyDown(hand(), { key: 'Enter' });
    expect(marksOf('song-1')).toMatchObject([{ k: 'circle', a: 'harbor lights are low|0|1' }]);
    expect(within(page()).getAllByRole('status').map((e) => e.textContent)).toContain('lights, Circle');
  });
  it('Back puts the pencil down, not the song away', () => {
    const onClose = vi.fn();
    show({ onClose });
    take();
    act(() => void handleBackFromStack());
    expect(page().querySelector('[data-pencil-bar]')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });
  it('an admin has the same pencil at the top, with Edit song under it in Options; the keyboard goes to the page, which stays where it was', async () => {
    show({ isAdmin: true });
    fireEvent.click(page().querySelector('[data-way-in]')!, { detail: 1 });
    expect(within(page()).queryByRole('button', { name: 'Edit song' })).toBeNull();
    fireEvent.click(within(page()).getByRole('button', { name: 'Options' }), { detail: 1 });
    expect([...document.querySelectorAll<HTMLElement>('[data-action]')].slice(0, 2).map((x) => x.dataset.action)).toEqual(['pencil', 'edit']);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    fireEvent.click(within(page()).getByRole('button', { name: 'My pencil' }), { detail: 1 });
    expect(bar()).toBeTruthy();
    await waitFor(() => expect(hand()).toHaveFocus());
  });

  it('on the pages of a file it isn’t offered: nothing there can be written on, and what is read never changes by itself', () => {
    show({ isAdmin: true, song: { ...song, chart_url: 'https://example.com/harbor-lights' } as Song });
    fireEvent.click(page().querySelector('[data-way-in]')!, { detail: 1 });
    const offered = () => {
      fireEvent.click(within(page()).getByRole('button', { name: 'Options' }), { detail: 1 });
      const is = !!screen.queryByText('For the band, or only for you');
      fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
      return is;
    };
    fireEvent.click(within(page()).getByRole('tab', { name: 'Score' }));
    expect(offered()).toBe(false);
    fireEvent.click(within(page()).getByRole('tab', { name: 'Lyrics' }));
    expect(offered()).toBe(true);
  });
});

describe('nothing is lost, and what went wrong is said', () => {
  it('made an admin with the pencil already in hand: what I am writing stays mine, the band’s list only from the next time', () => {
    const page_ = (isAdmin: boolean) => <><SongPage {...({ song, isAdmin, pane: false, onClose: vi.fn(), onPlay: vi.fn(), onOpenChart: vi.fn(), onEdit: vi.fn(), onSuggestChange: vi.fn(), onSetStatus: vi.fn(), onDelete: vi.fn(), onOpenExternal: vi.fn() } as SongPageProps)} /><PersonalLayerSheets /></>;
    const view = render(page_(false));
    take();
    tool('Text');
    tap(at(0, 1));
    fireEvent.change(within(bar()).getByRole('textbox'), { target: { value: 'softly' } });
    view.rerender(page_(true));
    expect(within(bar()).queryByRole('tab', { name: 'For the band' })).toBeNull();
    fireEvent.click(within(bar()).getByRole('button', { name: 'Done' }));
    expect(marksOf('song-1').map((m) => m.t)).toEqual(['softly']);
    expect(bandMarksOf('song-1')).toEqual([]);
  });

  it('the page goes away under a word half typed (the editor, another song): the word is kept', () => {
    const view = show();
    take();
    tool('Text');
    tap(at(0, 1));
    fireEvent.change(within(bar()).getByRole('textbox'), { target: { value: 'softly' } });
    view.unmount();
    expect(marksOf('song-1').map((m) => m.t)).toEqual(['softly']);
  });

  it('no room on the device: said, and what was typed is still there to keep', () => {
    show();
    take();
    tool('Text');
    tap(at(0, 1));
    fireEvent.change(within(bar()).getByRole('textbox'), { target: { value: 'softly' } });
    const full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    tool('Write');
    expect(within(bar()).getByRole('alert')).toHaveTextContent('This device has no room left, so that wasn’t kept.');
    expect(within(bar()).getByRole('textbox')).toHaveValue('softly');
    full.mockRestore();
    tool('Write');
    expect(marksOf('song-1')).toMatchObject([{ k: 'text', t: 'softly' }]);
    expect(within(bar()).queryByRole('alert')).toBeNull();
  });
  it('five hundred on one song: the next one isn’t written, and the bar says why', () => {
    writeMarks('song-1', Array.from({ length: MARKS_MAX }, (_, i): PencilMark => ({ a: 'every boat is home|0|0', k: 'text', t: `n${i}` })));
    show();
    take();
    tap(at(0, 1));
    expect(marksOf('song-1')).toHaveLength(MARKS_MAX);
    expect(within(bar()).getByRole('alert')).toHaveTextContent('A song holds 500 marks. Rub some out to write more.');
  });
  it('the account doesn’t take one: it stays on the page, and the bar says it is only here', async () => {
    db.write = { code: '23514', message: 'too many' };
    show();
    take();
    tap(at(0, 1));
    tool('Done');
    await waitFor(() => {
      if (!page().querySelector('[data-pencil-bar]')) take();
      expect(help()).toContain('1 mark is only on this device');
    });
    expect(inked('circle')).toBe(1);
    expect(within(bar()).getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
  it('the words changed under a mark: said, not drawn on another word, and rubbed out only when asked', () => {
    writeMarks('song-1', [{ a: 'a line that was here|0|1', k: 'circle' }]);
    show();
    take();
    expect(inked('circle')).toBe(0);
    expect(help()).toBe('1 on a word that changed.');
    expect(kinds()).toEqual(['circle']);
    fireEvent.click(within(bar()).getByRole('button', { name: 'Rub out' }));
    expect(kinds()).toEqual([]);
  });
});

describe('the band’s pencil, and who I am by the time it is written', () => {
  const as = (isAdmin: boolean) => <><SongPage {...({ song, isAdmin, pane: false, onClose: vi.fn(), onPlay: vi.fn(), onOpenChart: vi.fn(), onEdit: vi.fn(), onSuggestChange: vi.fn(), onSetStatus: vi.fn(), onDelete: vi.fn(), onOpenExternal: vi.fn() } as SongPageProps)} /><PersonalLayerSheets /></>;
  const field = () => within(bar()).getByRole('textbox', { name: 'What to write' });
  const type = (value: string) => fireEvent.change(field(), { target: { value } });
  const word: PencilMark = { id: '11111111-0000-4000-8000-000000000001', a: 'harbor lights are low|0|1', k: 'text', t: 'soft' };

  it('a word begun for the band by an admin demoted before Write goes to the band’s list; refused, it is said and can be made mine', async () => {
    const view = render(as(true));
    take();
    tool('Text');
    tap(at(0, 1));
    type('softly');
    db.write = { code: '42501', message: 'row-level security' };
    view.rerender(as(false));
    tool('Write');
    expect(marksOf('song-1')).toEqual([]);
    expect(bandMarksOf('song-1').map((m) => m.t)).toEqual(['softly']);
    await act(() => sendMarks());
    await waitFor(() => expect(help()).toBe('1 mark wasn’t sent to the band: only an admin writes for it.'));
    // Not in the band's color, as nothing of the band's has it.
    expect(page().querySelector('[data-unsent-ink]')).toHaveTextContent('softly');
    expect(page().querySelector('[data-band-ink]')).not.toHaveTextContent('softly');
    tool('Copy to mine');
    expect(marksOf('song-1').map((m) => m.t)).toEqual(['softly']);
    expect(bandMarksOf('song-1')).toEqual([]);
  });

  it('a correction to a band word by an admin demoted meanwhile is not dropped; Remove gives back the band’s', async () => {
    writeMarks('song-1', [word], true);
    const view = render(as(true));
    take();
    tool('Text');
    tap(at(0, 1));
    type('loud');
    db.write = { code: '42501', message: 'row-level security' };
    view.rerender(as(false));
    tool('Write');
    expect(bandMarksOf('song-1').map((m) => m.t)).toEqual(['loud']);
    await act(() => sendMarks());
    await waitFor(() => expect(bandMarksOf('song-1')[0]?.unsent).toBe(true));
    tool('Remove');
    expect(bandMarksOf('song-1')).toEqual([]);
  });

  it('the word being corrected is rubbed out by the other admin: said, the words stay, and Write puts them back', () => {
    writeMarks('song-1', [word], true);
    render(as(true));
    take();
    tool('Text');
    tap(at(0, 1));
    type('loud');
    act(() => void writeMarks('song-1', [], true));
    tool('Write');
    expect(within(bar()).getByRole('alert')).toHaveTextContent('Somebody rubbed that word out. Write puts yours back.');
    expect(field()).toHaveValue('loud');
    tool('Write');
    expect(bandMarksOf('song-1').map((m) => m.t)).toEqual(['loud']);
  });

  it('every mark of the band’s has a line under it, not the color alone; what it didn’t take, a broken one; mine none', async () => {
    writeMarks('song-1', [word, { a: 'harbor lights are low|0|0', k: 'circle' }, { a: 'harbor lights are low|0|0', k: 'draw', d: '0,0,5,1;0,1.5 4,1.5' }], true);
    writeMarks('song-1', [{ a: 'every boat is home|0|0', k: 'breath' }]);
    keepRefused('me', { kind: 'marks', songId: 'song-1', band: true, set: { x: { a: 'every boat is home|0|2', k: 'stop' } } }, 'refused');
    render(as(true));
    const lines = (which: string) => [...page().querySelectorAll<HTMLElement>(`[data-song-body] [data-${which}-line]`)];
    await waitFor(() => expect(lines('band')).toHaveLength(3));
    for (const l of lines('band')) expect(l.style.borderTopStyle || l.style.borderBottomStyle).toBe('solid');
    // Under written words the line is theirs: it follows them at any size of text.
    expect(lines('band').filter((l) => l.textContent)).toHaveLength(1);
    expect(lines('unsent')).toHaveLength(1);
    expect(lines('unsent')[0].style.borderTopStyle).toBe('dashed');
    expect(lines('mine')).toHaveLength(0);
  });

  it('a band word pulled somewhere else stays in the band’s color while it moves', () => {
    writeMarks('song-1', [word], true);
    render(as(true));
    take();
    tool('Text');
    // On the word written under the line's word.
    const from = { clientX: 16, clientY: 31 };
    const to = { clientX: 122, clientY: 91 };
    fireEvent.pointerDown(hand(), { ...finger, ...from });
    fireEvent.pointerMove(hand(), { ...finger, ...to });
    expect(page().querySelector('[data-band-ink]')).toHaveTextContent('soft');
    fireEvent.pointerUp(hand(), { ...finger, ...to });
    expect(bandMarksOf('song-1')[0].a).toContain('every boat');
  });
});

describe('the notes of before', () => {
  const long = `Capo 2 here. ${'Watch the drummer for the ending. '.repeat(58)}`.slice(0, 1999) + '.';
  beforeEach(() => {
    db.notes = [{ id: 'n1', song_id: 'song-1', anchor: { type: 'line', line: 'every boat is home', occ: 0 }, body: long }];
  });
  it('are whole on the page, all two thousand characters, with the pencil in hand and without', () => {
    show();
    const card = () => page().querySelector('[data-my-note="n1"]')!;
    expect(card().textContent).toBe(long);
    expect(card().className).not.toMatch(/truncate|line-clamp/);
    take();
    expect(card().textContent).toBe(long);
  });
  it('Text on one opens it, the eraser takes it away with Undo', async () => {
    show();
    take();
    const card = page().querySelector<HTMLElement>('[data-my-note="n1"]')!;
    card.getBoundingClientRect = () => new DOMRect(0, 200, 300, 60);
    tool('Text');
    tap({ clientX: 40, clientY: 230 });
    expect(await screen.findByDisplayValue(long)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByDisplayValue(long)).toBeNull());
    tool('Eraser');
    tap({ clientX: 40, clientY: 230 });
    expect(page().querySelector('[data-my-note="n1"]')).toBeNull();
    expect(gone).not.toHaveBeenCalled();
    await act(() => flushDeletes());
    expect(gone).toHaveBeenCalledWith('song-1', 'n1');
  });
});
