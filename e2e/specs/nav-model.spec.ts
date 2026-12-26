import { test, expect, type App } from '../fixtures';
import { lastTabName } from '../support/tabs';
import type { Locator, Page } from '@playwright/test';
import path from 'node:path';
import { escapeRe, eventDetail, isWide, openCreate, SEED, systemBack, quoteMore } from '../support/flows';
import { hubRow, openHub, openHubPage } from '../support/hub';
import { serveTrack } from '../support/practice';
import { openSongMenus, playersOnScreen, playOnPage, transport } from '../support/songs';

/**
 * One navigation model (src/app/nav, Dec 20 feedback block 2): one item says
 * "you are here", at most two columns, what I open comes to the front and
 * closing returns where I was. Numbers are the cases of the oggi/dopo page.
 */

const visible = (app: App, name: RegExp | string) =>
  app.page.getByRole('button', { name, exact: typeof name === 'string' }).filter({ visible: true }).first();

/** The menu item(s) lit, by their names. */
const lit = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[aria-current="page"]')]
      .filter((e) => (e as HTMLElement).checkVisibility())
      .map((e) => (e.getAttribute('aria-label') || (e as HTMLElement).innerText).replace(/\s+/g, ' ').trim()),
  );

/** What a tap on a system notification dispatches. */
const push = (page: Page, detail: Record<string, unknown>) =>
  page.evaluate((d) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: d })), detail);

const eventId = async (app: App, title: string) => ((await app.readDb()).events as Array<{ id: string; title: string }>).find((e) => e.title === title)!.id;

const tapItem = async (app: App, name: 'Home' | 'Calendar' | 'Chat' | 'Settings') => {
  await visible(app, name === 'Settings' ? lastTabName(app.t) : new RegExp(`^${app.t(name)}(,.*)?$`)).click();
  await app.settle();
};

/**
 * A screenshot for the oggi/dopo comparison, as e2e/.results/shots/<case>-<project>.png
 * (CI uploads that folder as e2e-shots-<shard>, green or red).
 */
const shot = async (page: Page, name: string) => {
  const info = test.info();
  const dir = path.join(path.dirname(info.config.configFile ?? 'e2e/playwright.config.ts'), '.results', 'shots');
  await page.screenshot({ path: path.join(dir, `${name}-${info.project.name}.png`) }).catch(() => {});
};

