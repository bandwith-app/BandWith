/**
 * Words with a count in them are never cut: the offline bar, the payout row's
 * role and the Practice button wrap instead (two-people pictures, Dec 25).
 */
import { describe, it, expect } from 'vitest';
import banner from '@/app/components/ui/OfflineBanner.tsx?raw';
import songPage from '@/app/components/songs/SongPage.tsx?raw';
import payouts from '@/app/components/event/FeePayoutsContent.tsx?raw';
import turn from '@/app/components/home/YourTurnList.tsx?raw';
import nextUp from '@/app/components/home/NextUpCard.tsx?raw';
import parts from '@/app/components/event/parts.tsx?raw';
import pads from '@/app/components/bw/Blocks.tsx?raw';
import header from '@/app/components/layout/Header.tsx?raw';
import live from '@/app/components/dashboard/StageV2.tsx?raw';
import thread from '@/app/components/chat/ChatDetailModal.tsx?raw';
import chats from '@/app/views/ChatView.tsx?raw';
import calendar from '@/app/views/EventsView.tsx?raw';
import dateRow from '@/app/components/calendar/DateRow.tsx?raw';
import desk from '@/app/components/duo/modes/BandDeskMode.tsx?raw';
import rows from '@/app/components/ui/SortableSongList.tsx?raw';
import plot from '@/app/components/event/rider/StagePlotView.tsx?raw';

const FS = 'node:fs';
const lineOf = (source: string, marker: string, before = 0) => {
  const lines = source.split('\n');
  const i = lines.findIndex((l) => l.includes(marker));
  expect(i, marker).toBeGreaterThan(-1);
  return lines.slice(i - before, i + 1).join(' ');
};

