/**
 * 2.0, "one system": real words are never under 12 px, and no screen has a small size of its own.
 * Smaller only where the thing drawn is not a word to read (a number in a dot, a note's "3"), and each is
 * listed here with its reason. A new one: use `bw-label-xs` (12 px), or write here why it can't be.
 */
import { describe, expect, it } from 'vitest';

const LEAST = 12;

const SOURCES = import.meta.glob<string>(['/src/app/**/*.{ts,tsx}', '!/src/app/**/__tests__/**', '!/src/app/**/*.test.*'], { query: '?raw', import: 'default', eager: true });

/** `file` → how many small sizes it may have at most, and why. */
const FINE: Record<string, { count: number; why: string }> = {
  'components/chat/UnreadBadge.tsx': { count: 3, why: 'the number of unread messages in its dot, said whole to screen readers' },
  'components/layout/Header.tsx': { count: 2, why: 'the number of notifications in its dot' },
  'components/layout/DuoRail.tsx': { count: 2, why: 'the number in the dot on a tab' },
  'components/layout/BottomNavigation.tsx': { count: 5, why: 'the tab names of the bar on the phone and the numbers in their dots: five words side by side' },
  'components/home/NextUpCard.tsx': { count: 3, why: 'initials in the small circles of the line-up: a drawing of who comes, with the count beside it' },
  'components/home/HomeDay.tsx': { count: 1, why: 'initials in a circle, the name is beside it' },
  'components/dashboard/StageV2Wide.tsx': { count: 1, why: 'Live on a wide screen, read by nobody aloud (aria-hidden): kept with the stage screens' },
  'components/score/RhythmMarks.tsx': { count: 1, why: 'the "3" of a triplet, music and not a word' },
  'components/ui/ChordShapes.tsx': { count: 1, why: 'the fret number on a chord drawing, scaled with it' },
  'components/songs/editor/WordsTools.tsx': { count: 1, why: 'the letter in a 20 px mark, the section’s name is beside it' },
  'views/EventsView.tsx': { count: 1, why: 'the sample day of the calendar’s legend, its meaning is beside it' },
};

/** Zero is a text that is not drawn (the plot's thumbnail). */
export function smallSizes(source: string): string[] {
  const found = [
    ...source.matchAll(/text-\[(\d+(?:\.\d+)?)px\]/g),
    ...source.matchAll(/\bfontSize(?:=\{?|:)\s*["'`]?(\d+(?:\.\d+)?)(?:px)?["'`]?(?=[\s,})/>]|$)/gm),
    ...source.matchAll(/\bheldSize\(\s*["'`]?(\d+(?:\.\d+)?)(?:px)?/g),
    ...source.matchAll(/["'`](\d+(?:\.\d+)?)px["'`](?=[^\n]*--held-size|\s*:\s*["'`]\d+px["'`]\s*\}\s*as)/g),
    ...source.matchAll(/--held-size["'`]\s*:\s*["'`](\d+(?:\.\d+)?)px/g),
  ];
  return found.filter((m) => Number(m[1]) > 0 && Number(m[1]) < LEAST).map((m) => m[0]);
}

/** The style sheets too, read from the disk (a sheet imported as text comes empty here). */
const FS = 'node:fs';
async function sheets(): Promise<Record<string, string>> {
  const { readFileSync, readdirSync } = (await import(/* @vite-ignore */ FS)) as {
    readFileSync: (p: string, enc: 'utf8') => string;
    readdirSync: (p: string, o: { recursive: true }) => string[];
  };
  return Object.fromEntries(readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.css')).map((f) => [f, readFileSync(`src/${f}`, 'utf8')]));
}
/** `large-text.css`: its sizes are multiplied by the text size the person asked for (`--bw-text-scale`), so 11 px is 14 and more. */
const MULTIPLIED = ['styles/large-text.css'];
export const smallInSheet = (css: string): string[] =>
  [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(?:^|[\s;{])(?:font-size|font|--held-size)\s*:\s*([^;}]*)/g)]
    .filter((m) => [...m[1].split('/')[0].matchAll(/(?<![\w.-])(\d+(?:\.\d+)?)px/g)].some((n) => Number(n[1]) > 0 && Number(n[1]) < LEAST))
    .map((m) => m[0].trim());

describe('no words under 12 px', () => {
  it('the guard sees a small size however it is written', () => {
    expect(smallSizes(`<p className="text-[9px] max-[350px]:text-[8.5px]" />`)).toHaveLength(2);
    expect(smallSizes(`style={{ width: 4, fontSize: 7 }}`)).toHaveLength(1);
    expect(smallSizes(`<text fontSize="6.5" />`)).toHaveLength(1);
    expect(smallSizes(`<text fontSize={10} />`)).toHaveLength(1);
    expect(smallSizes(`style={heldSize('9px', label)}`)).toHaveLength(1);
    expect(smallSizes(`className="text-[12px] text-[0px]" style={{ fontSize: 13 }}`)).toEqual([]);
  });

  it('every screen of the app', () => {
    const off: string[] = [];
    for (const [path, source] of Object.entries(SOURCES)) {
      const file = path.replace('/src/app/', '');
      const small = smallSizes(source);
      if (small.length > (FINE[file]?.count ?? 0)) off.push(`${file}: ${small.join(', ')}`);
    }
    expect(Object.keys(SOURCES).length).toBeGreaterThan(300);
    expect(off).toEqual([]);
  });

  it('every style sheet', async () => {
    expect(smallInSheet(`.a { font-size: 9px; } .b { font: 600 11px/1 monospace } /* font-size: 8px */ .c { font: 600 13px/11px x; line-height: 10px; }`)).toHaveLength(2);
    const all = await sheets();
    expect(Object.keys(all).length).toBeGreaterThan(5);
    const off = Object.entries(all).filter(([f]) => !MULTIPLIED.includes(f)).flatMap(([f, css]) => smallInSheet(css).map((s) => `${f}: ${s}`));
    expect(off).toEqual([]);
  });

  it('an exception that is gone leaves the list', () => {
    const left = Object.keys(FINE).filter((file) => smallSizes(SOURCES[`/src/app/${file}`] ?? '').length === 0);
    expect(left).toEqual([]);
  });
});
