import type { Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { actionError, expectNoRawServerText, expectQuestion, loadFailed, readFaultsFromStart, setReadFaults, setWriteFaults, shot, toast } from '../support/b2';
import { sectionEdit, editSheet } from '../support/event';
import { escapeRe, eventDetail, isWide, openCreate, openEvent, SEED, systemBack } from '../support/flows';
import { openHub, openHubPage } from '../support/hub';
import { isLaptop, liveDialog } from '../support/live';

/**
 * Dec 20 feedback, block 2: the screens of the cases nobody had compared with
 * their approved drawing. Each test checks what the drawing says must be true
 * and saves the screen as <case>-<name>-<project>.png.
 */

const button = (app: App, name: string, scope?: Locator) =>
  (scope ?? app.page).getByRole('button', { name: app.t(name), exact: true }).filter({ visible: true });

const startsWith = (app: App, name: string) => new RegExp(`^${escapeRe(app.t(name))}`);

const push = async (app: App, detail: Record<string, unknown>) => {
  await app.page.evaluate((d) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: d })), detail);
  await app.settle();
};

/** Could a finger reach it: it is the topmost element at its centre. */
const onTop = (target: Locator) =>
  target.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!top && (top === el || el.contains(top));
  });

/** Scrolls the thing into view before the picture. */
const show = async (app: App, target: Locator) => {
  await target.scrollIntoViewIfNeeded();
  await app.settle();
};

const openSuggestions = async (app: App) => {
  await push(app, { screen: 'songSuggestions' });
  const view = app.page.getByRole('dialog', { name: app.t('Suggestions'), exact: true });
  await expect(view).toBeVisible();
  return view;
};

test('@smoke 60: a suggestion whose song didn’t load says so, not "no longer in the repertoire"', async ({ app }) => {
  await setReadFaults(app, { songs: 'fail' });
  const view = await openSuggestions(app);
  await view.getByRole('button', { name: /Paper Boats/ }).filter({ hasText: app.t('Lyrics correction') }).first().click();
  const box = loadFailed(app, 'Couldn’t load the song', view);
  await expect(box).toBeVisible();
  await expect(button(app, 'Try again', box)).toBeVisible();
  await expect(view.getByText(app.t('This song is no longer in the repertoire.'))).toHaveCount(0);
  await shot(app, '60-song-not-loaded');
  await setReadFaults(app, {});
  await button(app, 'Try again', box).click();
  await expect(box).toHaveCount(0);
});

test('@smoke 60: a repertoire that didn’t load says so, not "No songs in library"', async ({ app }) => {
  await setReadFaults(app, { songs: 'fail', setlists: 'fail' });
  await push(app, { screen: 'repertoire' });
  const box = loadFailed(app, 'Could not load your songs and setlists');
  await expect(box).toBeVisible();
  await expect(button(app, 'Try again', box)).toBeVisible();
  await expect(app.page.getByText(app.t('No songs in library'))).toHaveCount(0);
  await expect(button(app, 'Add first song')).toHaveCount(0);
  await shot(app, '60-repertoire-not-loaded');
});

test('@smoke 94: a changed lineup asks before the tab bar (or a tap outside) takes it', async ({ app }) => {
  await openEvent(app, SEED.gigToday);
  await sectionEdit(app, 'LINEUP').click();
  const sheet = editSheet(app, 'Lineup');
  await expect(sheet).toBeVisible();
  await app.settle();
  const box = sheet.getByRole('checkbox', { name: SEED.members[0], exact: true });
  await box.click();
  // Where the tab bar or rail is still in reach (Duo, tablets) it is pressed;
  // where the sheet covers it (phones), a tap outside the sheet.
  const tab = app.page.getByRole('button', { name: new RegExp(`^(${escapeRe(app.t('Home'))}|${escapeRe(app.t('Calendar'))})$`) }).filter({ visible: true });
  let reached = false;
  for (let i = 0; i < (await tab.count()) && !reached; i++) {
    if (await onTop(tab.nth(i))) {
      await tab.nth(i).click();
      reached = true;
    }
  }
  let how = 'tab';
  if (!reached) {
    how = 'outside';
    await app.page.mouse.click(8, 8);
    await app.settle();
    // Duo Laptop pose: no tab bar, and a tap on the Display leaves the sheet as it is. Back then.
    if (!(await app.page.getByRole('dialog', { name: app.t('Save the lineup?') }).count())) {
      how = 'back';
      await systemBack(app);
    }
  }
  const q = await expectQuestion(app, 'Save the lineup?', 'Save');
  await shot(app, `94-lineup-question-${how}`);
  await q.getByRole('button', { name: app.t('Keep editing'), exact: true }).click();
  await expect(box).toHaveAttribute('aria-checked', 'false');
  await systemBack(app);
  await (await expectQuestion(app, 'Save the lineup?', 'Save')).getByRole('button', { name: app.t('Discard'), exact: true }).click();
  await expect(sheet).toBeHidden();
});

