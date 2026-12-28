import { brokenWords, cutText } from '../support/largeText';
import { textZoom } from '../support/textZoom';
import { test, expect, type App } from '../fixtures';
import { checkWholeScreen, eventDetail, back, openEventHere, SEED, systemBack, openMonth, pickType, wholeTurn } from '../support/flows';

/**
 * Home (every card), the notifications inbox, and the Calendar: month
 * navigation, filters, search, and opening each kind of event.
 */

const agendaCard = (app: App, title: string) => app.page.getByRole('button', { name: new RegExp(title, 'i') }).first();

for (const role of ['admin', 'member'] as const) {
  test.describe(`Home as ${role}`, () => {
    test.use({ role });

    test(`@smoke every Home card renders healthy, top to bottom`, async ({ app }) => {
      await expect(app.page.getByRole('heading', { name: /Velvet Static/i }).first()).toBeVisible();
      await expect(app.page.getByText(SEED.gigToday, { exact: false }).first()).toBeVisible();
      await checkWholeScreen(app, `Home (${role})`);
    });

    test('@smoke Calendar renders healthy, top to bottom', async ({ app }) => {
      await app.tab('Calendar');
      await expect(agendaCard(app, SEED.gigToday)).toBeVisible();
      await checkWholeScreen(app, `Calendar (${role})`);
    });

    // UX audit B-16: Mark all read clears everything except what still needs
    // an answer (unanswered invites and polls stay unread, pinned on top).
    test('@smoke Mark all as read clears the red dots but keeps what needs an answer', async ({ app }) => {
      // Some news too: a member's demo inbox has only questions.
      await app.editDb((db, { me }) => {
        const wedding = db.events.find((e) => e.title === 'Hudson Valley Wedding')!;
        db.notifications.push({
          id: 'e2e00000-0000-4000-8000-0000000ca129', user_id: me, band_id: wedding.band_id, type: 'event_update', title: 'Load-in moved to 5 PM', body: '', data: { event_id: wedding.id },
          read: false, priority: 'normal', reference_id: null, reference_type: null, archived: false, read_at: null, created_at: new Date().toISOString(),
        });
      });
      await app.page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}, \\d`) }).filter({ visible: true }).first().click();
      await expect(app.page.getByRole('heading', { name: app.t('Inbox'), exact: true })).toBeVisible();
      await app.settle();
      const markAll = app.page.getByRole('button', { name: app.t('Mark all read'), exact: true });
      const unreadFilter = app.page.getByRole('button', { name: new RegExp(`^${app.t('Unread')}`) });
      const dots = app.page.getByLabel(app.t('Unread'), { exact: true }).filter({ visible: true });
      await expect(unreadFilter).toHaveAccessibleName(new RegExp(`^${app.t('Unread')}\\s*[1-9]`));
      await expect(dots.first()).toBeVisible();
      const before = await dots.count();
      await markAll.click();
      await expect(markAll).toBeHidden();
      // What is left unread is exactly the "Your turn" group.
      await expect(app.page.getByRole('group', { name: app.t('Your turn'), exact: true }).filter({ visible: true }).first()).toBeVisible();
      await expect.poll(() => dots.count()).toBeLessThan(before);
      const left = await dots.count();
      await expect(unreadFilter).toHaveAccessibleName(new RegExp(`^${app.t('Unread')}\\s*${left}$`));
      await app.check('inbox after Mark all as read');
      // Nothing else comes back with the next refresh of the list either.
      await unreadFilter.click();
      await expect(dots).toHaveCount(left);
      await expect(app.page.getByText(app.t('Other notifications'), { exact: true })).toHaveCount(0);
    });

    test('the notifications inbox lists the alerts and opens one', async ({ app }) => {
      await app.page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}`) }).first().click();
      const inbox = app.page.getByRole('button', { name: app.t('Close notifications'), exact: true }).first();
      await expect(inbox).toBeVisible();
      const pollRow = app.page.locator('[data-inbox-row="poll"]').filter({ hasText: SEED.poll }).filter({ visible: true }).first();
      await expect(pollRow).toBeVisible();
      await app.check('notifications');
      await pollRow.locator('[data-card-primary]').click();
      // The poll's vote sheet opens on its dates.
      const sheet = app.page.getByRole('dialog').filter({ has: app.page.locator('#poll-vote-title') });
      await expect(sheet.getByRole('button', { name: /25/ }).first()).toBeVisible();
      await app.check('poll from a notification');
      await systemBack(app);
      await expect(sheet).toBeHidden();
      // Back returns to the Inbox it was opened from (12-20 case 18).
      await expect(inbox).toBeVisible();
    });
  });
}

