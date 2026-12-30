/*
 * Duo in Laptop pose: a page over the whole screen starts its fields on the Deck, so none lies across the fold
 * (Dec 26: Edit band details and Edit profile did not). Every such page is a `.bw-fold-form`, or it is named here
 * with how it keeps off the fold. A new page fails until it is one of the two.
 */
import { describe, expect, it } from 'vitest';

const SOURCES = import.meta.glob(['/src/app/**/*.tsx', '!/src/app/**/__tests__/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
/** The lines that draw a page's outer layer. */
const layers = (src: string) => src.split('\n').filter((l) => /\bbw-pane-detail\b.*\bfixed inset-0\b/.test(l) && !/^\s*(\/\/|\*)/.test(l));

/** The page scrolls as one inside its layer: the fold form is that scroller. */
const inside = (src: string) => /bw-fold-form [^"'`\n]*\bflex-1\b[^"'`\n]*\boverflow-y-auto\b/.test(src);

/** Pages with a layout of their own, and what keeps their buttons and fields off the fold. */
const ANOTHER_WAY: Record<string, string> = {
  '/src/app/AuthenticatedApp.tsx': 'bw-fold-message: a gig that did not load, all on the Deck',
  '/src/app/components/academy/AcademySheet.tsx': 'FoldSplit: the guide lies on the Deck',
  '/src/app/components/bw/BesidePane.tsx': 'beside its list only on tablet and computer; over it, a fold form',
  '/src/app/components/bw/Sheets.tsx': 'bw-sheet-head: what stays on top fills the Display',
  '/src/app/components/chat/ChatDetailModal.tsx': 'bw-chat-detail: messages on the Display, writing on the Deck',
  '/src/app/components/dashboard/EventDetail.tsx': 'bw-event-detail: the gig on the Display, its page on the Deck',
  '/src/app/components/dashboard/LiveBoundary.tsx': 'bw-fold-message: Live stopped on this screen, all on the Deck',
  '/src/app/components/dashboard/StageMode.tsx': 'FoldSplit: Live has two halves',
  '/src/app/components/notifications/NotificationDetailModal.tsx': 'beside its list on the open Duo; as a laptop the fold form opens',
  '/src/app/components/quotes/QuoteCreationWizard.tsx': 'laptopPose: the desk with two halves',
  '/src/app/components/quotes/QuoteDetailModal.tsx': 'bw-quote-page',
  '/src/app/components/quotes/QuoteShareModal.tsx': 'data-bw-quote-share',
  '/src/app/components/residency/ResidencyEntry.tsx': 'bw-deck-only: the page is the Deck',
  '/src/app/components/songs/SongPage.tsx': 'bw-song-page',
  '/src/app/components/songs/editor/SongAddPage.tsx': 'bw-song-page',
  '/src/app/components/ui/LayerBoundary.tsx': 'bw-fold-message: a page that did not draw, all on the Deck',
  '/src/app/components/ui/LyricsViewer.tsx': 'bw-fold-reader: reading only, its controls on the Deck',
  '/src/app/views/AnalyticsView.tsx': 'second page of the open Duo, never as a laptop',
  '/src/app/views/ContractsView.tsx': 'second page of tablet and open Duo, never as a laptop',
  '/src/app/views/InventoryView.tsx': 'second page of tablet and open Duo, never as a laptop',
};
/** Vitest hands styles over empty, so they are read from the disk (as in nav/reviewFixes.wiring). */
const readCss = async (file: string) => {
  const { readFileSync } = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync: (p: string, e: 'utf8') => string };
  return readFileSync(`${(globalThis as unknown as { process: { cwd(): string } }).process.cwd()}/src/styles/${file}`, 'utf8');
};

describe('Laptop pose: every page keeps off the fold', () => {
  const pages = Object.entries(SOURCES).filter(([, src]) => layers(src).some((c) => !/\bbw-fold-form\b/.test(c)) && !inside(src)).map(([f]) => f).sort();
  it('is a fold form, or says here how it does it', () => {
    expect(pages).toEqual(Object.keys(ANOTHER_WAY).sort());
  });
  it('the way each names is a rule for the Laptop pose, on that page', async () => {
    const css = (await Promise.all(['index.css', 'duo-panes.css'].map(readCss))).join('\n');
    for (const [f, way] of Object.entries(ANOTHER_WAY)) {
      const name = /^(bw-[a-z-]+|data-bw-[a-z-]+)/.exec(way)?.[1];
      if (!name) continue;
      expect(SOURCES[f], f).toContain(name);
      expect(css, way).toMatch(new RegExp(`tabletop"\\][^{]*[.[]${name}\\b`));
    }
  });
  it('the pages of the Band page: Edit profile and Edit band details have the same layout', () => {
    const same = Object.entries(SOURCES).filter(([, src]) => /\bbw-identity-detail\b/.test(src));
    expect(same.map(([f]) => f).sort()).toEqual(['/src/app/components/layout/IdentityHub.tsx', '/src/app/components/profile/EditProfileModal.tsx']);
    for (const [f, src] of same) {
      expect(src, f).toMatch(/bw-pane-detail bw-pane-one bw-identity-detail bw-fold-form/);
      // Fields and the main button on one line from Back down.
      expect(src, f).toContain('flex-1 overflow-y-auto px-4');
    }
  });
});
