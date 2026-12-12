/**
 * 12-11 review: the keyboard focus ring could not be seen where it mattered. Lime on the lime plan card
 * ("Available in January"), lime on the light cards of Get and Pricing, a pale blue on the light and lime
 * sections of the home, lime under every demo's "Start over" and on the client's white quote page.
 *
 * Every control a keyboard reaches shows a ring with at least 3:1 against the surface it is drawn on
 * (WCAG 2.2 §1.4.11). A control that shows focus another way (the question field lights its whole pill,
 * the stage plot's pieces light their icon) is named below.
 */
import { test, expect } from '@playwright/test';

const PAGES = ['/', '/app/', '/pricing/', '/get/', '/faq/', '/features/money/', '/features/people/', '/features/quotes-contracts/', '/features/devices/', '/features/songs/', '/community/', '/agencies/'];
const OWN_WAY = ['#askq', 'button.spm'];

for (const url of PAGES) {
  test(`${url}: every focus ring can be seen on its surface`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/api/geo', (r) => r.fulfill({ json: { country: null } }));
    await page.addInitScript(() => { localStorage.setItem('bw-site-consent', 'denied'); localStorage.setItem('bw-site-lang', 'no'); });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(url);
    await page.waitForTimeout(900);
    await page.keyboard.press('Tab'); // the page is now in keyboard mode: focus() draws the ring
    const weak = await page.evaluate((own) => {
      const lum = (c: string) => {
        const m = c.match(/[\d.]+/g)!.map(Number);
        const f = (v: number) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
        return [0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]), m[3] ?? 1];
      };
      const surface = (e: Element | null) => {
        for (let n = e; n; n = n.parentElement) { const s = getComputedStyle(n); const [l, a] = lum(s.backgroundColor); if (a > 0.5) return [l, s.backgroundColor] as const; }
        return [0, 'black'] as const;
      };
      const out: string[] = [];
      const all = [...document.querySelectorAll<HTMLElement>('a[href],button,input,select,textarea,summary,[tabindex]:not([tabindex="-1"])')]
        .filter((e) => e.getClientRects().length && !e.closest('[inert]') && getComputedStyle(e).visibility !== 'hidden' && !own.some((s) => e.matches(s)));
      for (const e of all) {
        (e as HTMLElement & { focus(o?: { focusVisible?: boolean }): void }).focus({ focusVisible: true });
        if (document.activeElement !== e) continue;
        const s = getComputedStyle(e), b = getComputedStyle(e, '::before');
        const ring = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 ? s.outlineColor : b.outlineStyle !== 'none' && parseFloat(b.outlineWidth) > 0 ? b.outlineColor : null;
        const name = `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]} “${(e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24)}”`;
        if (!ring) { out.push(`no ring: ${name}`); continue; }
        const [bg, bgc] = surface((parseFloat(s.outlineOffset) || 0) >= 0 ? e.parentElement : e);
        const [r] = lum(ring);
        const ratio = (Math.max(r, bg) + 0.05) / (Math.min(r, bg) + 0.05);
        if (ratio < 3) out.push(`${ratio.toFixed(2)}:1 ${name} (${ring} on ${bgc})`);
      }
      return [...new Set(out)];
    }, OWN_WAY);
    expect(weak).toEqual([]);
  });
}

test('the question field of the home lights its whole pill, in a color seen on the light section', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('bw-site-consent', 'denied'); localStorage.setItem('bw-site-lang', 'no'); });
  await page.goto('/');
  await page.locator('#askq').focus();
  expect(await page.locator('#askq').evaluate((e) => getComputedStyle(e.closest('.ask')!).boxShadow)).toContain('rgb(47, 107, 255)');
});
