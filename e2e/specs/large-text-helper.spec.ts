import { test, expect } from '@playwright/test';
import type { App } from '../fixtures';
import { cutText, largeText } from '../support/largeText';

/** The check for the phone's larger text (support/largeText.ts), on pages made for it. */
const row = (name: string) => `<div style="height:60px;font:16px/20px sans-serif">${name}</div>`;

test('words scrolled away are not under the buttons below; words really under them are', async ({ page }) => {
  await page.setContent(`<div id="pane" style="display:flex;flex-direction:column;height:300px;width:300px">
    <div id="body" style="flex:1;min-height:0;overflow-y:auto">${row('First') + row('Second') + row('Third') + row('Fourth') + row('Fifth') + row('Sixth')}</div>
    <div id="foot" style="height:60px;font:16px/20px sans-serif">Send</div></div>`);
  expect(await cutText(page.locator('#pane'))).toEqual([]);
  await page.locator('#foot').evaluate((el) => { el.style.marginTop = '-60px'; });
  expect(await cutText(page.locator('#pane'))).toEqual([expect.stringContaining('over other words')]);
});

test('a list scrolled down stays where it is when something new is drawn', async ({ page }) => {
  // Sizes that depend on the box around (@container, as in the app): reading them lays the page out while it is small.
  await page.setContent(`<div id="body" style="height:300px;overflow-y:auto">${Array.from({ length: 60 }, (_, i) => `<p style="margin:0;font:16px/20px sans-serif">Song ${i}</p>`).join('')}</div>
    <style>#body { container-type: inline-size } @container (min-width: 1px) { p { color: black } }</style>`);
  await largeText({ page, settle: async () => {} } as unknown as App);
  const body = page.locator('#body');
  const at = await body.evaluate((el) => { el.scrollTop = el.scrollHeight; return el.scrollTop; });
  await page.evaluate(() => document.body.append(Object.assign(document.createElement('p'), { textContent: 'A menu' })));
  await expect.poll(() => page.locator('p', { hasText: 'A menu' }).evaluate((el) => el.style.fontSize)).toBe('32px');
  expect(await body.evaluate((el) => el.scrollTop)).toBe(at);
});