test('@smoke 98: a new residency keeps what was typed across Back and "One night"', async ({ app }) => {
  await openCreate(app, 'New gig');
  const residency = app.page.getByTestId('residency-entry').filter({ visible: true }).first();
  await residency.getByText(app.t('Residency'), { exact: true }).click();
  const layer = app.page.getByTestId('residency-layer');
  await expect(layer).toBeVisible();
  await app.settle();
  const venue = layer.locator('#residency-venue');
  const venueFee = layer.getByLabel(app.t('The venue pays per night'));
  const friday = layer.getByRole('group', { name: app.t('Days of the week') }).getByRole('button').nth(4);
  await venue.fill('Blue Lantern');
  await venue.blur();
  // The places found stay open over the days: a tap elsewhere in the form closes them, as a user does.
  await layer.getByRole('heading').first().click();
  await app.settle();
  await friday.click();
  const picked = await friday.getAttribute('aria-pressed');
  await venueFee.fill('600');
  await app.settle();
  // Back (the Duo keeps its button in the rail, outside the form).
  await systemBack(app);
  await expect(layer).toHaveCount(0);
  // ...and it is in the draft the wizard keeps on the device.
  await expect.poll(() => app.page.evaluate(() => Object.values({ ...localStorage }).some((v) => String(v).includes('Blue Lantern'))), { timeout: 15_000 }).toBe(true);
  // "One night" is what the wizard shows again; Residency brings the form back.
  await residency.getByText(app.t('One night'), { exact: true }).click();
  await residency.getByText(app.t('Residency'), { exact: true }).click();
  await expect(layer).toBeVisible();
  await app.settle();
  await expect(venue).toHaveValue('Blue Lantern');
  await expect(venueFee).toHaveValue('600');
  await expect(friday).toHaveAttribute('aria-pressed', picked!);
  await show(app, venue);
  await shot(app, '98-residency-kept');
});

test('@smoke 109: Who’s free shows no table until the busy days are read', async ({ app }) => {
  await app.tab('Calendar');
  await setReadFaults(app, { member_busy_days: 'fail' });
  // Duo Laptop pose: the Planner covers the Calendar; its Deck has the button.
  const open = isLaptop() ? button(app, "Who's free", app.page.locator('.bw-fold-deck')).first() : app.page.getByTestId('open-who-is-free').filter({ visible: true }).first();
  await open.click();
  const sheet = app.page.getByTestId('who-is-free');
  const box = loadFailed(app, 'Couldn’t load who’s free', sheet);
  await expect(box).toBeVisible();
  await expect(button(app, 'Try again', box)).toBeVisible();
  await expect(sheet.getByRole('table')).toHaveCount(0);
  await shot(app, '109-who-is-free-failed');
});

