import { test, expect, type App } from '../fixtures';

/**
 * Welcome (signed out) on the iPhone Duo: every element, every button on the
 * screen, nothing under the camera.
 *
 * Owner report 12-17: on the closed Duo (cover display 466×678, home
 * indicator 34 below) Welcome was taller than the screen, so "Join my band
 * (invite or email)" sat cut off at the bottom edge. The page scrolled, but
 * nothing said so: it looked broken. The Duo as a book and the closed Duo
 * turned had the same problem.
 *
 * Owner rules (12-17): keep every element (lockup, dots, headline, line, the
 * four pills, the buttons), only arrange them better on the Duo; the headline
 * breaks as before and never runs under the clock / camera block; everywhere
 * else Welcome stays exactly as it was
 * (src/app/components/onboarding/welcome-short.css).
 */

test.use({ autoOpen: false });

const DUO = ['duo-closed', 'duo-closed-landscape', 'duo-book', 'duo-laptop', 'duo-open'];

/** Signed out: the app opens on Welcome. */
async function openWelcome(app: App) {
  await app.page.addInitScript(() => {
    try {
      localStorage.removeItem('bw-demo-session');
    } catch {
      /* storage blocked */
    }
  });
  await app.page.goto('/');
  await expect(app.page.getByRole('button', { name: app.t('Join my band (invite or email)'), exact: true })).toBeVisible();
  await app.settle();
}

/** Every element and button of Welcome, and whether anything would have to scroll. */
async function measure(app: App) {
  return app.page.evaluate(() => {
    // The parts by structure (not by the class names of this fix), as in `snapshot`.
    const root = document.querySelector('.bw-welcome') as HTMLElement;
    const body = root.firstElementChild as HTMLElement;
    const [brand, dots, text, cta] = [...body.children] as HTMLElement[];
    const [title, lede, features] = [...text.children] as HTMLElement[];
    const css = getComputedStyle(document.documentElement);
    // The home indicator (iOS): the buttons stay above it.
    const safeBottom = parseFloat(css.getPropertyValue('--safe-bottom')) || 0;
    const buttons = [...cta.querySelectorAll<HTMLElement>('button')].map((b) => {
      const r = b.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, Math.min(r.top + r.height / 2, innerHeight - 1));
      return {
        name: (b.getAttribute('aria-label') || b.textContent || '').trim(),
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
        onTop: !!hit && b.contains(hit),
        // The label and its icon stay inside the pill.
        spills: [...b.querySelectorAll('*')].some((c) => {
          const k = c.getBoundingClientRect();
          return k.width > 0 && (k.left < r.left - 1 || k.right > r.right + 1 || k.top < r.top - 1 || k.bottom > r.bottom + 1);
        }),
      };
    });
    // The screen and every box around it fit without scrolling.
    const scrolls: string[] = [];
    for (let el: HTMLElement | null = root; el; el = el.parentElement) {
      if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY))
        scrolls.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${el.scrollHeight}/${el.clientHeight}`);
    }
    const doc = document.scrollingElement!;
    if (doc.scrollHeight > innerHeight + 1) scrolls.push(`document ${doc.scrollHeight}/${innerHeight}`);
    const box = (el: HTMLElement) => el.getBoundingClientRect();
    const inView = (el: HTMLElement) => {
      const r = box(el);
      return (
        getComputedStyle(el).visibility !== 'hidden' &&
        r.height > 0 &&
        r.width > 0 &&
        r.top >= -0.5 &&
        r.bottom <= innerHeight - safeBottom + 0.5 &&
        r.right <= innerWidth + 0.5
      );
    };
    // Lines of the headline: as many as before (4: YOUR MUSIC, / YOUR / SCHEDULE, / YOUR WAY.).
    const range = document.createRange();
    range.selectNodeContents(title);
    const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
    const overlap = (a: DOMRect, b: DOMRect) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    const parts = [brand, dots, title, lede, features, cta].map(box);
    const collide = parts.some((a, i) => parts.some((b, j) => j > i && overlap(a, b)));
    return {
      vw: innerWidth,
      vh: innerHeight,
      safeBottom,
      buttons,
      scrolls,
      titleLines: lines,
      titleBox: box(title).toJSON() as { left: number; top: number; right: number; bottom: number },
      // A word of the headline wider than its column runs out of it.
      titleOverflow: title.scrollWidth - title.clientWidth,
      collide,
      shown: { brand: inView(brand), dots: inView(dots), title: inView(title), lede: inView(lede), features: inView(features) },
    };
  });
}

async function expectEverythingFits(app: App, where: string) {
  const m = await measure(app);
  expect(m.shown, `${where}: every element is on the screen (nothing hidden)`).toEqual({
    brand: true,
    dots: true,
    title: true,
    lede: true,
    features: true,
  });
  expect(m.buttons.length, `${where}: Get started, Sign in, Join my band (and Enter demo here)`).toBeGreaterThanOrEqual(3);
  for (const b of m.buttons) {
    expect(b.top, `${where}: "${b.name}" starts on the screen`).toBeGreaterThanOrEqual(0);
    expect(b.bottom, `${where}: "${b.name}" ends above the bottom edge (${m.vh} − ${m.safeBottom})`).toBeLessThanOrEqual(
      m.vh - m.safeBottom + 0.5,
    );
    expect(b.left, `${where}: "${b.name}" inside the width`).toBeGreaterThanOrEqual(0);
    expect(b.right, `${where}: "${b.name}" inside the width`).toBeLessThanOrEqual(m.vw + 0.5);
    expect(b.onTop, `${where}: "${b.name}" is what a tap there reaches`).toBe(true);
    expect(b.spills, `${where}: "${b.name}" keeps its label inside`).toBe(false);
  }
  expect(m.scrolls, `${where}: nothing has to scroll to reach the buttons`).toEqual([]);
  // Upright and as a book it broke on 4 lines before: it still does.
  if (['duo-closed', 'duo-book'].includes(test.info().project.name))
    expect(m.titleLines, `${where}: the headline breaks as before, on 4 lines`).toBe(4);
  expect(m.titleOverflow, `${where}: the headline stays in its column`).toBeLessThanOrEqual(1);
  expect(m.collide, `${where}: nothing sits on anything else`).toBe(false);
  await app.check(where);
  return m;
}

test('@smoke Duo: every element and every button on the screen, without scrolling', async ({ app }) => {
  test.skip(!DUO.includes(test.info().project.name), 'the iPhone Duo (elsewhere Welcome is unchanged: see below)');
  await openWelcome(app);
  await expectEverythingFits(app, `Welcome on ${test.info().project.name}`);
});

/**
 * The clock / camera block of the closed iPhone Duo as its simulator reports
 * it (iOS 27.2): 84 × 174 pt, taller than the profile's 82.
 */
const DUO_CLOSED_BLOCK = { x: 382, y: 0, w: 84, h: 174, edge: 'right' as const };

test('@smoke Duo closed: the headline never runs under the camera', async ({ app }) => {
  test.skip(test.info().project.name !== 'duo-closed', 'the closed Duo, upright');
  await openWelcome(app);
  await app.page.evaluate((status) => {
    const w = window as unknown as { __bwApplyRegions: (r: unknown) => void; __bwRegions: object };
    w.__bwApplyRegions({ ...w.__bwRegions, status, viewport: { w: window.innerWidth, h: window.innerHeight } });
  }, DUO_CLOSED_BLOCK);
  await app.settle();
  const m = await measure(app);
  const s = DUO_CLOSED_BLOCK;
  const t = m.titleBox;
  const over = Math.min(t.right, s.x + s.w) - Math.max(t.left, s.x) > 1 && Math.min(t.bottom, s.y + s.h) - Math.max(t.top, s.y) > 1;
  expect(
    over,
    `the headline's box (x ${Math.round(t.left)}..${Math.round(t.right)}, y ${Math.round(t.top)}..${Math.round(t.bottom)}) clears the camera block`,
  ).toBe(false);
  // Still every element and every button.
  await expectEverythingFits(app, 'Welcome on the closed Duo, simulator camera block');
});

