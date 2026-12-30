import { describe, expect, it } from 'vitest';

/**
 * Two columns show a list and ONE page (owner, Dec 29: Band details stayed in front of what was tapped next).
 * Every file that draws a page in the right column (`.bw-pane-detail`) says here who takes it away when another row
 * of the list is tapped. A new page fails this test until it is written down, with its answer:
 *
 *  - rule:  it calls useLeavesWithList, because nothing else knows it is there;
 *  - nav:   it is a place of the navigation model (navModel.ts): the next one takes its place;
 *  - list:  it is the open row of the list beside it (its state is the list's own): the next row replaces it;
 *  - whole: it covers both columns, or the list under it can't be touched (a new gig, Live);
 *  - form:  whole while it makes a new one, and the rule while it edits one, beside the list.
 */
const WHO: Record<string, 'rule' | 'nav' | 'list' | 'whole' | 'form'> = {
  'src/app/components/academy/AcademySheet.tsx': 'rule',
  'src/app/components/band/BandFilesPage.tsx': 'rule',
  'src/app/components/bw/Sheets.tsx': 'rule',
  'src/app/components/dashboard/ToPractisePage.tsx': 'rule',
  'src/app/components/legal/LegalSheet.tsx': 'rule',
  'src/app/components/modals/PersonalGigModal.tsx': 'rule',
  'src/app/components/money/MyMoneySheet.tsx': 'rule',
  'src/app/components/profile/CreateBandModal.tsx': 'rule',
  'src/app/components/quotes/QuoteShareModal.tsx': 'rule',
  'src/app/components/rehearsal/RehearsalPollModal.tsx': 'rule',
  'src/app/components/songs/ChordEditor.tsx': 'rule',
  'src/app/components/songs/SongSuggestionsView.tsx': 'rule',
  'src/app/components/ui/LyricsViewer.tsx': 'rule',

  'src/app/AuthenticatedApp.tsx': 'nav', // a gig that could not be read, in its place
  'src/app/components/chat/ChatDetailModal.tsx': 'nav',
  'src/app/components/dashboard/EventDetail.tsx': 'nav',
  'src/app/components/layout/IdentityHub.tsx': 'nav', // Band details (useBandDetailsPage.ts)
  'src/app/components/notifications/NotificationDetailModal.tsx': 'nav',
  'src/app/components/profile/EditProfileModal.tsx': 'nav',
  'src/app/components/quotes/BandPricingModal.tsx': 'nav',

  'src/app/components/band/MemberDetail.tsx': 'list',
  'src/app/components/bw/BesidePane.tsx': 'list',
  'src/app/components/contracts/ContractGigPicker.tsx': 'list',
  'src/app/components/gear/KitDetail.tsx': 'list',
  'src/app/components/songs/SongPage.tsx': 'list',
  'src/app/components/songs/editor/SongAddPage.tsx': 'list',
  'src/app/components/ui/LayerBoundary.tsx': 'list', // in the place of the page that failed to draw
  'src/app/views/AnalyticsView.tsx': 'list',
  'src/app/views/ContractsView.tsx': 'list',
  'src/app/views/InventoryView.tsx': 'list',
  'src/app/views/SetlistManagerView.tsx': 'list',
  'src/app/views/SettingsView.tsx': 'list',
  'src/app/views/TaskTemplatesView.tsx': 'list',

  'src/app/components/dashboard/CreateEventModal.tsx': 'form',
  'src/app/components/dashboard/LiveBoundary.tsx': 'whole',
  'src/app/components/dashboard/StageMode.tsx': 'whole',
  'src/app/components/quotes/QuoteCreationWizard.tsx': 'form',
  'src/app/components/rehearsal/RehearsalCreationWizard.tsx': 'form',
  'src/app/components/residency/ResidencyEntry.tsx': 'whole', // over the gig form
};

/** The class written where a page is drawn (className, or cn(…)), not a selector, a comment or a query. */
const DRAWS = /className=(?:"|\{`|\{cn\()[^\n]*\bbw-pane-detail\b/;
const code = import.meta.glob<string>('/src/app/**/*.tsx', { eager: true, query: '?raw', import: 'default' });

describe('one page beside the list', () => {
  it('every page of the right column says who takes it away', () => {
    expect(Object.keys(code).filter((f) => !f.includes('__tests__') && DRAWS.test(code[f])).map((f) => f.slice(1)).sort()).toEqual(Object.keys(WHO).sort());
  });

  it('the ones nothing else knows about follow the rule', () => {
    const rule = Object.keys(WHO).filter((f) => WHO[f] === 'rule' || WHO[f] === 'form');
    expect(rule.filter((f) => !/\buseLeavesWithList\(/.test(code[`/${f}`]))).toEqual([]);
  });
});
