import { test, expect } from '../fixtures';
import { DARK_ONLY_SURFACES, ERROR_SURFACES, ERROR_TINTS } from '../../src/test/errorSurfaces';

/**
 * 12-21: errors were written in the light theme's red on the dark sheets
 * (3.4:1). `text-destructive` takes the red that reads on the surface it is on:
 * measured here, in the built styles, on every surface and on one inside another.
 */
const STACKS: string[][] = [
  ...ERROR_SURFACES.map((s) => [s]),
  ...ERROR_SURFACES.filter((s) => s !== 'bg-sheet').map((s) => ['bg-sheet', s]),
  ...ERROR_TINTS.flatMap((t) => [['bg-background', t], ['bg-card', t]]),
  ['bg-sheet', 'bg-sheet-foreground/[0.08]'],
  ['bg-sheet', 'bg-destructive/15'],
  ...DARK_ONLY_SURFACES.flatMap((d) => [['bg-background', `${d === 'dark:bg-white' ? 'bg-black' : 'bg-white'} ${d}`], ['bg-background', `bg-card ${d}`]]),
  ['bg-card', 'bg-sheet'],
  ['bg-surface-inverse', 'bg-card'],
];

for (const mode of ['light', 'dark'] as const) {
  test(`an error reads at 4.5:1 on every surface, ${mode} theme`, async ({ app, page }) => {
    await page.evaluate((m) => document.documentElement.classList.toggle('dark', m === 'dark'), mode);
    await expect(app.page.locator('html')).toHaveClass(mode === 'dark' ? /\bdark\b/ : /^(?!.*\bdark\b)/);
    const low = await page.evaluate((stacks) => {
      const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
      // Painted, so any color syntax and any tint is measured as it is seen.
      const paint = (colors: string[]) => {
        ctx.clearRect(0, 0, 1, 1);
        for (const c of colors) {
          ctx.fillStyle = c;
          ctx.fillRect(0, 0, 1, 1);
        }
        return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
      };
      const lum = (rgb: number[]) => {
        const [r, g, b] = rgb.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const host = document.body.appendChild(document.createElement('div'));
      const out: string[] = [];
      for (const stack of stacks) {
        const bgs: string[] = [];
        let at: HTMLElement = host;
        for (const cls of stack) {
          at = at.appendChild(document.createElement('div'));
          at.className = cls;
          at.style.transition = 'none';
          const c = getComputedStyle(at).backgroundColor;
          if (/rgba\(.*,\s*0\)$/.test(c)) out.push(`${stack.join(' > ')}: ${cls} has no color`);
          bgs.push(c);
        }
        const text = at.appendChild(document.createElement('p'));
        text.className = 'text-destructive';
        text.style.transition = 'none';
        const [hi, lo] = [lum(paint([...bgs, getComputedStyle(text).color])), lum(paint(bgs))].sort((a, b) => b - a);
        const ratio = (hi + 0.05) / (lo + 0.05);
        if (ratio < 4.5) out.push(`${stack.join(' > ')}: ${ratio.toFixed(2)}`);
      }
      host.remove();
      return out;
    }, STACKS);
    expect(low).toEqual([]);
  });
}
