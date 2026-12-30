import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ paper: null as unknown, count: 1 }));
vi.mock('@/lib/supabase', () => {
  const chain = (): unknown => new Proxy({}, { get: (_, k) => (k === 'then' ? (ok: (v: unknown) => void) => ok({ data: null, error: { message: 'TypeError: Failed to fetch' } }) : () => chain()) });
  return { supabase: { from: chain }, isDemoMode: false, getSessionOfflineSafe: async () => ({ session: { user: { id: 'me' } } }) };
});
vi.mock('@/lib/sessionUser', async (orig) => ({ ...(await orig<object>()), sessionUserId: async () => 'me' }));
vi.mock('@/lib/BandContext', () => {
  const ctx = () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members: [{ user_id: 'me', instrument: 'Guitar' }] }, isAdmin: false });
  return { useBand: ctx, useOptionalBand: ctx };
});
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/personalLayer', async (orig) => ({ ...(await orig<object>()), usePersonalLayer: () => ({ notes: [], files: [] }) }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<object>()), getSongUsage: vi.fn(async () => ({ setlists: [], gigs: [] })) }));
vi.mock('@/lib/appFlags', async (orig) => { const real = await orig<{ useFlag: (k: string) => boolean }>(); return { ...real, useFlag: (k: string) => k === 'song_pages' || real.useFlag(k) }; });
vi.mock('@/lib/pages/store', async (orig) => ({ ...(await orig<object>()), useSongPaper: () => ({ paper: h.paper, ready: true }), pageFile: async () => new Blob(['x']) }));
vi.mock('@/lib/pages/draw', async (orig) => ({ ...(await orig<object>()), openPages: async () => ({ kind: 'picture', url: '', count: h.count, w: 100, h: 140, close: () => {} }), drawPage: () => ({ canvas: Promise.resolve(null), cancel: () => {} }) }));

import { SongPage, type SongPageProps } from '../../SongPage';
import { PersonalLayerScope } from '../../PersonalLayer';
import { PagesView } from '@/app/components/pages/PagesView';
import type { Song } from '@/lib/services/songs';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';
import { __resetMyMarks, marksOf, writeMarks } from '@/lib/songPage/myMarks';
import { keepRefused } from '@/lib/liveOutbox';
import { __resetPageLook } from '@/lib/songPage/pageLook';

