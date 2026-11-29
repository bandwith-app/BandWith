/**
 * Part N (plan live-v2 §6e): What's new, for people who used the app before
 * this release. Cards once, the Academy page, a "New" badge per changed place.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  CURRENT,
  DEMO_ON_KEY,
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

  it('band-only items stay out for an account with no band', () => {
    const solo = itemsFor(CURRENT, { hasBand: false });
    expect(solo.every((i) => !i.bandOnly)).toBe(true);
    expect(solo.length).toBeGreaterThan(0);
    expect(itemsFor(CURRENT, { hasBand: true })).toHaveLength(CURRENT.items.length);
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
    expect(badgeShown('tour', { userId: 'u1', createdAt: OLD, now: NOW, demo: true })).toBe(false);
    localStorage.setItem(DEMO_ON_KEY, '1');
    expect(shouldShowCards({ ...base, demo: true })).toBe(true);
    expect(badgeShown('tour', { userId: 'u1', createdAt: OLD, now: NOW, demo: true })).toBe(true);
  });
});

describe('"New" badges', () => {
  const who = { userId: 'u1', createdAt: OLD, now: NOW };

  it('on a changed place until it is opened, then gone for good', () => {
    expect(badgeShown('add-song', who)).toBe(true);
    markPlaceSeen('u1', 'add-song');
    expect(badgeShown('add-song', who)).toBe(false);
    expect(badgeShown('tour', who)).toBe(true);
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
    expect(() => badgeShown('tour', who)).not.toThrow();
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
        expect(i.body.length).toBeGreaterThan(10);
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
          expect(WHATS_NEW_STRINGS[l][i.title], `${l}: ${i.title}`).toBeTruthy();
          expect(WHATS_NEW_STRINGS[l][i.body], `${l}: ${i.body}`).toBeTruthy();
        }
      }
      for (const k of ['New', 'New · {step} of {total}', 'Close What’s new', 'What’s new in BandWith']) {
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
    for (const i of CURRENT.items) {
      if (i.article) expect(articles.has(i.article), `${i.id} → ${i.article}`).toBe(true);
      expect(listed, `whats-new lists "${i.title}"`).toContain(`**${i.title}**`);
    }
  });
});
