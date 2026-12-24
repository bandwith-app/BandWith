import { beforeEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../../index.html?raw';
import { SMALL, WEDDING } from './__fixtures__/siteSetlistCodes';
import {
  SITE_SETLIST_ADDED_KEY,
  SITE_SETLIST_KEY,
  addedSiteSetlists,
  closeSiteSetlistForNow,
  offeredSiteSetlist,
  putOffSiteSetlist,
  rememberAddedSiteSetlist,
  saveSiteProgress,
  captureSiteSetlist,
  forgetSiteSetlistTyped,
  siteAbout,
  siteAboutText,
  SITE_MARK,
  clearSiteSetlist,
  decodeSiteSetlist,
  siteSetlistRows,
  siteTitleKey,
  siteTitles,
  waitingSiteSetlist,
} from './siteSetlist';

/** Base64url of UTF-8, as the site packs it. */
const b64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const code = (v: unknown) => b64(JSON.stringify(v));
const show = (sets: unknown) => [1, 'Band', 'Event', 15, 1, sets];

describe('decodeSiteSetlist', () => {
  it('reads what the site wrote', () => {
    const list = decodeSiteSetlist(SMALL)!;
    expect(list.band).toBe('The Late Trains');
    expect(list.event).toBe('Spring Fair · Montclair');
    expect(list.sets).toHaveLength(1);
    expect(list.sets[0].songs).toEqual([
      { title: 'Superstition', duration: 225, key: 'Eb', bpm: 95, note: 'Count in 2' },
      { title: 'Valerie' },
      { title: 'Caffè Città', key: 'F#m' },
      { title: 'September', duration: 215 },
    ]);
    expect(list.sets[0].encoreAt).toBe(3);
  });

  it('reads the wedding template: three sets, names, targets and breaks', () => {
    const list = decodeSiteSetlist(WEDDING)!;
    expect(list.sets.map((s) => [s.name, s.target, s.rest])).toEqual([['Dinner', 60, 30], ['Dance 1', 45, 15], ['Dance 2', 45, 15]]);
    expect(siteTitles(list).length).toBeGreaterThan(30);
  });

  it.each([
    ['nothing', ''],
    ['not a string', 12],
    ['outside the alphabet', 'abc$%'],
    ['not base64', 'a'],
    ['not JSON', b64('hello')],
    ['another version', code([2, '', '', 0, 0, []])],
    ['an object', code({ __proto__: { polluted: 1 }, sets: [] })],
    ['no songs', code(show([['', 0, 0, []]]))],
    ['sets of the wrong type', code(show('x'))],
    ['too long', 'A'.repeat(300_000)],
    ['deeply nested', b64('['.repeat(90_000))],
  ])('%s: null, never a throw', (_, input) => {
    expect(decodeSiteSetlist(input)).toBeNull();
  });

  it('keeps only what the maker can have made', () => {
    const list = decodeSiteSetlist(
      code(show([['S\u0000et', 'x', -5, [7, null, {}, ['', 1], ['Ok\u202e\u0007 song', 'x', 5, 1e9, {}], 'x'.repeat(500)]], 'junk'])),
    )!;
    const [set] = list.sets;
    expect(set.name).toBe('Set');
    expect(set.target).toBeNull();
    expect(set.rest).toBe(0);
    expect(set.songs[0]).toEqual({ title: 'Ok song' });
    expect(set.songs[1].title).toHaveLength(100);
    expect(set.songs).toHaveLength(2);
  });

  it('caps sets and songs', () => {
    const many = Array.from({ length: 100 }, (_, i) => `Song ${i}`);
    const list = decodeSiteSetlist(code(show(Array.from({ length: 30 }, () => ['', 0, 0, many]))))!;
    expect(list.sets.length).toBeLessThanOrEqual(8);
    expect(list.sets.reduce((n, s) => n + s.songs.length, 0)).toBe(240);
  });

  it('a key named __proto__ changes nothing', () => {
    decodeSiteSetlist(b64('[1,"","",0,0,[{"__proto__":{"polluted":1}}]]'));
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('rows for the app’s setlist', () => {
  it('keeps the order and makes the encore its own set', () => {
    const rows = siteSetlistRows(decodeSiteSetlist(SMALL)!);
    expect(rows.map((r) => [r.song.title, r.set])).toEqual([['Superstition', 1], ['Valerie', 1], ['Caffè Città', 1], ['September', 2]]);
  });

  it('leaves out songs taken off, without leaving a gap in the set numbers', () => {
    const list = decodeSiteSetlist(code(show([['', 0, 0, ['A1']], ['', 0, 0, ['B1', 0, 'C1']]])))!;
    const rows = siteSetlistRows(list, new Set([siteTitleKey('B1'), siteTitleKey('C1')]));
    expect(rows.map((r) => [r.song.title, r.set])).toEqual([['B1', 1], ['C1', 2]]);
  });
});

describe('capture and the waiting list', () => {
  const address = (url: string) => window.history.replaceState(null, '', url);
  beforeEach(() => {
    localStorage.clear();
    address('/');
  });

  it('takes the list off the address and keeps the rest', () => {
    address(`/?start=signup&src=tool-setlist#setlist=${SMALL}`);
    captureSiteSetlist();
    expect(window.location.href).not.toContain('setlist=');
    expect(window.location.search).toBe('?start=signup&src=tool-setlist');
    expect(waitingSiteSetlist()?.list.event).toBe('Spring Fair · Montclair');
    expect(localStorage.getItem(SITE_SETLIST_KEY)).not.toContain(SMALL);
  });

  it('a broken code is taken off too and the list already waiting stays', () => {
    address(`/#setlist=${SMALL}`);
    captureSiteSetlist();
    address('/#setlist=%%%');
    captureSiteSetlist();
    expect(window.location.hash).toBe('');
    expect(waitingSiteSetlist()?.list.band).toBe('The Late Trains');
  });

  it('the newest list wins; the same link again keeps the same entry', () => {
    address(`/#setlist=${SMALL}`);
    captureSiteSetlist();
    const first = waitingSiteSetlist()!.id;
    address(`/#setlist=${SMALL}`);
    captureSiteSetlist();
    expect(waitingSiteSetlist()!.id).toBe(first);
    address(`/#setlist=${WEDDING}`);
    captureSiteSetlist();
    expect(waitingSiteSetlist()!.id).not.toBe(first);
    expect(waitingSiteSetlist()!.list.sets).toHaveLength(3);
  });

  it('forgets it after 30 days', () => {
    address(`/#setlist=${SMALL}`);
    captureSiteSetlist();
    expect(waitingSiteSetlist(Date.now() + 29 * 86_400_000)).not.toBeNull();
    expect(waitingSiteSetlist(Date.now() + 31 * 86_400_000)).toBeNull();
    expect(localStorage.getItem(SITE_SETLIST_KEY)).toBeNull();
  });

  it('is not one of the account’s keys: a sign-out leaves it, using it removes it', () => {
    expect(SITE_SETLIST_KEY.startsWith('bw:')).toBe(false);
    address(`/#setlist=${SMALL}`);
    captureSiteSetlist();
    clearSiteSetlist();
    expect(waitingSiteSetlist()).toBeNull();
  });

  it('storage blocked: no throw, the list still works for this visit', () => {
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    address(`/#setlist=${SMALL}`);
    expect(() => captureSiteSetlist()).not.toThrow();
    expect(window.location.hash).toBe('');
    expect(waitingSiteSetlist()?.list.event).toBe('Spring Fair · Montclair');
    set.mockRestore();
    clearSiteSetlist();
  });

  it('runs before everything else at start-up', async () => {
    const main = (await import('../main.tsx?raw')).default as string;
    expect(main.match(/^import .*$/m)?.[0]).toContain('./lib/siteSetlistCapture');
  });
});

describe('review: the text, the device and the other account', () => {
  const fresh = () => {
    localStorage.clear();
    clearSiteSetlist();
    window.history.replaceState(null, '', `/#setlist=${SMALL}`);
    captureSiteSetlist();
  };

  it('L1: strips the marks that hide in a name and mends half characters', () => {
    const title = 'A\u061cb\u2060c\u00add\ud800';
    expect(decodeSiteSetlist(code(show([['', 0, 0, [title]]])))!.sets[0].songs[0].title).toBe('Abcd\ufffd');
  });

  it('L1: also where the browser has no toWellFormed', () => {
    const proto = String.prototype as { toWellFormed?: unknown };
    const real = proto.toWellFormed;
    delete proto.toWellFormed;
    try {
      expect(decodeSiteSetlist(code(show([['', 0, 0, ['x\udc00y']]])))!.sets[0].songs[0].title).toBe('x\ufffdy');
    } finally {
      proto.toWellFormed = real;
    }
  });

  it('M5: once an account has answered, another one is not offered the list', () => {
    fresh();
    expect(offeredSiteSetlist('b')).not.toBeNull();
    putOffSiteSetlist('a');
    expect(offeredSiteSetlist('a')).not.toBeNull();
    expect(offeredSiteSetlist('b')).toBeNull();
  });

  it('L7: closed once it is offered again, closed twice it waits in Songs & setlists', () => {
    fresh();
    closeSiteSetlistForNow('a');
    expect(waitingSiteSetlist()!.later).toEqual([]);
    expect(offeredSiteSetlist('b')).not.toBeNull();
    closeSiteSetlistForNow('a');
    expect(waitingSiteSetlist()!.later).toEqual(['a']);
  });

  it('M6: an added link is known by its hash, with no titles kept', () => {
    fresh();
    const hash = waitingSiteSetlist()!.hash;
    rememberAddedSiteSetlist(hash, 'band', 'list');
    clearSiteSetlist();
    expect(addedSiteSetlists(hash)).toEqual([{ h: hash, b: 'band', s: 'list' }]);
    expect(localStorage.getItem(SITE_SETLIST_ADDED_KEY)).not.toMatch(/Superstition|Late Trains/);
    window.history.replaceState(null, '', `/#setlist=${SMALL}`);
    captureSiteSetlist();
    expect(waitingSiteSetlist()!.hash).toBe(hash);
    window.history.replaceState(null, '', `/#setlist=${WEDDING}`);
    captureSiteSetlist();
    expect(addedSiteSetlists(waitingSiteSetlist()!.hash)).toEqual([]);
  });

  it('M7: the same link opened again keeps what a save had begun', () => {
    fresh();
    saveSiteProgress(waitingSiteSetlist()!.id, 'band', { setlistId: 's', songIds: { 'x|': '1' } }, 'a');
    window.history.replaceState(null, '', `/#setlist=${SMALL}`);
    captureSiteSetlist();
    expect(waitingSiteSetlist()!.progress.band.setlistId).toBe('s');
  });

  it('the script in index.html takes the code off the address before any other script', () => {
    const page = new DOMParser().parseFromString(indexHtml, 'text/html');
    const first = page.querySelector('script')!;
    expect(first.textContent).toContain('#setlist=');
    localStorage.clear();
    clearSiteSetlist();
    window.history.replaceState(null, '', `/?src=tool-setlist#setlist=${SMALL}`);
    sessionStorage.clear();
    new Function(first.textContent!)();
    expect(window.location.href).not.toContain(SMALL);
    captureSiteSetlist();
    expect(waitingSiteSetlist()!.list.band).toBe('The Late Trains');
    expect((window as { __bwSiteSetlist?: string }).__bwSiteSetlist).toBeUndefined();
  });
});

describe('second review', () => {
  const arrive = () => {
    localStorage.clear();
    sessionStorage.clear();
    clearSiteSetlist();
    window.history.replaceState(null, '', `/?src=tool-setlist#setlist=${SMALL}`);
  };

  it('N9: a reload before the app has taken it loses nothing, and then it is cleared', () => {
    arrive();
    new Function(new DOMParser().parseFromString(indexHtml, 'text/html').querySelector('script')!.textContent!)();
    // The reload: the window is new, the address clean.
    delete (window as { __bwSiteSetlist?: string }).__bwSiteSetlist;
    captureSiteSetlist();
    expect(waitingSiteSetlist()!.list.band).toBe('The Late Trains');
    expect(sessionStorage.length).toBe(0);
  });

  it('N9: blocked session storage does not stop the link', () => {
    arrive();
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      new Function(new DOMParser().parseFromString(indexHtml, 'text/html').querySelector('script')!.textContent!)();
      expect(window.location.href).not.toContain(SMALL);
      captureSiteSetlist();
    } finally {
      set.mockRestore();
    }
    expect(waitingSiteSetlist()!.list.band).toBe('The Late Trains');
  });

  it('N6: typed words and chords leave with their owner, not with anyone else', () => {
    arrive();
    captureSiteSetlist();
    const id = waitingSiteSetlist()!.id;
    saveSiteProgress(id, 'b1', { setlistId: 's', songIds: {}, own: { 'valerie|': { lyrics: 'Lanterns on the pier', chordChart: { sections: [] } as never } } }, 'a');
    forgetSiteSetlistTyped('b');
    expect(waitingSiteSetlist()!.progress.b1.own).toBeDefined();
    forgetSiteSetlistTyped('a');
    expect(waitingSiteSetlist()!.progress.b1).toEqual({ setlistId: 's', songIds: {} });
    expect(localStorage.getItem(SITE_SETLIST_KEY)).not.toContain('Lanterns');
  });

  it('N6: an expired list is removed at start-up', async () => {
    arrive();
    captureSiteSetlist(Date.now() - 31 * 86_400_000);
    expect(localStorage.getItem(SITE_SETLIST_KEY)).not.toBeNull();
    vi.resetModules();
    await import('./siteSetlistCapture');
    expect(localStorage.getItem(SITE_SETLIST_KEY)).toBeNull();
  });

  it('N7: the set lines go once the sets differ, the names stay', () => {
    const about = siteAbout(2, ['The Late Trains'], ['Set 1 · Dinner', 'Set 2 · Encore']);
    expect(about.startsWith(SITE_MARK)).toBe(true);
    expect(siteAboutText(about, 2)).toBe('The Late Trains\nSet 1 · Dinner\nSet 2 · Encore');
    expect(siteAboutText(about, 3)).toBe('The Late Trains');
    expect(siteAboutText(siteAbout(0, [], []), 1)).toBe('');
    expect(siteAboutText('Ours', 1)).toBeNull();
    expect(siteAboutText(null, 1)).toBeNull();
  });
});
