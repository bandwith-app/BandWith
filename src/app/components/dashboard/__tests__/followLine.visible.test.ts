import { describe, expect, it } from 'vitest';

// The stylesheet as written (CSS imports are stubbed in the test runner).
const FS = 'node:fs';
const readStyle = async (name: string): Promise<string> => {
  const { readFileSync } = (await import(/* @vite-ignore */ FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
  const cwd = (globalThis as unknown as { process: { cwd: () => string } }).process.cwd();
  return readFileSync(`${cwd}/src/styles/${name}`, 'utf8');
};

const readFollowCss = () => readStyle('follow.css');

/** The declarations of the last rule whose selector is exactly `selector`. */
const ruleOf = (css: string, selector: string): string => {
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let body = '';
  for (const m of flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1].split(',').map((s) => s.trim()).includes(selector)) body = m[2];
  }
  return body;
};

const mix = (body: string) => Number(body.match(/background-color:\s*color-mix\(in srgb, var\(--bw-follow\) (\d+)%/)?.[1] ?? 0);

describe('Live: the lyric line being sung is easy to see', () => {
  for (const selector of ['[data-follow-on] [data-line][data-follow-now]', '[data-follow-chords] [data-line][data-follow-now]']) {
    it(`${selector}: a thin lime bar left of the words and a clear background`, async () => {
      const body = ruleOf(await readFollowCss(), selector);
      // A thin bar just left of the words: a shadow outside the line (no padding on lyric lines:
      // inside it would cover the first letter), and no other shadow under it to show through.
      const bar = body.match(/box-shadow:\s*-(\d+)px 0 0 0 var\(--bw-follow\);/);
      expect(bar).not.toBeNull();
      expect(Number(bar![1])).toBeGreaterThanOrEqual(2);
      expect(Number(bar![1])).toBeLessThanOrEqual(4);
      expect(body).not.toMatch(/inset/);
      expect(mix(body)).toBeGreaterThanOrEqual(20);
    });
  }

  it('nothing moves or resizes: no margin, border width or font size on the lit line', async () => {
    const css = await readFollowCss();
    for (const selector of ['[data-follow-on] [data-line][data-follow-now]', '[data-follow-chords] [data-line][data-follow-now]']) {
      expect(ruleOf(css, selector)).not.toMatch(/margin|border-width|font-size|padding/);
    }
  });

  it('a score’s long rest, counted on the light song page: "2/4" in the ink of the page, not lime on lime', async () => {
    const css = await readStyle('song-reading.css');
    expect(ruleOf(css, '.bw-song-reading [data-follow-on] [data-cell][data-follow-now] > .bw-rest-count')).toMatch(/color:\s*inherit/);
  });
});