test('@smoke 111: a personal gig says "Saved" and shows no empty call or venue', async ({ app }) => {
  await app.editDb((db) => {
    const e = db.events.find((x) => x.title === 'Vocal lesson')!;
    Object.assign(e, { venue: null, venue_name: null, venue_city: null, venue_address: null, load_in_time: null });
  });
  await openEvent(app, SEED.personal);
  await button(app, 'Add a place', eventDetail(app)).first().click();
  const title = app.page.getByPlaceholder(app.t('e.g. Solo acoustic set @ The Blue Room'), { exact: true });
  await expect(title).toBeVisible();
  await app.settle();
  await title.fill('Vocal lesson with Dana');
  await button(app, 'Save changes').click();
  await expect(toast(app, /^Saved$/)).toBeVisible();
  await expect(eventDetail(app)).toBeVisible();
  await expect(eventDetail(app).getByText('Vocal lesson with Dana').filter({ visible: true }).first()).toBeVisible();
  await expect(eventDetail(app).getByText(app.t('CALL'), { exact: true })).toHaveCount(0);
  await expect(eventDetail(app).getByText(app.t('TBD'), { exact: true }).filter({ visible: true })).toHaveCount(0);
  // Only what was filled in: no forecast without a place, no "My fee $0".
  await expect(eventDetail(app).getByText(app.t('Location missing'))).toHaveCount(0);
  await expect(eventDetail(app).getByText(app.t('My fee'))).toHaveCount(0);
  await shot(app, '111-personal-gig-saved');
});

const openSubs = async (app: App) => {
  await openHubPage(app, 'Members');
  if (await isWide(app)) await app.page.getByRole('tab', { name: startsWith(app, 'Subs') }).filter({ visible: true }).first().click();
  const add = button(app, 'Add sub').first();
  await show(app, add);
  return add;
};

test('@smoke 198: a sub that can’t be deleted says why, in the delete confirm', async ({ app }) => {
  await openSubs(app);
  const row = app.page.getByRole('button', { name: /Noa B\./ }).filter({ visible: true }).first();
  await show(app, row);
  await row.click();
  await button(app, 'Delete sub').click();
  await setWriteFaults(app, { band_deputies: 'fail' });
  const sheet = app.page.getByRole('dialog', { name: app.t('Delete sub?') });
  await button(app, 'Delete', sheet).click();
  const error = actionError(app, app.t('Not deleted'), sheet);
  await expect(error).toBeVisible();
  await expect(button(app, 'Try again', sheet)).toBeVisible();
  await expectNoRawServerText(app);
  await shot(app, '198-sub-not-deleted');
});

test.describe('an invite link with no connection', () => {
  test.use({ autoOpen: false });

  test('@smoke 204: the invite is still good, with Try again', async ({ app }) => {
    await app.page.addInitScript(() => {
      localStorage.removeItem('bw-demo-session');
      localStorage.setItem('bw-e2e-rpc-faults', JSON.stringify({ bw_preview_invitation: 'fail' }));
    });
    await app.page.goto('/?invite=e2e00000-0000-4000-8000-000000000204');
    const error = actionError(app, app.t('No connection. Your invite is still good.'));
    await expect(error).toBeVisible({ timeout: 30_000 });
    await expect(button(app, 'Try again')).toBeVisible();
    await expect(app.page.getByText(app.t('This invite link isn’t valid any more. Ask your band admin for a new one.'))).toHaveCount(0);
    await shot(app, '204-invite-no-connection');
  });
});

const openMembers = async (app: App) => {
  await openHubPage(app, 'Members');
  await app.settle();
};

test('@smoke 207: inviting someone already in the band is a plain sentence', async ({ app }) => {
  await openMembers(app);
  const invite = app.page
    .getByRole('button', { name: new RegExp(`^(${escapeRe(app.t('Invite member'))}|${escapeRe(app.t('Invite'))})`, 'i') })
    .filter({ visible: true })
    .first();
  await show(app, invite);
  await invite.click();
  const sheet = app.page.getByRole('dialog', { name: app.t('Invite member') });
  await sheet.getByPlaceholder(app.t('Name or email address…')).fill('marta@example.com');
  await button(app, 'Invite marta@example.com', sheet).click();
  const error = actionError(app, app.t('{name} is already in this band', { name: 'Marta C.' }), sheet);
  await expect(error).toBeVisible();
  await expect(sheet.getByRole('button', { name: app.t('See {name}', { name: 'Marta' }) })).toBeVisible();
  await expect(app.page.getByText(/non-2xx|Edge Function/i)).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: app.t('Invite {name}', { name: 'marta@example.com' }) })).toHaveCount(0);
  await show(app, error);
  await shot(app, '207-already-in-band');
});

const openMember = async (app: App, name: RegExp) => {
  await openMembers(app);
  const row = app.page.getByRole('button', { name }).filter({ visible: true }).first();
  await show(app, row);
  await row.click();
  await app.settle();
};