test.describe('Home actions (admin)', () => {
  test('Calendar (Next up) opens the calendar agenda; Coming up rows open their event', async ({ app }) => {
    await app.page.getByRole('button', { name: `${app.t('Calendar')}: ${app.t('Next up')}` }).first().click();
    await app.settle();
    await expect(agendaCard(app, SEED.rehearsalTomorrow)).toBeVisible();
    await app.tab('Home');
    await openEventHere(app, SEED.rehearsalTomorrow);
    await app.check('rehearsal from Home');
    await back(app);
    await expect(eventDetail(app)).toHaveCount(0);
  });

  test('a quote draft on Home opens the quote', async ({ app }) => {
    await app.page.getByRole('button', { name: new RegExp(`${SEED.quoteDraft}.*Possible gig · Quote not sent yet`, 'i') }).first().click();
    await app.settle();
    await expect(app.page.getByText(/Q-\d{4}-0012/).first()).toBeVisible();
    await app.check('quote draft');
    await systemBack(app);
    await expect(app.page.getByRole('button', { name: new RegExp(`${SEED.quoteDraft}.*Possible gig · Quote not sent yet`, 'i') }).first()).toBeVisible();
  });

  test('Mark as sent (Your turn) opens the payouts of the past gig', async ({ app }) => {
    await wholeTurn(app);
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Mark as sent')}: .*${app.t('Payouts due')}$`) }).filter({ visible: true }).first().click();
    await expect(app.page.getByText(/Uptown Fest Opening/i).first()).toBeVisible();
    await app.check('payouts');
    await systemBack(app);
    await app.settle();
    await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible();
  });
});

test.describe('Calendar', () => {
  test.beforeEach(async ({ app }) => {
    await app.tab('Calendar');
  });

  test('@smoke opens on the whole month; on a phone on its side it is a week that opens', async ({ app }) => {
    const toggle = app.page.getByTestId('toggle-month').filter({ visible: true }).first();
    const days = app.page.locator('#bw-calendar-days button:enabled');
    if (!(await toggle.count())) {
      test.skip(!(await days.count()), 'the Laptop has its own Planner');
      await expect(days).toHaveCount(30);
      return;
    }
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(days).toHaveCount(7);
    if (test.info().project.name !== 'duo-laptop') await expect(app.page.getByTestId('date-row').first()).toBeInViewport({ ratio: 0.9 });
    await toggle.click();
    await expect(days).toHaveCount(30);
    await app.check('calendar, whole month');
    await toggle.click();
    await expect(days).toHaveCount(7);
  });

  test('month navigation: next and previous month', async ({ app }) => {
    await openMonth(app);
    const month = (name: string) => app.page.getByText(new RegExp(`^${name} 2026$`, 'i')).first();
    const go = (label: string) => app.page.getByRole('button', { name: app.t(label), exact: true }).first().click();
    await expect(month('November')).toBeVisible();
    await go('Next month');
    await expect(month('December')).toBeVisible();
    await go('Previous month');
    await expect(month('November')).toBeVisible();
    await go('Previous month');
    await expect(month('October')).toBeVisible();
    await app.check('calendar, October');
    // Away from this month, Today brings it back.
    await app.page.getByRole('button', { name: app.t('Today'), exact: true }).first().click();
    await expect(month('November')).toBeVisible();
  });

  test('filters: Gigs shows gigs only, Rehearsals rehearsals only', async ({ app }) => {
    await pickType(app, 'Gigs');
    await expect(agendaCard(app, SEED.gigToday)).toBeVisible();
    await expect(app.page.getByRole('button', { name: new RegExp(SEED.rehearsalTomorrow, 'i') })).toHaveCount(0);
    await pickType(app, 'Rehearsals');
    await expect(agendaCard(app, SEED.rehearsalTomorrow)).toBeVisible();
    await expect(app.page.getByRole('button', { name: new RegExp(SEED.gigToday, 'i') })).toHaveCount(0);
    await app.check('calendar filtered');
  });

  test('search finds an event by venue', async ({ app }) => {
    await app.page.getByRole('button', { name: app.t('Search events') }).first().click();
    const field = app.page.getByPlaceholder(app.t('Search title, venue, city, client…'));
    await field.fill('Blue Lantern');
    await expect(agendaCard(app, SEED.tentativeGig)).toBeVisible();
    await expect(app.page.getByRole('button', { name: new RegExp(SEED.gigToday, 'i') })).toHaveCount(0);
    await app.check('calendar search');
    await app.page.getByRole('button', { name: app.t('Close search') }).first().click();
    await expect(agendaCard(app, SEED.gigToday)).toBeVisible();
  });

  for (const ev of [
    { kind: 'gig', title: SEED.wedding },
    { kind: 'rehearsal', title: SEED.rehearsalTomorrow },
    { kind: 'quote (tentative gig)', title: SEED.tentativeGig },
    { kind: 'personal gig', title: SEED.personal },
  ]) {
    test(`opens a ${ev.kind} and comes back`, async ({ app }) => {
      await openEventHere(app, ev.title);
      await app.check(`${ev.kind} detail`);
      await back(app);
      await expect(eventDetail(app)).toHaveCount(0);
      await expect(agendaCard(app, ev.title)).toBeVisible();
    });
  }

  test('Quotes lists only the open quote', async ({ app }) => {
    await pickType(app, 'Possible gigs');
    await expect(agendaCard(app, SEED.tentativeGig)).toBeVisible();
    await expect(app.page.getByRole('button', { name: new RegExp(SEED.gigToday, 'i') })).toHaveCount(0);
    await app.check('calendar, quotes');
  });
});

