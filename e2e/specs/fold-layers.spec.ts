import type { Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { liveTransport, openSetlistView } from '../support/live';
import { openReadiness } from '../support/event';
import { escapeRe, eventDetail, isWide, leaveBand, openCreate, openEvent, openPollBuilder, quoteMore, quotePage, rehearsalPlace, SEED, intoLive } from '../support/flows';
import { howToStart, toYourBand } from '../support/arrival';
import { hubRow, openHub, openHubPage } from '../support/hub';
import { DUO_KEYBOARD_DECK_H, focusedField, showKeyboard } from '../support/keyboard';
import { editSongSection } from '../support/songs';

/**
 * Layers that must work on special layouts.
 *
 * - @laptop (Duo in Laptop pose only): the Create layers keep every control
 *   off the fold band (app.check measures it). Known open bug on main:
 *   member "Log personal gig" (its venue search) and the rehearsal wizard
 *   put controls on it.
 * - iPad composers: the location field suggests venues while typing
 *   (reported on device; passes here with the stubbed place search).
 */

const venueSuggestion = (app: App, q: string) => app.page.getByRole('option', { name: new RegExp(`${q} Studios`) });

test.describe('Duo Laptop pose: nothing on the fold', () => {
  test.describe('member', () => {
    test.use({ role: 'member' });

    test('@laptop Log personal gig and its venue search stay off the fold', async ({ app }) => {
      await openCreate(app, 'New personal gig');
      await app.check('Log personal gig');
      const venue = app.page
        .getByPlaceholder(app.t('Venue or address'))
        .or(app.page.getByPlaceholder(app.t('Search venue or location...')))
        .filter({ visible: true })
        .first();
      await venue.click();
      await venue.fill('Blackbox');
      await expect(venueSuggestion(app, 'Blackbox').first()).toBeVisible();
      await app.check('Log personal gig: venue search');
    });

    test('@laptop Propose rehearsal stays off the fold', async ({ app }) => {
      await openCreate(app, 'Propose rehearsal');
      await expect(app.page.getByPlaceholder(app.t('e.g. Practice new setlist transitions'))).toBeVisible();
      await app.check('Propose rehearsal');
    });
  });

  test('@laptop the rehearsal wizard stays off the fold', async ({ app }) => {
    await openCreate(app, 'New rehearsal');
    await app.check('rehearsal wizard');
  });

  test('@laptop the poll builder stays off the fold', async ({ app }) => {
    await openPollBuilder(app);
    await expect(app.page.getByRole('textbox', { name: app.t('Poll title'), exact: true }).filter({ visible: true }).first()).toBeVisible();
    await app.check('poll builder');
  });

  test('@laptop the Create menu and the gig wizard stay off the fold', async ({ app }) => {
    await app.tab('Create');
    await app.check('Create menu');
    await app.page.getByRole('dialog').last().getByRole('button', { name: new RegExp(`^${app.t('New gig')}`, 'i') }).first().click();
    await app.check('gig wizard');
  });
});

test.describe('Duo Laptop pose: screens off the fold', () => {
  /**
   * Home in Laptop pose is the Band desk (BandDeskMode over the whole
   * screen). The normal Home stays mounted under it, so its "View Analytics"
   * was in the accessibility tree but under the desk: a tap landed on the
   * desk, and the desk had no way to Analytics. The desk offers it on the
   * Deck, and the Home under it is out of reach.
   */
  test('@laptop Home: View Analytics is a real tap on the Band desk', async ({ app, duo }) => {
    const desk = app.page.getByRole('region', { name: app.t('Band desk') });
    await expect(desk).toBeVisible();
    const go = app.button('View Analytics', { exact: true });
    await expect(go).toHaveCount(1);
    await expect(desk.getByRole('button', { name: app.t('View Analytics'), exact: true })).toBeVisible();
    const box = (await go.boundingBox())!;
    const fold = duo!.foldBand!;
    expect(box.y, 'View Analytics on the Deck, below the fold').toBeGreaterThanOrEqual(fold.bottom);
    await app.check('Band desk');
    await go.click();
    // An admin's Analytics: the money overview's six months (plan F6, 212).
    await expect(app.page.getByRole('heading', { name: app.t('Money in and out') }).filter({ visible: true }).first()).toBeVisible();
    await app.check('Analytics from the Band desk');
  });

  test.describe('member', () => {
    test.use({ role: 'member' });

    /**
     * The save toast rests on the Display just above the fold, but it used to
     * slide in (and out) from 50px lower, across the fold: the health check
     * caught its Dismiss button there at random (#217). Every frame of its
     * way in and out stays off the fold.
     */
    test('@laptop the save toast never crosses the fold, on its way in or out', async ({ app, duo }) => {
      const fold = duo!.foldBand!;
      await openEvent(app, SEED.rehearsalTomorrow);
      await app.page.evaluate(() => {
        const w = window as unknown as { __toastFrames: number[][]; __toastStop?: boolean };
        w.__toastFrames = [];
        const tick = () => {
          const t = document.querySelector('.bw-toast');
          if (t) {
            const r = t.getBoundingClientRect();
            w.__toastFrames.push([Math.round(r.top), Math.round(r.bottom)]);
          }
          if (!w.__toastStop) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await app.page.getByRole('button', { name: app.t('Change'), exact: true }).first().click();
      await app.page.getByRole('radio', { name: app.t("I can't"), exact: true }).first().click();
      // 2.0: an answer can be taken back, so its toast has Undo where it had the X.
      const undo = app.page.locator('.bw-toast').getByRole('button', { name: app.t('Undo'), exact: true });
      await expect(undo).toBeVisible();
      await app.page.waitForTimeout(600);
      await undo.click();
      await expect(app.page.locator('.bw-toast')).toHaveCount(0);
      const frames = await app.page.evaluate(() => {
        const w = window as unknown as { __toastFrames: number[][]; __toastStop?: boolean };
        w.__toastStop = true;
        return w.__toastFrames;
      });
      expect(frames.length, 'toast frames recorded').toBeGreaterThan(3);
      const onFold = frames.filter(([top, bottom]) => bottom > fold.top && top < fold.bottom);
      expect(onFold, `toast frames across the fold ${fold.top}–${fold.bottom}`).toEqual([]);
    });
  });

  test('@laptop Stage mode: no setlist row rests on the fold', async ({ app }) => {
    await openEvent(app, SEED.gigToday);
    await intoLive(app);
    // Laptop pose: the song on the upright half, the controls on the flat one, over
    // Stage mode, also when the gig was opened over a hub (search, Calendar).
    await expect(app.page.locator('.bw-fold-display')).toBeVisible();
    await expect(liveTransport(app.page)).toBeVisible();
    await app.check('Live');
    await openSetlistView(app);
    await app.check('Live, the setlist');
  });

  /**
   * A song suggestion (here a lyrics correction, opened from its
   * notification) scrolled as one page, so its diff ran across the fold and,
   * scrolled, so did the Reason field and Accept / Reject. Like the other
   * full-screen forms its header holds the Display and the review lies on
   * the Deck.
   */
  test('@laptop a song suggestion keeps its review on the Deck', async ({ app, duo }) => {
    const fold = duo!.foldBand!;
    await app.page.getByRole('button', { name: /^Notifications/ }).filter({ visible: true }).first().click();
    await app.page.getByRole('button', { name: /Lyrics correction/ }).first().click();
    const view = app.page.getByRole('dialog', { name: app.t('Suggestions') });
    const tabs = view.getByRole('group', { name: app.t('Before and after') });
    await expect(tabs).toBeVisible();
    const top = (await tabs.boundingBox())!.y;
    expect(top, `the review starts on the Deck (fold ${fold.top}–${fold.bottom})`).toBeGreaterThanOrEqual(fold.bottom);
    await app.check('song suggestion');
    await view.getByRole('button', { name: app.t('Reject'), exact: true }).scrollIntoViewIfNeeded();
    await app.check('song suggestion, scrolled');
  });

  /**
   * The song form scrolled its fields across the whole screen, so a scrolled
   * field rested on the fold (#298, voice-parts on CI). The song editor of 2.0
   * splits the two halves: what is edited scrolls on the Display, over the
   * keyboard, and its three parts are on the Deck. Checked at every scroll
   * position of its longest part (Lyrics & chords).
   */
  test('@laptop the song editor keeps its fields on the Display and its parts on the Deck, wherever it is scrolled', async ({ app, duo }) => {
    const fold = duo!.foldBand!;
    await openHub(app);
    await hubRow(app, 'Repertoire').click();
    await app.settle();
    const sheet = await editSongSection(app, 'Paper Boats', 'lyrics');
    const lyrics = sheet.getByRole('textbox', { name: app.t('Lyrics'), exact: true });
    await expect(lyrics).toBeVisible();
    // The form's scroller, moved a little at a time from top to bottom.
    const scrollTo = (top: number) =>
      lyrics.evaluate((el, top) => {
        let sc: HTMLElement | null = el.parentElement;
        while (sc && !(sc.scrollHeight > sc.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
        if (!sc) return null;
        sc.scrollTop = top;
        return { bottom: sc.getBoundingClientRect().bottom, at: sc.scrollTop, max: sc.scrollHeight - sc.clientHeight };
      }, top);
    const start = await scrollTo(0);
    expect(start, 'the editor scrolls').not.toBeNull();
    expect(start!.bottom, `the fields end on the Display (fold ${fold.top}–${fold.bottom})`).toBeLessThanOrEqual(fold.top + 1);
    const parts = (await sheet.locator('[data-editor-tabs]').boundingBox())!;
    expect(parts.y, `the parts are on the Deck (fold ${fold.top}–${fold.bottom})`).toBeGreaterThanOrEqual(fold.bottom - 1);
    for (let top = 0; top <= start!.max + 40; top += 40) {
      await scrollTo(top);
      await app.check(`Song editor, scrolled to ${top}`);
    }
  });

  test('@laptop Deputy gigs: the reply field is off the fold', async ({ app }) => {
    await leaveBand(app, true);
    await expect(app.page.getByRole('textbox').filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
    await app.check('Sub gigs');
  });

  test('@laptop first arrival: "How do you start?" and "Your band" keep their choices off the fold', async ({ app }) => {
    await leaveBand(app, false);
    await expect(howToStart(app)).toBeVisible({ timeout: 30_000 });
    await app.check('How do you start?');
    await toYourBand(app);
    await app.check('Your band');
  });

  test.describe('signed out', () => {
    test.use({ autoOpen: false });

    test('@laptop Create account: no field or Show password on the fold', async ({ app }) => {
      await app.page.addInitScript(() => localStorage.removeItem('bw-demo-session'));
      await app.page.goto('/');
      await app.page.getByRole('button', { name: app.t('Get started'), exact: true }).click();
      await expect(app.page.getByRole('heading', { name: new RegExp(app.t('Create account'), 'i') }).first()).toBeVisible();
      await app.check('Create account');
    });
  });
});

/**
 * Laptop pose with the keyboard up: the web view ends at the keyboard but the
 * fold stays where it is, so only a strip of the Deck is left above the keys.
 * The field being typed in rests there (or on the Display), never on the fold
 * band or under a pinned header (seen on the Duo simulator: Deputy gigs'
 * message field at y 418–488, inside the fold band).
 */
test.describe('Duo Laptop pose: the field being typed in stays in sight', () => {
  /** A new contract's text, with Details open under it. */
  async function openContractText(app: App) {
    await openEvent(app, SEED.gigToday);
    await openReadiness(app);
    const row = eventDetail(app).getByRole('button', { name: new RegExp(app.t('No contract yet')) });
    await row.scrollIntoViewIfNeeded();
    await row.click();
    await app.settle();
    await expect(app.page.getByRole('heading', { name: app.t('Read it, then send it'), exact: true })).toBeVisible();
    await app.page.getByRole('button', { name: app.t('Edit the text'), exact: true }).click();
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Details')}`) }).filter({ visible: true }).last().click();
    const fields = app.page.locator('.bw-fold-form input:visible, .bw-fold-form textarea:visible');
    await expect(fields.first()).toBeVisible();
    return fields;
  }
  /** A saved quote (the birthday, a draft) in the editor. */
  async function openQuoteEditor(app: App) {
    await app.page.evaluate(() => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'quotes', quoteId: '10000384-0000-4000-8000-000000000900' } })));
    await expect(quotePage(app)).toBeVisible();
    await app.settle();
    await quoteMore(app, 'Edit quote');
    await expect(app.page.locator('[data-wizard-type=quote]').filter({ visible: true }).last()).toBeVisible();
    await app.settle();
  }

  async function typeOnDeck(app: App, field: Locator, fold: { top: number; bottom: number }, scrolledTo?: number, height?: number, text = 'See you there') {
    const kb = await showKeyboard(app, field, { scrolledTo, height });
    // On the Deck strip between the fold band and the keys; a field taller
    // than that strip (a long text box) rests whole on the Display instead.
    const rests = async () => {
      const at = await focusedField(app);
      expect(at, 'a focused field').not.toBeNull();
      const where = `field at ${at!.top}–${at!.bottom}, fold ${fold.top}–${fold.bottom}, keyboard from ${at!.viewH}`;
      const onDeck = at!.top >= fold.bottom && at!.bottom <= at!.viewH;
      const tall = at!.bottom - at!.top > at!.viewH - fold.bottom;
      const onDisplay = at!.top >= 0 && at!.bottom <= fold.top;
      expect(onDeck || (tall && onDisplay), where).toBe(true);
      expect(at!.shows, `nothing covers the field (${where})`).toBe(true);
    };
    await rests();
    await field.pressSequentially(text);
    await expect(field).toHaveValue(new RegExp(escapeRe(text)));
    await rests();
    await kb.hide();
  }

  test('@laptop Deputy gigs: the message to the band stays on the Deck while typing', async ({ app, duo }) => {
    await leaveBand(app, true);
    const note = app.page.getByPlaceholder(app.t('e.g. I can bring my own amp')).filter({ visible: true }).first();
    await expect(note).toBeVisible({ timeout: 30_000 });
    // A sub's first time: the welcome card comes a moment after the page. Closed before typing, or it
    // is closed in the middle of it and takes the focus along (CI 12-28: the "field" read was the page).
    const tour = app.page.getByRole('button', { name: app.t('Close tour'), exact: true });
    await app.page.removeLocatorHandler(tour);
    await tour.click();
    await expect(tour).toBeHidden();
    await app.settle();
    // Where iOS's own focus scroll left it on the simulator: on the fold.
    await typeOnDeck(app, note, duo!.foldBand!, 418);
    await app.check('Deputy gigs after typing');
  });

  test('@laptop Deputy gigs over the app: the message stays clear of the pinned header', async ({ app, duo }) => {
    await openHubPage(app, 'Sub gigs');
    const note = app.page.getByPlaceholder(app.t('e.g. I can bring my own amp')).filter({ visible: true }).first();
    await typeOnDeck(app, note, duo!.foldBand!, 418);
    await app.check('Deputy gigs (in the app) after typing');
  });

  test('@laptop New contract: a field stays on the Deck while typing', async ({ app, duo }) => {
    const fields = await openContractText(app);
    // The text, on top, then the title in Details.
    await typeOnDeck(app, fields.first(), duo!.foldBand!);
    await typeOnDeck(app, app.page.getByLabel(app.t('Document title *')), duo!.foldBand!);
    await app.check('New contract after typing');
  });

  test('@laptop the gig wizard: a field stays on the Deck while typing', async ({ app, duo }) => {
    await app.tab('Create');
    await app.page.getByRole('dialog').last().getByRole('button', { name: new RegExp(`^${app.t('New gig')}`, 'i') }).first().click();
    await app.settle();
    const fields = app.page.locator('.bw-fold-form input[type="text"]:visible, .bw-fold-form input:not([type]):visible, .bw-fold-form textarea:visible');
    await expect(fields.first()).toBeVisible();
    await typeOnDeck(app, fields.first(), duo!.foldBand!);
    await app.check('gig wizard after typing');
  });

  /**
   * The EV Duo simulator's keyboard covers the whole Deck: the web view ends
   * at the fold (456 pt), so a hub's pinned header (it holds the Display)
   * covered the whole view and the field had nowhere to rest (Deputy gigs'
   * message at 850–920, hidden). The field rests on the Display instead.
   */
  test.describe('keyboard over the whole Deck', () => {
    async function typeOnDisplay(app: App, field: Locator, fold: { top: number; bottom: number }, backInSight = true, text?: string) {
      await typeOnDeck(app, field, fold, undefined, DUO_KEYBOARD_DECK_H, text);
      // The rail's search field closes with the keyboard.
      if (!backInSight) return;
      // Keyboard down: the header is pinned again and the field is back in
      // sight, not left under it.
      const after = await field.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const at = document.elementFromPoint(r.left + Math.min(24, r.width / 2), (r.top + r.bottom) / 2);
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), shows: !!at && (at === el || el.contains(at)) };
      });
      expect(after.shows, `the field shows after the keyboard closes (${after.top}–${after.bottom})`).toBe(true);
    }
    /** The half typed in has all the height above the keys: whole, under the clock, and back in sight afterwards. */
    async function typeAnywhere(app: App, field: Locator) {
      const kb = await showKeyboard(app, field, { height: DUO_KEYBOARD_DECK_H });
      const clock = await app.page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bw-status-bottom')) || 0);
      const rests = async () => {
        const at = (await focusedField(app))!;
        const where = `field at ${at.top}–${at.bottom}, clock to ${clock}, keyboard from ${at.viewH}`;
        expect(at.top >= clock && at.bottom <= at.viewH && at.shows, where).toBe(true);
      };
      await rests();
      await field.pressSequentially('See you there');
      await expect(field).toHaveValue(/See you there/);
      await rests();
      await kb.hide();
      await app.page.waitForTimeout(400);
      await expect(field).toBeInViewport({ ratio: 1 });
    }
    // A hub row further down: scrolled onto the Deck (under the pinned
    // header, above the Deck bar) and tapped there, as a person does.
    async function openLowerHubPage(app: App, source: string, deckTop: number) {
      await openHub(app);
      const row = hubRow(app, source);
      await row.evaluate((el, y) => {
        let s = el.parentElement;
        while (s && !/(auto|scroll)/.test(getComputedStyle(s).overflowY)) s = s.parentElement;
        if (s) s.scrollTop += el.getBoundingClientRect().top - y;
      }, deckTop + 24);
      await row.click();
      await app.settle();
    }

    test('@laptop Deputy gigs over the app: the message rests on the Display', async ({ app, duo }) => {
      await openHubPage(app, 'Sub gigs');
      const note = app.page.getByPlaceholder(app.t('e.g. I can bring my own amp')).filter({ visible: true }).first();
      await typeOnDisplay(app, note, duo!.foldBand!);
      await app.check('Deputy gigs (in the app) after typing, keyboard over the Deck');
    });

    // A member: a band's only admin is asked to hand it over first, with no word to type.
    test.describe('a member', () => {
      test.use({ role: 'member' });
      test('@laptop Delete account: the word to type is in sight', async ({ app }) => {
        await openHub(app, 'you');
        await hubRow(app, 'Settings & account').click();
        await app.page.getByRole('button', { name: new RegExp(escapeRe(app.t('Privacy & account'))) }).first().click();
        await app.page.getByRole('button', { name: app.t('Delete account'), exact: true }).first().click();
        const field = app.page.locator('#delete-account-confirm');
        await expect(field).toBeVisible();
        await typeAnywhere(app, field);
        await app.page.getByRole('dialog', { name: app.t('Delete account?') }).getByRole('button', { name: app.t('Cancel'), exact: true }).click();
        await expect(field).toHaveCount(0);
      });
    });

    test('@laptop Account hub: the band details rest on the Display', async ({ app, duo }) => {
      await openHub(app);
      await app.page.getByRole('region', { name: app.t('Admins only') }).getByRole('button', { name: app.t('Edit band details'), exact: true }).click();
      const name = app.page.locator('#hub-band-name');
      await expect(name).toBeVisible();
      await typeOnDisplay(app, name, duo!.foldBand!);
      await typeOnDisplay(app, app.page.locator('#hub-band-bio'), duo!.foldBand!);
      await app.check('Account hub band details after typing, keyboard over the Deck');
    });

    // On the Duo a hub's search lives in the rail (Duo/Rail Search Field).
    for (const [page, label, placeholder] of [
      ['Gear & inventory', 'Search equipment', 'Search'],
      ['Contracts & docs', 'Search documents', 'Search'],
    ] as const) {
      test(`@laptop ${page}: the search field rests on the Display`, async ({ app, duo }) => {
        await openLowerHubPage(app, page, duo!.foldBand!.bottom);
        // Gear opens on what goes to the next gig; its list, with the search, is the second tab.
        if (page === 'Gear & inventory') {
          await app.page.getByRole('tab', { name: new RegExp(`^${escapeRe(app.t('Items'))}`, 'i') }).first().click();
          await app.settle();
        }
        await app.page.getByRole('button', { name: app.t(label), exact: true }).filter({ visible: true }).first().click();
        const search = app.page.getByPlaceholder(app.t(placeholder)).filter({ visible: true }).first();
        await expect(search).toBeVisible();
        await typeOnDisplay(app, search, duo!.foldBand!, false);
        await app.check(`${page} search after typing, keyboard over the Deck`);
      });
    }

    test('@laptop Gear & inventory: Add gear rests on the Display', async ({ app, duo }) => {
      await openLowerHubPage(app, 'Gear & inventory', duo!.foldBand!.bottom);
      await app.page.getByRole('button', { name: app.t('Add gear'), exact: true }).filter({ visible: true }).first().click();
      const name = app.page.getByLabel(app.t('What is it?')).filter({ visible: true }).first();
      await expect(name).toBeVisible();
      await typeOnDisplay(app, name, duo!.foldBand!);
      await app.check('Add gear after typing, keyboard over the Deck');
    });

    // The song form was a full-screen form (fields on the Deck); its successor,
    // the song page's Editor (block 3), gives the Display to the field being
    // typed in while the keyboard is up (index.css).
    test('@laptop the song editor: its fields rest on the Display while typing', async ({ app, duo }) => {
      await openHub(app);
      await hubRow(app, 'Repertoire').click();
      await app.settle();
      const sheet = await editSongSection(app, 'Paper Boats', 'info');
      const fields = sheet.locator('input[type="text"]:visible, input:not([type]):visible');
      await expect(fields.first()).toBeVisible();
      await typeOnDisplay(app, fields.first(), duo!.foldBand!);
      // The song's length: minutes and seconds.
      await typeOnDisplay(app, sheet.getByLabel(app.t('Length'), { exact: true }), duo!.foldBand!, true, '3:30');
      // The band's note too: the pinned Save above the keyboard must not cover it.
      await typeOnDisplay(app, sheet.locator('textarea:visible').first(), duo!.foldBand!);
      await app.check('Song editor after typing, keyboard over the Deck');
    });

    /**
     * A page in two halves (FoldSplit), Dec 23 on the simulator: the summary
     * kept the Display and the form had no height, so the venue was typed
     * blind. The form takes the height left, and gives it back afterwards.
     */
    test('@laptop a quote: the form comes up over the summary while typing', async ({ app, duo }) => {
      const fold = duo!.foldBand!;
      await openQuoteEditor(app);
      const split = app.page.locator('.bw-fold-split').last();
      const summary = split.locator('.bw-fold-display');
      await expect(summary).toBeVisible();
      const venue = split.getByPlaceholder(app.t('Venue or address')).first();
      await venue.evaluate((el) => void ((window as unknown as { __venue: Element }).__venue = el));
      const kb = await showKeyboard(app, venue, { height: DUO_KEYBOARD_DECK_H });
      const inSight = async (what: string) => {
        const at = await focusedField(app);
        const where = `${what} at ${at!.top}–${at!.bottom}, keyboard from ${at!.viewH}`;
        expect(at!.top, where).toBeGreaterThanOrEqual(duo!.regions.status!.h);
        expect(at!.bottom, where).toBeLessThanOrEqual(at!.viewH);
        expect(at!.shows, `nothing covers it: ${where}`).toBe(true);
      };
      await app.page.screenshot({ path: test.info().outputPath('quote-typing.png') });
      await inSight('the venue');
      await expect(summary).toBeHidden();
      await venue.fill('');
      await venue.pressSequentially('Corner Room');
      await inSight('the venue, typed');
      await expect(venue).toHaveValue('Corner Room');
      expect(await venue.evaluate((el) => el === (window as unknown as { __venue: Element }).__venue && document.activeElement === el), 'the same field, still typing').toBe(true);
      // On to the next field without lowering the keyboard, up and down the form.
      await app.page.keyboard.press('Escape');
      const others = split.locator('.bw-fold-deck').locator('input[type="text"]:visible, input:not([type]):visible, input[inputmode]:visible, textarea:visible');
      for (const i of [0, (await others.count()) - 1]) {
        await others.nth(i).focus();
        await app.page.waitForTimeout(450);
        await inSight(`field ${i}`);
      }
      await kb.hide();
      await app.page.waitForTimeout(400);
      await expect(summary).toBeVisible();
      const deck = (await split.locator('.bw-fold-deck').boundingBox())!;
      expect(deck.y, 'the form is back on the Deck').toBeGreaterThanOrEqual(fold.bottom - 1);
      await expect(venue).toHaveValue('Corner Room');
      await app.check('quote after typing, keyboard over the Deck');
    });

    test('@laptop a to-do on a gig: the page comes up over its cover while typing', async ({ app, duo }) => {
      await openEvent(app, SEED.gigToday);
      const field = eventDetail(app).getByRole('textbox', { name: app.t('Add a to-do') }).first();
      await typeAnywhere(app, field);
      await expect(eventDetail(app).locator('.bw-ed-hero')).toBeVisible();
      await app.check('to-do after typing, keyboard over the Deck');
    });

    test('@laptop New contract: the text and the title rest on the Display while typing', async ({ app, duo }) => {
      await openContractText(app);
      await typeOnDisplay(app, app.page.getByLabel(app.t('Document title *')), duo!.foldBand!);
      await typeOnDisplay(app, app.page.getByLabel(app.t('Event name')), duo!.foldBand!);
      await app.check('New contract after typing, keyboard over the Deck');
    });

    test('@laptop Members: the invite search rests on the Display', async ({ app, duo }) => {
      await openHub(app);
      await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Members'))} \\(\\d+\\)`) }).first().click();
      await app.settle();
      await app.page.getByRole('button', { name: app.t('Invite the band') }).filter({ visible: true }).first().click();
      await app.page.getByRole('button', { name: app.t('One person by email') }).filter({ visible: true }).first().click();
      const search = app.page.getByPlaceholder(app.t('Name or email address…')).filter({ visible: true }).first();
      await expect(search).toBeVisible();
      await typeOnDisplay(app, search, duo!.foldBand!);
      await app.check('Invite by email after typing, keyboard over the Deck');
    });
  });

  test.describe('signed out', () => {
    test.use({ autoOpen: false });
    test.beforeEach(async ({ app }) => {
      await app.page.addInitScript(() => localStorage.removeItem('bw-demo-session'));
      await app.page.goto('/');
    });

    test('@laptop Sign in: email and password stay on the Deck while typing', async ({ app, duo }) => {
      await app.button('Sign in').first().click();
      const email = app.page.getByPlaceholder('you@yourband.com');
      await expect(email).toBeVisible();
      await typeOnDeck(app, email, duo!.foldBand!);
      await typeOnDeck(app, app.page.getByPlaceholder(app.t('Your password')), duo!.foldBand!);
      await app.check('Sign in after typing');
    });

    test('@laptop Create account: every field stays on the Deck while typing', async ({ app, duo }) => {
      await app.page.getByRole('button', { name: app.t('Get started'), exact: true }).click();
      const name = app.page.getByPlaceholder(app.t('Your name'));
      await expect(name).toBeVisible();
      await typeOnDeck(app, name, duo!.foldBand!);
      await typeOnDeck(app, app.page.getByPlaceholder('you@email.com'), duo!.foldBand!);
      await typeOnDeck(app, app.page.getByPlaceholder(app.t('Password'), { exact: true }), duo!.foldBand!);
      await app.check('Create account after typing');
    });
  });
});

test.describe('iPad composers', () => {
  test.beforeEach(async ({ app }) => {
    test.skip(!(await isWide(app)), 'one-screen composers are a tablet layout');
  });

  test('gig composer: the venue field suggests venues while typing', async ({ app }) => {
    await openCreate(app, 'New gig');
    const venue = app.page.getByPlaceholder(app.t('Venue or address')).filter({ visible: true }).first();
    await venue.fill('Blackbox');
    await expect(venueSuggestion(app, 'Blackbox').first()).toBeVisible();
    await venueSuggestion(app, 'Blackbox').first().click();
    await expect(venue).toHaveValue(/Blackbox Studios/);
    await app.check('gig composer venue');
  });

  test('rehearsal composer: the venue field suggests venues while typing', async ({ app }) => {
    await openCreate(app, 'New rehearsal');
    const venue = rehearsalPlace(app);
    await venue.fill('Blackbox');
    await expect(venueSuggestion(app, 'Blackbox').first()).toBeVisible();
    await app.check('rehearsal composer venue');
  });
});
