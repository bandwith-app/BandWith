import { test, expect, type App } from '../fixtures';
import { SEED, eventDetail, openMonth, pollDays, systemBack } from '../support/flows';

/** Two whole days walked on the phone (Dec 25): what Home did not say, and what Back did not find again. */
const turn = (app: App) => app.page.getByTestId('your-turn').filter({ visible: true }).last();
async function allOfThem(app: App) {
  const more = turn(app).getByRole('button', { name: new RegExp(`^${app.t('{count} more', { count: '\\d+' })}$`) });
  await expect(turn(app).getByRole('listitem').first()).toBeVisible();
  if (await more.isVisible()) await more.click();
}

const OWLS = 'e2e00000-0000-4000-8000-0000000c0261';
const LOFT = 'e2e00000-0000-4000-8000-0000000d0261';
const OWLS_POLL = 'e2e00000-0000-4000-8000-0000000f0261';
/** A second band I play in, with a gig and a rehearsal poll that wait for my answer. */
const nightOwlsAsk = (app: App) =>
  app.editDb((db, { me }) => {
    const now = new Date().toISOString();
    const own = db.band_members.find((m) => m.user_id === me)!;
    db.bands.push({ ...db.bands[0], id: OWLS, name: 'Night Owls', slug: 'night-owls' });
    db.band_members.push({ ...own, id: 'e2e00000-0000-4000-8000-0000000c1261', band_id: OWLS, role: 'member' });
    const gig = db.events.find((e) => e.title === SEED.wedding)!;
    db.events.push({ ...gig, id: LOFT, band_id: OWLS, quote_id: null, setlist_id: null, title: 'Holiday Loft Party', status: 'confirmed', event_date: '2026-12-04', venue_name: 'Dock Street Hall', venue_city: 'Brooklyn', created_by: 'someone' });
    db.event_members.push({ id: 'e2e00000-0000-4000-8000-0000000e0261', created_at: now, event_id: LOFT, user_id: me, role: null, fee: 0, status: 'pending' });
    const poll = db.rehearsal_polls[0];
    db.rehearsal_poll_options.push(...db.rehearsal_poll_options.filter((o) => o.poll_id === poll.id).map((o, i) => ({ ...o, id: `e2e00000-0000-4000-8000-00000001026${i}`, poll_id: OWLS_POLL })));
    db.rehearsal_polls.push({ ...poll, id: OWLS_POLL, band_id: OWLS, title: 'December rehearsal' });
    const notice = { user_id: me, band_id: OWLS, body: '', read: false, priority: 'normal', created_at: now };
    db.notifications.push(
      { ...notice, id: 'e2e00000-0000-4000-8000-000000110261', type: 'event_invite', title: 'Gig invitation', data: { event_id: LOFT, band_id: OWLS, event_title: 'Holiday Loft Party', event_date: '2026-12-04', event_type: 'gig', creator_id: 'someone' } },
      { ...notice, id: 'e2e00000-0000-4000-8000-000000120261', type: 'rehearsal_poll', title: 'Vote on rehearsal dates', data: { poll_id: OWLS_POLL, band_id: OWLS } },
    );
  });