/** The computed sizes and the place of every part of Welcome. */
async function snapshot(app: App) {
  return app.page.evaluate(() => {
    const root = document.querySelector('.bw-welcome') as HTMLElement;
    const body = root.firstElementChild as HTMLElement;
    const [brand, dots, text, cta] = [...body.children] as HTMLElement[];
    const [title, lede, features] = [...text.children] as HTMLElement[];
    const out: Record<string, string> = {};
    for (const [name, el] of Object.entries({ body, brand, dots, text, title, lede, features, cta })) {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      out[name] = [s.display, s.fontSize, s.rowGap, s.paddingTop, s.paddingBottom, s.maxWidth, ...[r.x, r.y, r.width, r.height].map(Math.round)].join(' ');
    }
    cta.querySelectorAll('button').forEach((b, i) => {
      const r = b.getBoundingClientRect();
      const s = getComputedStyle(b);
      out[`button${i}`] = [s.whiteSpace, s.fontSize, ...[r.x, r.y, r.width, r.height].map(Math.round)].join(' ');
    });
    return out;
  });
}

/**
 * Everywhere else, exactly origin/main (fcf31db62): read from that build with
 * `WELCOME_SNAPSHOT=1` (the demo build: Enter demo is the last button).
 */
const ORIGIN_MAIN: Record<string, Record<string, string>> = {
  '375x667': {
    body: 'flex 16px 24px 16px 16px none 0 0 375 774',
    brand: 'block 16px normal 0px 0px none 16 16 343 24',
    dots: 'flex 16px 6px 0px 0px none 16 64 343 26',
    text: 'flex 16px 24px 0px 0px none 16 114 343 380',
    title: 'block 56px normal 0px 0px none 16 114 343 197',
    lede: 'block 18px normal 0px 0px 340px 16 335 340 73',
    features: 'flex 16px 6px 0px 0px none 16 432 343 62',
    cta: 'flex 16px 12px 0px 0px none 16 518 343 240',
    button0: 'nowrap 14px 16 518 343 56',
    button1: 'nowrap 14px 16 586 343 56',
    button2: 'nowrap 14px 16 654 343 56',
    button3: 'nowrap 12px 16 722 343 36',
  },
  '390x844': {
    body: 'flex 16px 24px 16px 16px none 0 0 390 844',
    brand: 'block 16px normal 0px 0px none 16 16 358 24',
    dots: 'flex 16px 6px 0px 0px none 16 64 358 26',
    text: 'flex 16px 24px 0px 0px none 16 114 358 380',
    title: 'block 56px normal 0px 0px none 16 114 358 197',
    lede: 'block 18px normal 0px 0px 340px 16 335 340 73',
    features: 'flex 16px 6px 0px 0px none 16 432 358 62',
    cta: 'flex 16px 12px 0px 0px none 16 588 358 240',
    button0: 'nowrap 14px 16 588 358 56',
    button1: 'nowrap 14px 16 656 358 56',
    button2: 'nowrap 14px 16 724 358 56',
    button3: 'nowrap 12px 16 792 358 36',
  },
  '844x390': {
    body: 'flex 16px 24px 16px 16px none 0 0 844 642',
    brand: 'block 16px normal 0px 0px none 16 16 812 24',
    dots: 'flex 16px 6px 0px 0px none 16 64 812 26',
    text: 'flex 16px 24px 0px 0px none 16 114 812 248',
    title: 'block 56px normal 0px 0px none 16 114 812 99',
    lede: 'block 18px normal 0px 0px 340px 16 237 340 73',
    features: 'flex 16px 6px 0px 0px none 16 333 812 28',
    cta: 'flex 16px 12px 0px 0px none 16 386 812 240',
    button0: 'nowrap 14px 16 386 812 56',
    button1: 'nowrap 14px 16 454 812 56',
    button2: 'nowrap 14px 16 522 812 56',
    button3: 'nowrap 12px 16 590 812 36',
  },
  '1210x834': {
    body: 'flex 16px 24px 16px 16px none 490 0 720 834',
    brand: 'block 16px normal 0px 0px none 506 16 688 24',
    dots: 'flex 16px 6px 0px 0px none 506 64 688 26',
    text: 'flex 16px 24px 0px 0px none 506 114 688 248',
    title: 'block 56px normal 0px 0px none 506 114 688 99',
    lede: 'block 18px normal 0px 0px 340px 506 237 340 73',
    features: 'flex 16px 6px 0px 0px none 506 333 688 28',
    cta: 'flex 16px 12px 0px 0px none 506 578 688 240',
    button0: 'nowrap 14px 506 578 688 56',
    button1: 'nowrap 14px 506 646 688 56',
    button2: 'nowrap 14px 506 714 688 56',
    button3: 'nowrap 12px 506 782 688 36',
  },
  '834x1210': {
    body: 'flex 16px 24px 16px 16px none 0 0 834 1210',
    brand: 'block 16px normal 0px 0px none 16 16 802 24',
    dots: 'flex 16px 6px 0px 0px none 16 64 802 26',
    text: 'flex 16px 24px 0px 0px none 16 114 802 248',
    title: 'block 56px normal 0px 0px none 16 114 802 99',
    lede: 'block 18px normal 0px 0px 340px 16 237 340 73',
    features: 'flex 16px 6px 0px 0px none 16 333 802 28',
    cta: 'flex 16px 12px 0px 0px none 16 954 802 240',
    button0: 'nowrap 14px 16 954 802 56',
    button1: 'nowrap 14px 16 1022 802 56',
    button2: 'nowrap 14px 16 1090 802 56',
    button3: 'nowrap 12px 16 1158 802 36',
  },
};