describe('words that are never cut', () => {
  it('the offline bar', () => {
    expect(banner).not.toContain('truncate');
  });
  it('the Practice button’s tempo', () => {
    expect(lineOf(songPage, "t('Full screen · {bpm} BPM'")).not.toContain('truncate');
  });
  it('a date in the Calendar, beside its amount and its Answer: a fact wider than the row goes on two lines ("POSIBLE CONCIERTO" ended at "CONCIER")', () => {
    expect(dateRow.slice(dateRow.indexOf('export const Fact:'), dateRow.indexOf('export const BandFact'))).not.toMatch(/truncate|nowrap/);
    expect(lineOf(dateRow, '{typeLabel}', 2)).not.toMatch(/truncate|nowrap/);
    expect(lineOf(calendar, '{cadence}</span>')).not.toContain('truncate');
  });
  it('the role on a payout row and on the lineup', () => {
    expect(lineOf(payouts, '{memberRoleLabel(m.role, t)}')).not.toContain('truncate');
    expect(lineOf(parts, ': detail ?? memberRoleLabel(member.role, t)}', 1)).not.toContain('truncate');
  });
  it('Your turn’s "0 of 4 voted" and Next up’s "2 of 5 things ready": whole, on as many lines as they take', () => {
    expect(turn).not.toMatch(/truncate|line-clamp/);
    expect(turn).toContain('<MetaLine wholeWords text={row.meta}');
    // On the gig's day the facts stand in a column beside the faces; else on a line that wraps.
    expect(nextUp).toMatch(/const readyFacts = [\s\S]{0,200}t\('\{done\} of \{total\} things ready'/);
    expect(nextUp).toContain("<MetaLine text={readyFacts.join(' · ')} />");
    expect(lineOf(nextUp, '{readyFacts.map(', 2)).not.toMatch(/truncate|line-clamp|nowrap/);
    expect(lineOf(nextUp, '{placesIn(t, places)}')).not.toContain('truncate');
  });
  it('large text on Home: the next gig’s name breaks between words, the initials stay in their circle, the poll’s dates take two columns', () => {
    expect(lineOf(nextUp, '<FitText as="h3"')).toMatch(/ wholeWords /);
    expect(lineOf(nextUp, '{personInitials(', 1)).toContain('data-held-size');
    expect(lineOf(pads, 'grid grid-cols-3')).toContain('var(--bw-text-scale)');
  });
  it('large text on the Duo half folded: the wide Play and the setlist’s arrows keep their height, never less than at the normal size', async () => {
    // As written: CSS imports are stubbed in the test runner.
    const { readFileSync } = (await import(/* @vite-ignore */ FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
    const css = readFileSync('src/styles/large-text.css', 'utf8');
    const every = css.indexOf('.bw-large-text button[data-variant] {');
    const deck = css.search(/\.bw-large-text \[data-deck\] button\[data-variant\] \{\s*min-height: 64px;/);
    expect(every).toBeGreaterThan(0);
    expect(deck).toBeGreaterThan(every);
  });
  it('large text on a song: two keys, and the one the pages are printed in, have the whole line and all their height', async () => {
    const { readFileSync } = (await import(/* @vite-ignore */ FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
    const css = readFileSync('src/styles/large-text.css', 'utf8');
    expect(css).toMatch(/\.bw-large-text \[data-menu="top"\] > header\[data-keys\] \{\s*flex-wrap: wrap;/);
    expect(css).toMatch(/\.bw-large-text \[data-song-facts\] \{\s*max-height: none;/);
  });
  it('large text: what stays beside a button is as large as a label (the page keeps its room), a tag as tall as its word, an inbox row’s kind whole', async () => {
    const { readFileSync } = (await import(/* @vite-ignore */ FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
    const css = readFileSync('src/styles/large-text.css', 'utf8');
    const held = (selector: string) => css.slice(css.indexOf(selector)).slice(0, 220);
    for (const selector of ['.bw-large-text [data-picker-foot] > p', '.bw-ed-answer-bar :is([data-testid="also-that-day"], [data-testid="residency-moved"]', '[data-testid="quote-travel-changed"]', '.bw-large-text [data-site-foot] > p']) {
      expect(css).toContain(selector);
      expect(held(selector)).toMatch(/font-size: min\(14px, 22px \/ var\(--bw-text-scale\)\) !important;/);
    }
    // The two answers side by side where they fit whole: a full-width button never leaves its line to the other.
    expect(css).toMatch(/\.bw-ed-answer-bar \.grid > button\[data-variant\] \{\s*width: auto;\s*flex: 1 1 max-content;/);
    expect(css).toMatch(/\[data-testid="reask-answer"\] button\[data-variant\] \{\s*width: auto;\s*flex: 1 1 max-content;/);
    // The time wheel's rows are 32 px apart.
    expect(css).toMatch(/\[role="spinbutton"\] > \[data-offset\] \{\s*font-size: min\(24px, 28px \/ var\(--bw-text-scale\)\) !important;/);
    // Only the day picker's "Pick a day" goes: over a time or a number that line says what it is for, also read aloud.
    expect(css.match(/[^\n]*\[data-picker-overline\][^\n]*/g)).toEqual(['  .bw-large-text [data-picker-sheet]:has([data-picker-foot]) [data-picker-overline] {']);
    expect(css).toMatch(/\.bw-large-text \[data-tag\] \{\s*height: auto;/);
    expect(css).toMatch(/\[data-testid="inbox-kind-dot"\]\) \{\s*flex: 1 1 auto;\s*min-width: min-content;/);
  });
  it('large text in the quote and gig pages: a field across both columns makes no second one, and an example is as large as its label', async () => {
    const { readFileSync } = (await import(/* @vite-ignore */ FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
    const css = readFileSync('src/styles/large-text.css', 'utf8');
    expect(css).toMatch(/:is\(\.grid-cols-2, \.grid-cols-3\) > \.col-span-2 \{\s*grid-column: auto;/);
    // Never less than the label over it (12-26: "Client full name" was tiny under a large "Client").
    expect(css).toMatch(/\.bw-large-text input::placeholder \{\s*font-size: max\(1em \/ var\(--bw-text-scale\), 13px\);/);
    expect(css).toMatch(/\.bw-large-text \[data-field-hint\] \{[^}]*font-size: max\(18px \/ var\(--bw-text-scale\), 13px\) !important;[^}]*white-space: normal;/);
    // A search: its everyday size, not half the field's ("Search songs" was 13 px).
    expect(css).toContain('font-size: calc(max(1em, 16px) / var(--bw-text-scale));');
    // Welcome: its buttons right under the title, the text after them. A band's name whole where it is chosen.
    expect(css).toMatch(/\.bw-large-text \.bw-welcome-cta \{\s*order: 1;/);
    expect(css).toMatch(/\.bw-large-text \[data-band-name\] \{\s*white-space: normal;/);
    expect(css).toMatch(/\.bw-picker \.bw-h3\.truncate\[aria-live\] \{\s*white-space: normal;/);
    // "SOUNDCHECK" whole, on a second line.
    expect(css).toMatch(/\.bw-large-text \[data-time-label\] \{[^}]*white-space: normal;[^}]*overflow: visible;/);
  });
  // Tenth walk H3, H4, German at 320 with the text at 200%.
  it('large text: a toast’s buttons are under its words with the whole width, a pill that only says something wraps, a song’s numbers have the room of the narrow line', async () => {
    const { readFileSync } = (await import(/* @vite-ignore */ FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
    const css = readFileSync('src/styles/large-text.css', 'utf8');
    expect(css).toMatch(/\.bw-large-text \[data-toast-act\] > \[data-toast-buttons\] \{\s*flex: 1 1 100%;\s*max-width: 100%;/);
    // Not only the buttons among them ("SCHRITT 1 VON …" pushed the tour's X off the card).
    expect(css).toMatch(/\.bw-large-text :is\(button, span\)\[data-chip\] \{\s*height: auto;/);
    expect(css).toMatch(/\.bw-large-text :is\(button, span\)\[data-chip\] \.truncate \{\s*white-space: normal;/);
    // With the text enlarged the field is one box further in (HintField): the rule didn't reach it, and "3:30" broke in two.
    expect(readFileSync('src/styles/song-editing.css', 'utf8')).toMatch(/\[data-numbers\] div:has\(> :is\(input, \[data-hint-field\]\)\) \{ padding-inline: 8px; \}/);
  });
  it('no rule of ours makes a change anywhere a new look at the whole page (528 songs, a slow phone: half a second each)', async () => {
    const { readFileSync, readdirSync } = (await import(/* @vite-ignore */ FS)) as { readFileSync: (p: string, enc: 'utf8') => string; readdirSync: (p: string, how?: { recursive: true }) => string[] };
    const files = readdirSync('src/styles').filter((f) => f.endsWith('.css'));
    expect(files).toContain('large-text.css');
    for (const f of files) {
      const css = readFileSync(`src/styles/${f}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      const selectors = [...css.matchAll(/([^{};]+)\{/g)].map((m) => m[1].trim()).filter((s) => !s.startsWith('@'));
      // ":has(" with nothing before it: at the start, after a space, > + ~ or a comma (inside :not( and :is( it belongs to what is before them).
      // Among the parts of one thing, about what comes after it, it is cheap: "> :has(~ .x)".
      expect(selectors.filter((s) => /(^|[\s>+~,*]):has\(/.test(s.replace(/> :has\(~/g, ''))), f).toEqual([]);
      // And what the rule dresses has a name: after a ":has(" that is not its own, "> *", "> :first-child" or "> svg" is everything in the page.
      const nameless = (one: string) => {
        let flat = one;
        for (let was = ''; was !== flat; ) [was, flat] = [flat, flat.replace(/(:has)?\([^()]*\)/g, (m, has: string) => (has ? '{has}' : /^\([^)]*[.[]/.test(m) ? '{named}' : ''))];
        // "+ *" is one element, the next one.
        if (/\+\s*\S+$/.test(flat)) return false;
        const parts = flat.split(/\s*[>+~]\s*|\s+/).filter(Boolean);
        const last = parts[parts.length - 1] ?? '';
        return parts.slice(0, -1).some((x) => x.includes('{has}')) && !/[.#[]|(?<!:not)\{named\}/.test(last);
      };
      const ones = selectors.flatMap((s) => s.split(/,(?![^(]*\))/)).map((s) => s.trim());
      expect(ones.filter(nameless), f).toEqual([]);
    }
    // Tailwind's own way to the same rule.
    const app = readdirSync('src/app', { recursive: true }).filter((f) => f.endsWith('.tsx') && !f.includes('__tests__'));
    expect(app.length).toBeGreaterThan(300);
    expect(app.filter((f) => /\b(group|peer)-has-/.test(readFileSync(`src/app/${f}`, 'utf8')))).toEqual([]);
  });
  it('the ways to read a song are whole, in Live and for the stage manager: a longer name takes two lines, never cut', async () => {
    const { readFileSync } = (await import(/* @vite-ignore */ FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
    const read = (f: string) => readFileSync(`src/app/components/dashboard/${f}.tsx`, 'utf8');
    // The stage manager's screen has the same Options, and where there is room the views as chips over the words: on a
    // second row when they are long, never cut.
    expect(read('StageRegiaFull')).toContain('<StageV2Options');
    expect(read('StageRegiaFull')).toMatch(/<SegmentedTabs\s+variant="chips"\s+className="[^"]*flex-wrap/);
    const group = read('StageV2').match(/data-v2-views[\s\S]*?<\/div>/)![0];
    // Equal, and never narrower than its longest word: "AKKORDCHART" ran 9 px out of its button at 320 and 360 px.
    expect(group).toContain('flex-1 basis-0 min-w-min');
    expect(group).toContain('flex-wrap');
    expect(group).not.toMatch(/truncate|whitespace-nowrap|text-\[/);
  });
  it('a name cut after two lines keeps the foot of its "g" and "p" (My money, 12-30)', async () => {
    const { readFileSync } = (await import(/* @vite-ignore */ FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
    const css = readFileSync('src/styles/index.css', 'utf8');
    expect(css).toMatch(/:is\(\.bw-row-title,[^{]*:is\(\.truncate, \[class\*="line-clamp-"\]\)[^{]*\{\s*padding-bottom: 0\.12em;\s*margin-bottom: -0\.12em;/);
  });

  it('large text, small phone: room for a word before it gets smaller', async () => {
    const { readFileSync } = (await import(/* @vite-ignore */ FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
    const css = readFileSync('src/styles/large-text.css', 'utf8');
    // Live: the song's number over its title, always ("SUPERSTI / TION" at 390).
    // Its own name: `data-v2-title-row` is the wide head, with the key and what holds the page's place (useKeepReading).
    expect(live).toContain('<span data-v2-number-title ');
    expect(live).not.toContain('data-v2-title-row');
    expect(css).toMatch(/\n  \.bw-large-text \[data-v2-number-title\] \{\s*flex-direction: column;/);
    // Whose songs: a line of their own where Songs and Setlists leave no room for a band's name.
    expect(readFileSync('src/styles/index.css', 'utf8')).toMatch(/\n  \.bw-rep-find \{[^}]*flex-flow: row wrap;/);
    // A band's name in a row that slides, in a column narrower than it: two lines, not cut.
    expect(css).toMatch(/\[role="tablist"\]\.overflow-x-auto > button > \.truncate \{\s*white-space: normal;/);
    // Chat: New chat is in the row, not over the title.
    expect(header).toContain('data-tab-actions');
    expect(css).toMatch(/\[data-tab-head\]:has\(\[data-tab-actions\]\) \{[^}]*flex-wrap: wrap;/);
    // A chat while typing: the pinned gig leaves its room to the messages.
    expect(thread).toContain('data-chat-pinned');
    expect(css).toMatch(/:root\[data-keyboard-covers\] \.bw-large-text :is\(\[data-chat-pinned\], \[data-chat-people\]\) \{\s*display: none;/);
    // A setlist's row: its buttons under the song.
    expect(rows).toContain('data-sort-row');
    expect(css).toMatch(/\[data-sort-row\] > :first-child \{\s*--words: calc\(150px \* var\(--bw-text-scale\)\);\s*flex: 1 1 min\(100%, /);
    // A round button is as tall as its words.
    expect(css).toMatch(/\.rounded-full:where\(\.h-7, \.h-8, \.h-9, \.h-10, \.h-11, \.h-12, \.h-\\\[52px\\\]\)[^{]*\{\s*height: auto;/);
    // The stage manager's Play at 320: words before the triangle.
    expect(css).toMatch(/button > svg:has\(\+ span > \[data-play-words\]\) \{\s*display: none;/);
    // Buttons and words at the end of a row that wraps: never wider than the row ("$300 after the gig", "No fee set").
    expect(css).toMatch(/:is\(\[data-wrap-row\], \.flex-wrap\) > \.shrink-0 \{\s*max-width: 100%;/);
    // Open Duo's Home: the times by their length, on one line ("6:30 / PM"), so who is in stays above the fold.
    expect(desk).toContain('data-desk-times');
    expect(css).toMatch(/\[data-desk-times\] > \* \{\s*flex: 1 0 auto;/);
    // A row's day beside its title, never under it.
    expect(dateRow).toContain('data-date-col');
    expect(turn).toContain('data-date-col');
    // A form's first line is as large as at the normal text, or more ("Wed, Nov 18": 30 to 26).
    expect(css).toMatch(/\.bw-row-title\.text-\\\[30px\\\] \{\s*font-size: calc\(34px \/ var\(--bw-text-scale\)\);/);
    // Live's options: the number between − and + has its width, so + stays beside it.
    expect(css).toMatch(/\[data-step-row\] \.bw-num \{\s*width: auto;/);
    // A sheet over the keyboard: its title and X stay in sight.
    expect(css).toMatch(/\[data-keyboard="open"\][^{]*\.bw-sheet\[role="dialog"\] > \.shrink-0:first-child \{\s*position: sticky;/);
    // Cut or drawn on purpose.
    expect(chats).toContain('data-preview');
    expect(plot).toContain('data-drawn');
  });
  it('a day in a circle (the Calendar’s search) is as large as its day and month at the largest text, never as wide as the card', async () => {
    const { readFileSync } = (await import(/* @vite-ignore */ FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
    const css = readFileSync('src/styles/large-text.css', 'utf8');
    expect(css).toMatch(/\[data-date-col\] \{\s*width: auto;/);
    expect(css).toMatch(/\[data-date-col\]\.rounded-full \{\s*height: auto;/);
    expect(calendar).toMatch(/data-date-col\s+className="w-\[52px\] h-14 rounded-full /);
  });
  it('the noun is "Load-in", as on the gig page', () => {
    expect(nextUp).toContain("t('Load-in')");
    expect(nextUp).not.toContain("t('Load in')");
  });
});
