/**
 * Part N (plan live-v2 §6e): What's new, for people who used the app before
 * this release. Cards once, the Academy page, a "New" badge per changed place.
 */
import { beforeEach, describe, expect, it } from 'vitest';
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
const NOW = Date.parse('2026-12-10T12:00:00Z');
const OLD = '2026-10-01T10:00:00Z';
const FRESH = '2026-12-09T10:00:00Z';

beforeEach(() => localStorage.clear());

describe('who gets What\'s new', () => {
  it('an account from before the release: yes; one made this week (it gets the tour): no', () => {
    expect(isExistingAccount(OLD, CURRENT, NOW)).toBe(true);
    expect(isExistingAccount(FRESH, CURRENT, NOW)).toBe(false);
    expect(isExistingAccount(null, CURRENT, NOW)).toBe(false);
  });

  it('once the release date is set, it decides: made before it, existing', () => {
    const shipped: WhatsNewRelease = { ...CURRENT, shippedAt: '2026-12-05' };
    expect(isExistingAccount('2026-12-04T10:00:00Z', shipped, NOW)).toBe(true);
    expect(isExistingAccount('2026-12-06T10:00:00Z', shipped, NOW)).toBe(false);
  });

  it('band-only items and lines stay out for an account with no band', () => {
    const solo = itemsFor(CURRENT, { hasBand: false });
    expect(solo.every((i) => !i.bandOnly && (i.lines ?? []).every((l) => !l.bandOnly))).toBe(true);
    expect(solo.length).toBeGreaterThan(0);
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
    expect(itemsFor(LIVE, { hasBand: true, shipped: none, flags: { live_v2: true } })).toEqual([]);
    const some = itemsFor(LIVE, { hasBand: true, shipped: { 'event-chat-colours': true, 'guided-tour': true } });
    expect(some.map((i) => i.id)).toEqual(['smaller', 'tour']);
    expect(some[0].lines!.map((l) => l.feature)).toEqual(['event-chat-colours']);
  });

  it('the new Live only where the band has live_v2 on', () => {
    const off = itemsFor(LIVE, { hasBand: true, shipped: all, flags: { live_v2: false } });
    const on = itemsFor(LIVE, { hasBand: true, shipped: all, flags: { live_v2: true } });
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

describe('this release (Dec 22): songs with no signal first, seven cards', () => {
  it('the cards, in order; only Add song carries "New"', () => {
    expect(CURRENT.items.map((i) => i.id)).toEqual(['no-signal', 'song-editor', 'one-tap-answer', 'cancel-undo', 'subs-rehearsals', 'in-front', 'home-wide']);
    expect(itemsFor(CURRENT, { hasBand: true })).toHaveLength(7);
    const who = { userId: 'u8', createdAt: OLD, now: NOW };
    expect(badgeShown('add-song', who)).toBe(true);
    expect(badgeShown('tour', who)).toBe(false);
    expect(badgeShown('to-practise', who)).toBe(false);
  });

  it('who closed the cards of the release before gets these once; a new account none', () => {
    const who = { userId: 'u8', createdAt: OLD, hasBand: true, tourRunning: false, now: NOW };
    markCardsSeen('u8', LIVE);
    markPlaceSeen('u8', 'add-song', LIVE);
    expect(shouldShowCards(who)).toBe(true);
    expect(badgeShown('add-song', who)).toBe(true);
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
    expect(badgeShown('add-song', { userId: 'u1', createdAt: OLD, now: NOW, demo: true })).toBe(false);
    localStorage.setItem(DEMO_ON_KEY, '1');
    expect(shouldShowCards({ ...base, demo: true })).toBe(true);
    expect(badgeShown('add-song', { userId: 'u1', createdAt: OLD, now: NOW, demo: true })).toBe(true);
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
  const who = { userId: 'u1', createdAt: OLD, now: NOW };

  it('on a changed place until it is opened, then gone for good', () => {
    expect(badgeShown('add-song', who)).toBe(true);
    markPlaceSeen('u1', 'add-song');
    expect(badgeShown('add-song', who)).toBe(false);
  });

  it('none for a new account (everything is new to it)', () => {
    expect(badgeShown('add-song', { ...who, createdAt: FRESH })).toBe(false);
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
    const shown = itemsFor(CURRENT, { hasBand: true, flags: { live_v2: true } });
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