const UNCHANGED = [
  { name: 'a 375×667 phone (iPhone SE)', key: '375x667', width: 375, height: 667, project: 'phone-portrait' },
  { name: 'a 390×844 phone', key: '390x844', width: 390, height: 844, project: 'phone-portrait' },
  { name: 'a phone held sideways', key: '844x390', width: 844, height: 390, project: 'phone-landscape' },
  { name: 'an iPad held sideways', key: '1210x834', width: 1210, height: 834, project: 'ipad-landscape' },
  { name: 'an upright iPad', key: '834x1210', width: 834, height: 1210, project: 'ipad-portrait' },
] as const;

for (const size of UNCHANGED) {
  test.describe(size.name, () => {
    test.use({ viewport: { width: size.width, height: size.height }, screen: { width: size.width, height: size.height } });
    test('@smoke Welcome is exactly as on origin/main', async ({ app }) => {
      test.skip(test.info().project.name !== size.project, `the ${size.project} profile`);
      await openWelcome(app);
      const now = await snapshot(app);
      if (process.env.WELCOME_SNAPSHOT) console.log(`SNAPSHOT ${JSON.stringify(size.key)}: ${JSON.stringify(now)},`);
      expect(now).toEqual(ORIGIN_MAIN[size.key]);
    });
  });
}
