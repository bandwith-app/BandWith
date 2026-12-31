/**
 * One system on wide screens (owner, Dec 27; ASPETTO 11): beside the app's bar two columns at most, and the
 * second never empty. A page that breaks it fails here. An exception needs its reason written next to it.
 */
import { describe, expect, it } from 'vitest';

const SOURCES = import.meta.glob(['/src/app/**/*.tsx', '!/src/app/**/__tests__/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const code = Object.fromEntries(Object.entries(SOURCES).map(([f, src]) => [f, src.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '')]));
const using = (what: RegExp) => Object.keys(code).filter((f) => what.test(code[f])).sort();
/** Vitest hands styles over empty, so they are read from the disk (as in pagesOffTheFold). */
const readCss = async (file: string) => {
  const { readFileSync } = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync: (p: string, e: 'utf8') => string };
  return readFileSync(`${(globalThis as unknown as { process: { cwd(): string } }).process.cwd()}/src/styles/${file}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
};

describe('a page with a list and what is open beside it', () => {
  // Sub gigs takes the shell upright only, for the page that slides over; its two columns are DeputyGigsBeside.
  const UPRIGHT_ONLY = '/src/app/components/deputy/DeputyGigsScreen.tsx';
  const hubs = using(/<HubLayout\b/).filter((f) => f !== UPRIGHT_ONLY);
  it('is a HubLayout', () => {
    const views = ['AnalyticsView', 'BandMembersView', 'BandTodosView', 'ContractsView', 'InventoryView', 'RidersView', 'SetlistManagerView'].map((v) => `/src/app/views/${v}.tsx`);
    expect(hubs).toEqual(['/src/app/components/deputy/DeputyGigsBeside.tsx', ...views]);
  });
  it.each(hubs)('%s: something is open by itself, the list may still be loading, and the open row is marked', (f) => {
    expect(code[f]).toMatch(/useRestingId\(/);
    expect(code[f]).toMatch(/useRestingTouch\(/);
    expect(code[f]).toMatch(/\bwaiting=\{/);
    // HubRow marks itself (data-hub-row) and lights what is `open`; DeputyGigRows are HubRows.
    expect(code[f]).toMatch(/\bdata-hub-row\b|<HubRow\b|<DeputyGigRows\b/);
    expect(code[f]).toMatch(/bw-row-open|\bselected=\{|<HubRow\b|<DeputyGigRows\b[^]*?\blit=\{/);
  });
});

/** What is open there has one head (PaneHead): the same height, the same size of name, nothing to go back to. */
const OPEN_BESIDE = [
  'components/band/DeputiesSection',
  'components/band/MemberDetail',
  // The start page about a dated thing (a night, a past gig).
  'components/bw/StartPage',
  'components/dashboard/expanded/FinanceExpanded',
  'components/deputy/DeputyGigsList',
  'components/gear/KitDetail',
  'components/gear/NextGigGear',
  'components/money/MyMoneySheet',
  'components/songs/SongPage',
  'components/songs/reading/SongReading',
  'views/AnalyticsView',
  'views/BandTodosView',
  'views/ContractsView',
  'views/InventoryView',
  'views/RidersView',
  'views/SetlistManagerView',
].map((f) => `/src/app/${f}.tsx`);
it('a song, a setlist, a person, gear and a contract open under the same head', () => {
  expect(using(/<PaneHead\b/)).toEqual(OPEN_BESIDE);
  // A page's own header without its Back is that head made by hand.
  for (const f of Object.keys(code)) expect(code[f], f).not.toMatch(/<ScreenHeader[^>]*onBack=\{[^}]*[bB]eside[^}]*\? undefined/);
  expect(code['/src/app/components/bw/PaneHead.tsx'].match(/<h1[^>]*className="([^"]*)"/)![1]).toMatch(/\bbw-h1\b/);
});

/** A bare sentence in an empty half: only what stands behind the app's own pages on the open Duo. */
const SENTENCE: Record<string, string> = {
  '/src/app/AuthenticatedApp.tsx': 'the open Duo; on a wide screen Home, the calendar and Chat hide it (tablet.css)',
};
it('no other page has an empty column with a sentence: it says what to start (bw/StartPage.tsx)', () => {
  expect(using(/<EmptyPane\b/).filter((f) => !/\/EmptyPane\.tsx$/.test(f))).toEqual(Object.keys(SENTENCE).sort());
});

/** Three columns, and why. */
const THIRD: Record<string, string> = {
  'bw-chat-context-pane': 'a gig’s chat from 1400 px: its times and place are what is talked about, read while writing',
};
it('no page has a third column beside the app’s bar', async () => {
  const css = `${await readCss('tablet.css')}\n${await readCss('index.css')}`;
  expect(css).not.toMatch(/bw-hub-rail|data-bw-hub-folded/);
  // Something pinned at the right with a width of its own, on two columns.
  const third = [...css.matchAll(/^[^{}@]*\[data-bw-two-pane\][^{}]*\{([^{}]*)\}/gm)]
    .filter(([, body]) => /left:\s*auto/.test(body) && /(?:^|\s)width:/.test(body))
    .flatMap(([rule]) => rule.split('{')[0].match(/\.bw-[\w-]+/g)!.slice(-1))
    .map((c) => c.slice(1));
  expect([...new Set(third)]).toEqual(Object.keys(THIRD));
  expect(code['/src/app/components/chat/ChatDetailModal.tsx']).toMatch(/innerWidth >= 1400/);
});

/** The parts of a page set side by side: two at most. Rows of small things (times, fields, buttons) are not columns of a page. */
it('no form or gig page is laid out in three columns', () => {
  const pages = using(/ComposerShell\b[^]*items-start|useWidth</).filter((f) => !/\/ComposerShell\.tsx$/.test(f));
  expect(pages).toEqual(expect.arrayContaining(['CreateEventModal', 'RehearsalCreationWizard', 'RehearsalPollModal', 'QuoteCreationWizard', 'RiderStage'].map((n) => expect.stringContaining(`/${n}.tsx`))));
  for (const f of pages)
    for (const [grid] of code[f].matchAll(/grid[^"'`]*items-start/g)) {
      const fr = grid.match(/grid-cols-\[([^\]]+)\]/)?.[1].split('_').length ?? Number(grid.match(/grid-cols-(\d+)/)?.[1] ?? 1);
      expect(fr, `${f}: ${grid}`).toBeLessThanOrEqual(2);
    }
});
