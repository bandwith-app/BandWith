/**
 * Part N (plan live-v2 §6e): What's new, for people who used the app before
 * this release. Cards once, the Academy page, a "New" badge per changed place.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { DOCS_SWITCHES } from '../../../academy/content/switches';
import {
  CURRENT,
  MAX_CARDS,
  MAX_LINES,
  SHIPPED,
  DEMO_ON_KEY,
  demoPreview,
  RELEASES,
  badgeShown,
  cardsSeen,
  isExistingAccount,
  itemsFor,
  markCardsSeen,
  markPlaceSeen,
  shouldShowCards,
  type WhatsNewRelease,
} from '../whatsNew';

/** The release before: flags, grouped lines and the tour's badge are checked on it. */
const LIVE = RELEASES.find((r) => r.id === '2026-12-live-v2')!;
/** 2.1, out since Dec 30. */
const TWO_ONE = RELEASES.find((r) => r.id === '2027-01-app-2-1')!;
/** 2.0, out since Dec 28. */
const TWO = RELEASES.find((r) => r.id === '2027-01-app-2')!;
/** Out since Dec 22: people closed these cards. */
const BEFORE = RELEASES.find((r) => r.id === '2026-12-no-signal')!;
/** 1.1.0, out since Dec 23: the last release with a "New" badge (Add song). */
const TODOS = RELEASES.find((r) => r.id === '2026-12-todos-gear')!;
const NOW = Date.parse('2027-01-03T12:00:00Z');
const OLD = '2026-10-01T10:00:00Z';
/** Made after 2.0 came out: it never had the old version. */
const FRESH = '2027-01-02T10:00:00Z';

beforeEach(() => localStorage.clear());

describe('who gets What\'s new', () => {
  it('an account from before the release: yes; one made after it (it gets the tour): no, not even weeks later', () => {
    expect(isExistingAccount(OLD, CURRENT, NOW)).toBe(true);
    expect(isExistingAccount(FRESH, CURRENT, NOW)).toBe(false);
    // Out, with its day set: not even weeks later.
    expect(isExistingAccount(FRESH, TWO, Date.parse('2027-02-20T12:00:00Z'))).toBe(false);
    expect(isExistingAccount(null, CURRENT, NOW)).toBe(false);
  });

  it('once the release date is set, it decides: made before it, existing', () => {
    const shipped: WhatsNewRelease = { ...CURRENT, shippedAt: '2026-12-05' };
    expect(isExistingAccount('2026-12-04T10:00:00Z', shipped, NOW)).toBe(true);
    expect(isExistingAccount('2026-12-06T10:00:00Z', shipped, NOW)).toBe(false);
  });

  it('band-only items and lines stay out for an account with no band', () => {
    for (const r of RELEASES) {
      const solo = itemsFor(r, { hasBand: false });
      expect(solo.every((i) => !i.bandOnly && (i.lines ?? []).every((l) => !l.bandOnly))).toBe(true);
    }
    expect(itemsFor(BEFORE, { hasBand: false }).map((i) => i.id)).toEqual(['in-front']);
    // With no band, 2.0 is its new look; a release all about a band's things shows no empty card.
    expect(itemsFor(TWO, { hasBand: false }).map((i) => i.id)).toEqual(['new-look']);
    expect(itemsFor(TODOS, { hasBand: false })).toEqual([]);
    expect(shouldShowCards({ userId: 'u6', createdAt: OLD, hasBand: false, tourRunning: false, now: NOW, release: TODOS })).toBe(false);
  });
});

