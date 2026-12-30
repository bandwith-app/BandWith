/**
 * 2.0, "one system": tabs, switches, sheets and empty lists have one shared piece each (`bw/SegmentedTabs`,
 * `bw/HubLayout`, `bw/Toggle`, `bw/Sheets`, `bw/Screen`, `ui/EmptyState`, `bw/LoadFailed`). The ones made by hand
 * before are counted here, file by file, and no file may have more: a new one uses the shared piece.
 */
import { describe, expect, it } from 'vitest';

const SOURCES = import.meta.glob<string>(['/src/app/**/*.tsx', '!/src/app/**/__tests__/**', '!/src/app/components/bw/**'], { query: '?raw', import: 'default', eager: true });

const KINDS = {
  tab: /(?<!\[)\brole=\{?["'`]tab["'`]|\brole:\s*["'`]tab["'`]/g,
  switch: /(?<!\[)\brole=\{?["'`]switch["'`]|\brole:\s*["'`]switch["'`]/g,
  dialog: /(?<!\[)\brole=\{?["'`](?:alert)?dialog["'`]|\brole:\s*["'`](?:alert)?dialog["'`]/g,
} as const;
type Kind = keyof typeof KINDS | 'empty';

/** A block of words in the middle of an empty space, with its own margins. */
const emptyBlocks = (source: string) =>
  source.split(/["'`\n]/).filter((c) => {
    const w = new Set(c.split(/\s+/));
    return w.has('flex-col') && w.has('items-center') && w.has('text-center') && [...w].some((x) => /^p[ty]?-(8|9|1\d|2\d)$/.test(x));
  }).length;

export const handMade = (source: string, kind: Kind) => (kind === 'empty' ? emptyBlocks(source) : [...source.matchAll(KINDS[kind])].length);

/** At most, and why each kind still has some (the audit's row 16: they are swapped when their screen is worked on). */
const NOW: Record<Kind, Record<string, number>> = {
  // Chips over a page being read, in the reader's own colours, and the editor's own steps.
  tab: {
    'components/songs/SongEditor.tsx': 1,
    'components/songs/SongPage.tsx': 1,
    'components/songs/editor/EditorScreen.tsx': 1,
    'components/songs/reading/SongMenus.tsx': 1,
    'components/ui/SongViews.tsx': 1,
  },
  // The stage has rows that are all switch, for a tap in the dark; the others are a pill or a tick, not a switch to look at.
  switch: {
    // The small sign on a setlist's row, on or off with a tap: no room for a switch there (drawing confirmed 12-29).
    'views/SetlistManagerView.tsx': 1,
    'components/dashboard/StageCountIn.tsx': 1,
    'components/dashboard/StageFollow.tsx': 1,
    'components/dashboard/StageOptions.tsx': 2,
    'components/dashboard/StageV2.tsx': 3,
    'components/event/FeePayoutsContent.tsx': 1,
    'components/event/rider/InputListEditor.tsx': 1,
    'components/ui/PracticeFollow.tsx': 1,
  },
  // Whole pages (no sheet to pull down), and sheets older than `bw/Sheets`.
  dialog: {
    'components/academy/AcademySheet.tsx': 2,
    'components/band/BandFilesPage.tsx': 1,
    'components/band/MemberDetail.tsx': 1,
    'components/chat/ChatFileViewer.tsx': 1,
    'components/chat/DeleteChatSheet.tsx': 1,
    'components/chat/NewChatModal.tsx': 1,
    'components/composer/Composer.tsx': 1,
    'components/dashboard/LiveBoundary.tsx': 1,
    'components/dashboard/RehearsalSession.tsx': 1,
    'components/dashboard/StageCountIn.tsx': 2,
    'components/dashboard/StageFollow.tsx': 1,
    'components/dashboard/StageMode.tsx': 1,
    'components/dashboard/StageRegia.tsx': 3,
    'components/dashboard/StageRegiaFull.tsx': 3,
    'components/dashboard/StageSongOnly.tsx': 1,
    'components/dashboard/ToPractisePage.tsx': 1,
    'components/deputy/DeputyGigsScreen.tsx': 1,
    'components/event/rider/InputListEditor.tsx': 1,
    'components/event/rider/RiderStage.tsx': 1,
    'components/layout/ApkFarewell.tsx': 1,
    'components/layout/UpdateRequired.tsx': 1,
    'components/legal/LegalSheet.tsx': 1,
    // The lock in Live fills the screen and lies over everything: a sheet can be put away, this can't.
    'components/livelock/LockScreen.tsx': 1,
    'components/livelock/LockedRepertoire.tsx': 1,
    'components/modals/PersonalGigModal.tsx': 1,
    'components/money/MyMoneySheet.tsx': 1,
    'components/notifications/EventRSVPSheet.tsx': 1,
    'components/notifications/FinanceAttentionPopup.tsx': 1,
    // The band invite's card, three of these before: the one piece of both invite cards.
    'components/notifications/InviteCard.tsx': 1,
    'components/notifications/JoinRequestsPrompt.tsx': 1,
    'components/notifications/NotificationDetailModal.tsx': 1,
    'components/notifications/UrgentNotificationPopup.tsx': 1,
    'components/onboarding/GuidedTour.tsx': 1,
    'components/onboarding/QuickSignInOffer.tsx': 1,
    'components/onboarding/WelcomeScreen.tsx': 1,
    'components/onboarding/WhatsNewCards.tsx': 1,
    'components/profile/CreateBandModal.tsx': 1,
    'components/quotes/QuoteClientLink.tsx': 1,
    'components/quotes/QuoteShareModal.tsx': 1,
    'components/rehearsal/ProposalDeclinePanel.tsx': 1,
    'components/rehearsal/RehearsalPollModal.tsx': 1,
    'components/rehearsal/RehearsalPollVoteSheet.tsx': 3,
    'components/residency/ResidencyEntry.tsx': 1,
    'components/settings/AnalyticsConsentSheet.tsx': 1,
    'components/settings/AppLockAskSheet.tsx': 1,
    'components/songs/ChordEditor.tsx': 1,
    'components/songs/SongPage.tsx': 1,
    'components/songs/SongSuggestionsView.tsx': 1,
    'components/songs/SyncLinesSheet.tsx': 1,
    'components/songs/editor/SongAddPage.tsx': 1,
    'components/ui/LyricsViewer.tsx': 1,
    'components/ui/MapsLink.tsx': 1,
    'views/ContractsView.tsx': 1,
    'views/EventsView.tsx': 1,
    'views/InventoryView.tsx': 2,
  },
  // `EmptyState` and `ErrorState` are the shared ones. The others sit inside a card or a list of their own.
  empty: {
    'components/dashboard/EventDetail.tsx': 1,
    'components/quotes/BandPricingModal.tsx': 1,
    'components/ui/ErrorState.tsx': 1,
    'components/ui/SongPicker.tsx': 1,
  },
};

describe('controls made by hand only go down', () => {
  it('the guard sees them', () => {
    expect(handMade(`<button role="tab" />`, 'tab')).toBe(1);
    expect(handMade(`<div role={'dialog'} /><div role="alertdialog" />`, 'dialog')).toBe(2);
    expect(handMade(`{ role: 'switch' }`, 'switch')).toBe(1);
    expect(handMade(`querySelector('[role="tab"]')`, 'tab')).toBe(0);
    expect(handMade(`className="py-10 flex flex-col items-center gap-4 text-center"`, 'empty')).toBe(1);
  });

  it.each(Object.keys(NOW) as Kind[])('%s', (kind) => {
    const found = Object.fromEntries(
      Object.entries(SOURCES)
        .map(([path, source]) => [path.replace('/src/app/', ''), handMade(source, kind)] as const)
        .filter(([, n]) => n > 0),
    );
    // More than here: use the shared piece. Fewer is well done: lower the number.
    const more = Object.entries(found).filter(([file, n]) => n > (NOW[kind][file] ?? 0));
    expect(more.map(([file, n]) => `${file}: ${NOW[kind][file] ?? 0} → ${n}`)).toEqual([]);
  });
});