test('@smoke 211: a failed "Make admin" is said on the member’s page, by the button', async ({ app }) => {
  await openMember(app, /Jonah R\./);
  const make = button(app, 'Make admin').last();
  await show(app, make);
  await setWriteFaults(app, { band_members: 'fail' });
  await make.click();
  const error = actionError(app, app.t('{name} is still a member. Not saved', { name: 'Jonah R.' }));
  await expect(error).toBeVisible();
  await expect(button(app, 'Try again', error)).toBeVisible();
  await show(app, error);
  await expect.poll(() => onTop(button(app, 'Try again', error))).toBe(true);
  await expectNoRawServerText(app);
  await shot(app, '211-make-admin-failed');
  // Duo Laptop pose: this long page scrolls across the fold; back to rest at the top for the end check.
  if (isLaptop()) await app.page.evaluate(() => document.querySelectorAll('*').forEach((e) => e.scrollTop && (e.scrollTop = 0)));
});

test('@smoke 215: New sub, the X asks before what was typed is lost', async ({ app }) => {
  const add = await openSubs(app);
  await add.click();
  const sheet = app.page.getByRole('dialog', { name: app.t('New sub') });
  await expect(sheet).toBeVisible();
  await app.settle();
  const name = sheet.getByLabel(app.t('Name'), { exact: true });
  await name.fill('Sam Rivera');
  await button(app, 'Close', sheet).first().click();
  const q = await expectQuestion(app, 'Save your changes?').catch(() => null);
  const asked = q ?? (await expectQuestion(app, 'Leave without saving?'));
  await shot(app, '215-new-sub-question');
  await asked.getByRole('button', { name: app.t('Keep editing'), exact: true }).click();
  await expect(name).toHaveValue('Sam Rivera');
});

test('@smoke 215: New band, the X asks before what was typed is lost', async ({ app }) => {
  await openHub(app);
  const entry = app.page.locator('.bw-pane-hub').getByRole('button', { name: new RegExp(`${escapeRe(app.t('New band'))}$`) }).filter({ visible: true }).first();
  await show(app, entry);
  await entry.click();
  const name = app.page.getByLabel(app.t('Band name')).filter({ visible: true }).last();
  await expect(name).toBeVisible();
  await app.settle();
  await name.fill('The Ferry Lights');
  await button(app, 'Close').last().click();
  await expectQuestion(app, 'Leave without saving?', null);
  await shot(app, '215-new-band-question');
});

test('@smoke 219: a save the server no longer allows says so, not "Saved"', async ({ app }) => {
  await openMember(app, /Marta C\./);
  const fee = app.page.getByLabel(app.t('Default fee')).filter({ visible: true }).last();
  await show(app, fee);
  const fees = async () => (await app.readDb()).band_members.map((m) => m.default_fee);
  const before = await fees();
  const savedFee = await fee.inputValue();
  await fee.fill('275');
  await setWriteFaults(app, { band_members: 'zero' });
  const form = app.page.locator('form').filter({ has: fee }).last();
  await button(app, 'Save', form).click();
  const error = actionError(app, app.t('Not saved: you’re not an admin anymore.'), form);
  await expect(error).toBeVisible();
  await expect(button(app, 'Ask an admin', error)).toBeVisible();
  await expect(toast(app, /^Saved$/)).toHaveCount(0);
  // P-41: the saved fee, read-only, with no Save.
  await expect(fee).toHaveValue(savedFee);
  await expect(fee).not.toBeEditable();
  await expect(button(app, 'Save', form)).toHaveCount(0);
  await show(app, error);
  await shot(app, '219-not-admin-anymore');
  expect(await fees(), 'no fee changed').toEqual(before);
});

/** Live on tonight's gig, then the leader's count-in of Superstition. */
const countInOnLive = async (app: App, song: { bpm: number; count_in_bars: number }) => {
  await app.editDb((db) => {
    Object.assign(db.songs.find((x) => x.title === 'Superstition')!, { time_signature: '4/4', ...song });
  });
  await openEvent(app, SEED.gigToday);
  await app.button('Open Live', { exact: true }).first().click();
  await app.settle();
  // The floor wedge (Duo Laptop pose) has its own button: the last one.
  await app.page.getByRole('button', { name: app.t('Count in the band'), exact: true }).last().click();
  await expect(app.page.getByTestId('countin-number').first()).toBeAttached();
};