describe('cards follow what is on main and switched on (owner, 29 Nov)', () => {
  const all = Object.fromEntries(Object.keys(SHIPPED).map((k) => [k, true]));
  const none = Object.fromEntries(Object.keys(SHIPPED).map((k) => [k, false]));

  it('the big features first, then one card of smaller things, then the tour; at most 7', () => {
    expect(LIVE.items.map((i) => i.id)).toEqual(['live', 'your-turn', 'practice', 'song-page', 'undo', 'smaller', 'tour']);
    expect(LIVE.items.length).toBeLessThanOrEqual(MAX_CARDS);
  });

  it('a feature not on main has no card, and no line in the smaller things', () => {
    expect(itemsFor(LIVE, { hasBand: true, shipped: none, flags: { live_v2: true, digital_scores: DOCS_SWITCHES.scores } })).toEqual([]);
    const some = itemsFor(LIVE, { hasBand: true, shipped: { 'event-chat-colours': true, 'guided-tour': true } });
    expect(some.map((i) => i.id)).toEqual(['smaller', 'tour']);
    expect(some[0].lines!.map((l) => l.feature)).toEqual(['event-chat-colours']);
  });

  it('the new Live only where the band has live_v2 on', () => {
    const off = itemsFor(LIVE, { hasBand: true, shipped: all, flags: { live_v2: false } });
    const on = itemsFor(LIVE, { hasBand: true, shipped: all, flags: { live_v2: true, digital_scores: DOCS_SWITCHES.scores } });
    expect(off.map((i) => i.id)).not.toContain('live');
    expect(on[0].id).toBe('live');
    expect(on).toHaveLength(LIVE.items.length);
  });

  it('smaller things: at most 6 lines, the rest behind "See all in the Academy"', () => {
    const smaller = itemsFor(LIVE, { hasBand: true, shipped: all }).find((i) => i.id === 'smaller')!;
    const total = LIVE.items.find((i) => i.id === 'smaller')!.lines!.length;
    expect(total).toBeGreaterThan(MAX_LINES);
    expect(smaller.lines).toHaveLength(MAX_LINES);
    expect(smaller.more).toBe(true);
    const few = itemsFor(LIVE, { hasBand: true, shipped: { 'answer-in-reach': true } }).find((i) => i.id === 'smaller')!;
    expect(few.lines).toHaveLength(1);
    expect(few.more).toBe(false);
  });

  it('a badge only on a place whose feature is on main', () => {
    const who = { userId: 'u9', createdAt: OLD, now: NOW, release: LIVE };
    expect(badgeShown('add-song', { ...who, shipped: { 'song-suggestions': false } })).toBe(false);
    expect(badgeShown('add-song', { ...who, shipped: { 'song-suggestions': true } })).toBe(true);
  });
});

describe('this release (2.2): the Band page, songs to practice, marks for everyone, one link, the lock, hold to change song', () => {
  const ON = { hasBand: true, flags: { live_v2: true } };
  it('its cards in order, at most 7, all the band’s; no place carries "New"', () => {
    expect(CURRENT.id).toBe('2027-01-app-2-2');
    expect(CURRENT.items.map((i) => i.id)).toEqual(['band-page', 'ask-practice', 'band-marks', 'one-link', 'live-lock', 'hold-next', 'also-2-2']);
    expect(CURRENT.items.length).toBeLessThanOrEqual(MAX_CARDS);
    expect(itemsFor(CURRENT, ON)).toHaveLength(CURRENT.items.length);
    const also = itemsFor(CURRENT, ON).find((i) => i.id === 'also-2-2')!;
    expect(also.lines).toHaveLength(6);
    expect(also.more).toBe(false);
    // The new Live's own things only where the band has it.
    const off = itemsFor(CURRENT, { hasBand: true, flags: { live_v2: false } });
    expect(off.map((i) => i.id)).not.toContain('hold-next');
    expect(off.find((i) => i.id === 'also-2-2')!.lines!.map((l) => l.title)).not.toContain('The beat light, in the bar');
    expect(itemsFor(CURRENT, { hasBand: false })).toEqual([]);
    const who = { userId: 'u8', createdAt: OLD, now: NOW };
    expect(badgeShown('add-song', who)).toBe(false);
    expect(badgeShown('tour', who)).toBe(false);
    expect(badgeShown('to-practise', who)).toBe(false);
  });

  // One card for everybody: what only some can do says for whom, as in 2.1.
  it('what only admins or only members have says so first', () => {
    const texts = Object.fromEntries(CURRENT.items.flatMap((i) => [[i.title, i.body ?? ''], ...(i.lines ?? []).map((l) => [l.title, l.text])]));
    for (const t of ['Write on a song for everyone', 'One link for the whole band', 'Names for your sets, and Spares', 'Money keeps its list too', 'A new song, from + or from Home']) {
      expect(texts[t], t).toMatch(/^For admins: /);
    }
    expect(texts['The beat light, in the bar']).toMatch(/^For members: /);
  });

  // A card added to a release already out is never seen by who closed its cards: a new release, a new entry.
  it('a release already out keeps the cards it went out with', () => {
    expect(RELEASES.map((r) => r.id)).toEqual(['2027-01-app-2-2', '2027-01-app-2-1', '2027-01-app-2', '2026-12-todos-gear', '2026-12-no-signal', '2026-12-live-v2']);
    expect(TWO_ONE.items.map((i) => i.id)).toEqual(['words-follow', 'count-1234', 'stage-inputs', 'rider-ready', 'gig-day', 'whos-free', 'one-night']);
    expect(TODOS.items.map((i) => i.id)).toEqual(['todos', 'gear-list', 'contract-ready', 'not-needed', 'timed-lyrics', 'pause', 'home-wide']);
    expect(BEFORE.items.map((i) => i.id)).toEqual(['no-signal', 'song-editor', 'one-tap-answer', 'cancel-undo', 'subs-rehearsals', 'in-front']);
    expect(TWO.items.map((i) => i.id)).toEqual(['new-look', 'my-songs', 'song-ready', 'song-writing', 'one-play', 'works-offline', 'also-2-0']);
    const ids = RELEASES.flatMap((r) => r.items.map((i) => i.id)).filter((id) => id !== 'practice');
    expect(new Set(ids).size, 'a card is in one release only').toBe(ids.length);
  });

  it.each([TWO_ONE, TWO, TODOS, BEFORE, LIVE])('who closed the cards of $id gets these once; a new account none', (before) => {
    const who = { userId: 'u8', createdAt: OLD, hasBand: true, tourRunning: false, now: NOW };
    markCardsSeen('u8', before);
    expect(shouldShowCards(who)).toBe(true);
    markCardsSeen('u8');
    expect(shouldShowCards(who)).toBe(false);
    expect(shouldShowCards({ ...who, userId: 'u7', createdAt: FRESH })).toBe(false);
  });
});