const score = 'sb://song-files/band-1/chart/1f-ferry.pdf';
const song = { id: 'song-1', band_id: 'band-1', title: 'Ferry Lights', artist: 'Nora Whitfield', key: 'G', bpm: 88, status: 'ready', priority: 'normal', chart_url: score } as unknown as Song;
const show = async (over: Partial<SongPageProps> = {}) => {
  render(<SongPage {...({ song, isAdmin: false, pane: false, onClose: vi.fn(), onPlay: vi.fn(), onOpenChart: vi.fn(), onEdit: vi.fn(), onSuggestChange: vi.fn(), onSetStatus: vi.fn(), onDelete: vi.fn(), onOpenExternal: vi.fn(), ...over } as SongPageProps)} />);
  await waitFor(() => expect(document.querySelector('[data-paper-page]')).toBeTruthy());
};
const page = () => screen.getByTestId('song-reading');
const hands = () => [...page().querySelectorAll<HTMLElement>('[data-pencil-hand]')];
const bar = () => page().querySelector<HTMLElement>('[data-pencil-bar]')!;
const help = () => bar().querySelector('[data-pencil-help]')!.textContent;
const menus = () => fireEvent.click(page().querySelector('[data-way-in]')!, { detail: 1 });
const take = () => {
  menus();
  fireEvent.click(within(page()).getByRole('button', { name: 'My pencil' }), { detail: 1 });
};
const tool = (name: string) => fireEvent.click(within(bar()).getByRole('button', { name }), { detail: 1 });
/** Every page is 400 px wide and 560 tall here. */
const at = (x: number, y: number) => ({ clientX: x * 400, clientY: y * 560 });
const finger = { pointerId: 1, isPrimary: true, pointerType: 'touch', button: 0 };
const pull = (on: HTMLElement, ...pts: { clientX: number; clientY: number }[]) => {
  fireEvent.pointerDown(on, { ...finger, ...pts[0] });
  pts.slice(1).forEach((p) => fireEvent.pointerMove(on, { ...finger, ...p }));
  fireEvent.pointerUp(on, { ...finger, ...pts[pts.length - 1] });
  if (on.isConnected) fireEvent.click(on, { detail: 1, ...pts[pts.length - 1] });
};
const mine = () => marksOf('song-1').map(({ id: _, ...m }) => m);
const inked = (k: string) => page().querySelectorAll(`[data-paper-page] [data-mark="${k}"]`).length;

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
  Object.assign(h, { paper: null, count: 1 });
  vi.stubGlobal('PointerEvent', PointerEventHere);
  vi.stubGlobal('IntersectionObserver', undefined);
  localStorage.clear();
  localStorage.setItem('bw-song-page-v2', 'on');
  __resetPageLook();
  setDeviceAccount('me');
  __resetMyMarks();
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 560));
});
afterEach(() => {
  cleanup();
  __resetMyMarks();
  __resetDeviceAccount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('my pencil on a PDF or photos', () => {
  it('writes where the finger is, on that page of that file, kept on this device at once', async () => {
    h.count = 2;
    await show();
    take();
    expect(hands()).toHaveLength(2);
    expect(help()).toContain('Pull over it. Two fingers move the page.');
    pull(hands()[1], at(0.2, 0.3), at(0.5, 0.35));
    expect(mine()).toEqual([{ a: 'p|2|0.2,0.3', k: 'circle', f: '1f-ferry.pdf', to: '0.5,0.35' }]);
    expect(inked('circle')).toBe(1);
    expect(page().querySelectorAll('[data-paper-page]')[1].querySelector('[data-mark="circle"]')).toBeTruthy();
    tool('Stop');
    expect(help()).toContain('Tap where it goes.');
    pull(hands()[0], at(0.4, 0.4));
    expect(mine()[1]).toEqual({ a: 'p|1|0.4,0.4', k: 'stop', f: '1f-ferry.pdf' });
    // The same tap again takes it off, and Undo brings it back.
    pull(hands()[0], at(0.4, 0.4));
    expect(mine()).toHaveLength(1);
    fireEvent.click(within(bar()).getByRole('button', { name: 'Undo' }));
    expect(mine()).toHaveLength(2);
  });
  it('draws a line; a second finger drops it and moves the page', async () => {
    await show();
    take();
    tool('Draw');
    expect(hands()[0].style.touchAction).toBe('none');
    pull(hands()[0], at(0.1, 0.1), at(0.2, 0.1), at(0.2, 0.3));
    expect(mine()[0]).toMatchObject({ k: 'draw', d: '0.1,0.1 0.2,0.1 0.2,0.3' });
    const [hand] = hands();
    fireEvent.pointerDown(hand, { ...finger, ...at(0.5, 0.5) });
    fireEvent.pointerMove(hand, { ...finger, ...at(0.6, 0.5) });
    fireEvent.pointerDown(hand, { ...finger, pointerId: 2, isPrimary: false, ...at(0.7, 0.7) });
    fireEvent.pointerMove(hand, { ...finger, ...at(0.7, 0.5) });
    fireEvent.pointerUp(hand, { ...finger, pointerId: 2, isPrimary: false, ...at(0.7, 0.7) });
    fireEvent.pointerUp(hand, { ...finger, ...at(0.7, 0.5) });
    expect(mine()).toHaveLength(1);
    expect(inked('draw')).toBe(1);
  });
  it('words: tapped, typed, found again, pulled elsewhere', async () => {
    await show();
    take();
    tool('Text');
    pull(hands()[0], at(0.3, 0.5));
    fireEvent.change(within(bar()).getByLabelText('What to write'), { target: { value: 'head voice' } });
    expect(page().querySelector('[data-mark="text"]')!.textContent).toBe('head voice|');
    fireEvent.click(within(bar()).getByRole('button', { name: 'Write' }));
    expect(mine()[0]).toMatchObject({ k: 'text', t: 'head voice', f: '1f-ferry.pdf' });
    pull(hands()[0], at(0.32, 0.5));
    expect(within(bar()).getByLabelText<HTMLInputElement>('What to write').value).toBe('head voice');
    fireEvent.click(within(bar()).getByRole('button', { name: 'Write' }));
    pull(hands()[0], at(0.32, 0.5), at(0.32, 0.6), at(0.32, 0.7));
    expect(mine()).toHaveLength(1);
    expect(Number(mine()[0].a.split(',')[1])).toBeCloseTo(0.7, 1);
  });
  it('the eraser goes over them, and the marks on the words of the song stay', async () => {
    act(() => void writeMarks('song-1', [{ a: 'ferry lights|0|1', k: 'breath' }, { a: 'p|1|0.3,0.3', k: 'breath', f: '1f-ferry.pdf' }, { a: 'p|1|0.6,0.3', k: 'stop', f: '1f-ferry.pdf' }]));
    await show();
    take();
    tool('Eraser');
    pull(hands()[0], at(0.1, 0.3), at(0.4, 0.3), at(0.9, 0.3));
    expect(mine()).toEqual([{ a: 'ferry lights|0|1', k: 'breath' }]);
    expect(help()).toBe('Nothing left to rub out here.');
  });
  it('a page that isn’t there any more: said, and rubbed out only when asked', async () => {
    act(() => void writeMarks('song-1', [{ a: 'p|1|0.3,0.3', k: 'breath', f: 'the-one-before.pdf' }]));
    await show();
    take();
    expect(help()).toBe('1 on a page that isn’t here now.');
    expect(mine()).toHaveLength(1);
    fireEvent.click(within(bar()).getByRole('button', { name: 'Rub out' }));
    expect(mine()).toHaveLength(0);
  });
  it('the keyboard: a point goes over the page, Enter writes there', async () => {
    await show();
    take();
    tool('Stop');
    const [hand] = hands();
    hand.focus();
    fireEvent.keyDown(hand, { key: 'ArrowDown' });
    fireEvent.keyDown(hand, { key: 'ArrowRight' });
    fireEvent.keyDown(hand, { key: 'Enter' });
    expect(mine()).toEqual([{ a: 'p|1|0.53,0.2', k: 'stop', f: '1f-ferry.pdf' }]);
  });
  it('is read in Live: whatever draws the pages for me, only to be read', async () => {
    act(() => void writeMarks('song-1', [{ a: 'p|1|0.3,0.3', k: 'breath', f: '1f-ferry.pdf' }]));
    render(
      <PersonalLayerScope song={{ id: 'song-1', band_id: 'band-1', title: 'Ferry Lights', lyrics: '' }} stage>
        <PagesView score={score} songId="song-1" onFail={vi.fn()} />
      </PersonalLayerScope>,
    );
    await waitFor(() => expect(document.querySelector('[data-mark="breath"]')).toBeTruthy());
    expect(document.querySelector('[data-pencil-hand]')).toBeNull();
    cleanup();
    // Nobody else's page: no scope, no marks.
    render(<PagesView score={score} songId="song-1" onFail={vi.fn()} />);
    await waitFor(() => expect(document.querySelector('[data-paper-page]')).toBeTruthy());
    expect(document.querySelector('[data-mark]')).toBeNull();
  });
});

describe('pages of a song with no words and no chart', () => {
  const say = 'These pages stay still while it plays. They can follow the music once the song has its words or a chart.';
  /** With words and no pages yet the menu is there from the start. */
  const menu = () => page().querySelector('[data-way-in]') && menus();
  const setup = async () => {
    menu();
    fireEvent.click(within(page()).getByRole('button', { name: 'My setup' }));
    await screen.findByRole('switch', { name: 'Dark pages' });
  };
  it('My setup says why they don’t follow; who edits the song goes from there to its words', async () => {
    const onEdit = vi.fn();
    await show({ isAdmin: true, onEdit });
    await setup();
    expect(screen.getByText(say)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add lyrics & chords' }));
    await waitFor(() => expect(screen.getByTestId('song-editor').getAttribute('data-editor')).toBe('words'));
  });
  it('a member reads why, with nothing to tap', async () => {
    await show();
    await setup();
    expect(screen.getByText(say)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add lyrics & chords' })).toBeNull();
  });
  it('nothing is said of a song that has its words', async () => {
    const words = show({ song: { ...song, lyrics: '# Verse\nFerry lights' } as Song });
    await waitFor(() => page());
    menu();
    fireEvent.click(await within(page()).findByRole('tab', { name: 'Score' }));
    await words;
    await setup();
    expect(screen.queryByText(say)).toBeNull();
  });
});

describe('the size and the color of the pages', () => {
  it('Page size and Dark pages are in My setup, and the size is in the menu', async () => {
    await show();
    menus();
    fireEvent.click(within(page()).getByRole('button', { name: 'My setup' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Bigger page' }));
    expect(document.querySelector('[data-page-size]')!.textContent).toBe('125%');
    expect(page().querySelector<HTMLElement>('[data-page-box]')!.parentElement!.style.width).toBe('125%');
    fireEvent.click(screen.getByRole('switch', { name: 'Dark pages' }));
    expect(page().querySelector('[data-dark-pages]')).toBeTruthy();
    cleanup();
    // The next time: black still, and as wide as the screen.
    await show();
    expect(page().querySelector('[data-dark-pages]')).toBeTruthy();
    expect(page().querySelector<HTMLElement>('[data-page-box]')!.parentElement!.style.width).toBe('100%');
  });
});

describe('whose a mark on a page is, as on the words', () => {
  it('words the phone’s text size made bigger keep the page’s size, and their line is never shorter than them', async () => {
    const proto = SVGElement.prototype as unknown as { getComputedTextLength?: () => number };
    proto.getComputedTextLength = () => 500;
    try {
      writeMarks('song-1', [{ a: 'p|1|0.2,0.3', k: 'text', f: '1f-ferry.pdf', t: 'soft' }], true);
      await show();
      const words = page().querySelector('[data-paper-page] [data-mark="text"]')!;
      const line = page().querySelector('[data-paper-page] [data-band-line]')!;
      const k = Number(words.getAttribute('transform')?.match(/scale\(([\d.]+)\)/)?.[1] ?? 1);
      expect(k).toBeLessThan(1);
      expect(Number(line.getAttribute('x2')) - Number(line.getAttribute('x1'))).toBeGreaterThanOrEqual(500 * k - 0.01);
    } finally {
      delete proto.getComputedTextLength;
    }
  });
  it('the band’s has a whole line under it, one it didn’t take a broken one, grey, and is never read out as the band’s', async () => {
    const on = (x: number, k: 'breath' | 'text', t?: string) => ({ a: `p|1|${x},0.3`, k, f: '1f-ferry.pdf', ...(t ? { t } : {}) });
    writeMarks('song-1', [on(0.2, 'breath'), { a: 'p|1|0.1,0.6', k: 'draw', f: '1f-ferry.pdf', d: '0.1,0.6 0.3,0.6' }], true);
    writeMarks('song-1', [{ a: 'p|1|0.8,0.3', k: 'stop', f: '1f-ferry.pdf' }]);
    keepRefused('me', { kind: 'marks', songId: 'song-1', band: true, set: { x: on(0.5, 'text', 'soft') } }, 'refused');
    await show();
    const paper = (sel: string) => [...page().querySelectorAll<SVGElement>(`[data-paper-page] ${sel}`)];
    expect(paper('[data-band-line]')).toHaveLength(2);
    for (const l of paper('[data-band-line]')) expect(l).not.toHaveAttribute('stroke-dasharray');
    // A flat stroke by hand: its line stands clear of it, or the two would read as one.
    const stroke = paper('[data-band-ink] [data-mark="draw"]')[0];
    const y = Number(stroke.getAttribute('d')!.match(/[\d.]+/g)![1]);
    const under = paper('[data-band-ink] [data-mark="draw"] ~ [data-band-line]')[0];
    expect(Number(under.getAttribute('y1')) - y).toBeGreaterThanOrEqual(12);
    expect(paper('[data-unsent-line]')).toHaveLength(1);
    expect(paper('[data-unsent-line]')[0]).toHaveAttribute('stroke-dasharray');
    expect(paper('[data-unsent-ink]')[0]).toHaveTextContent('soft');
    expect(paper('[data-unsent-ink]')[0].getAttribute('style')).toContain('--accent-unsent-ink');
    expect(paper('[data-band-ink]')[0]).not.toHaveTextContent('soft');
    const list = (name: string) => within(page()).getByRole('list', { name });
    expect(list('Not sent to the band')).toHaveTextContent('soft');
    expect(list('The band’s marks')).not.toHaveTextContent('soft');
  });
});
