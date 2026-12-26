import { test, expect } from '../fixtures';

/**
 * Dec 26: "Accept the quote" is the most important button we give a band's client. A thumb does what this
 * does: the bar's small "Accept" goes to the form, the name is typed, the box ticked, and the lime button
 * lies under the finger from edge to edge, whatever else the page does. Real taps, never a click by script.
 */
test.describe('The client accepts with a thumb', () => {
  test.use({ autoOpen: false });

  test('from the bar to the name, the tick and the lime button @smoke', async ({ app }) => {
    test.skip(!(await app.page.evaluate(() => matchMedia('(pointer: coarse)').matches)), 'a thumb needs a touch screen');
    const { page } = app;
    await page.goto('/quote.html?t=demo');
    const accept = page.getByRole('button', { name: 'Accept the quote', exact: true });
    const bar = page.getByTestId('action-bar');
    await expect(accept).toBeVisible();
    const middle = async (l: typeof accept) => {
      const box = (await l.boundingBox())!;
      return [box.x + box.width / 2, box.y + box.height / 2] as const;
    };
    const go = bar.getByRole('button');
    // Beside each other on a wide screen, the form is there from the start and the bar isn't.
    if (await go.isVisible()) await page.touchscreen.tap(...(await middle(go)));
    // Gone for the keyboard and for a screen reader too, once the form is on screen.
    await expect(go).toBeHidden();
    const name = page.locator('#acc-name');
    // As tall as what a phone's keyboard leaves.
    const size = page.viewportSize()!;
    await name.fill('Rachel Kim');
    if (size.height > 600) await page.setViewportSize({ width: size.width, height: size.height - 300 });
    await page.locator('.check label').scrollIntoViewIfNeeded();
    await page.touchscreen.tap(...(await middle(page.locator('.check label'))));
    await expect(page.locator('#acc-check')).toBeChecked();
    await accept.scrollIntoViewIfNeeded();
    const box = (await accept.boundingBox())!;
    const missed = await page.evaluate(({ x, y, width, height }) => {
      const out: string[] = [];
      for (const fx of [0.05, 0.25, 0.5, 0.75, 0.95])
        for (const fy of [0.15, 0.5, 0.85]) {
          const el = document.elementFromPoint(x + width * fx, y + height * fy);
          if (!el?.closest('.btn.acc')) out.push(`${fx},${fy}: ${el?.tagName}`);
        }
      return out;
    }, box);
    expect(missed, 'something lies over the lime button').toEqual([]);
    await page.touchscreen.tap(...(await middle(accept)));
    await expect(page.getByText('Accepted. Thank you!').first()).toBeVisible();
  });
});
