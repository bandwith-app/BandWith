import { beforeEach, describe, expect, it } from 'vitest';
import {
  TOUR_ROLES,
  closeTour,
  finishTour,
  resetTourRun,
  tourAutoStart,
  placeTourCard,
  readTourProgress,
  restartTour,
  saveTourStep,
  tourPending,
  tourRoleFor,
  tourSteps,
  type Rect,
} from '../guidedTour';

const t = (s: string, v?: Record<string, string | number>) =>
  v ? s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? '')) : s;

const inside = (r: Rect, area: Rect) =>
  r.x >= area.x && r.y >= area.y && r.x + r.w <= area.x + area.w && r.y + r.h <= area.y + area.h;
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

describe('guided tour steps', () => {
  it('gives every role 3 to 5 short steps, each anchored to a real control', () => {
    for (const role of TOUR_ROLES) {
      const steps = tourSteps(role, t);
      expect(steps.length, role).toBeGreaterThanOrEqual(3);
      expect(steps.length, role).toBeLessThanOrEqual(5);
      for (const s of steps) {
        expect(s.anchor, `${role}/${s.id}`).toMatch(/^[a-z-]+$/);
        expect(s.title.length, `${role}/${s.id}`).toBeLessThanOrEqual(40);
        expect(s.body.length, `${role}/${s.id}`).toBeLessThanOrEqual(130);
        expect(s.article, `${role}/${s.id}`).toMatch(/^[a-z0-9-]+$/);
      }
    }
  });

  it('ends on a clear first action for each role', () => {
    const last = (r: (typeof TOUR_ROLES)[number]) => tourSteps(r, t).slice(-1)[0].action?.kind;
    expect(last('admin')).toBe('create-gig');
    expect(last('member')).toBe('my-gigs');
    expect(last('deputy')).toBe('answer-request');
    expect(last('solo')).toBe('personal-gig');
    // Only the last step carries the action: the others just point.
    for (const role of TOUR_ROLES) expect(tourSteps(role, t).slice(0, -1).every((s) => !s.action)).toBe(true);
  });

  it('picks the tour for the account', () => {
    expect(tourRoleFor({ hasBand: true, isAdmin: true })).toBe('admin');
    expect(tourRoleFor({ hasBand: true, isAdmin: false })).toBe('member');
    expect(tourRoleFor({ hasBand: false, isAdmin: false, deputyHome: true })).toBe('deputy');
    expect(tourRoleFor({ hasBand: false, isAdmin: false })).toBe('solo');
  });
});

describe('guided tour progress', () => {
  beforeEach(() => {
    localStorage.clear();
    resetTourRun();
  });

  it('is pending on a first run and resumes at the step reached', () => {
    expect(tourPending('admin')).toBe(true);
    expect(readTourProgress('admin').step).toBe(0);
    saveTourStep('admin', 2);
    expect(readTourProgress('admin').step).toBe(2);
    expect(tourPending('admin')).toBe(true);
  });

  it('seen to the end stops it for that role only', () => {
    saveTourStep('member', 1);
    finishTour('member');
    expect(tourPending('member')).toBe(false);
    expect(tourPending('admin')).toBe(true);
    // The old welcome cards' flag: someone who saw them isn't onboarded twice.
    expect(localStorage.getItem('bw-role-tour-seen:member')).toBe('1');
  });

  it('respects the welcome cards already seen on this device', () => {
    localStorage.setItem('bw-role-tour-seen:deputy', '1');
    expect(tourPending('deputy')).toBe(false);
  });

  it('starts again from the first step from Settings', () => {
    saveTourStep('solo', 3);
    finishTour('solo');
    restartTour('solo');
    expect(tourPending('solo')).toBe(true);
    expect(readTourProgress('solo').step).toBe(0);
  });

  it('Skip / close before the end: kept for later, resumed at the same step on the next launch', () => {
    saveTourStep('admin', 2);
    closeTour('admin', 2, 5);
    expect(tourPending('admin')).toBe(true);
    expect(readTourProgress('admin').step).toBe(2);
    // Not again in this run of the app…
    expect(tourAutoStart('admin')).toBe(false);
    // …but on the next launch.
    resetTourRun();
    expect(tourAutoStart('admin')).toBe(true);
  });

  it('stops coming back by itself after three skips (Settings still resumes it)', () => {
    for (let i = 0; i < 3; i++) {
      resetTourRun();
      closeTour('member', 1, 4);
    }
    resetTourRun();
    expect(tourPending('member')).toBe(true);
    expect(tourAutoStart('member')).toBe(false);
    restartTour('member');
    expect(tourAutoStart('member')).toBe(true);
  });

  it('once every step was seen, closing ends it for good', () => {
    closeTour('deputy', 2, 3);
    resetTourRun();
    expect(tourPending('deputy')).toBe(false);
    expect(tourAutoStart('deputy')).toBe(false);
  });

  describe('the tour of an account with no band is for somebody new', () => {
    it('new here: it starts, and comes back where it was left', () => {
      expect(tourAutoStart('solo', { createdAt: new Date().toISOString() })).toBe(true);
      saveTourStep('solo', 1);
      expect(tourAutoStart('solo', { left: true, createdAt: '2025-01-01T00:00:00Z' })).toBe(true);
    });
    it('a band just left: no beginners’ tour over the goodbye', () => {
      expect(tourAutoStart('solo', { left: true })).toBe(false);
    });
    it('any other tour started on this device, or an account from weeks ago on a new one: no', () => {
      expect(tourAutoStart('solo', { createdAt: '2025-01-01T00:00:00Z' })).toBe(false);
      saveTourStep('admin', 0);
      expect(tourAutoStart('solo')).toBe(false);
      // The band's own is another thing: a member made admin gets it.
      expect(tourAutoStart('member', { createdAt: '2025-01-01T00:00:00Z' })).toBe(true);
    });
  });

  it('never says how long a first gig takes', () => {
    const admin = tourSteps('admin', (s) => s);
    expect(admin[admin.length - 1].body).not.toMatch(/minutes/);
  });

  it('clamps a stored step that no longer exists', () => {
    localStorage.setItem('bw-guided-tour:admin', JSON.stringify({ step: 42 }));
    expect(readTourProgress('admin', 5).step).toBe(4);
  });
});