/** The list beside Live where there is one; else Back. Returns "Stay". */
const leaveLiveAsks = async (app: App) => {
  const beside = app.page.getByRole('button', { name: new RegExp(escapeRe(SEED.rehearsalTomorrow)) }).filter({ visible: true }).first();
  const tapped = (await beside.count()) > 0 && (await onTop(beside));
  if (tapped) await beside.click();
  else await systemBack(app);
  const q = app.page.getByRole('dialog').filter({ hasText: app.t('Leave Live?') }).last();
  await expect(q).toBeVisible();
  // The sheet's X is also named "Stay": the pill is the last one.
  const stay = q.getByRole('button', { name: app.t('Stay'), exact: true }).last();
  await expect(q.getByRole('button', { name: app.t('Stop and leave'), exact: true })).toBeVisible();
  await app.settle();
  await expect.poll(() => onTop(stay), { timeout: 3000 }).toBe(true);
  return { q, stay, how: tapped ? 'list' : 'back' };
};

test('@smoke 243: with Live playing, leaving by the list beside it (or Back) asks first', async ({ app }) => {
  await countInOnLive(app, { bpm: 120, count_in_bars: 1 });
  await expect(app.page.getByTestId('countin-number')).toHaveCount(0, { timeout: 15_000 });
  const { q, stay, how } = await leaveLiveAsks(app);
  await shot(app, `243-leave-live-${how}`);
  await stay.click();
  await expect(q).toBeHidden();
  await expect(liveDialog(app, SEED.gigToday)).toBeAttached();
});

test('@smoke 243: during the count-in the "Leave Live?" question is on top', async ({ app }) => {
  await countInOnLive(app, { bpm: 40, count_in_bars: 2 });
  await leaveLiveAsks(app);
  // The count was still on: the question was really over it.
  await expect(app.page.getByTestId('countin-number').first()).toBeAttached();
  await shot(app, '243-leave-live-count-in');
});

test('@smoke 249: rehearsal notes that didn’t load are not "No notes yet"', async ({ app }) => {
  await setReadFaults(app, { rehearsal_notes: 'fail' });
  await openEvent(app, SEED.rehearsalTomorrow);
  const box = loadFailed(app, 'Couldn’t load the notes');
  // Tablets keep the notes in a tab of their own.
  const notesTab = app.page.getByRole('tab', { name: startsWith(app, 'NOTES') }).filter({ visible: true });
  if (!(await box.count()) && (await notesTab.count())) await notesTab.first().click();
  await show(app, box);
  await expect(box).toBeVisible();
  await expect(button(app, 'Try again', box)).toBeVisible();
  await expect(app.page.getByText(/No notes yet/).filter({ visible: true })).toHaveCount(0);
  await shot(app, '249-notes-not-loaded');
});

test('@smoke 254: a rename that fails says so inside the rename sheet', async ({ app }) => {
  await app.editDb((db, { me }) => {
    const band = db.band_members.find((m) => m.user_id === me && m.role === 'admin')!.band_id;
    const at = '2026-11-10T12:00:00.000Z';
    db.band_files = [{ id: 'e2e00000-0000-4000-8000-000000000254', band_id: band, name: 'Stage rider', mime: 'application/pdf', size: 48_000, ref: 'demo/rider.pdf', uploaded_by: me, created_at: at, updated_at: at }];
  });
  await openHubPage(app, 'Band files');
  const rename = app.page.getByRole('button', { name: app.t('Rename {name}', { name: 'Stage rider' }) }).filter({ visible: true }).first();
  await rename.click();
  const sheet = app.page.getByRole('dialog', { name: app.t('Rename file') });
  await expect(sheet).toBeVisible();
  await app.settle();
  await sheet.getByRole('textbox').fill('Rider 2027');
  await setWriteFaults(app, { band_files: 'fail' });
  await button(app, 'Save', sheet).click();
  const error = actionError(app, app.t('Not renamed'), sheet);
  await expect(error).toBeVisible();
  await expect(button(app, 'Try again', sheet)).toBeVisible();
  await expectNoRawServerText(app);
  await shot(app, '254-not-renamed');
});

