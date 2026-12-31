import { describe, it, expect } from 'vitest';
import app from '@/app/AuthenticatedApp.tsx?raw';
import gear from '@/app/views/InventoryView.tsx?raw';
// CSS imports are empty under vitest: the file itself (as StoreBanner.test does).
const readCss = async (file: string) => {
  const { readFileSync } = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync: (p: string, e: 'utf8') => string };
  return readFileSync(`${(globalThis as unknown as { process: { cwd(): string } }).process.cwd()}/${file}`, 'utf8');
};

/**
 * Block 2 review fixes, wired in the app: pages opened from inside another
 * stay over it (17, H1/H2); the page opened from a hub keeps the hub (10);
 * the last gig tapped wins (25); unsaved edits are asked about before the
 * band switches (M3).
 */
const block = (src: string, from: string, to: string) => {
  const at = src.indexOf(from);
  expect(at, from).toBeGreaterThan(-1);
  const end = src.indexOf(to, at + from.length);
  expect(end, to).toBeGreaterThan(at);
  return src.slice(at, end);
};

describe('pages over the page they were opened from', () => {
  it('17: the plan from a share sheet opens over it', () => {
    const open = block(app, 'const openSettings = (', 'const closeSettings');
    expect(open).toMatch(/nav\.openHub\('settings', section, front \? \{ over: true \}/);
  });

  it('H2: pricing from a gig, a quote or its share sheet, and a residency from a gig, open over them', () => {
    expect(block(app, 'const openPricingOver = ', '};')).toMatch(/nav\.openHub\('pricing', undefined, \{ over: true \}\)/);
    // The gig, the quotes, Analytics and Home's late client (2.0) hand over what comes back after it (#720, 183).
    expect(app.match(/\(afterClose\) => openPricingOver\('branding', afterClose\)/g)).toHaveLength(4);
    expect(app).toContain("onOpenBandSettings={() => openPricingOver('branding')}");
    expect(app).toMatch(/onOpenResidency=\{\(seriesId: string\) => nav\.openHub\('residency', \{ seriesId, bandId: selectedEvent\.band_id \}, \{ over: true \}\)\}/);
  });

  it('Back closes the page over first', () => {
    const back = block(app, 'if (nav.now().stack.length > 1 || top.hub || top.detail || top.over) {', 'return true;');
    expect(back).toMatch(/if \(top\.over\) nav\.close\(top\.over\.id\);/);
  });
});

describe('10: the page a gig was opened from stays', () => {
  it('Quotes, Gear and a residency stay open beneath the gig', () => {
    expect(app).toMatch(/onOpenEvent=\{\(eventId\) => \{ navigateToEvent\(eventId\); \}\}/);
    expect(block(app, 'onPrepareContract={(prefill) => {', '}}')).not.toMatch(/setExpandedCard\(null\)/);
    const gearOpen = block(app, 'detailInFront={nav.top.hub?.id', '/>');
    expect(gearOpen).not.toMatch(/setShowInventory\(false\)/);
    // Only for the night its page was opened from, which is the page beneath it (12-22).
    const night = block(app, 'onOpenNight={(eventId) => {', 'navigateToEvent(eventId)');
    expect(night.replace('if (openEventLayer?.eventId === eventId) { setOpenResidency(null); return; }', '')).not.toMatch(/setOpenResidency\(null\)/);
  });

  it('one pane: the hub stays mounted, not drawn, while the gig is in front', async () => {
    const css = await readCss('src/styles/duo-panes.css');
    expect(app).toMatch(/const detailFront = !twoPane && !!nav\.top\.detail && !!nav\.top\.hub && !nav\.top\.over;/);
    expect(app).toMatch(/toggleAttribute\('data-bw-detail-front', detailFront\)/);
    expect(css).toMatch(/html\[data-bw-detail-front\] \.bw-pane-hub \{\s*visibility: hidden !important;/);
  });

  it('Gear: the kit waits behind the gig', () => {
    expect(gear).toMatch(/\{openKit && openSummary && !loadError && !detailInFront && \(/);
  });
});

describe('25: the last gig tapped wins', () => {
  it('a list tap counts, and a late gig or its error never covers a newer page', () => {
    expect(block(app, 'const handleEventCardClick = (event: EventData) => {', 'runGuarded')).toMatch(/eventOpenSeqRef\.current \+= 1;/);
    const nav = block(app, 'const navigateToEvent = useCallback(', '}, [refetchEvents, explainMissingEvent]);');
    expect(nav).toMatch(/nav\.now\(\)\.seq === seqAtTap/);
    // Its one error report runs only while it is still the gig asked for.
    expect(nav.match(/setEventLoadError\(\{ id: eventDbId, kind: 'error'/g)?.length).toBe(1);
    expect(nav).toMatch(/if \(isCurrent\(\)\) setEventLoadError\(\{ id: eventDbId, kind: 'error', message \}\);/);
    expect(nav).toMatch(/explainMissingEvent\(eventDbId, openAt, isCurrent\)/);
    const explain = block(app, 'const explainMissingEvent = useCallback(', 'const navigateToEvent');
    expect(explain).not.toMatch(/setEventLoadError\(\{/);
  });
});

describe('M3: a push asks about unsaved edits before switching band', () => {
  it('the guard comes first', () => {
    const handler = block(app, 'const handler = async (ev: globalThis.Event) => {', 'if (d.screen === "chat" && d.chatId)');
    expect(handler.indexOf('runGuarded(resolve, undefined, answered)')).toBeGreaterThan(-1);
    expect(handler.indexOf('runGuarded(resolve, undefined, answered)')).toBeLessThan(handler.indexOf('askBandForRef.current('));
  });
});

describe('31: taken off a gig, I can write to an admin or clear the notice', () => {
  it('the message offers both, and Remove notice deletes that gig’s notices', () => {
    const page = block(app, "// Taken off the gig (12-20 case 31)", '/>');
    expect(page).toMatch(/t\('Message the admin'\)/);
    expect(page).toMatch(/void messageBandAdmin\(id\)/);
    expect(page).toMatch(/t\('Remove notice'\)/);
    expect(page).toMatch(/removeEventNotices\(eventLoadError\.id\)/);
    const remove = block(app, 'const removeEventNotices = async (eventDbId: string) => {', 'const messageBandAdmin');
    expect(remove).toMatch(/\.filter\('data->>event_id', 'eq', eventDbId\)/);
    expect(remove).toMatch(/deleteNotificationService\(n\.id\)/);
    expect(app).toMatch(/removed: \{ adminId: \(admins\?\.\[0\]/);
  });
});

describe('review 2', () => {
  it('H1: the Inbox keeps its list under what it opens; Back closes it in one press', () => {
    const close = block(app, 'const closeNotification = () => {', '};');
    expect(close).toMatch(/keepInboxList\(\);/);
    expect(close).not.toMatch(/setSelectedNotifications\(\[\]\)/);
    expect(block(app, 'const keepInboxList = () => {', '};')).toMatch(/collapseInbox\(inboxNotificationsRef\.current/);
    // Once the Inbox leaves the model (a menu item), its list goes too.
    expect(app).toMatch(/if \(inboxWasInStack\.current && !inboxInStack\) \{\s*setSelectedNotifications\(\[\]\);/);
    expect(app).toMatch(/if \(top\.hub\?\.id === 'inbox' && !top\.detail && !top\.over\) \{\s*closeInbox\(\);/);
  });

  it('H2: a residency over a gig is in front of the hub beneath', () => {
    expect(app).toMatch(/front=\{nav\.top\.over\?\.id === 'residency'\}/);
  });

  it('M1: Back closes a page over another before sheets beneath it', () => {
    const chain = block(app, 'backChainRef.current = (mode, asked = false) => {', '// 2. Modals');
    expect(chain.indexOf('if (!onTop && closePageOnTop(nav))')).toBeGreaterThan(-1);
    expect(chain.indexOf('if (!onTop && closePageOnTop(nav))')).toBeLessThan(chain.indexOf('// 1. Transient'));
  });

  it('M3: a gig asked for by id that can’t open stops the wait', () => {
    expect(block(app, 'const report = (e: NonNullable<typeof eventLoadError>) => {', '};')).toContain('eventPendingUntilRef.current = 0;');
  });
});

describe('5, 32: an answer keeps the page I was on, with a line saying what happened', () => {
  it('no answer opens the gig or the Calendar afterwards', () => {
    expect(app).not.toMatch(/setTimeout\(\(\) => navigateToEvent\(navId\)/);
    // The Inbox, the invite's Going and its Can't make it each say it with a line.
    expect(app).toContain('message: thanks ?? answerSentMessage(action === "accept_event"');
    expect(app).toMatch(/navId && !openSeries\) setSaveToast\(\{ message: answerSentMessage\(true/);
    expect(app).toContain('message: thanks ?? answerSentMessage(false)');
  });

  it('the admins not told (#288) comes before that line, on all three', () => {
    expect(app.match(/if \(failed\) sayAnswerDone\(\[failed\.outcome\], thanks \?\? answerDoneText\(/g)).toHaveLength(3);
  });
});

describe('12-25: the gig page says what I answered', () => {
  it('"dropped out" only after a Going; a yes to a quote is not "You\'re in"', () => {
    expect(app.match(/t\('You dropped out of this event\.'\)/g)).toHaveLength(1); // answerDoneText's own
    expect(app).toContain("answerDoneText('declined', told.previousStatus, told.bandId), told.bandId");
    expect(app).toMatch(/eventTypeOf\(ev\) === 'quote' \? answerDoneText\('confirmed', undefined, told\.bandId, true\) : t\("You're in"\)/);
    // From a notification too, an admin's as anybody's: free, not going.
    expect(app).toContain("possible ? t(\"You said you're free\") : title");
    expect(app.match(/answerSentMessage\((action === "accept_event"|true), [^;]*asksPossible\(/g)).toHaveLength(2);
    expect(app).toContain("const done = asksPossible(n.data) ?");
  });
});

describe('297: a band invite shows on Home on every screen', () => {
  it('Home’s next gig beside the list does not hide it; a page in the list column does', () => {
    // Never beside a chat: somebody is writing there (walk L1).
    expect(app).toContain("const cardsHidden = !!nav.top.hub || (!!nav.top.detail && (!twoPane || nav.top.detail.id === 'chat')) || isCreateEventOpen;");
    expect(block(app, '<PendingInvitesPrompt', '/>')).toContain('hidden={cardsHidden}');
    expect(block(app, '<JoinRequestsPrompt', '/>')).toContain('hidden={cardsHidden}');
  });
});

describe('CI 50864731202', () => {
  it('Calendar search closes with its section (a menu item)', async () => {
    const ev = (await import('../../views/EventsView.tsx?raw')).default as string;
    expect(ev).toMatch(/useCloseOnNavigate\(searchOpen, closeSearch\)/);
  });
});

describe('local e2e 12-21', () => {
  it('18: a page opened from the Inbox is in front: the Inbox waits beneath, undrawn', async () => {
    // But one notice opened by its push (292) is in front wherever it was tapped.
    expect(app).toMatch(/const isNotificationsOpen = inboxOpen \|\| nav\.top\.detail\?\.id === 'notification'\s*\|\| \(!inboxInStack && \(!!selectedNotification \|\| selectedNotifications\.length > 0\)\);/);
    expect(app).toMatch(/behind=\{inboxPageInFront\}/);
    // The pages mounted over the whole app close too: To practice, Band files, the lyrics reader.
    const fronts = app.slice(app.indexOf('closeFrontsRef.current = (sheet) => {'), app.indexOf('emitNavigate(nav.lit);'));
    for (const close of ['closeToPractise', 'closeBandFiles', 'closeLyricsToLeave', 'closeChordEditor', 'closeSuggestChange']) expect(fronts).toContain(`${close}();`);
    // They hold typed text (chords): a quote opened from Home or from its toast asks about it first.
    const quoteOpens = [...app.matchAll(/(.{0,32})closeLayersFor\("card"\); setQuoteFocus\((?:quoteId(?:, turn, true)?|savedQuoteId)\)/g)].map((m) => m[1]);
    // The third, "Ask the client about the change" on a contract, has the contract's own form in front: that one asks
    // (leaveForm) before it says where to go, and asking here too would be the same question twice.
    const [fromContract, others] = [quoteOpens.filter((x) => x.includes('closeContracts(); ')), quoteOpens.filter((x) => !x.includes('closeContracts(); '))];
    expect([fromContract.length, others.length]).toEqual([1, 2]);
    for (const before of others) expect(before).toMatch(/runGuarded\(\(\) => \{ $/);
    const contracts = (await import('../../views/ContractsView.tsx?raw')).default as string;
    expect(contracts).toMatch(/const askAbout = \(quoteId: string\) =>\s*leaveForm\(\(\) => \{[^}]*onAskClient\?\.\(quoteId\);/);
    expect(contracts.match(/onAskClient\?\.\(/g)).toHaveLength(1);
    // Its push closes the sheets in front and opens on the Inbox: nothing covers it.
    expect(app).toMatch(/if \(row\) \{[^}]*closeLayersFor\("view"\);\s*openInboxRef\.current\(\);\s*setSelectedNotification\(row\);/);
    expect(app).toMatch(/isOpen=\{isNotificationsOpen\}/);
  });
  it('12: on the iPhone Duo the guide sits under the rail, so a menu item stays a tap away', async () => {
    const academy = (await import('../../components/academy/AcademySheet.tsx?raw')).default as string;
    expect(academy).toMatch(/rail \? 'z-\[185\]' : 'z-\[200\]'/);
  });
});

describe('b2-forms review 12-21', () => {
  it('a notification tap asks about unsaved changes before closing or opening anything', () => {
    expect(app).toMatch(/const handleNotificationClick = \(ids: number\[\], actionType: string\) =>\s*runGuarded\(\(\) => askToLeaveLive\(\(\) => \{ void handleNotificationClickNow\(ids, actionType\); \}\)\);/);
    // The push path (the Inbox's rows, system notifications) waits for the same answer first.
    const push = block(app, 'const handler = async (ev: globalThis.Event) => {', 'reopen = pageInFrontRef');
    expect(push).toMatch(/await new Promise<void>\(\(resolve\) => runGuarded\(resolve, undefined, answered\)\);[^;]*await new Promise<void>\(\(resolve\) => askToLeaveLive\(resolve\)\);/);
  });
});

describe('CI 50873474454', () => {
  it('6: the gig stays on the left only for a chat opened from it, not for a gig opened from a chat', () => {
    expect(app).toMatch(/const on = twoPane && !!selectedChat && !!selectedEvent && chatInFront;/);
    expect(app).toMatch(/const chatInFront = nav\.top\.detail\?\.id === 'chat';/);
  });
});

describe('3 on the iPhone Duo', () => {
  it('the rail’s profile is the lit item while Settings or one of its pages is open', async () => {
    const rail = (await import('../../components/layout/DuoRail.tsx?raw')).default as string;
    const nav = (await import('../../components/layout/BottomNavigation.tsx?raw')).default as string;
    expect(rail).toMatch(/aria-current=\{isProfileOpen \|\| profileLit \? 'page' : undefined\}/);
    expect(nav).toMatch(/profileLit=\{isSettingsActive\}/);
  });
});

describe('2 in Repertoire (CI shots 12-21)', () => {
  it('the suggestions opened from a notice are the detail: the filter rail folds, never three columns', async () => {
    const rep = (await import('../../views/SetlistManagerView.tsx?raw')).default as string;
    // Two columns, the open Duo's two pages too.
    expect(rep).toContain("const beside = hubShell === 'rail' || hubShell === 'book';");
    expect(rep).toContain('|| (beside && !!suggestionsScreen)}');
    expect(rep).toContain('if (beside && suggestionsScreen) closeSongSuggestions();');
  });
});

describe('review 3', () => {
  it('H1: on the iPhone Duo a page opened from the Inbox has the menu', () => {
    expect(app).toContain("const inboxPageInFront = inboxOpen && !!nav.top.detail && nav.top.detail.id !== 'notification';");
    expect(app).toContain('!!expandedCard || (isNotificationsOpen && !inboxPageInFront) || isDayPickerOpen');
  });

  it('M2: a residency in front stays under the tablet’s menu (z 103) and over Settings (z 100/101)', async () => {
    const res = (await import('../../components/residency/ResidencyScreen.tsx?raw')).default as string;
    const z = Number(/front \? 'z-\[(\d+)\]'/.exec(res)?.[1]);
    expect(z).toBeGreaterThan(101);
    expect(z).toBeLessThan(103);
    // A night that can't open says so over the residency, not under it.
    const err = Number(/\{eventLoadError && \([\s\S]{0,200}?z-\[(\d+)\]/.exec(app)?.[1]);
    expect(err).toBeGreaterThanOrEqual(z);
    expect(err).toBeLessThan(103);
    expect(app.indexOf('{eventLoadError && (')).toBeGreaterThan(app.indexOf('<ResidencyScreen'));
  });

  it('L3: Back closes a form opened on top of an over page before that page', () => {
    expect(app).toContain('const onTop = s.eventLoadError || s.showPersonalGigModal || s.showNewChat || s.showProposeRehearsalModal;');
  });
});

describe('merge with #720 and #741', () => {
  it('183: the balance sheet comes back when Pricing leaves the stack, not when a page covers it', () => {
    expect(app).toContain("[p.hub, p.over, p.under].some((l) => l?.id === 'pricing')");
    expect(app).toContain('useAfterClose(pricingInStack)');
    // Only over the page that asked: a menu item tapped on Pricing leaves that page too.
    expect(block(app, 'const openPricingOver = ', "nav.openHub('pricing'")).toContain('top.detail?.key === asker || top.hub?.key === asker');
  });

  it('178: a gig opened from Analytics opens in front of it, and closing it returns there', () => {
    const from = app.indexOf('onOpenEvent={(eventId) => { setCalendarFocusMonth(null);');
    expect(from).toBeGreaterThan(-1);
    expect(app.slice(from, app.indexOf('\n', from))).not.toContain('setShowAnalytics(false)');
  });

  it('1: a song tapped with a setlist open beside the list takes its place, after its unsaved changes', async () => {
    const rep = (await import('../../views/SetlistManagerView.tsx?raw')).default as string;
    const row = block(rep, 'const showSongRow = (song: Song, open: boolean) => {', '  };');
    expect(row).toMatch(/else if \(editingSetlistId\) guardEditor\(\(\) => \{\s*closeSetlistEditor\(\);\s*setOpenSongId\(song\.id\);/);
    // A song waiting to be sent opens its own sheet (#741), before any of that.
    expect(row.indexOf("state === 'waiting'")).toBeLessThan(row.indexOf('editingSetlistId'));
  });
});

describe('a notification over a quote or the song suggestions', () => {
  it('Back opens them again only when their page went off screen, never over what was picked meanwhile', () => {
    expect(app).toContain('reopen = () => { if (quotePageInFrontRef.left !== quotesLeft) setQuoteFocus(quote); };');
    expect(app).toContain('reopen = () => { if (!songSuggestionsOpen()) openSongSuggestions(suggestions); };');
  });

  it('Back closes the profile only when it is on top, not beneath the gig or chat opened from it', () => {
    expect(app).toContain("if (s.showEditProfile && topOf(nav.now()).detail?.id === 'profile') {");
  });
});