describe('guided tour card placement', () => {
  const card = { w: 340, h: 220 };

  it('phone: sits above a tab in the bottom bar, inside the screen', () => {
    const vp = { w: 390, h: 844 };
    const anchor = { x: 300, y: 770, w: 44, h: 44 };
    const bar = { x: 24, y: 762, w: 342, h: 60 };
    const p = placeTourCard({ viewport: vp, insets: { top: 47, right: 0, bottom: 34, left: 0 }, anchor, bar, card });
    expect(p.side).toBe('above');
    expect(p.y + p.h).toBeLessThanOrEqual(anchor.y - 8);
    expect(inside(p, { x: 0, y: 47, w: 390, h: 844 - 47 - 34 })).toBe(true);
    expect(overlaps(p, anchor)).toBe(false);
  });

  it('closed Duo: beside the rail, never over it', () => {
    const vp = { w: 466, h: 678 };
    const bar = { x: 402, y: 180, w: 48, h: 300 };
    const anchor = { x: 404, y: 300, w: 44, h: 40 };
    const p = placeTourCard({ viewport: vp, insets: NO_INSETS, anchor, bar, card });
    expect(p.side).toBe('start');
    expect(p.x + p.w).toBeLessThanOrEqual(bar.x - 8);
    expect(overlaps(p, bar)).toBe(false);
  });

  it('Duo book: stays in the pane of the control, off the fold', () => {
    const vp = { w: 951, h: 669 };
    const fold = { x: 455, y: 0, w: 40, h: 669 };
    const anchor = { x: 700, y: 600, w: 44, h: 44 };
    const p = placeTourCard({ viewport: vp, insets: { top: 0, right: 70, bottom: 0, left: 0 }, fold, anchor, card });
    expect(p.x).toBeGreaterThanOrEqual(495);
    expect(p.x + p.w).toBeLessThanOrEqual(951 - 70);
    expect(overlaps(p, fold)).toBe(false);
  });

  it('Duo laptop: on the Deck with the control, never across the fold', () => {
    const vp = { w: 669, h: 951 };
    const fold = { x: 0, y: 455, w: 669, h: 40 };
    const bar = { x: 150, y: 860, w: 370, h: 48 };
    const anchor = { x: 300, y: 862, w: 44, h: 44 };
    const p = placeTourCard({ viewport: vp, insets: NO_INSETS, fold, anchor, bar, card });
    expect(p.y).toBeGreaterThanOrEqual(495);
    expect(overlaps(p, fold)).toBe(false);
    expect(overlaps(p, anchor)).toBe(false);
  });

  it('without a control on screen: centred in the pane', () => {
    const p = placeTourCard({ viewport: { w: 390, h: 844 }, insets: NO_INSETS, anchor: null, card });
    expect(p.side).toBe('center');
    expect(Math.round(p.x + p.w / 2)).toBe(195);
  });

  it('a card taller than the room left scrolls instead of leaving the screen', () => {
    const vp = { w: 678, h: 466 };
    const anchor = { x: 600, y: 200, w: 44, h: 40 };
    const bar = { x: 598, y: 60, w: 48, h: 340 };
    const p = placeTourCard({ viewport: vp, insets: NO_INSETS, anchor, bar, card: { w: 340, h: 600 } });
    expect(p.h).toBeLessThanOrEqual(466 - 24);
    expect(inside(p, { x: 0, y: 0, w: 678, h: 466 })).toBe(true);
  });

  it('narrow screens shrink the card to fit with a margin', () => {
    const p = placeTourCard({ viewport: { w: 320, h: 568 }, insets: NO_INSETS, anchor: { x: 20, y: 500, w: 44, h: 44 }, bar: { x: 10, y: 495, w: 300, h: 56 }, card });
    expect(p.w).toBeLessThanOrEqual(320 - 24);
    expect(p.x).toBeGreaterThanOrEqual(12);
  });
});