const TERRACE = 'e2e00000-0000-4000-8000-0000000d0262';
const NEW_SET = 'e2e00000-0000-4000-8000-0000000f0262';
/** The second band is mine to run: a gig not confirmed yet, and a rehearsal one of its members proposes. */
const nightOwlsAdmin = (app: App) =>
  app.editDb((db, { me }) => {
    const now = new Date().toISOString();
    const own = db.band_members.find((m) => m.user_id === me)!;
    db.bands.push({ ...db.bands[0], id: OWLS, name: 'Night Owls', slug: 'night-owls' });
    db.band_members.push({ ...own, id: 'e2e00000-0000-4000-8000-0000000c1261', band_id: OWLS, role: 'admin' });
    const jazz = db.events.find((e) => e.title === 'Jazz Club Night')!;
    db.events.push({ ...jazz, id: TERRACE, band_id: OWLS, quote_id: null, setlist_id: null, title: 'Harbor Terrace Dinner', event_date: '2026-12-09', venue_name: 'Dock Street Hall', venue_city: 'Brooklyn' });
    db.event_members.push({ id: 'e2e00000-0000-4000-8000-0000000e0262', created_at: now, event_id: TERRACE, user_id: me, role: null, fee: 0, status: 'pending' });
    const poll = db.rehearsal_polls[0];
    db.rehearsal_poll_options.push(...db.rehearsal_poll_options.filter((o) => o.poll_id === poll.id).map((o, i) => ({ ...o, id: `e2e00000-0000-4000-8000-00000002026${i}`, poll_id: NEW_SET })));
    db.rehearsal_polls.push({ ...poll, id: NEW_SET, band_id: OWLS, title: 'Run the new set', status: 'proposed', creator_role: 'member' });
    const notice = { user_id: me, band_id: OWLS, body: '', read: false, priority: 'high', created_at: now };
    db.notifications.push(
      { ...notice, id: 'e2e00000-0000-4000-8000-000000110262', type: 'event_invite', title: 'Availability check: Harbor Terrace Dinner', reference_id: TERRACE, reference_type: 'event', data: { event_id: TERRACE, band_id: OWLS, event_title: 'Harbor Terrace Dinner', event_date: '2026-12-09', event_type: 'gig', tentative: true, requires_rsvp: true } },
      { ...notice, id: 'e2e00000-0000-4000-8000-000000120262', type: 'rehearsal_proposal', title: 'Rehearsal proposed', data: { poll_id: NEW_SET, band_id: OWLS } },
    );
  });

