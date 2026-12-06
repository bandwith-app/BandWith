import { test, expect } from '@playwright/test';
import { settle } from '../support/settle';

/**
 * settle() must not mistake "no frame drawn" for "nothing moving".
 *
 * Release gate 3, N4 (merge queue 12-06, run 47611504617, duo-laptop): with a
 * recording playing, Chat measured its last row 2 px from the mini player.
 * The trace showed why: 1.5 s after the Chat tap the loaded CI runner still had
 * not drawn a frame of Chat (its screencast was still on Calendar), so the
 * tab's entrance (motion springs, driven by requestAnimationFrame) stood
 * still mid-way, rows 22 px low. settle() read the same positions twice,
 * 120 ms apart, and returned; the test scrolled and measured a page still
 * sliding in. Locally, scrolled at 150 ms into the entrance, the same row sat
 * at 670–738 (CI: 669–737); once settled it rests at 647–715.
 *
 * Here frames are held back for a while, as on that runner: a JS-driven
 * animation can't move, and settle() has to wait for frames to come back
 * and the animation to finish.
 */
test('@smoke settle waits for frames: a JS animation frozen by missing frames is not "still"', async ({ page }, info) => {
  test.skip(info.project.name !== 'duo-laptop', 'engine-level check of the shared helper: one profile is enough');
  await page.setContent(`<!doctype html><html><body style="margin:0">
    <button id="box" style="position:absolute;left:20px;top:100px;transform:translateY(40px)">Row</button>
  </body></html>`);
  await page.evaluate(() => {
    const real = window.requestAnimationFrame.bind(window);
    const held: FrameRequestCallback[] = [];
    let holding = true;
    // No frames for 1.2 s: requestAnimationFrame callbacks wait, as when the runner draws nothing.
    window.requestAnimationFrame = (cb) => {
      if (holding) {
        held.push(cb);
        return 0;
      }
      return real(cb);
    };
    setTimeout(() => {
      holding = false;
      held.splice(0).forEach((cb) => real(cb));
    }, 1200);
    // A spring-like entrance driven by requestAnimationFrame (motion's springs): 40 px → 0 in 500 ms.
    const box = document.getElementById('box')!;
    let start = 0;
    const step = (t: number) => {
      if (!start) start = t;
      const k = Math.min(1, (t - start) / 500);
      box.style.transform = `translateY(${Math.round(40 * (1 - k))}px)`;
      if (k < 1) window.requestAnimationFrame(step);
    };
    window.requestAnimationFrame(step);
  });
  await settle(page);
  // Settled means the entrance is over: the row at its resting place, not frozen 40 px low.
  expect(await page.locator('#box').evaluate((b) => getComputedStyle(b).transform)).toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
});