describe('the cards: once per release, never over the tour', () => {
  const base = { userId: 'u1', createdAt: OLD, hasBand: true, tourRunning: false, now: NOW };

  it('shown once; after Done or Skip, not again for this release', () => {
    expect(shouldShowCards(base)).toBe(true);
    markCardsSeen('u1');
    expect(cardsSeen('u1')).toBe(true);
    expect(shouldShowCards(base)).toBe(false);
    // Another account on the same phone still gets them.
    expect(shouldShowCards({ ...base, userId: 'u2' })).toBe(true);
  });

  it('a new release shows its own cards again', () => {
    markCardsSeen('u1');
    const next: WhatsNewRelease = { id: 'next', shippedAt: null, items: [{ id: 'x', title: 'X', body: 'Y' }] };
    expect(shouldShowCards({ ...base, release: next })).toBe(true);
  });

  it('not while the guided tour runs, not for a new account, not signed out', () => {
    expect(shouldShowCards({ ...base, tourRunning: true })).toBe(false);
    expect(shouldShowCards({ ...base, createdAt: FRESH })).toBe(false);
    expect(shouldShowCards({ ...base, userId: null })).toBe(false);
  });

  it('off on the demo backend (tests, crawls, captures) unless turned on there', () => {
    expect(shouldShowCards({ ...base, demo: true })).toBe(false);
    const badge = { userId: 'u1', createdAt: OLD, now: NOW, demo: true, release: TODOS };
    expect(badgeShown('add-song', badge)).toBe(false);
    localStorage.setItem(DEMO_ON_KEY, '1');
    expect(shouldShowCards({ ...base, demo: true })).toBe(true);
    expect(badgeShown('add-song', badge)).toBe(true);
  });

  it('"all" on the demo previews every card; never outside the demo', () => {
    expect(demoPreview(true)).toBeNull();
    localStorage.setItem(DEMO_ON_KEY, 'all');
    expect(demoPreview(false)).toBeNull();
    const p = demoPreview(true)!;
    expect(itemsFor(CURRENT, { hasBand: true, ...p })).toHaveLength(CURRENT.items.length);
    expect(shouldShowCards({ ...base, demo: true })).toBe(true);
  });
});