test.describe('Home in German on a narrow phone', () => {
  test.use({ lang: 'de', viewport: { width: 360, height: 780 } });
  test('@smoke @phone-portrait-only the payouts row: its button goes under the amount, no word is split', async ({ app }) => {
    test.skip(test.info().project.name !== 'phone-portrait', 'one narrow phone is enough');
    const row = (await wholeTurn(app)).locator('[data-turn="payout"]').first();
    await row.scrollIntoViewIfNeeded();
    await expect(row.getByRole('button')).toBeVisible();
    expect(await brokenWords(row)).toEqual([]);
    expect(await cutText(row)).toEqual([]);
  });
});

// "POSIBLE CONCIERTO" ended at "CONCIER" beside its amount and its Answer, on a tablet and on a phone;
// a long title and the band's name ended in "…" beside Answer (360 px, the commonest Android).
const LONG = { title: 'Greenpoint Neighborhood Collective Brunch', other: 'Collective Winter Showcase', band: 'The Hudson Valley Collective', place: 'Harborside Conference Hotel' };
for (const lang of ['en', 'it', 'es', 'de', 'fr', 'pt'] as const) {
  for (const large of [false, true]) {
    test.describe(`Calendar's dates in ${lang}${large ? ', text at 200%' : ''}`, () => {
      test.use({ lang });
      test(`@phone-portrait-only names, places and what each date is, whole beside Answer, on every width${large ? ', large' : ''}`, async ({ app }) => {
        test.skip(test.info().project.name !== 'phone-portrait', 'widths set here');
        test.setTimeout(120_000);
        // Before the page is read again: the app then measures the enlarged words, as on the phone.
        if (large) await textZoom(app.page, 2);
        await app.editDb((db) => {
          // A gig of another band and a date not confirmed yet, both still to answer.
          const now: Record<string, string> = { 'Jazz Brunch': LONG.title, [SEED.tentativeGig]: LONG.other, 'The Late Shift': LONG.band, 'Harbor House Hotel': LONG.place };
          for (const row of Object.values(db).flat()) for (const [k, v] of Object.entries(row)) if (typeof v === 'string' && now[v]) row[k] = now[v];
        });
        if (large) await expect(app.page.locator('body')).toHaveClass(/bw-large-text/);
        await app.tab('Calendar');
        const rows = app.page.getByTestId('date-row').filter({ visible: true });
        await expect(rows.filter({ hasText: LONG.title }).first()).toBeVisible();
        for (const [width, height] of large ? [[320, 640], [360, 780], [412, 915]] : [[320, 640], [360, 780], [390, 844], [412, 915], [430, 932], [768, 1024], [820, 1180], [1180, 820]]) {
          await app.page.setViewportSize({ width, height });
          await app.settle();
          await expect(app.page.locator('[data-asks]').filter({ visible: true }).first()).toBeVisible();
          for (const row of await rows.all()) {
            expect(await cutText(row), `at ${width}`).toEqual([]);
            for (const name of await row.locator('h3, [data-band-chip]').all()) expect(await brokenWords(name), `at ${width}`).toEqual([]);
          }
        }
      });
    });
  }
}