test('@smoke 262: the rider’s share icon says the link was copied', async ({ app }) => {
  // No system share sheet: the link goes to the clipboard.
  await app.page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {}, write: async () => {} }, configurable: true });
  });
  await app.page.reload();
  await app.settle();
  await openEvent(app, SEED.wedding);
  if (await isWide(app)) await app.page.getByRole('tab', { name: app.t('RIDER & STAGE') }).click();
  else await eventDetail(app).getByRole('button', { name: `${app.t('OPEN')}: ${app.t('RIDER & STAGE')}` }).click();
  await app.settle();
  const icon = button(app, 'Share rider link').first();
  // Tablets have no top icon: the rider card's own SHARE, in the Rider & stage tab.
  const share = (await icon.count()) ? icon : button(app, 'SHARE').first();
  await show(app, share);
  await share.click();
  await expect(app.page.getByText(new RegExp(escapeRe(app.t('Link copied')))).filter({ visible: true }).first()).toBeVisible();
  await shot(app, '262-rider-link-copied');
});

const openGear = async (app: App) => {
  await openHubPage(app, 'Gear');
};

test('@smoke 269: a gear search with no match says so, with Clear', async ({ app }) => {
  await openGear(app);
  const search = app.page.getByPlaceholder(new RegExp(escapeRe(app.t('Search')))).filter({ visible: true }).last();
  await search.fill('zither');
  const none = app.page.getByText(app.t('No match for “{query}”', { query: 'zither' })).filter({ visible: true }).first();
  await expect(none).toBeVisible();
  await expect(button(app, 'Clear').first()).toBeVisible();
  await expect(app.page.getByText(app.t('No equipment found'))).toHaveCount(0);
  await show(app, none);
  await shot(app, '269-gear-no-match');
  await button(app, 'Clear').first().click();
  await expect(search).toHaveValue('');
});

test('@smoke 272: a poll nobody was told about says so, with Send it again', async ({ app }) => {
  await openCreate(app, 'New rehearsal');
  await app.page.getByRole('radio', { name: app.t('Poll availability') }).filter({ visible: true }).first().click();
  await app.settle();
  await button(app, 'Next week').first().click();
  const add = button(app, 'Add selected days to poll');
  if (await add.count()) await add.first().click();
  else await app.page.getByRole('group', { name: app.t('Candidate days') }).locator('button:not([disabled])').filter({ visible: true }).first().click();
  await app.settle();
  await setWriteFaults(app, { notifications: 'fail' });
  await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Publish poll'))}$`, 'i') }).filter({ visible: true }).last().click();
  const error = actionError(app, app.t('Poll saved. The band wasn’t told.'));
  await expect(error).toBeVisible();
  const again = button(app, 'Send it again', error);
  await expect(again).toBeVisible();
  await expect(app.page.getByText(app.t('Rehearsal availability poll published to band!'))).toHaveCount(0);
  await show(app, error);
  await expect.poll(() => onTop(again)).toBe(true);
  await shot(app, '272-band-not-told');
  await setWriteFaults(app, {});
  await again.click();
  await expect(error).toHaveCount(0);
});

const editBand = async (app: App) => {
  await openHub(app);
  const band = app.page.getByRole('region', { name: app.t('Current band') });
  await band.getByRole('button', { name: app.t('Edit'), exact: true }).click();
  const form = band.locator('form');
  await expect(form.getByRole('button', { name: app.t('Save details') })).toBeVisible();
  await app.settle();
  return form;
};

test('@smoke 275: an emptied city and bio stay empty', async ({ app }) => {
  await app.editDb((db) => {
    Object.assign(db.bands[0], { home_base_address: 'Brooklyn, NY', description: 'Four-piece from Brooklyn' });
  });
  let form = await editBand(app);
  await form.locator('#hub-band-city').fill('');
  await form.locator('#hub-band-bio').fill('');
  await form.getByRole('button', { name: app.t('Save details') }).click();
  await expect(toast(app, /^Saved$/)).toBeVisible();
  await expect(form).toBeHidden();
  const band = (await app.readDb()).bands[0];
  expect([band.home_base_address, band.description]).toEqual([null, null]);
  await app.page.reload();
  await app.settle();
  form = await editBand(app);
  await expect(form.locator('#hub-band-city')).toHaveValue('');
  await expect(form.locator('#hub-band-bio')).toHaveValue('');
  await show(app, form.locator('#hub-band-city'));
  await shot(app, '275-city-empty');
});

