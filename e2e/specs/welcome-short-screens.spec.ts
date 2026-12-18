import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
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
      out[name] = [
        s.display,
        s.fontSize,
        s.lineHeight,
        s.rowGap,
        s.columnGap,
        s.paddingTop,
        s.paddingRight,
        s.paddingBottom,
        s.paddingLeft,
        s.marginTop,
        s.maxWidth,
        ...[r.x, r.y, r.width, r.height].map((n) => n.toFixed(2)),
      ].join(' ');
    }
    cta.querySelectorAll('button').forEach((b, i) => {
      const r = b.getBoundingClientRect();
      const s = getComputedStyle(b);
      out[`button${i}`] = [s.whiteSpace, s.fontSize, s.textAlign, s.minHeight, s.paddingTop, ...[r.x, r.y, r.width, r.height].map((n) => n.toFixed(2))].join(' ');
    });
    return out;
  });
}

/**
 * Everywhere but the Duo, Welcome is exactly origin/main.
 *
 * The fix changes two things: WelcomeScreen.tsx gains class names (hooks for
 * the stylesheet, no style of their own) and welcome-short.css. So Welcome is
 * origin/main wherever no rule of welcome-short.css and no rule on those new
 * class names applies. The test proves it in the same browser, with the same
 * fonts: it measures Welcome, takes every such rule out of the page, and
 * measures again; sizes, places and pixels must not move.
 *
 * (Until 12-17 the reference was a table of sizes read on a Mac. On the Linux
 * runner the display font falls back to another face: the lockup is 25 tall
 * instead of 24 and on 375 wide the headline breaks on 5 lines, with or
 * without the fix. The table compared fonts, not the fix.)
 */

/** The class names the fix adds to WelcomeScreen.tsx (`bw-welcome-cta` was already there, for onboarding-desktop.css). */
const NEW_HOOKS = [
  'bw-welcome-body',
  'bw-welcome-brand',
  'bw-welcome-dots',
  'bw-welcome-text',
  'bw-welcome-title',
  'bw-welcome-lede',
  'bw-welcome-features',
];
const HOOK = `\\.(?:${NEW_HOOKS.join('|')})(?![\\w-])`;
/** A rule of the fix: on a new class name, or on Welcome under the Duo's system column. */
const isFixRule = (selector: string) => new RegExp(HOOK).test(selector) || (/data-bw-rail/.test(selector) && /\.bw-welcome(?![\w-])/.test(selector));

test('welcome-short.css holds only Duo rules: every selector needs the Duo system column', () => {
  const source = readFileSync(fileURLToPath(new URL('../../src/app/components/onboarding/welcome-short.css', import.meta.url)), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  );
  // Nothing global: no @font-face, @keyframes, @import, @layer, @property.
  expect(source.match(/@[\w-]+/g)?.filter((a) => a !== '@media') ?? []).toEqual([]);
  const selectors = [...source.matchAll(/([^{};]+)\{/g)]
    .map((m) => m[1].trim())
    .filter((s) => !s.startsWith('@'))
    .flatMap((s) => s.split(','))
    .map((s) => s.trim());
  expect(selectors.length).toBeGreaterThan(10);
  for (const s of selectors) {
    expect(s.startsWith(':root[data-bw-rail'), `"${s}" applies only with the Duo's system column`).toBe(true);
    expect(isFixRule(s), `"${s}" is taken out by the check below`).toBe(true);
  }
});

/** Takes every rule of the fix out of the page; returns how many. */
async function removeFixRules(app: App) {
  return app.page.evaluate(
    ({ hook }) => {
      const isFix = (s: string) => new RegExp(hook).test(s) || (/data-bw-rail/.test(s) && /\.bw-welcome(?![\w-])/.test(s));
      let removed = 0;
      const prune = (owner: CSSStyleSheet | CSSGroupingRule) => {
        for (let i = owner.cssRules.length - 1; i >= 0; i--) {
          const rule = owner.cssRules[i];
          if (rule instanceof CSSStyleRule) {
            if (isFix(rule.selectorText)) {
              owner.deleteRule(i);
              removed++;
            }
          } else if (rule instanceof CSSGroupingRule) prune(rule);
        }
      };
      for (const sheet of document.styleSheets) {
        try {
          prune(sheet);
        } catch {
          // A stylesheet from another origin (web fonts): not ours, and not readable.
        }
      }
      return removed;
    },
    { hook: HOOK },
  );
}

/** Welcome measured and drawn as it is, then without the rules of the fix. */
async function withAndWithoutFix(app: App) {
  await openWelcome(app);
  await app.page.evaluate(() => document.fonts.ready.then(() => undefined));
  const shot = () => app.page.screenshot({ animations: 'disabled', caret: 'hide' });
  const before = { layout: await snapshot(app), pixels: await shot() };
  const removed = await removeFixRules(app);
  // The page draws again without them.
  await app.page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const after = { layout: await snapshot(app), pixels: await shot() };
  const dir = process.env.WELCOME_SHOTS;
  if (dir) {
    const v = app.page.viewportSize();
    const name = `${test.info().project.name}-${v?.width}x${v?.height}`;
    writeFileSync(`${dir}/${name}-with-fix.png`, before.pixels);
    writeFileSync(`${dir}/${name}-without-fix.png`, after.pixels);
  }
  return { before, after, removed };
}

const UNCHANGED = [
  { name: 'a 375×667 phone (iPhone SE)', width: 375, height: 667, project: 'phone-portrait' },
  { name: 'a 390×844 phone', width: 390, height: 844, project: 'phone-portrait' },
  { name: 'a phone held sideways', width: 844, height: 390, project: 'phone-landscape' },
  { name: 'an Android phone', width: 412, height: 915, project: 'android' },
  { name: 'an iPad held sideways', width: 1210, height: 834, project: 'ipad-landscape' },
  { name: 'an upright iPad', width: 834, height: 1210, project: 'ipad-portrait' },
] as const;

for (const size of UNCHANGED) {
  test.describe(size.name, () => {
    test.use({ viewport: { width: size.width, height: size.height }, screen: { width: size.width, height: size.height } });
    test('@smoke Welcome is exactly as on origin/main', async ({ app }) => {
      test.skip(test.info().project.name !== size.project, `the ${size.project} profile`);
      const { before, after, removed } = await withAndWithoutFix(app);
      expect(await app.page.evaluate(() => document.documentElement.hasAttribute('data-bw-rail')), 'no Duo system column here').toBe(false);
      // The rules were in the page (the check is not empty)...
      expect(removed, 'rules of welcome-short.css found in the page').toBeGreaterThan(10);
      // ...and none of them changed anything.
      expect(before.layout, 'every size and place as without the fix').toEqual(after.layout);
      expect(before.pixels.equals(after.pixels), 'every pixel as without the fix').toBe(true);
    });
  });
}

/** The same check on the short Duo postures does see the fix: it is not blind. */
test('@smoke Duo: the check above sees the fix where it applies', async ({ app }) => {
  test.skip(!['duo-closed', 'duo-closed-landscape', 'duo-book'].includes(test.info().project.name), 'the short Duo postures');
  const { before, after } = await withAndWithoutFix(app);
  expect(before.layout).not.toEqual(after.layout);
});
