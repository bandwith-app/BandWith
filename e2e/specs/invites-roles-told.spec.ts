import { test, expect, type App } from '../fixtures';
import { openHub } from '../support/hub';
import { escapeRe } from '../support/flows';

/**
 * Dec 20 feedback, block 5 H3: "Invite sent" only when the invite really left,
 * and whoever's role changes is told. Each test saves its after screen to
 * e2e/.results/shots/<case>-<project>.png (CI artifact e2e-shots-<shard>), to
 * compare with the "after" drawings on every device profile.
 *
 * In the demo the invite-member and send-email functions write the band's
 * invitation (src/lib/demo/demoFunctions.ts); localStorage bw-e2e-fn-faults
 * makes send-email refuse, as an email that did not go.
 */
const BAND = '10000064-0000-4000-8000-000000000100'; // the demo band (src/lib/demo/seed.ts IDS.band)

const shot = async (app: App, name: string) => {
  await app.settle();
  await app.page.screenshot({ path: `e2e/.results/shots/${name}-${test.info().project.name}.png` });
};

/** Band members, straight from the quiet band email's link (230). */
const openMembers = async (app: App) => {
  await app.page.goto(`/?go=invite&band=${BAND}`);
  await expect(app.page.getByRole('heading', { name: app.t('Members') }).filter({ visible: true }).first()).toBeVisible();
  await app.settle();
};

const openInviteSheet = async (app: App) => {
  await app.page.getByRole('button', { name: app.t('Invite the band') }).filter({ visible: true }).first().click();
  await app.page.getByRole('button', { name: app.t('One person by email') }).filter({ visible: true }).first().click();
  await expect(app.page.getByPlaceholder(app.t('Name or email address…'))).toBeVisible();
  await app.settle();
};

const sendFails = async (app: App, fail: boolean) =>
  app.page.evaluate((f) => {
    if (f) localStorage.setItem('bw-e2e-fn-faults', JSON.stringify({ 'send-email': 'fail' }));
    else localStorage.removeItem('bw-e2e-fn-faults');
  }, fail);

const inviteByEmail = async (app: App, email: string) => {
  const field = app.page.getByPlaceholder(app.t('Name or email address…'));
  await field.fill(email);
  await app.page.getByRole('button', { name: app.t('Invite {name}', { name: email }) }).filter({ visible: true }).first().click();
};

/** An inbox notice, opened from the bell. */
const openNotice = async (app: App, title: string) => {
  await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Notifications'))}`) }).filter({ visible: true }).first().click();
  await app.page.getByText(title).filter({ visible: true }).first().click();
  await app.settle();
};

test('199 209 210: the invite sheet says when the email did not go, stays open, and shows only this person’s code @smoke', async ({ app }) => {
  await openMembers(app);
  await openInviteSheet(app);
  await sendFails(app, true);
  await inviteByEmail(app, 'ana.ruiz@example.com');
  await expect(app.page.getByText(app.t('Email not sent to {name}. Share the invite so they can join.', { name: 'ana.ruiz@example.com' }))).toBeVisible();
  await expect(app.page.getByText(app.t('Invite code · {name}', { name: 'ana.ruiz@example.com' }))).toBeVisible();
  // 209: the field is empty for the next person, the sheet open.
  await expect(app.page.getByPlaceholder(app.t('Name or email address…'))).toHaveValue('');
  await shot(app, '199');

  await sendFails(app, false);
  await inviteByEmail(app, 'omar.k@example.com');
  await expect(app.page.getByText(app.t('Invite emailed to {name}. You can also share it directly.', { name: 'omar.k@example.com' }))).toBeVisible();
  // 210: the code is Omar's; Ana's is gone.
  await expect(app.page.getByText(app.t('Invite code · {name}', { name: 'omar.k@example.com' }))).toBeVisible();
  await expect(app.page.getByText(app.t('Invite code · {name}', { name: 'ana.ruiz@example.com' }))).toHaveCount(0);
  await shot(app, '210');
  // 209: no auto-close (it was 2.5 s).
  await app.page.waitForTimeout(3000);
  await expect(app.page.getByPlaceholder(app.t('Name or email address…'))).toBeVisible();
  await shot(app, '209');
});