test.describe('admin', () => {
  test.use({ role: 'admin' });

  test('@smoke a possible gig and a proposal of another band I run: rows, no pop-up, each opens its page', async ({ app }) => {
    await nightOwlsAdmin(app);
    await allOfThem(app);
    // Its own row: another band's row of that day names it too, under "Also that day" (walk C4).
    const gig = turn(app).locator('li[data-turn="rsvp"]').filter({ hasText: 'Harbor Terrace Dinner' });
    const proposal = turn(app).getByRole('listitem').filter({ hasText: 'Run the new set' });
    await expect(gig).toContainText(`${app.t('Possible gig')} · Night Owls`);
    await expect(proposal).toContainText(`${app.t('Rehearsal proposal')} · Night Owls`);
    // Longer than a pop-up ever waits for its row.
    await app.page.waitForTimeout(4000);
    await expect(app.page.getByRole('alertdialog').filter({ visible: true })).toHaveCount(0);
    await proposal.getByRole('button', { name: new RegExp(`^${app.t('Build poll')}: `) }).click();
    await expect(pollDays(app)).toHaveCount(3);
    await app.check('the poll, from the other band’s proposal');
    await systemBack(app);
    await expect(pollDays(app)).toHaveCount(0);
    await gig.getByRole('button', { name: /Harbor Terrace Dinner/ }).first().click();
    await expect(eventDetail(app)).toContainText(/Harbor Terrace Dinner/i);
    await expect(app.page.getByRole('heading', { name: app.t('Are you free?') }).filter({ visible: true }).first()).toBeVisible();
    await app.check('the possible gig of the other band');
  });

  test('@smoke a client’s question and the songs to review are on Home; the quote opens on the question', async ({ app }) => {
    const more = turn(app).getByRole('button', { name: new RegExp(`^${app.t('{count} more', { count: '\\d+' })}$`) });
    await expect(turn(app).locator('[data-turn="quote"][data-state="question"]')).toContainText('Spring gala');
    // A client waiting for an answer is before the to-do due tomorrow (docs/lifecycles/home-order.md).
    const order = await turn(app).locator('[data-turn]').evaluateAll((rows) => rows.map((r) => (r as HTMLElement).dataset.state ?? (r as HTMLElement).dataset.turn));
    expect(order, order.join(' | ')).toContain('question');
    if (order.includes('todo')) expect(order.indexOf('question')).toBeLessThan(order.indexOf('todo'));
    if (await more.isVisible()) await more.click();
    await expect(turn(app).locator('[data-turn="suggestions"]')).toContainText(app.t('{count} to review', { count: 3 }));
    await app.check('Home, a client asked something');
    await turn(app).getByRole('button', { name: new RegExp(`^${app.t('Reply')}: `) }).click();
    await expect(app.page.getByText(/Could you add a DJ set/).filter({ visible: true }).last()).toBeVisible();
  });

  test('@smoke a client who hasn’t paid is one row, and Remind opens the same sheet as in Money', async ({ app }) => {
    await allOfThem(app);
    const owing = turn(app).locator('[data-turn="owing"]');
    await expect(owing).toHaveCount(1);
    await expect(owing).toContainText('Alex Rivera');
    await expect(owing).toContainText(app.t('Still to collect'));
    await owing.getByRole('button', { name: new RegExp(`^${app.t('Remind')}: Alex Rivera`) }).click();
    await expect(app.page.getByRole('dialog', { name: /Alex Rivera/ }).filter({ visible: true }).last()).toBeVisible();
    await app.check('Home, reminding a client');
  });

  test('@smoke another band asks on a row with its name, no pop-up; answered and voted there', async ({ app }) => {
    await nightOwlsAsk(app);
    await allOfThem(app);
    const gig = turn(app).getByRole('listitem').filter({ hasText: 'Holiday Loft Party' });
    const poll = turn(app).getByRole('listitem').filter({ hasText: 'December rehearsal' });
    await expect(gig).toContainText(`${app.t('Are you in?')} · Night Owls`);
    await expect(poll).toContainText(`${app.t('Rehearsal poll')} · Night Owls`);
    // Longer than a pop-up ever waits for its row.
    await app.page.waitForTimeout(4000);
    await expect(app.page.getByRole('alertdialog').filter({ visible: true })).toHaveCount(0);
    await app.check('Home, another band asks');
    await gig.getByRole('button', { name: new RegExp(`^${app.t("I'm in")}: `) }).click();
    await poll.getByRole('group').getByRole('button').first().click();
    await poll.getByRole('button', { name: app.t('Done') }).click();
    await expect(poll).toHaveCount(0);
    await expect(gig).toHaveCount(0, { timeout: 20_000 });
    const db = await app.readDb();
    expect(db.event_members.find((m) => m.event_id === LOFT)?.status).toBe('confirmed');
  });

  test('Back from a gig opened from a day finds that day open', async ({ app }) => {
    await app.tab('Calendar');
    await openMonth(app);
    await app.page.getByRole('button', { name: /November 21/ }).filter({ visible: true }).first().click();
    const day = app.page.getByTestId('day-picker').filter({ visible: true }).first();
    await day.getByRole('button', { name: new RegExp(SEED.wedding) }).click();
    await app.settle();
    await app.page.getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true }).last().click();
    await expect(day.getByRole('button', { name: new RegExp(SEED.wedding) })).toBeVisible();
  });

  test('@laptop the Band desk reaches the quotes, the money and the tools', async ({ app }) => {
    const desk = app.page.getByRole('region', { name: app.t('Band desk') });
    for (const name of [app.t('Active quotes'), app.t('Booked {year}', { year: 2026 })]) {
      await expect(desk.getByRole('button', { name: new RegExp(`^${name}: `) })).toBeVisible();
    }
    await expect(desk.getByTestId('band-tools')).toBeVisible();
    await app.check('Band desk, all of Home');
    await desk.getByRole('button', { name: new RegExp(`^${app.t('Active quotes')}: `) }).click();
    await expect(app.page.getByRole('heading', { name: app.t('Quotes') }).filter({ visible: true }).first()).toBeVisible();
  });
});

test.describe('member', () => {
  test.use({ role: 'member' });

  test('who hasn’t paid is not said to a member', async ({ app }) => {
    await allOfThem(app);
    await expect(app.page.locator('[data-turn="owing"]')).toHaveCount(0);
  });

  test('my own gig outside the band is in Coming up, as in the calendar', async ({ app }) => {
    await expect(app.page.getByRole('button', { name: /Vocal lesson/ }).filter({ visible: true }).first()).toBeVisible();
  });
});
