import { test, expect, type Locator } from '@playwright/test';
import { openEvent, openEventOptions, eventDetail, escapeRe, openCreate, gigTitle, pickGigDate } from '../support/flows';
import { openChatTab } from '../support/hub';
import { openRepertoire, openSong, songPage } from '../support/songs';
import { BAND, BAND_ID, diary, onServer, person, sql, type Person } from './people';

/**
 * The two-phone test of Dec 25, played by two accounts: Toni (admin, in Málaga) and Gian (admin,
 * in New York). Same steps, same order, against a real server.
 */
const GIG = 'Offline Night';
const btn = (p: Person, name: string | RegExp) => p.page.getByRole('button', { name: typeof name === 'string' ? p.t(name) : name, exact: typeof name === 'string' }).filter({ visible: true });
const gig = () => sql<{ id: string; status: string; start_time: string; setlist_id: string | null; event_date: string }>(`select id, status, start_time::text, setlist_id, event_date::text from events where title = '${GIG}'`)[0];

test('the two-phone test', async () => {
  const people: Person[] = [];
  const { step, failed, note } = diary(() => people);
  const { p: toni } = await person('toni', 'toni@two.test', { tz: 'Europe/Madrid' });
  people.push(toni);
  const { p: gian } = await person('gian', 'gian@two.test', { tz: 'America/New_York' });
  people.push(gian);

  await step('0 both are on Home', async () => {
    for (const p of people) await expect(p.page.getByText(BAND).first()).toBeVisible();
  });

  await step('0 Toni makes the gig in the wizard', async () => {
    await openCreate(toni, 'New gig');
    await gigTitle(toni).fill(GIG);
    await pickGigDate(toni);
    await toni.shot('new-gig');
    await toni.page.getByRole('button', { name: new RegExp(escapeRe(toni.t('Create gig')), 'i') }).filter({ visible: true }).last().click();
    await onServer('the gig', () => sql(`select title from events where title = '${GIG}'`).length, 1);
    // Closed as soon as it is made, maybe before its lineup is saved and asked: done when the app opens again.
    await toni.reopen();
    // Everybody on it but him, by name, once each.
    await onServer('each one on it is asked, once', () => sql<{ who: string; asked: number }>(`select split_part(p.email, '@', 1) as who, (select count(*)::int from notifications n where n.user_id = m.user_id and n.type = 'event_invite' and n.data->>'event_id' = m.event_id::text) as asked from event_members m join events e on e.id = m.event_id join profiles p on p.id = m.user_id where e.title = '${GIG}' and p.email <> 'toni@two.test' order by 1`), [{ who: 'gian', asked: 1 }, { who: 'marta', asked: 1 }]);
  });

  await step('0 Gian gets the invitation by itself, with nothing to reload', async () => {
    await expect(gian.page.getByText(GIG).first()).toBeVisible({ timeout: 25_000 });
  });

  // Tomorrow, with both in, a fee, four songs: set on the server like a gig already prepared.
  await step('0 the gig is ready for the test', async () => {
    const id = gig()?.id;
    expect(id).toBeTruthy();
    sql(`select 1`);
    const { execFileSync } = await import('node:child_process');
    execFileSync('psql', ['postgresql://postgres:postgres@127.0.0.1:54322/postgres', '-v', 'ON_ERROR_STOP=1', '-c', `
      BEGIN; SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
      INSERT INTO setlists (id, band_id, name, created_by) VALUES ('c0000000-0000-4000-8000-000000000001', '${BAND_ID}', '${GIG} setlist', 'a0000000-0000-4000-8000-000000000001');
      INSERT INTO setlist_songs (setlist_id, song_id, position, set_number) SELECT 'c0000000-0000-4000-8000-000000000001', id, row_number() over (order by title), 1 FROM songs WHERE band_id = '${BAND_ID}';
      UPDATE events SET setlist_id = 'c0000000-0000-4000-8000-000000000001', event_date = current_date + 1, start_time = '20:00', end_time = '23:00' WHERE id = '${id}'; COMMIT;`], { stdio: 'pipe' });
    for (const p of people) {
      await p.reopen();
      await openEvent(p, GIG);
      await expect(eventDetail(p)).toContainText(/First Light/i);
    }
  });

  await step('0 both open the band chat', async () => {
    for (const p of people) {
      await p.reopen();
      await openChatTab(p);
      await p.page.getByRole('button', { name: new RegExp(`^${escapeRe(BAND)}(,|$)`) }).first().click();
      await expect(p.page.getByRole('textbox', { name: p.t('Message') })).toBeVisible();
      await p.settle();
      // The whole band, also Marta who has never opened it.
      await expect(p.page.getByRole('button', { name: p.t('People in this chat') })).toContainText(p.t('{count} members', { count: 3 }));
    }
  });

  await step('A1 airplane mode, closed and opened again: calendar and gig are there', async () => {
    for (const p of people) {
      await p.offline(true);
      await p.reopen();
      await openEvent(p, GIG);
      await expect(eventDetail(p)).toContainText(/First Light/i);
    }
  });

  await step('A3 Gian adds an expense with no signal', async () => {
    const add = btn(gian, 'Add expense').first();
    await add.scrollIntoViewIfNeeded();
    await add.click();
    const sheet = gian.page.getByRole('dialog', { name: gian.t('Add expense') });
    await sheet.getByRole('button', { name: gian.t('Parking & tolls'), exact: true }).or(sheet.getByRole('radio', { name: gian.t('Parking & tolls'), exact: true })).first().click();
    await sheet.getByLabel(gian.t('Amount'), { exact: true }).fill('20');
    await sheet.getByLabel(gian.t('Description'), { exact: false }).first().fill('Parking');
    await sheet.getByRole('button', { name: /^Add / }).last().click();
    await expect(sheet).toHaveCount(0);
    expect(sql(`select 1 from transactions where title = 'Parking'`)).toHaveLength(0);
  });

  await step('A4 Toni writes and sends a photo with no signal, closes the app and opens it: still there', async () => {
    const open = async () => {
      await openChatTab(toni);
      await toni.page.getByRole('button', { name: new RegExp(`^${escapeRe(BAND)}(,|$)`) }).first().click();
      await toni.settle();
    };
    await toni.reopen();
    await open();
    await toni.page.getByRole('textbox', { name: toni.t('Message') }).fill('Load-in is at six');
    await btn(toni, 'Send message').or(btn(toni, 'Send')).first().click();
    await expect(toni.page.getByText('Load-in is at six').first()).toBeVisible();
    const png = await toni.page.evaluate(async () => {
      const c = document.createElement('canvas');
      c.width = 640; c.height = 480;
      const g = c.getContext('2d')!;
      g.fillStyle = '#385'; g.fillRect(0, 0, 640, 480);
      return c.toDataURL('image/jpeg').split(',')[1];
    });
    await toni.page.locator('.bw-chat-detail input[type="file"]').first().setInputFiles({ name: 'stage.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(png, 'base64') });
    await toni.settle();
    await toni.shot('photo-chosen');
    const send = btn(toni, 'Send message').or(btn(toni, 'Send'));
    if (await send.count()) await send.first().click().catch(() => {});
    await toni.reopen();
    await open();
    await expect(toni.page.getByText('Load-in is at six').first()).toBeVisible();
  });

  await step('A5 back online: each thing arrives once', async () => {
    for (const p of people) await p.offline(false);
    await onServer('one expense', () => sql(`select title from transactions where title = 'Parking'`).length, 1, 60_000);
    await onServer('one message', () => sql(`select 1 from messages where content = 'Load-in is at six'`).length, 1, 60_000);
    await onServer('one photo', () => sql(`select 1 from messages where content <> 'Load-in is at six' and sender_id = 'a0000000-0000-4000-8000-000000000001'`).length, 1, 60_000);
    await gian.page.waitForTimeout(15_000);
    expect(sql(`select 1 from transactions where title = 'Parking'`)).toHaveLength(1);
    expect(sql(`select 1 from messages where sender_id = 'a0000000-0000-4000-8000-000000000001'`)).toHaveLength(2);
  });

  await step('A5 Toni sees Gian’s expense; Gian sees the message', async () => {
    await toni.reopen();
    await openEvent(toni, GIG);
    const fee = toni.page.getByTestId('open-money').filter({ visible: true }).first();
    await fee.scrollIntoViewIfNeeded();
    await fee.click();
    await expect(toni.page.getByText('Parking').filter({ visible: true }).first()).toBeVisible();
    await gian.reopen();
    await openChatTab(gian);
    await gian.page.getByRole('button', { name: new RegExp(`^${escapeRe(BAND)}(,|$)`) }).first().click();
    await expect(gian.page.getByText('Load-in is at six').first()).toBeVisible();
  });

  await step('B1 Gian cancels the gig in airplane mode', async () => {
    await gian.reopen();
    await openEvent(gian, GIG);
    await gian.offline(true);
    const sheet = await openEventOptions(gian);
    await gian.shot('options');
    await sheet.locator('[data-action="cancel"]').click();
    await gian.settle();
    await expect(eventDetail(gian).getByTestId('ed-gig-cancelled')).toBeVisible();
    expect(gig().status).not.toBe('cancelled');
  });

  await step('B2 Toni moves the same gig one hour later', async () => {
    await toni.reopen();
    await openEvent(toni, GIG);
    const sheet = await openEventOptions(toni);
    await toni.shot('options');
    await toni.page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    const { execFileSync } = await import('node:child_process');
    execFileSync('psql', ['postgresql://postgres:postgres@127.0.0.1:54322/postgres', '-v', 'ON_ERROR_STOP=1', '-c', `
      BEGIN; SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
      UPDATE events SET start_time = '21:00' WHERE title = '${GIG}'; COMMIT;`], { stdio: 'pipe' });
  });

  await step('B3 Gian is back online: the gig is not cancelled, and Gian is told', async () => {
    await gian.offline(false);
    // He is told as soon as the signal is back, without doing anything.
    const place = gian.t('“{button}” on its page', { button: gian.t('1 change wasn’t saved') });
    await expect(gian.page.getByText(gian.t('{title} was changed by someone else meanwhile, so it wasn’t canceled. Decide in {place}.', { title: GIG, place })).first()).toBeVisible({ timeout: 25_000 });
    await gian.shot('told');
    await gian.page.waitForTimeout(12_000);
    await gian.shot('back-online');
    expect(gig()).toMatchObject({ start_time: '21:00:00' });
    expect(gig().status).not.toBe('cancelled');
  });

  await step('B4 Gian opens what was not saved; Remove: the gig stays, at Toni’s time', async () => {
    await gian.reopen();
    await openEvent(gian, GIG);
    const tag = eventDetail(gian).getByRole('button', { name: gian.t('1 change wasn’t saved'), exact: true });
    await tag.scrollIntoViewIfNeeded();
    await gian.shot('not-saved-tag');
    await tag.click();
    const sheet = gian.page.getByRole('dialog', { name: gian.t('Not saved') });
    await expect(sheet).toContainText(gian.t('Someone changed it meanwhile, so it wasn’t canceled. Check it, then decide.'));
    await gian.settle();
    await gian.shot('not-saved-sheet');
    await sheet.getByRole('button', { name: gian.t('Remove'), exact: true }).click();
    await gian.settle();
    await gian.shot('after-remove');
    expect(gig()).toMatchObject({ start_time: '21:00:00' });
    expect(gig().status).not.toBe('cancelled');
    await gian.reopen();
    await openEvent(gian, GIG);
    await expect(eventDetail(gian).getByTestId('ed-gig-cancelled')).toHaveCount(0);
    await expect(eventDetail(gian).getByRole('button', { name: gian.t('1 change wasn’t saved'), exact: true })).toHaveCount(0);
    await expect(eventDetail(gian)).toContainText(/9(:00)? ?PM/i);
  });

  await step('Z a 360 px phone in German: the offline bar, the payout roles and the tempo are whole', async () => {
    const { p: klein } = await person('klein', 'toni@two.test', { tz: 'Europe/Madrid', size: [360, 740], lang: 'de' });
    people.push(klein);
    const whole = async (what: Locator) => {
      await expect(what).toBeVisible();
      expect(await what.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1)).toBe(true);
    };
    await openRepertoire(klein);
    await openSong(klein, 'First Light');
    const tempo = songPage(klein).getByText(/\d\sBPM/).filter({ visible: true }).first();
    await expect(tempo).toBeVisible();
    await klein.shot('360-song');
    await whole(tempo);
    await klein.reopen();
    await openEvent(klein, GIG);
    await klein.page.getByTestId('open-money').filter({ visible: true }).first().click();
    // The name, and what they do under it: both whole.
    const row = klein.page.getByRole('dialog').getByRole('group', { name: 'Toni Reyes', exact: true });
    const role = row.getByText(/ · /).first();
    await role.scrollIntoViewIfNeeded();
    await klein.settle();
    await klein.shot('360-payouts');
    await whole(row.getByText('Toni Reyes', { exact: true }).first());
    await whole(role);
    await klein.reopen();
    await openEvent(klein, GIG);
    await klein.offline(true);
    const add = btn(klein, 'Add expense').first();
    await add.scrollIntoViewIfNeeded();
    await add.click();
    const sheet = klein.page.getByRole('dialog', { name: klein.t('Add expense') });
    await sheet.getByRole('button', { name: klein.t('Parking & tolls'), exact: true }).or(sheet.getByRole('radio', { name: klein.t('Parking & tolls'), exact: true })).first().click();
    await sheet.getByLabel(klein.t('Amount'), { exact: true }).fill('5');
    await sheet.getByRole('button').filter({ hasText: /5/ }).last().click();
    await expect(sheet).toHaveCount(0);
    // The bar comes with the next page (nothing moves under a finger); meanwhile Back carries the mark.
    await klein.page.getByRole('button', { name: klein.t('{name}, offline', { name: klein.t('Back') }) }).filter({ visible: true }).last().click();
    const words = klein.page.locator('.bw-offline-bar').getByText(klein.t('You’re offline · {changes} waiting for signal', { changes: klein.t('{count} change', { count: 1 }) }));
    await expect(words).toBeVisible();
    await klein.shot('360-offline-bar');
    await whole(words);
    await klein.offline(false);
  });

  note('\n## Notices written\n');
  for (const r of sql<Record<string, string>>(`select p.full_name who, n.type, n.title, n.body from notifications n join profiles p on p.id = n.user_id order by n.created_at, n.id`)) note(`- ${r.who} | ${r.type} | ${r.title} | ${r.body}`);
  expect(failed, 'steps that failed').toEqual([]);
});