test.describe('navigation model', () => {
  // The screen each case ends on (closing returns where I was).
  test.afterEach(async ({ app }, info) => {
    const n = /^(\d+(?:\/\d+)?)/.exec(info.title)?.[1]?.replace('/', '-') ?? 'x';
    await shot(app.page, `${n}-end`);
  });
  test('3: Settings stays lit on its pages, the plan included, and one tap goes back to it @duo-book', async ({ app }) => {
    await app.tab('Chat').catch(() => tapItem(app, 'Chat'));
    await openHub(app);
    await hubRow(app, "Your band's plan").or(hubRow(app, 'Your band’s plan')).click();
    await app.settle();
    // The Settings item (on the iPhone Duo's rail, the profile that opens it).
    expect((await lit(app.page)).join(' ')).toMatch(new RegExp(`${app.t('Band')}|${app.t('Settings')}|${app.t('Close profile')}|${app.t('Open profile')}`));
    expect((await lit(app.page)).join(' ')).not.toMatch(new RegExp(`^${app.t('Chat')}`));
  });

  test('4: a gig opened from Home keeps Home, closing it shows Home @duo-book', async ({ app }) => {
    await visible(app, /Hudson Valley Wedding/).click();
    await app.settle();
    await expect(eventDetail(app)).toBeVisible();
    expect((await lit(app.page)).join(' ')).toMatch(new RegExp(app.t('Home')));
    await systemBack(app);
    await expect(eventDetail(app)).toBeHidden();
    expect((await lit(app.page)).join(' ')).toMatch(new RegExp(app.t('Home')));
    await expect(app.page.getByRole('heading', { name: app.t('Calendar'), exact: true })).toBeHidden();
  });

  test('6: Back from a gig’s chat returns to the gig', async ({ app }) => {
    test.skip(await isWide(app), 'two panes show the gig beside its chat');
    await visible(app, /Hudson Valley Wedding/).click();
    await app.settle();
    await eventDetail(app).getByRole('button', { name: new RegExp(app.t('Event chat'), 'i') }).first().click();
    await app.settle();
    await expect(app.page.locator('.bw-chat-detail').last()).toBeVisible();
    await systemBack(app);
    await expect(eventDetail(app)).toBeVisible();
  });

  test('9: every Settings page closes back to Settings', async ({ app }) => {
    test.skip(await isWide(app), 'the hub stays beside its pages on wide screens');
    for (const row of ['Settings & account', 'Gear & inventory']) {
      await openHub(app);
      await hubRow(app, row).click();
      await app.settle();
      await systemBack(app);
      await expect(hubRow(app, row)).toBeVisible();
      await systemBack(app);
    }
  });

  test('13: Calendar from the menu or Home’s link opens it with nothing on the right @duo-book', async ({ app }) => {
    // Two columns: a wide screen, or the iPhone Duo's two screens (book).
    const twoColumns = await app.page.evaluate(() => ['data-bw-wide', 'data-bw-two-pane'].some((a) => document.documentElement.hasAttribute(a)));
    test.skip(!twoColumns, 'two columns only');
    const calendar = app.page.getByRole('heading', { name: new RegExp(`^${app.t('Calendar')}$`, 'i') }).filter({ visible: true });
    for (const via of ['menu', 'home link'] as const) {
      await tapItem(app, 'Home');
      await visible(app, /Hudson Valley Wedding/).click();
      await app.settle();
      await expect(eventDetail(app)).toBeVisible();
      await tapItem(app, 'Home');
      if (via === 'menu') await tapItem(app, 'Calendar');
      else {
        await visible(app, `${app.t('Calendar')}: ${app.t('Next up')}`).click();
        await app.settle();
      }
      await expect(calendar.first(), via).toBeVisible();
      await expect(eventDetail(app), via).toBeHidden();
    }
  });

  test('15/16: a notification opens its page in front of the one on screen', async ({ app }) => {
    await openHub(app);
    await push(app.page, { screen: 'event', eventId: await eventId(app, 'Rooftop Session') });
    await app.settle();
    await expect(eventDetail(app)).toBeVisible();
    await expect(eventDetail(app)).toBeInViewport();
    // Closing it returns to where I was: Settings.
    await systemBack(app);
    expect((await lit(app.page)).join(' ')).toMatch(new RegExp(`${app.t('Band')}|${app.t('Settings')}`));
  });

  test('25: the last tap wins', async ({ app }) => {
    const late = await eventId(app, 'Hudson Valley Wedding');
    // A gig not in the loaded list yet (loads slowly), then one that is.
    await push(app.page, { screen: 'event', eventId: 'e2e00000-0000-4000-8000-00000000dead' });
    await push(app.page, { screen: 'event', eventId: late });
    await app.page.waitForTimeout(2500);
    await expect(eventDetail(app)).toContainText('Hudson Valley Wedding');
  });

  test('29: Back closes the page in front, not one hidden beneath', async ({ app }) => {
    test.skip(await isWide(app), 'one pane');
    await openHub(app);
    await hubRow(app, 'Repertoire').click();
    await app.settle();
    await app.page.getByTestId('rep-song-row').filter({ visible: true }).first().click();
    await app.settle();
    const chat = ((await app.readDb()).chats as Array<{ id: string }>)[0].id;
    await push(app.page, { screen: 'chat', chatId: chat });
    await app.settle();
    await expect(app.page.locator('.bw-chat-detail').last()).toBeVisible();
    await systemBack(app);
    await expect(app.page.locator('.bw-chat-detail')).toHaveCount(0);
    await expect(app.page.getByTestId('song-page').filter({ visible: true })).toHaveCount(1);
  });

  test('12: the help guide closes when another menu item is picked @duo-book', async ({ app }) => {
    await visible(app, app.t('Help for this screen')).click();
    await app.settle();
    await expect(app.page.getByTitle(app.t('BandWith Academy'))).toBeVisible();
    await tapItem(app, 'Calendar');
    await expect(app.page.getByTitle(app.t('BandWith Academy'))).toBeHidden();
  });
  /** Which hub shell is on screen: rail (sideways), top (upright), book (Duo). */
  const shell = async (app: App) => {
    const s = app.page.locator('.bw-hub-shell').first();
    return (await s.count()) ? s.getAttribute('data-bw-hub-shell') : null;
  };
  const paneWith = (app: App, text: RegExp) => app.page.locator('.bw-pane-detail').filter({ hasText: text, visible: true });

  test('2: a member open leaves two columns, with "← Band members" back to the list', async ({ app }) => {
    await openHubPage(app, 'Members');
    test.skip((await shell(app)) !== 'rail', 'the rail layout only (tablet sideways, computer)');
    await expect(app.page.locator('.bw-hub-rail')).toBeVisible();
    await visible(app, /Marta C/).click();
    await app.settle();
    await expect(paneWith(app, /Marta C/)).toHaveCount(1);
    await expect(app.page.locator('.bw-hub-rail')).toHaveCount(0);
    const back = app.page.getByTestId('section-back');
    await expect(back).toHaveText(app.t('Band members'));
    // The detail starts where the list ends: list | detail, nothing else.
    const list = await app.page.locator('.bw-hub-list').boundingBox();
    const detail = await paneWith(app, /Marta C/).first().boundingBox();
    expect(Math.abs(detail!.x - (list!.x + list!.width))).toBeLessThan(4);
    await back.click();
    await app.settle();
    await expect(paneWith(app, /Marta C/)).toHaveCount(0);
    await expect(app.page.locator('.bw-hub-rail')).toBeVisible();
  });

  test('2/1: Gear with an item open keeps search, filters and Add over the list', async ({ app }) => {
    await openHubPage(app, 'Gear');
    test.skip((await shell(app)) !== 'rail', 'the rail layout only (tablet sideways, computer)');
    await visible(app, /XR18 mixer/).click();
    await app.settle();
    const list = app.page.locator('.bw-hub-list');
    await expect(app.page.locator('.bw-hub-rail')).toHaveCount(0);
    await expect(list.getByRole('button', { name: app.t('Add gear'), exact: true })).toBeVisible();
    await expect(list.getByRole('textbox', { name: app.t('Search equipment') }).or(list.getByRole('searchbox', { name: app.t('Search equipment') }))).toBeVisible();
    // At their full height above a long list, not squeezed by it.
    const chips = list.getByRole('group', { name: app.t('Category') });
    expect((await chips.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    expect((await app.page.getByTestId('section-back').boundingBox())!.height).toBeGreaterThanOrEqual(40);
    await chips.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Microphones'))}`, 'i') }).click();
    await expect(list.getByText('Shure SM58')).toBeVisible();
    await expect(list.getByText('XR18 mixer')).toHaveCount(0);
    // The item stays open beside the filtered list.
    await expect(app.page.getByRole('dialog', { name: /XR18 mixer/ }).filter({ visible: true })).toBeVisible();
  });

  test('14: another tab closes the person open beside the list @duo-book', async ({ app }) => {
    await openHubPage(app, 'Members');
    test.skip((await shell(app)) !== 'book', 'tabs beside an open detail: the Duo book');
    await visible(app, /Marta C/).click();
    await app.settle();
    await expect(paneWith(app, /Marta C/)).toHaveCount(1);
    await app.page.getByRole('tab', { name: new RegExp(`^${app.t('Subs')}`) }).filter({ visible: true }).first().click();
    await app.settle();
    await expect(paneWith(app, /Marta C/)).toHaveCount(0);
  });

  test('1: a song picked after a setlist replaces it on the right', async ({ app }) => {
    await openHubPage(app, 'Repertoire');
    test.skip(!(await shell(app)), 'hub shell only (tablet, computer, Duo book)');
    const tab = (name: string) => app.page.getByRole('tab', { name: new RegExp(`^${app.t(name)}`) }).filter({ visible: true }).first();
    await tab('Setlists').click();
    await app.settle();
    await visible(app, /^Rooftop set/).click();
    await app.settle();
    // It opens for reading (12-20 case 51): Play setlist is its button (Practice setlist before 2.0).
    const setlist = app.page.getByRole('button', { name: app.t('Play setlist'), exact: true }).filter({ visible: true });
    await expect(setlist).toHaveCount(1);
    // Sideways the rail (with its tabs) folds while the setlist is open.
    const back = app.page.getByTestId('section-back');
    if (await back.isVisible()) await back.click();
    await tab('Songs').click();
    await app.settle();
    await expect(setlist).toHaveCount(0);
    await app.page.getByTestId('rep-song-row').filter({ hasText: 'Harbor Lights', visible: true }).first().click();
    await app.settle();
    await expect(app.page.getByTestId('song-page').filter({ visible: true })).toHaveCount(1);
    await expect(setlist).toHaveCount(0);
  });
  const openQuote = async (app: App) => {
    await visible(app, /^ACTIVE QUOTES/i).click();
    await app.settle();
    await app.page.getByRole('button', { name: /RACHEL KIM/i }).filter({ visible: true }).last().click();
    await app.settle();
    await expect(paneWith(app, /Rachel Kim/i)).not.toHaveCount(0);
  };

  test('8: Back from a quote returns to the list, then to Home', async ({ app }) => {
    await openQuote(app);
    await systemBack(app);
    await expect(paneWith(app, /Rachel Kim/i)).toHaveCount(0);
    await expect(app.page.getByRole('button', { name: /RACHEL KIM/i }).filter({ visible: true })).not.toHaveCount(0);
    await expect(app.page.getByRole('heading', { name: app.t('Quotes'), exact: true }).filter({ visible: true })).not.toHaveCount(0);
    await systemBack(app);
    // Home again: the quotes list has gone (Home's own rows may name her too).
    await expect(app.page.getByRole('heading', { name: app.t('Quotes'), exact: true }).filter({ visible: true })).toHaveCount(0);
    expect((await lit(app.page)).join(' ')).toMatch(new RegExp(app.t('Home')));
  });

  test('7: Cancel on a quote’s edit returns to that quote', async ({ app }) => {
    await openQuote(app);
    await quoteMore(app, 'Edit quote');
    await app.settle();
    await expect(app.page.locator('[data-wizard-type=quote]').filter({ visible: true })).not.toHaveCount(0);
    await app.page.getByRole('button', { name: new RegExp(`^(${app.t('Cancel')}|${app.t('Close quote wizard')})$`) }).filter({ visible: true }).first().click();
    await app.settle();
    await expect(app.page.locator('[data-wizard-type=quote]').filter({ visible: true })).toHaveCount(0);
    await expect(paneWith(app, /Rachel Kim/i)).not.toHaveCount(0);
  });
  test('30: a gig that can’t open leaves me where I was @duo-book', async ({ app }) => {
    await tapItem(app, 'Chat');
    await push(app.page, { screen: 'event', eventId: 'ffffffff-0000-4000-8000-000000000001' });
    await app.settle();
    const ok = app.page.getByRole('button', { name: /^OK$/ }).filter({ visible: true });
    await expect(ok).toHaveCount(1);
    await ok.click();
    await app.settle();
    expect((await lit(app.page)).join(' ')).toMatch(new RegExp(app.t('Chat')));
    await expect(app.page.getByRole('heading', { name: app.t('Calendar'), exact: true })).toBeHidden();
  });
  test('31: the notice of a gig I was taken off says so', async ({ app }) => {
    await app.setRole('member');
    const wedding = await eventId(app, 'Hudson Valley Wedding');
    await app.editDb((db, { me }) => {
      const d = db as unknown as { event_members: Array<{ event_id: string; user_id: string }> };
      d.event_members = d.event_members.filter((m) => !(m.event_id === wedding && m.user_id === me));
      // The band's admin is someone else now (the demo user was its only one).
      const bm = (db as unknown as { band_members: Array<{ user_id: string; role: string }> }).band_members;
      const other = bm.find((m) => m.user_id !== me);
      if (other) other.role = 'admin';
    });
    await tapItem(app, 'Home');
    await push(app.page, { screen: 'event', eventId: wedding });
    await app.settle();
    await expect(app.page.getByText(app.t("You're not on this gig any more"))).toBeVisible();
    await expect(app.page.getByRole('button', { name: app.t('Message the admin'), exact: true }).filter({ visible: true })).toHaveCount(1);
    await app.page.getByRole('button', { name: /^OK$/ }).filter({ visible: true }).click();
    await app.settle();
    expect((await lit(app.page)).join(' ')).toMatch(new RegExp(app.t('Home')));
    // The notice can go.
    await push(app.page, { screen: 'event', eventId: wedding });
    await app.settle();
    await app.page.getByRole('button', { name: app.t('Remove notice'), exact: true }).filter({ visible: true }).click();
    await app.settle();
    await expect(app.page.getByText(app.t("You're not on this gig any more"))).toBeHidden();
    await expect(app.page.getByText(app.t('Notice removed'))).toBeVisible();
  });
  const limitMessage = (page: Page) =>
    page.evaluate(() => window.dispatchEvent(new CustomEvent('bw:plan-limit', { detail: { key: 'client_events_month', used: 7, limit: 7 } })));
  const planButton = (app: App) =>
    app.page.getByRole('button', { name: new RegExp(`^(${app.t('Upgrade to Pro')}|${app.t('See your plan')})$`) }).filter({ visible: true }).first();
  /** The element a tap at the middle of `sel` reaches is inside it: nothing covers it. */
  const onTop = (page: Page, sel: string) =>
    page.evaluate((sel) => {
      const el = [...document.querySelectorAll(sel)].find((e) => (e as HTMLElement).checkVisibility()) as HTMLElement | undefined;
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, Math.min(r.top + r.height / 2, window.innerHeight - 40));
      return !!hit && el.contains(hit);
    }, sel);

  test('17: Upgrade from a quote being sent opens the plan in front; Back returns to the quote', async ({ app }) => {
    await openQuote(app);
    await quoteMore(app, 'Share quote');
    await app.settle();
    await expect(app.page.locator('[data-bw-quote-share]')).toBeVisible();
    await limitMessage(app.page);
    await planButton(app).click();
    await app.settle();
    await expect(app.page.getByTestId('plan-section').filter({ visible: true })).not.toHaveCount(0);
    expect(await onTop(app.page, '[data-testid="plan-section"]')).toBe(true);
    await shot(app.page, '17-plan-front');
    await app.page.getByRole('button', { name: app.t('Back to the quote'), exact: true }).filter({ visible: true }).click();
    await app.settle();
    await expect(app.page.getByTestId('plan-section').filter({ visible: true })).toHaveCount(0);
    await expect(app.page.locator('[data-bw-quote-share]')).toBeVisible();
  });

  test('28: the plan asked for while Settings shows another section opens the plan @duo-book', async ({ app }) => {
    await openHubPage(app, 'Notifications');
    await limitMessage(app.page);
    await planButton(app).click();
    await app.settle();
    await expect(app.page.getByTestId('plan-section').filter({ visible: true })).not.toHaveCount(0);
  });
  /**
   * The open page's scrollers at their ends: the texts in them the player
   * covers (none: its last lines rest above it).
   */
  const coveredByPlayer = (page: Page, root: string) =>
    page.evaluate((root) => {
      const host = [...document.querySelectorAll<HTMLElement>(root)].filter((e) => e.checkVisibility()).pop();
      const player = document.querySelector('[aria-label="Now playing"]')?.getBoundingClientRect();
      if (!host || !player) return [host ? 'no player' : 'no page'];
      const scrollers = [host, ...host.querySelectorAll<HTMLElement>('*')].filter(
        (e) => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight,
      );
      scrollers.forEach((e) => (e.scrollTop = e.scrollHeight));
      const out: string[] = [];
      for (const sc of scrollers)
        sc.querySelectorAll<HTMLElement>('p, span, h2, h3').forEach((e) => {
          if (e.children.length || !e.checkVisibility() || !(e.innerText || '').trim()) return;
          const r = e.getBoundingClientRect();
          if (r.bottom > player.top + 1 && r.top < player.bottom && r.left < player.right && r.right > player.left) out.push(e.innerText.trim().slice(0, 40));
        });
      return out;
    }, root);

  test('26: a chat opened with a song playing has no player over it; a suggestion being heard rests above it', async ({ app }) => {
    await serveTrack(app);
    await openHubPage(app, 'Repertoire');
    await app.page.getByTestId('rep-song-row').filter({ hasText: 'Ferry Lights', visible: true }).first().click();
    await app.settle();
    // The song plays on its page, its player in the page (12-20 case 47; Practice before 2.0)…
    await playOnPage(app);
    await expect(transport(app)).toBeVisible();
    await app.settle();
    const beside = await app.page.evaluate(() => document.documentElement.hasAttribute('data-bw-two-pane'));
    // Two columns: always one player on screen, of the song that plays. Never two, never none while it sounds.
    const onlyFerry = () => expect.poll(() => playersOnScreen(app)).toEqual([{ song: 'Ferry Lights', sounds: true }]);
    // On its page: its menus are there, or a tap away when it has the whole window (3.35).
    const onItsPage = () => expect(async () => {
      await openSongMenus(app);
      expect(await playersOnScreen(app)).toEqual([{ song: 'Ferry Lights', sounds: true }]);
    }).toPass({ timeout: 15_000 });
    if (beside) await onItsPage();
    const chat = ((await app.readDb()).chats as Array<{ id: string }>)[0].id;
    await push(app.page, { screen: 'chat', chatId: chat });
    await app.settle();
    await expect(app.page.locator('.bw-chat-detail').last()).toBeVisible();
    // …and the music stops with it (owner, 12-22). Beside the Repertoire (two columns) it goes on, its player over that list.
    // (There the song's page waits as it was under the chat, its own player covered.)
    if (beside) await onlyFerry();
    else await expect(transport(app)).toHaveCount(0);
    await expect(app.page.getByRole('region', { name: app.t('Now playing') })).toHaveCount(beside ? 1 : 0);
    if (beside) expect(await coveredByPlayer(app.page, '.bw-chat-detail')).toEqual([]);
    await systemBack(app);
    // Back on the song: its own player again, and only that.
    if (beside) await onItsPage();
    // A recording Drive won't play keeps the player up, in its tallest state.
    await app.page.route('**://drive.usercontent.google.com/**', (r) => r.fulfill({ status: 403, contentType: 'text/html', body: '<html>403</html>' }));
    await app.editDb((db) => {
      (db.songs as Array<{ title: string; audio_url?: string }>).find((x) => x.title === 'Lantern Street')!.audio_url = 'https://drive.google.com/file/d/1abcdefghijklmnopqrstu/view';
    });
    const id = ((await app.readDb()).song_suggestions as Array<{ id: string; kind: string }>).find((x) => x.kind === 'new_song')!.id;
    await push(app.page, { screen: 'songSuggestions', suggestionId: id });
    await app.settle();
    const page = app.page.getByRole('dialog', { name: app.t('Suggestions'), exact: true });
    await page.getByRole('button', { name: new RegExp(`${app.t('Play')}( |$)`) }).filter({ visible: true }).first().click();
    await expect(app.page.getByRole('region', { name: app.t('Now playing') })).toBeVisible();
    await app.settle();
    expect(await coveredByPlayer(app.page, `[role="dialog"][aria-label="${app.t('Suggestions')}"]`)).toEqual([]);
  });
  test('302: New gig picked while New rehearsal is open opens the gig form @duo-book', async ({ app }) => {
    await openCreate(app, 'New rehearsal');
    await expect(app.page.locator('[data-wizard-type]').filter({ visible: true }).first()).toBeVisible();
    await openCreate(app, 'New gig');
    await expect(app.page.locator('[data-wizard-type="gig"]').filter({ visible: true })).not.toHaveCount(0);
    await expect(app.page.locator('[data-wizard-type="rehearsal"]').filter({ visible: true })).toHaveCount(0);
  });
  /** The bell, then the Inbox: a dialog, or a plain list beside the page opened from it. */
  const openInbox = async (app: App) => {
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}, \\d`) }).first().click();
    await app.settle();
    const inbox = app.page.getByRole('dialog', { name: app.t('Notifications') }).or(app.page.getByRole('region', { name: app.t('Notifications') }));
    await expect(inbox.first()).toBeVisible();
    return inbox;
  };
  /** The page is what a finger meets at its middle: nothing is drawn over it. */
  const middleIsClear = (page: Locator) =>
    page.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!hit && el.contains(hit);
    });

  /** A notice that opens a page of another section: the lyrics correction, in Repertoire. */
  const pageFromInbox = async (app: App) => {
    const inbox = await openInbox(app);
    await inbox.first().getByText(/Lyrics correction/i).first().click();
    await app.settle();
    const suggestion = app.page.getByRole('dialog', { name: app.t('Suggestions'), exact: true });
    await expect(suggestion).toBeVisible();
    await expect(suggestion).toContainText('Paper Boats');
    await expect.poll(() => middleIsClear(suggestion)).toBe(true);
    // Never three columns (2): where the hub keeps its filter rail, the rail
    // folds while the suggestion is open beside the songs.
    if (test.info().project.name === 'ipad-landscape') {
      await expect(app.page.locator('.bw-hub-shell[data-bw-hub-folded]')).toHaveCount(1);
      expect((await lit(app.page)).join(' ')).toMatch(new RegExp(`${app.t('Band')}|${app.t('Settings')}`));
    }
    await shot(app.page, '18-inbox-page');
    // One Back: straight to the Inbox, not through Suggestions and the Repertoire, never opened (12-25).
    await systemBack(app);
    await expect(suggestion).toHaveCount(0);
    await expect(inbox.first()).toBeVisible();
    // The list is there, with the other items still to handle (review 2 H1).
    await expect(inbox.first().getByText(SEED.poll).first()).toBeVisible();
    // One Back closes it.
    await systemBack(app);
    await expect(inbox).toHaveCount(0);
  };
  test('18: a page opened from the Inbox is in front; Back returns to the Inbox with its list (review B1, H1)', async ({ app }) => pageFromInbox(app));
  test('18: a page opened from the Inbox is in front on the two screens too @duo-book', async ({ app }) => pageFromInbox(app));

  /** A gig opened from the Inbox: drawn over it, and Back returns to the list. */
  const gigFromInbox = async (app: App) => {
    const wedding = await eventId(app, 'Hudson Valley Wedding');
    await app.editDb((db, { me }) => {
      const rows = (db as unknown as { notifications: Array<Record<string, unknown>> }).notifications;
      rows.unshift({
        ...rows[0], id: 'e2e00000-0000-4000-8000-000000001801', user_id: me, type: 'event_update', title: 'Hudson Valley Wedding: new load-in',
        body: 'Load-in is now at 2 PM.', data: { event_id: wedding }, read: false, priority: 'normal', reference_id: wedding, reference_type: 'event',
        created_at: new Date().toISOString(),
      });
    });
    const inbox = await openInbox(app);
    await inbox.first().getByText('Hudson Valley Wedding: new load-in').first().click();
    await app.settle();
    await expect(eventDetail(app)).toContainText('Hudson Valley Wedding');
    await expect.poll(() => middleIsClear(eventDetail(app))).toBe(true);
    await shot(app.page, '18-inbox-gig');
    await systemBack(app);
    await expect(eventDetail(app)).toBeHidden();
    await expect(inbox.first()).toBeVisible();
    await expect(inbox.first().getByText(SEED.poll).first()).toBeVisible();
  };
  test('18/1: a gig opened from the Inbox is in front; Back returns to the list (review B1)', async ({ app }) => gigFromInbox(app));
  test('18/1: a gig opened from the Inbox is in front on the two screens too @duo-book', async ({ app }) => gigFromInbox(app));

  test('16/1: a gig from a notification is in front of an item open in Gear; Back returns to the item', async ({ app }) => {
    await openHubPage(app, 'Gear');
    await app.page.getByRole('button', { name: /XR18 mixer/ }).filter({ visible: true }).first().click();
    // A pane beside the list, a sheet on a phone.
    const item = app.page.getByRole('dialog', { name: /XR18 mixer/ }).filter({ visible: true });
    await expect(item).toBeVisible();
    await push(app.page, { screen: 'event', eventId: await eventId(app, 'Rooftop Session') });
    await app.settle();
    await expect(eventDetail(app)).toBeVisible();
    await expect.poll(() => middleIsClear(eventDetail(app))).toBe(true);
    await systemBack(app);
    await expect(eventDetail(app)).toBeHidden();
    await expect(item).toBeVisible();
  });

  test('10: a gig opened from a kit in Gear closes back to Gear', async ({ app }) => {
    await openHubPage(app, 'Gear');
    const kits = app.page.getByRole('tab', { name: new RegExp(app.t('Kits'), 'i') }).filter({ visible: true });
    if (await kits.count()) await kits.first().click();
    await app.settle();
    // The demo kit booked for a gig (its card says "Next: …").
    const kit = app.page.getByRole('button').filter({ hasText: /Next: Hudson Valley Wedding/ }).filter({ visible: true }).first();
    await kit.click();
    await app.settle();
    const gig = app.page.getByRole('button').filter({ hasText: app.t('Next gig with this kit') }).filter({ visible: true }).first();
    await gig.click();
    await app.settle();
    await expect(eventDetail(app)).toBeInViewport();
    await systemBack(app);
    await expect(eventDetail(app)).toBeHidden();
    // Back on the kit it was opened from, in Gear.
    await expect(gig).toBeVisible();
  });
});