test('@smoke 276: a name the server didn’t take is "Name not saved", with Try again', async ({ app }) => {
  const form = await editBand(app);
  await form.locator('#hub-band-name').fill('Velvet Static NYC');
  await setWriteFaults(app, { bands: 'keep' });
  await form.getByRole('button', { name: app.t('Save details') }).click();
  const error = actionError(app, app.t('Name not saved'), form);
  await expect(error).toBeVisible();
  await expect(button(app, 'Try again', form)).toBeVisible();
  await expect(toast(app, /^Saved$/)).toHaveCount(0);
  await expect(form.locator('#hub-band-name')).toHaveValue('Velvet Static NYC');
  await show(app, error);
  await shot(app, '276-name-not-saved');
});

test('@smoke 277: another admin’s save keeps my form open and says what changed', async ({ app }) => {
  const form = await editBand(app);
  await form.locator('#hub-band-bio').fill('Four-piece from Brooklyn');
  // The other admin saves; the app reads the band again when it comes back to the front.
  await app.page.evaluate(() => {
    const db = (window as unknown as { __bwDemoDb: () => Record<string, Array<Record<string, unknown>>> }).__bwDemoDb();
    db.bands[0].home_base_address = 'Hoboken, NJ';
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const note = form.getByText(app.t('Another admin just changed the city.'));
  await expect(note).toBeVisible();
  await expect(form.locator('#hub-band-city')).toHaveValue('Hoboken, NJ');
  await expect(form.locator('#hub-band-bio')).toHaveValue('Four-piece from Brooklyn');
  await expect(form.getByRole('button', { name: app.t('Save details') })).toBeVisible();
  await show(app, note);
  await shot(app, '277-other-admin');
});

test('@smoke 303: an old copy of the calendar says from when, with Try again', async ({ app }) => {
  await app.tab('Calendar');
  // The copy is kept on the device after a good read; then the next read fails.
  await app.page.waitForTimeout(1500);
  await readFaultsFromStart(app, { events: 'fail' });
  await app.page.reload();
  await expect(button(app, 'Home').first()).toBeVisible({ timeout: 30_000 });
  await app.tab('Calendar');
  const note = app.page.locator('[data-bw-stale-copy]').filter({ visible: true }).first();
  await expect(note).toBeVisible();
  await expect(note).toContainText(app.t('Couldn’t update. Saved copy from {when}.', { when: '@@' }).split('@@')[0]);
  await expect(button(app, 'Try again', note)).toBeVisible();
  await show(app, note);
  await shot(app, '303-stale-calendar');
});

test('@smoke 304: suggestions that didn’t load show only the error', async ({ app }) => {
  await setReadFaults(app, { song_suggestions: 'fail' });
  const view = await openSuggestions(app);
  const box = loadFailed(app, 'Could not load the suggestions.', view);
  await expect(box).toBeVisible();
  await expect(button(app, 'Try again', box)).toBeVisible();
  await expect(view.getByText(/Nothing to review|No reviewed suggestions/)).toHaveCount(0);
  await expect(view.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Waiting'))}\\s*0$`) })).toHaveCount(0);
  await shot(app, '304-suggestions-failed');
});

test('@smoke 313: kits whose gear didn’t load are not "0 items"', async ({ app }) => {
  await setReadFaults(app, { inventory: 'fail' });
  await openGear(app);
  await app.button('Kits').first().click();
  await app.settle();
  const box = loadFailed(app, 'Couldn’t load your gear');
  await expect(box).toBeVisible();
  await expect(button(app, 'Try again', box)).toBeVisible();
  await expect(app.page.getByText(/0\/0/).filter({ visible: true })).toHaveCount(0);
  await expect(app.page.getByRole('tab', { name: new RegExp(`^${escapeRe(app.t('Items'))}\\W*0`) })).toHaveCount(0);
  await shot(app, '313-kits-gear-failed');
});

