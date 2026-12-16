import { test, expect, type App } from '../fixtures';
import { escapeRe } from '../support/flows';
import { openHub } from '../support/hub';

/**
 * 12-14 (owner): on the "Leave band" sheet, CANCEL was unreadable. The dark sheets
 * are black in both themes, and the outline pill drew in "foreground", which is
 * black in light mode: black on black. "Leave band" in the light theme's red was
 * 3.3:1 on that black too. Every button in a dark sheet reads at 4.5:1 at least,
 * its label and (for an outline pill) its border, in the light theme as in the dark.
 */

const lum = (rgb: number[]) => {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** Each footer button of the open dark sheet: its label color, border color and the sheet's background. */
async function sheetButtons(app: App) {
  const dialog = app.page.getByRole('dialog').filter({ visible: true }).last();
  await expect(dialog).toBeVisible();
  return dialog.evaluate((sheet) => {
    const rgb = (c: string) => (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
    const sheetBg = getComputedStyle(sheet).backgroundColor;
    const bg = rgb(sheetBg);
    // An opaque sheet (a transparent one would read as black and pass anything).
    if (/rgba\(.*,\s*0\)$/.test(sheetBg)) throw new Error(`the sheet has no background: ${sheetBg}`);
    return [...sheet.querySelectorAll('button[data-variant]')].map((b) => {
      const cs = getComputedStyle(b);
      return {
        label: (b.textContent || '').trim(),
        variant: b.getAttribute('data-variant'),
        color: rgb(cs.color),
        border: cs.borderTopWidth !== '0px' ? rgb(cs.borderTopColor) : null,
        bg,
      };
    });
  });
}

async function expectReadable(app: App) {
  const buttons = await sheetButtons(app);
  expect(buttons.length).toBeGreaterThanOrEqual(2);
  for (const b of buttons) {
    expect(contrast(b.color, b.bg), `${b.label} (${b.variant}) label`).toBeGreaterThanOrEqual(4.5);
    if (b.variant === 'outline') {
      expect(b.border, `${b.label}: an outline pill keeps its border`).not.toBeNull();
      expect(contrast(b.border!, b.bg), `${b.label} (${b.variant}) border`).toBeGreaterThanOrEqual(3);
    }
  }
}

/**
 * Opens the "…" menu of a member and waits until it has grown open. The menu opens from height 0
 * (framer-motion, `height: 'auto'`) and its rows slide while it grows; on a busy runner Playwright
 * can find a row "stable" between two slow frames and click it mid-slide: press and release then
 * land on different elements, the browser sends no click to the row, and the sheet never opens
 * (CI 12-16, #657's merge group, ipad-landscape). Framer-motion leaves `height: auto` once done.
 */
async function openMemberMenu(app: App, name: string) {
  await app.page.getByRole('button', { name: app.t('Actions for {name}', { name }) }).filter({ visible: true }).first().click();
  const menu = app.page.getByRole('menu').filter({ visible: true }).last();
  await expect(menu).toBeVisible();
  await expect.poll(() => menu.evaluate((m) => (m.parentElement as HTMLElement).style.height)).toBe('auto');
}

async function openMembers(app: App) {
  await openHub(app);
  await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Members'))} \\(\\d+\\)`) }).first().click();
  await app.settle();
}

for (const mode of ['light', 'dark'] as const) {
  test.describe(`dark sheets, ${mode} theme`, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((m) => localStorage.setItem('bandwith-theme-mode', m), mode);
    });

    test.describe('a member', () => {
      test.use({ role: 'member' });
      test('Leave band: Cancel and Leave band both read on the black sheet', async ({ app }) => {
        await openMembers(app);
        await openMemberMenu(app, 'Leo M.');
        await app.page.getByRole('menuitem', { name: new RegExp(escapeRe(app.t('Leave band'))) }).filter({ visible: true }).first().click();
        await expect(app.page.getByRole('dialog').filter({ visible: true }).last()).toContainText(app.t('Cancel'));
        await expectReadable(app);
      });
    });

    test('an admin, Remove from band: Cancel and Remove both read', async ({ app }) => {
      await openMembers(app);
      await openMemberMenu(app, 'Marta C.');
      await app.page.getByRole('menuitem', { name: new RegExp(`^${escapeRe(app.t('Remove'))}`) }).filter({ visible: true }).first().click();
      await expect(app.page.getByRole('dialog').filter({ visible: true }).last()).toContainText(app.t('Remove from band?'));
      await expectReadable(app);
    });
  });
}
