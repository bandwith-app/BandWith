import { test, expect, type App } from '../fixtures';

/**
 * Inbox filter row: All · Unread, then Mark all read · Clear.
 *
 * Owner, Duo closed (11-30): the row did not fit, so the filters ran out of
 * their half and "Mark all read" was drawn on top of them: its check sat on
 * the Unread count, and the actions had no gap. The row now wraps: on a narrow
 * screen the actions go to a second line. In every posture and language the
 * four controls keep clear of each other and stay inside the sheet.
 */

interface Box { name: string; left: number; top: number; right: number; bottom: number }

/** The row's controls, and the row itself, read in one frame. */
const readRow = (app: App) =>
  app.page.evaluate(
    ({ all, unread, markAll, clear }) => {
      const box = (name: string, el: Element | null | undefined) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { name, left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      };
      const visible = (el: Element) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };
      const buttons = [...document.querySelectorAll<HTMLButtonElement>('button')].filter(visible);
      const pill = (label: string) => buttons.find((b) => b.hasAttribute('aria-pressed') && (b.textContent || '').trim().startsWith(label));
      const named = (label: string) =>
        buttons.find((b) => (b.getAttribute('aria-label') || (b.textContent || '').trim()) === label);
      const unreadPill = pill(unread);
      const markAllButton = named(markAll);
      const row = unreadPill?.closest('[data-bw-inbox-filters]') ?? null;
      return {
        row: box('row', row),
        controls: [box('All', pill(all)), box('Unread', unreadPill), box('Mark all read', markAllButton), box('Clear', named(clear))],
        // The owner's report, literally: the Unread count and the check of "Mark all read".
        count: box('Unread count', unreadPill?.querySelector('span:last-of-type')),
        check: box('Mark all read check', markAllButton?.querySelector('svg')),
      };
    },
    {
      all: app.t('All'),
      unread: app.t('Unread'),
      markAll: app.t('Mark all read'),
      clear: app.t('Clear all notifications'),
    },
  );

const intersect = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const sameLine = (a: Box, b: Box) => a.top < b.bottom && b.top < a.bottom;
const at = (b: Box) => `${b.name} x ${Math.round(b.left)}..${Math.round(b.right)}, y ${Math.round(b.top)}..${Math.round(b.bottom)}`;

// English, plus the two longest sets of labels. Spanish (the longest) runs on
// every device profile with English; Italian on the full ones.
for (const lang of ['en', 'it', 'es'] as const) {
  test.describe(`inbox filter row (${lang})`, () => {
    test.use({ role: 'admin', lang });

    test(`${lang === 'it' ? '' : '@smoke '}filters and actions never overlap, keep a gap and stay in the sheet`, async ({ app }) => {
      const { page } = app;
      await page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}, \\d`) }).first().click();
      await expect(page.getByRole('button', { name: app.t('Close notifications'), exact: true }).first()).toBeVisible();
      await expect(page.getByRole('button', { name: app.t('Mark all read'), exact: true }).first()).toBeVisible();
      await app.settle();

      const { row, controls, count, check } = await readRow(app);
      expect(row, 'the filter row').not.toBeNull();
      for (const c of controls) expect(c, 'All, Unread, Mark all read and Clear are all on screen').not.toBeNull();
      const boxes = controls as Box[];

      expect(count, 'the Unread count').not.toBeNull();
      expect(check, 'the check of Mark all read').not.toBeNull();
      expect(intersect(count!, check!), `${at(count!)} is under ${at(check!)}`).toBe(false);

      for (let i = 0; i < boxes.length; i++) {
        // Inside the row, so inside the sheet (half a pixel for scaled viewports).
        expect(boxes[i].left, `${at(boxes[i])} starts before the row (${at(row!)})`).toBeGreaterThanOrEqual(row!.left - 0.5);
        expect(boxes[i].right, `${at(boxes[i])} runs past the row (${at(row!)})`).toBeLessThanOrEqual(row!.right + 0.5);
        for (let j = i + 1; j < boxes.length; j++) {
          const [a, b] = [boxes[i], boxes[j]];
          expect(intersect(a, b), `${at(a)} overlaps ${at(b)}`).toBe(false);
          // Side by side: at least 8 px of air between two controls.
          if (sameLine(a, b)) {
            const gap = Math.max(b.left - a.right, a.left - b.right);
            expect(gap, `gap between ${at(a)} and ${at(b)}`).toBeGreaterThanOrEqual(7.5);
          }
        }
      }
      await app.check('Inbox filter row');
    });
  });
}