describe('"New" badges', () => {
  const who = { userId: 'u1', createdAt: OLD, now: NOW, release: TODOS };

  it('on a changed place until it is opened, then gone for good', () => {
    expect(badgeShown('add-song', who)).toBe(true);
    markPlaceSeen('u1', 'add-song', TODOS);
    expect(badgeShown('add-song', who)).toBe(false);
  });

  it('none for a new account (everything is new to it)', () => {
    // Made after that release came out.
    expect(badgeShown('add-song', { ...who, createdAt: '2026-12-24T10:00:00Z' })).toBe(false);
  });

  it('a place this release did not change has no badge', () => {
    const none: WhatsNewRelease = { id: 'r', shippedAt: null, items: [{ id: 'x', title: 'X', body: 'Y' }] };
    expect(badgeShown('add-song', { ...who, release: none })).toBe(false);
  });

  it('never throws without storage', () => {
    const get = localStorage.getItem;
    localStorage.getItem = () => {
      throw new Error('blocked');
    };
    expect(() => badgeShown('add-song', who)).not.toThrow();
    localStorage.getItem = get;
  });
});

describe('the list itself', () => {
  it('every release has a unique id and every item a title, a body and unique ids', () => {
    expect(new Set(RELEASES.map((r) => r.id)).size).toBe(RELEASES.length);
    for (const r of RELEASES) {
      expect(new Set(r.items.map((i) => i.id)).size).toBe(r.items.length);
      for (const i of r.items) {
        expect(i.title.length).toBeGreaterThan(3);
        expect((i.body ?? '').length + (i.lines?.length ?? 0)).toBeGreaterThan(0);
        for (const l of i.lines ?? []) expect(l.text.length).toBeGreaterThan(10);
      }
    }
  });
});

describe('in the 5 app languages', () => {
  it('every item of every release has its title and text translated', async () => {
    const { WHATS_NEW_STRINGS } = await import('../i18n/locales/whatsNew');
    for (const l of ['it', 'es', 'fr', 'de', 'pt'] as const) {
      for (const r of RELEASES) {
        for (const i of r.items) {
          const keys = [i.title, i.body, ...(i.lines ?? []).flatMap((x) => [x.title, x.text])].filter((k): k is string => !!k);
          for (const k of keys) expect(WHATS_NEW_STRINGS[l][k], `${l}: ${k}`).toBeTruthy();
        }
      }
      for (const k of ['New', 'New · {step} of {total}', 'Close What’s new', 'What’s new in BandWith', 'See all in the Academy']) {
        expect(WHATS_NEW_STRINGS[l][k], `${l}: ${k}`).toBeTruthy();
      }
    }
  });
});

describe('in step with the Academy', () => {
  it('every item that links a guide points at a real article, and the "whats-new" page lists every item', async () => {
    const { SOURCE } = await import('../../../academy/content/source');
    const articles = new Map(SOURCE.flatMap((m) => m.articles.map((a) => [a.id, a] as const)));
    const page = articles.get('whats-new');
    expect(page, 'academy article whats-new').toBeTruthy();
    const list = page!.body.find((b) => b.type === 'list');
    const listed = list && list.type === 'list' ? list.items.join('\n') : '';
    // Every card on main, or line of the smaller-things card, is listed with
    // its title (in bold), and each listed title is something on main.
    const shown = itemsFor(CURRENT, { hasBand: true, flags: { live_v2: true, my_songs: true, digital_scores: DOCS_SWITCHES.scores } });
    const titles = shown.flatMap((i) => (i.lines ? i.lines.map((l) => l.title) : [i.title]));
    // A card on main has its guide (hub 29 Nov): the PR that ships a feature
    // flips SHIPPED and adds the article and the card's link together.
    for (const i of shown) {
      expect(i.article, `${i.id}: a card on main needs its Academy article`).toBeTruthy();
      expect(articles.has(i.article!), `${i.id} → ${i.article}`).toBe(true);
    }
    for (const t of titles) expect(listed, `whats-new lists "${t}"`).toContain(`**${t}**`);
    const bold = [...listed.matchAll(/^\*\*([^*]+)\*\*/gm)].map((m) => m[1]);
    expect(bold.filter((b) => !titles.includes(b)), 'listed but not on main').toEqual([]);
  });
});