test('208: an invite sheet closed after choosing Admin opens again on Member @smoke', async ({ app }) => {
  await openMembers(app);
  await openInviteSheet(app);
  // Inside the sheet: the Members list behind has its own "Members" / "Admins" buttons.
  const sheet = () => app.page.getByRole('dialog').filter({ visible: true }).last();
  const admin = sheet().getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Admin'))}\\b`) }).first();
  await admin.click();
  await expect(admin).toHaveAttribute('aria-pressed', 'true');
  await sheet().getByRole('button', { name: app.t('Close'), exact: true }).click();
  await app.settle();
  await openInviteSheet(app);
  await expect(sheet().getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Member'))}\\b`) }).first()).toHaveAttribute('aria-pressed', 'true');
  await shot(app, '208');
});

test('199 201: the Invited list tags an email that never went, and an account told by email too @smoke', async ({ app }) => {
  await app.editDb((db) => {
    const now = new Date().toISOString();
    const week = new Date(Date.now() + 6 * 86_400_000).toISOString();
    db.profiles.push({ id: 'e2e00000-0000-4000-8000-0000000a0201', email: 'nina.diaz@example.com', full_name: 'Nina Diaz', avatar_url: null, role: 'member', instrument: 'Drums' });
    db.band_invitations = [
      ...(db.band_invitations ?? []),
      { id: 'e2e00000-0000-4000-8000-0000000b0199', band_id: BAND, email: 'kai.brooks@example.com', role: 'member', status: 'pending', token: 'e2e00000-0000-4000-8000-0000000c0199', created_at: now, expires_at: week, email_sent_at: null },
      { id: 'e2e00000-0000-4000-8000-0000000b0201', band_id: BAND, email: 'nina.diaz@example.com', role: 'member', status: 'pending', token: 'e2e00000-0000-4000-8000-0000000c0201', created_at: now, expires_at: week, email_sent_at: now },
    ];
  });
  await openMembers(app);
  const invited = app.page.getByRole('heading', { name: app.t('Invited') }).filter({ visible: true }).first();
  await invited.scrollIntoViewIfNeeded();
  await expect(app.page.getByText(app.t('Email not sent'), { exact: true }).filter({ visible: true }).first()).toBeVisible();
  const both = app.page.getByText(new RegExp(escapeRe(app.t('In the app and by email · until {date}', { date: '__' })).split('__')[0])).filter({ visible: true }).first();
  await expect(both).toBeVisible();
  // The whole line is read on every screen: it wraps, never cut with an ellipsis.
  expect(await both.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  // Both rows on screen for the picture, clear of the Invite button.
  await both.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await shot(app, '201');
});

test('214: someone who joins while Band members is open shows up, marked just joined @smoke', async ({ app }) => {
  await openMembers(app);
  await expect(app.page.getByText('Nina Diaz')).toHaveCount(0);
  // Another phone accepted an invite: the database has her now.
  await app.page.evaluate((band) => {
    const db = (globalThis as unknown as { __bwDemoDb: () => Record<string, Array<Record<string, unknown>>> }).__bwDemoDb();
    db.profiles.push({ id: 'e2e00000-0000-4000-8000-0000000a0214', email: 'nina.diaz@example.com', full_name: 'Nina Diaz', avatar_url: null, role: 'member', instrument: 'Drums' });
    db.band_members.push({ id: 'e2e00000-0000-4000-8000-0000000d0214', band_id: band, user_id: 'e2e00000-0000-4000-8000-0000000a0214', role: 'member', is_active: true, instrument: 'Drums', joined_at: new Date().toISOString() });
  }, BAND);
  // The app comes back to the front (or the member_joined notice): the band reloads.
  await app.page.waitForTimeout(1100);
  await app.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(app.page.getByText('Nina Diaz').filter({ visible: true }).first()).toBeVisible();
  const joined = app.page.getByText(new RegExp(escapeRe(app.t('just joined')))).filter({ visible: true }).first();
  await expect(joined).toBeVisible();
  // The whole line is read on every screen: it wraps, never cut with an ellipsis.
  expect(await joined.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  // A row that scrolls under the Invite button goes under it: its "…" button
  // must not show through the button's band (it did on Duo closed).
  expect(await app.page.evaluate(() => {
    const cta = document.querySelector('.bw-pane-hub > .bw-sticky-cta');
    if (!cta) return true; // wide shells: the Invite button sits in the hub header, nothing scrolls under it
    const scroller = cta.parentElement as HTMLElement;
    const row = [...document.querySelectorAll('[data-testid="member-row"]')].find((r) => r.textContent?.includes('Nina Diaz'));
    const btns = row ? row.querySelectorAll('button') : [];
    const btn = btns[btns.length - 1] as HTMLElement | undefined;
    if (!btn) return false;
    const top = cta.getBoundingClientRect().top;
    const b = btn.getBoundingClientRect();
    scroller.scrollTop += b.top + b.height / 2 - (top + 6);
    const c = btn.getBoundingClientRect();
    const y = c.top + c.height / 2;
    const r = cta.getBoundingClientRect();
    if (y < r.top || y > r.bottom) return true; // the list cannot scroll that far here
    const hit = document.elementFromPoint(c.left + c.width / 2, y);
    return !!hit && cta.contains(hit);
  })).toBe(true);
  // The new row fully on screen for the picture, clear of the Invite button.
  await joined.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const rowBox = await app.page.getByTestId('member-row').filter({ hasText: 'Nina Diaz' }).filter({ visible: true }).first().boundingBox();
  const cta = app.page.locator('.bw-pane-hub > .bw-sticky-cta').filter({ visible: true });
  if (rowBox && (await cta.count())) {
    const ctaBox = await cta.first().boundingBox();
    if (ctaBox) expect(rowBox.y + rowBox.height).toBeLessThanOrEqual(ctaBox.y + 1);
  }
  await shot(app, '214');
});

test('216: alone in the band, Leave band is Delete band, with the name typed @smoke', async ({ app }) => {
  await app.editDb((db, { me }) => {
    db.band_members = db.band_members.filter((m) => m.band_id !== BAND || m.user_id === me);
  });
  // Alone in the band, Delete band is at the foot of Band details.
  await openHub(app);
  await app.page.locator('.bw-pane-hub').getByRole('button', { name: app.t('Edit band details'), exact: true }).click();
  await app.page.getByRole('button', { name: app.t('Delete band'), exact: true }).filter({ visible: true }).first().click();
  await app.settle();
  await expect(app.page.getByText(app.t('Delete {band}?', { band: 'Velvet Static' })).filter({ visible: true }).first()).toBeVisible();
  await app.page.getByLabel(app.t('Type the band’s name')).fill('Velvet Static');
  await expect(app.page.getByRole('button', { name: app.t('Delete band') }).filter({ visible: true }).last()).toBeEnabled();
  await shot(app, '216');
});

test('218 290: a role change reaches the person as a notice @smoke', async ({ app }) => {
  const title = app.t("You're an admin now");
  await app.editDb((db, { me }) => {
    db.notifications = db.notifications.filter((n) => n.priority !== 'high');
    db.notifications.push({
      id: 'e2e00000-0000-4000-8000-0000000f0290', user_id: me, band_id: BAND, type: 'system', title,
      body: 'Velvet Static: you can see clients, quotes and money.',
      data: { kind: 'role_changed', server: true, role: 'admin', band_id: BAND, band_name: 'Velvet Static' },
      read: false, priority: 'normal', created_at: new Date().toISOString(),
    });
  });
  await openNotice(app, title);
  await expect(app.page.getByText('Velvet Static: you can see clients, quotes and money.').filter({ visible: true }).first()).toBeVisible();
  await shot(app, '290');
});

test('206: a request to join is answered from its inbox page @smoke', async ({ app }) => {
  await app.editDb((db, { me }) => {
    const now = new Date().toISOString();
    const week = new Date(Date.now() + 6 * 86_400_000).toISOString();
    db.profiles.push({ id: 'e2e00000-0000-4000-8000-0000000a0206', email: 'sam.lee.work@example.com', full_name: 'Sam Lee', avatar_url: null, role: 'member', instrument: 'Guitar' });
    db.band_invitations = [
      ...(db.band_invitations ?? []),
      { id: 'e2e00000-0000-4000-8000-0000000b0206', band_id: BAND, email: 'sam.lee@example.com', role: 'member', status: 'pending', token: 'e2e00000-0000-4000-8000-0000000c0206', created_at: now, expires_at: week, email_sent_at: now },
    ];
    db.band_join_requests = [
      ...(db.band_join_requests ?? []),
      { id: 'e2e00000-0000-4000-8000-0000000e0206', band_id: BAND, invitation_id: 'e2e00000-0000-4000-8000-0000000b0206', user_id: 'e2e00000-0000-4000-8000-0000000a0206', status: 'pending', created_at: now, expires_at: week },
    ];
    db.notifications = db.notifications.filter((n) => n.priority !== 'high');
    db.notifications.push({
      id: 'e2e00000-0000-4000-8000-0000000f0206', user_id: me, band_id: BAND, type: 'system', title: 'Sam Lee wants to join Velvet Static',
      body: 'With a different email (sam.lee.work@example.com).',
      data: { kind: 'join_request', request_id: 'e2e00000-0000-4000-8000-0000000e0206', band_id: BAND, band_name: 'Velvet Static', name: 'Sam Lee', email: 'sam.lee.work@example.com' },
      read: false, priority: 'normal', created_at: now,
    });
  });
  await openNotice(app, 'Sam Lee wants to join Velvet Static');
  const actions = app.page.getByTestId('invite-notice-actions').filter({ visible: true }).first();
  await expect(actions.getByRole('button', { name: app.t('Approve') })).toBeVisible();
  await expect(actions.getByRole('button', { name: app.t('Decide later') })).toBeVisible();
  await shot(app, '206');
  await actions.getByRole('button', { name: app.t('Approve') }).click();
  await expect(app.page.getByText(app.t('{name} joined {band}', { name: 'Sam Lee', band: 'Velvet Static' })).filter({ visible: true }).first()).toBeVisible();
});

test('291 202: "Ana declined" offers Invite someone else and Send again @smoke', async ({ app }) => {
  await app.editDb((db, { me }) => {
    const now = new Date().toISOString();
    db.band_invitations = [
      ...(db.band_invitations ?? []),
      { id: 'e2e00000-0000-4000-8000-0000000b0291', band_id: BAND, email: 'ana.ruiz@example.com', role: 'member', status: 'declined', token: 'e2e00000-0000-4000-8000-0000000c0291', created_at: now, expires_at: now, email_sent_at: now },
    ];
    db.notifications = db.notifications.filter((n) => n.priority !== 'high');
    db.notifications.push({
      id: 'e2e00000-0000-4000-8000-0000000f0291', user_id: me, band_id: BAND, type: 'system', title: 'Ana Ruiz declined',
      body: 'Invite to Velvet Static',
      data: { kind: 'invite_declined', server: true, invitation_id: 'e2e00000-0000-4000-8000-0000000b0291', band_id: BAND, band_name: 'Velvet Static', name: 'Ana Ruiz' },
      read: false, priority: 'normal', created_at: now,
    });
  });
  await openNotice(app, 'Ana Ruiz declined');
  const actions = app.page.getByTestId('invite-notice-actions').filter({ visible: true }).first();
  await expect(actions.getByRole('button', { name: app.t('Invite someone else') })).toBeVisible();
  await expect(actions.getByRole('button', { name: app.t('Send again') })).toBeVisible();
  await shot(app, '291');
  await actions.getByRole('button', { name: app.t('Send again') }).click();
  await expect(app.page.getByText(app.t('Invite sent again to {email}.', { email: 'Ana Ruiz' })).filter({ visible: true }).first()).toBeVisible();
});
