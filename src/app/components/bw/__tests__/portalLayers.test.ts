/**
 * Every layer the app puts on <body> (createPortal), checked against the
 * focus trap (src/lib/focusTrap.ts): a layer that can open above a sheet or
 * the iPad composer must be a dialog (role="dialog" / aria-modal, or a
 * BwSheet), so the trap hands focus over to it. The others are listed with
 * the reason they never need focus there. A new portal must be added here.
 */
import { describe, it, expect } from 'vitest';

const SOURCES = import.meta.glob(['/src/**/*.tsx', '!/src/**/__tests__/**', '!/src/**/*.test.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** `beside`: beside its list on two columns it covers nothing (a region); over it, a dialog. */
const DIALOG = /role="(?:alert)?dialog"|role=\{beside \? 'region' : 'dialog'\}|aria-modal="true"|<BwSheet\b/;

type Kind = 'dialog' | { via: string; file: string } | { not: string };

const PORTALS: Record<string, Kind> = {
  // Dialogs (the trap hands over when they open above it).
  '/src/app/components/bw/Screen.tsx': 'dialog',
  // Part U: the full-screen composer of the sheet family (role="dialog").
  '/src/app/components/bw/Sheets.tsx': 'dialog',
  '/src/app/components/event/rider/InputListEditor.tsx': 'dialog',
  '/src/app/components/ui/MapsLink.tsx': 'dialog',
  '/src/app/components/academy/AcademySheet.tsx': 'dialog',
  '/src/app/components/legal/LegalSheet.tsx': 'dialog',
  // 250: the residency form over the gig wizard.
  '/src/app/components/residency/ResidencyEntry.tsx': 'dialog',
  '/src/app/components/onboarding/GuidedTour.tsx': 'dialog',
  '/src/app/components/onboarding/WhatsNewCards.tsx': 'dialog',
  '/src/app/components/onboarding/QuickSignInOffer.tsx': 'dialog',
  '/src/app/components/settings/AnalyticsConsentSheet.tsx': 'dialog',
  '/src/app/components/settings/AppLockAskSheet.tsx': 'dialog',
  '/src/app/components/layout/UpdateRequired.tsx': 'dialog',
  // APK → Google Play: the farewell screen of the last sideloaded APK (role="alertdialog").
  '/src/app/components/layout/ApkFarewell.tsx': 'dialog',
  '/src/app/components/layout/SwitchBandPopup.tsx': 'dialog',
  // The lock in Live (role="alertdialog") and the repertoire that stays open under it.
  '/src/app/components/livelock/LockScreen.tsx': 'dialog',
  '/src/app/components/livelock/LockedRepertoire.tsx': 'dialog',
  '/src/app/components/chat/DeleteChatSheet.tsx': 'dialog',
  // A band invite asked for now: over whatever is open.
  '/src/app/components/notifications/InviteCard.tsx': 'dialog',
  '/src/app/components/quotes/BandPricingModal.tsx': 'dialog',
  '/src/app/components/quotes/QuoteShareModal.tsx': 'dialog',
  // My money on its own page, over Money (or in its pane).
  '/src/app/components/money/MyMoneySheet.tsx': 'dialog',
  '/src/app/components/band/MemberDetail.tsx': 'dialog',
  '/src/app/components/dashboard/StageSongOnly.tsx': 'dialog',
  // 12-02: the stage manager's full screen (role="dialog") and the song off the setlist above it.
  '/src/app/components/dashboard/StageRegiaFull.tsx': 'dialog',
  '/src/app/components/dashboard/StageRegia.tsx': 'dialog',
  // #290: the count-in countdown and its options sheet (both role="dialog").
  '/src/app/components/dashboard/StageCountIn.tsx': 'dialog',
  // Live v2: "Sync the band here?" after the leader's long-press (role="alertdialog").
  '/src/app/components/dashboard/StageFollow.tsx': 'dialog',
  // 12-02 #1: the money card for admins (role="alertdialog"), on <body> so no hub or Duo pane clips it.
  '/src/app/components/notifications/FinanceAttentionPopup.tsx': 'dialog',
  '/src/app/components/songs/ChordEditor.tsx': 'dialog',
  '/src/app/components/songs/SongSuggestionsView.tsx': 'dialog',
  '/src/app/components/dashboard/ToPractisePage.tsx': 'dialog',
  // The band's shared files (audit 12-15 D-20): a full page, role="dialog".
  '/src/app/components/band/BandFilesPage.tsx': 'dialog',
  '/src/app/components/songs/PersonalLayer.tsx': 'dialog',
  // Part U · U2.4: the song page (role="dialog"), over the list on a phone, beside it on two panes.
  '/src/app/components/songs/SongPage.tsx': 'dialog',
  // Repertoire 2.0: Add song on the editor's own screen.
  '/src/app/components/songs/editor/SongAddPage.tsx': 'dialog',
  '/src/app/views/EventsView.tsx': 'dialog',
  // Band page 2.0: a gig's rider, or the band's, over the list of riders.
  '/src/app/views/RidersView.tsx': { via: 'RiderStageScreen', file: '/src/app/components/event/rider/RiderStage.tsx' },
  // A gig's setlist: its Options and the key for that night, over the gig's page or sheet.
  '/src/app/components/event/GigSetlist.tsx': { via: 'OptionsSheet', file: '/src/app/components/bw/Sheets.tsx' },
  '/src/app/components/event/GigSetlistEditor.tsx': { via: 'SongPicker', file: '/src/app/components/ui/SongPicker.tsx' },
  '/src/app/views/SetlistManagerView.tsx': { via: 'SongPicker', file: '/src/app/components/ui/SongPicker.tsx' },
  // The row of the part being read, drawn in the page's own top and in its menu.
  '/src/app/components/dashboard/TrackStatusLine.tsx': { not: 'try-out builds only: lines to read off a screenshot, aria-hidden, takes no touch' },
  '/src/app/components/score/ScorePane.tsx': { not: 'part of the song page, drawn in its top and in its menu: it opens over nothing' },
  // Home on two panes: the band's day is part of the page, drawn in the right one.
  '/src/app/views/HomeView.tsx': { not: 'page content beside Home, out of reach (inert) under what opens on it' },
  // Two columns: the next gig's kit, or who covers what, beside the list of its page.
  '/src/app/components/bw/BesidePane.tsx': { not: 'page content beside its list (role="region"), under every sheet' },
  '/src/app/components/deputy/DeputyGigsList.tsx': { not: 'a part of the list, further down' },
  '/src/app/components/bw/StartPage.tsx': { not: 'page content beside its list: what to start (role="region"), under every sheet' },
  // A part of a page kept while the page changes its layout around it (the subs, the next gig's gear): not on <body>.
  '/src/app/components/bw/keptPart.tsx': { not: 'page content, in the place its layout has for it' },
  // Not above a sheet or the composer.
  '/src/app/components/ui/SortableSongList.tsx': { not: 'the drag preview of a song: no controls' },
  // Large text: the words over a bottom button go in the page that scrolls, in the same page or sheet.
  '/src/app/components/bw/AboveButton.tsx': { not: 'words of the page they are in, moved to its end' },
  // Gate 12-03 (D2): a row's "…" menu on <body>; its button points at it (aria-controls), so it is part of the button's layer.
  '/src/app/components/bw/AnchoredMenu.tsx': { not: 'a row menu, controlled from its button (aria-controls)' },
  // 12-02: on <body> so no pane clips it; a non-modal region under every sheet (z-96), never above one.
  '/src/app/components/ui/MiniPlayer.tsx': { not: 'the mini player: a region under every sheet, never above one' },
  '/src/app/components/layout/StoreBanner.tsx': { not: 'the "Get the app" banner: a region under every sheet (z 97), never above one' },
  '/src/app/components/duo/modes/FloorWedgeMode.tsx': { not: 'the click flash of Stage mode: no controls' },
  // The song page that opens on the music: its notice waits while one of the page's sheets is open.
  '/src/app/components/songs/reading/SongReading.tsx': { not: 'the "Songs now open on…" notice (role="status", Undo): never while a sheet of the page is open' },
  '/src/app/components/songs/reading/useSongPlay.tsx': { not: 'the beat light around the screen while the song page plays: pointer-events none, no controls' },
  '/src/app/components/ui/PracticeFollow.tsx': { not: 'the beat light around the screen in Practice: pointer-events none, no controls' },
  // Share this gig in Laptop pose: the card preview (role="img") on the upright half; every control stays in the sheet on the Deck.
  '/src/app/components/event/ShareGigSheet.tsx': { not: 'the card preview of Share this gig in Laptop pose: a picture, no controls' },
  // 2.0: the quote's one main button, drawn in the quote page's own bar; the confirm card stays inside the page.
  '/src/app/components/quotes/QuoteClientLink.tsx': { not: 'the main button of the quote page, in its bar: not a layer' },
  // The phrase's "Next: quarter, bar 2" line, drawn beside Done in the bar's tools on a phone.
  '/src/app/components/songs/editor/PhraseBox.tsx': { not: 'one line of text beside Done, in the same box: no controls' },
  '/src/app/components/duo/FoldSplit.tsx': { not: 'Duo fold layout of a screen, not a layer above one' },
  '/src/app/components/duo/companion.tsx': { not: 'Duo leading-page companion beside the screen' },
  '/src/app/components/chat/ChatDetailModal.tsx': { not: 'event context pane beside a chat (Duo / iPad page)' },
  '/src/app/views/AnalyticsView.tsx': { not: 'Duo trailing page of Analytics' },
  '/src/app/views/TaskTemplatesView.tsx': { not: 'to-do list form, opened from its hub page' },
  '/src/app/components/layout/IdentityHub.tsx': { not: 'Edit band details: a form page, opened from the Band page' },
  '/src/app/views/ContractsView.tsx': { not: 'document form, opened from its hub page' },
  '/src/app/views/InventoryView.tsx': { not: 'kit detail, opened from the gear hub page' },
  // A part's main button in its page's bottom bar (the next gig's kit, the rider): the page's own button, not a layer.
  '/src/app/components/bw/PageAction.tsx': { not: 'the page’s main button, in its bar' },
  // Gear 2.0, Laptop pose: the next gig's name and date on the upright half.
  '/src/app/components/gear/NextGigGear.tsx': { not: 'the next gig on the Display in Laptop pose: page content, not a layer' },
  '/src/app/components/bw/HubLayout.tsx': { not: 'the scrim behind a tablet hub detail: a close button, no other controls' },
  // Report and block (#787): just under the sheet's own shade, where that one leaves the docked nav bare.
  '/src/app/components/moderation/BarGuard.tsx': { not: 'aria-hidden, under the shade of the open sheet: a tap closes that sheet, no controls' },
  '/src/app/components/quotes/QuoteCreationWizard.tsx': {
    not: 'the "price list hasn\'t loaded" notice of a new quote: role="alert", no controls (it goes by itself or on a tap)',
  },
  '/src/app/components/dashboard/expanded/QuotesExpanded.tsx': {
    not: 'quote wizard and detail, opened from the Quotes card (the tablet wizard is a ComposerShell)',
  },
};

/**
 * Layers rendered in place (no portal): full-screen modals, the band invite
 * cards and confirm cards inside a card. The trap takes over a modal one only
 * when it is shown above the top layer; it ignores aria-modal="false" cards
 * (an invite arriving under a sheet's scrim) and counts what sits inside a
 * trapped layer as part of it.
 */
type InPlace = 'modal' | { nonModal: string } | { inline: string } | { pane: string };
const IN_PLACE: Record<string, InPlace> = {
  '/src/app/components/contracts/ContractGigPicker.tsx': { pane: 'the gigs a new contract starts from' },
  '/src/app/components/composer/Composer.tsx': 'modal',
  '/src/app/components/ui/LyricsViewer.tsx': 'modal',
  '/src/app/components/chat/NewChatModal.tsx': 'modal',
  // A chat file (#224): over the chat it came from, Close or Back returns to it.
  '/src/app/components/chat/ChatFileViewer.tsx': 'modal',
  '/src/app/components/modals/PersonalGigModal.tsx': 'modal',
  '/src/app/components/rehearsal/RehearsalPollVoteSheet.tsx': 'modal',
  // Laptop pose only: its Deck dialog reaches <body> through FoldSplit's portal.
  '/src/app/components/songs/SyncLinesSheet.tsx': 'modal',
  '/src/app/components/rehearsal/RehearsalPollModal.tsx': 'modal',
  '/src/app/components/dashboard/RehearsalSession.tsx': 'modal',
  '/src/app/components/dashboard/StageMode.tsx': 'modal',
  // Live stopped on this screen, in the place of Live (role="alertdialog").
  '/src/app/components/dashboard/LiveBoundary.tsx': 'modal',
  '/src/app/components/deputy/DeputyGigsScreen.tsx': 'modal',
  '/src/app/components/event/rider/RiderStage.tsx': 'modal',
  '/src/app/components/notifications/EventRSVPSheet.tsx': 'modal',
  '/src/app/components/onboarding/WelcomeScreen.tsx': 'modal',
  '/src/app/components/profile/CreateBandModal.tsx': 'modal',
  '/src/app/components/notifications/NotificationDetailModal.tsx': 'modal',
  '/src/app/components/gear/KitDetail.tsx': { pane: 'kit page: covers the gear hub on one page, beside the kit list on two' },
  '/src/app/components/notifications/UrgentNotificationPopup.tsx': 'modal',
  '/src/app/components/notifications/JoinRequestsPrompt.tsx': { nonModal: 'join request card for admins: can arrive while a sheet is open' },
  '/src/app/components/rehearsal/ProposalDeclinePanel.tsx': { inline: 'decline confirm inside the proposal' },
};

/**
 * Menus and lists rendered inside the screen or layer that opens them: for
 * the trap they belong to that layer (a list on <body> belongs to it through
 * aria-controls), so they never switch its Tab cycle off.
 */
const POPOVERS: Record<string, { inline: string; controls?: true }> = {
  '/src/app/components/ui/VenueAutocomplete.tsx': { inline: 'venue suggestions under the field', controls: true },
  '/src/app/components/event/rider/StagePlotView.tsx': { inline: '"Add here" on the stage' },
  '/src/app/components/bw/AnchoredMenu.tsx': { inline: 'a row "…" menu (contracts, members, invites, to-do lists), on <body> beside its button' },
};

/**
 * Every layer: a file named like one (…Modal, …Sheet, …Dialog, …Popup,
 * …Prompt, …Notice, …Overlay, …Drawer) or with a full-screen fixed element
 * (`fixed inset-0`). It must say what it is to the trap: a dialog (role,
 * aria-modal="true", or a dialog component such as BwSheet, FormSheet or ConfirmSheet, which renders one) or explicitly
 * not modal (aria-modal="false"). Otherwise it is listed here with the reason
 * it never opens above a sheet. A new layer fails until it is one of these.
 */
const LAYER_NAME = /(?:Modal|Sheet|Dialog|Popup|Prompt|Notice|Overlay|Drawer)\.tsx$/;
const SAYS_WHAT_IT_IS =
  /role="(?:alert)?dialog"|role=\{[^}]*dialog|aria-modal=|<(?:BwSheet|FormSheet|ConfirmSheet|ComposerShell|InviteCard)\b|(?:Dialog|AlertDialog|Drawer|Sheet)Primitive\./;
const NOT_A_LAYER_ABOVE_A_SHEET: Record<string, string> = {
  '/src/app/components/ui/lazyLayer.tsx': 'the spinner while a page downloads (touches go through) and, instead of a page whose file never came, its error screen',
  '/src/app/AuthenticatedApp.tsx': 'the app background, and the demo-chat notice opened from the chat list page',
  '/src/app/auth/callback.tsx': 'sign-in callback page, before the app',
  '/src/app/components/ui/ErrorBoundary.tsx': 'error page in place of the app',
  '/src/app/components/ui/LayerBoundary.tsx': 'error page in place of the page that did not draw',
  '/src/app/components/dashboard/RegiaMixNotice.tsx': 'inline words beside Play (role status or alert), not a floating layer',
  '/src/app/components/pages/PageSheet.tsx': 'a page of a score, on paper: page content, not a layer',
  '/src/app/components/dashboard/StageClick.tsx': 'aria-hidden click flash of Stage mode, no controls',
  '/src/app/components/bw/AnchoredMenu.tsx': 'aria-hidden backdrop of a row menu: a tap outside closes the menu, no controls',
  '/src/app/components/chat/ChatDetailModal.tsx': 'chat page, opened from the chat list page',
  '/src/app/components/calendar/CalendarLinkNotice.tsx': 'inline card (role="region") in the event and in Settings › Calendar sync (#285), not a floating layer',
  '/src/app/components/notifications/BandLinkNotice.tsx': 'the words and buttons inside InviteLinkNotice, which is the dialog',
  '/src/app/components/quotes/QuoteDetailModal.tsx': 'quote page, opened from the Quotes hub',
  '/src/app/components/profile/EditProfileModal.tsx': 'profile page, opened from the identity hub',
  '/src/app/components/band/BandRequired.tsx': 'Band members / Repertoire hub page when there is no band, opened from the identity hub',
  '/src/app/components/layout/IdentityHub.tsx': 'identity hub page',
  '/src/app/components/dashboard/expanded/ExpandedCardWrapper.tsx': 'hub page of a Home card',
  '/src/app/views/AnalyticsView.tsx': 'Analytics hub page',
  '/src/app/components/score/ScoreSheet.tsx': 'sheet music drawn inside the page, not a floating layer',
  '/src/app/views/RidersView.tsx': 'Riders & stage hub page, opened from the Band page',
  '/src/app/components/bw/HubLayout.tsx': 'tablet hub page (Members, Repertoire…), opened from the identity hub; its scrim closes the detail beside it',
};

describe('every layer says what it is to the focus trap', () => {
  const layers = Object.entries(SOURCES)
    .filter(([f, text]) => LAYER_NAME.test(f) || /fixed inset-0/.test(text))
    .map(([f]) => f)
    .sort();

  it('found the layers', () => {
    expect(layers.length).toBeGreaterThan(40);
  });

  it('each is a dialog, explicitly not modal, or listed with its reason', () => {
    const unknown = layers.filter((f) => !SAYS_WHAT_IT_IS.test(SOURCES[f]) && !(f in NOT_A_LAYER_ABOVE_A_SHEET));
    expect(unknown).toEqual([]);
  });

  it('the list holds no file that already says what it is, or is gone', () => {
    const stale = Object.keys(NOT_A_LAYER_ABOVE_A_SHEET).filter((f) => !SOURCES[f] || SAYS_WHAT_IT_IS.test(SOURCES[f]));
    expect(stale).toEqual([]);
  });

  it('the inbox is a modal dialog in both layouts (the bell can open it over a sheet); on two pages the detail is a region in it', () => {
    const inbox = SOURCES['/src/app/components/notifications/NotificationDetailModal.tsx'];
    expect(inbox.match(/role="dialog"\s+aria-modal="true"/g)).toHaveLength(1);
    // Two pages: a modal dialog too, except beside a page opened from it (12-20 case 18).
    expect(inbox).toContain(`role={behind ? 'region' : 'dialog'}`);
    expect(inbox).toContain(`aria-modal={behind ? undefined : 'true'}`);
    expect(inbox).toContain('role="region"');
    expect(inbox).toContain('useFocusTrap(splitRef, isOpen && split && !behind)');
    expect(inbox).toContain('useFocusTrap(pageRef, shown && !split)');
  });

  it('the app keeps the urgent pop-up waiting while the user types or picks, and Back then leaves it alone', () => {
    const app = SOURCES['/src/app/AuthenticatedApp.tsx'];
    expect(app).toContain('const typing = useTypingFocus();');
    expect(app).toMatch(/\{urgentNotification && [^\n]*&& !typing && \(/);
    expect(app).toMatch(/if \(s\.urgentNotification && [^\n]*&& !s\.typing\) \{\n\s*setUrgentNotification\(null\);/);
    // One gate, in the app: the pop-up itself has none.
    expect(SOURCES['/src/app/components/notifications/UrgentNotificationPopup.tsx']).not.toContain('useTypingFocus');
  });

  it('the RSVP and poll vote sheets (opened from the inbox and the urgent pop-up) have their own focus trap', () => {
    for (const f of ['/src/app/components/notifications/EventRSVPSheet.tsx', '/src/app/components/rehearsal/RehearsalPollVoteSheet.tsx'])
      expect(SOURCES[f], f).toContain('useFocusTrap(sheetRef, true)');
  });

  it('the kit page traps focus on one page only (on two it sits beside the list)', () => {
    expect(SOURCES['/src/app/components/gear/KitDetail.tsx']).toContain('useFocusTrap(pageRef, !twoPane)');
  });

  it('the urgent pop-up is a modal alert dialog marked data-bw-urgent (#271 leaves it out, so it never waits for itself)', () => {
    expect(SOURCES['/src/app/components/notifications/UrgentNotificationPopup.tsx']).toMatch(
      /role="alertdialog"\s+aria-modal="true"[\s\S]{0,80}data-bw-urgent=""/,
    );
  });

  it("the Duo rail's actions toolbar (where Close and Back move) is in every trap's Tab cycle but the urgent pop-up's", () => {
    expect(SOURCES['/src/app/components/layout/DuoRail.tsx']).toMatch(/role="toolbar"[\s\S]{0,300}data-bw-trap-include=""/);
    expect(SOURCES['/src/app/components/notifications/UrgentNotificationPopup.tsx']).toContain('useFocusTrap(cardRef, true, { rail: false })');
  });

  it('Create band is a modal dialog (it opens beside the docked band switcher on the Duo)', () => {
    expect(SOURCES['/src/app/components/profile/CreateBandModal.tsx']).toMatch(/role="dialog"[\s\S]{0,40}aria-modal="true"/);
  });
});

describe('layers rendered in place and the focus trap', () => {
  it('every dialog without a portal is listed', () => {
    const files = Object.entries(SOURCES)
      .filter(([, text]) => !text.includes('createPortal(') && /role="(?:alert)?dialog"|aria-modal/.test(text))
      .map(([f]) => f)
      .sort();
    expect(files).toEqual(Object.keys(IN_PLACE).sort());
  });

  for (const [file, kind] of Object.entries(IN_PLACE)) {
    const label = kind === 'modal' ? 'modal' : 'nonModal' in kind ? 'not modal' : 'pane' in kind ? 'modal on one page' : 'inline';
    it(`${file.replace('/src/', '')}: ${label}`, () => {
      const text = SOURCES[file];
      if (kind === 'modal') expect(text).toContain('aria-modal="true"');
      else if ('pane' in kind) {
        // A modal dialog on one page; a region beside the list on two.
        expect(text).toMatch(/role=\{twoPane \? 'region' : 'dialog'\}/);
        expect(text).toMatch(/aria-modal=\{twoPane \? undefined : 'true'\}/);
      } else if ('nonModal' in kind) {
        expect(text).toContain('aria-modal="false"');
        expect(text).not.toContain('aria-modal="true"');
      } else expect(text).not.toMatch(/aria-modal/);
    });
  }

  it('every menu and list is listed', () => {
    const files = Object.entries(SOURCES)
      .filter(([, text]) => /role="(?:listbox|menu)"/.test(text))
      .map(([f]) => f)
      .sort();
    expect(files).toEqual(Object.keys(POPOVERS).sort());
  });

  for (const [file, kind] of Object.entries(POPOVERS))
    if (kind.controls)
      it(`${file.replace('/src/', '')}: the field points at its list`, () => {
        expect(SOURCES[file]).toMatch(/aria-controls=/);
      });
});

describe('portal layers and the focus trap', () => {
  it('every createPortal is listed', () => {
    const files = Object.entries(SOURCES)
      .filter(([, text]) => text.includes('createPortal('))
      .map(([f]) => f)
      .sort();
    expect(files).toEqual(Object.keys(PORTALS).sort());
  });

  for (const [file, kind] of Object.entries(PORTALS)) {
    if (typeof kind === 'object' && 'not' in kind) continue;
    it(`${file.replace('/src/', '')} opens a dialog the trap hands over to`, () => {
      if (kind === 'dialog') expect(SOURCES[file]).toMatch(DIALOG);
      else {
        expect(SOURCES[file]).toContain(`<${kind.via}`);
        expect(SOURCES[kind.file]).toMatch(DIALOG);
      }
    });
  }

  it('the composer and the sheet are trapped layers', () => {
    expect(SOURCES['/src/app/components/composer/Composer.tsx']).toContain('useFocusTrap(');
    expect(SOURCES['/src/app/components/bw/Screen.tsx']).toContain('useFocusTrap(');
  });
});
