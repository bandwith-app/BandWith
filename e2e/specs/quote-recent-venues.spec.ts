import { test, expect, type App } from '../fixtures';
import { openCreate, openRow } from '../support/flows';

/**
 * Under a quote's Venue field: the band's own recent venues (its gigs and
 * quotes, latest date first, at most five) plus TBD, instead of the made-up
 * "Main Stage" / "Private Venue" chips (owner, Dec 15). Each pick works out
 * the distance from the band HQ again; TBD clears it. "Change" opens the
 * band's price list on Travel & sound, where the HQ is set.
 *
 * Demo band (Velvet Static): HQ 48 Ingraham St, Brooklyn, NY.
 */

// Photon answers each place at its own spot (the suite's stub puts everything on
// the band HQ), so two venues are two distances.
const SPOTS: Record<string, [number, number]> = {
  'Liberty Hall': [40.7178, -74.0431],
  'Pier 17 Loft': [40.7056, -74.0018],
  'Ingraham St': [40.7068, -73.9339],
};

async function stubPlaces(app: App) {
  await app.page.route(/photon\.komoot\.io/, async (route) => {
    const q = new URL(route.request().url()).searchParams.get('q') || '';
    const key = Object.keys(SPOTS).find((k) => q.includes(k));
    const [lat, lon] = key ? SPOTS[key] : [40.75, -73.99];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        type: 'FeatureCollection',
        features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: { name: q, city: 'New York', country: 'United States' } }],
      }),
    });
  });
}

/** The place, on the phone's one page or in the tablet's composer. */
const venueField = (app: App) =>
  app.page.getByPlaceholder(app.t('Venue or address')).or(app.page.getByPlaceholder(app.t('Search venue or location…'))).filter({ visible: true }).first();

/** Where the distance is measured from: in the phone's Travel, sound and hotel; beside the venue in the tablet's composer. */
const openTravel = (app: App) => openRow(app, 'Travel, sound and hotel');

async function openVenueStep(app: App) {
  await stubPlaces(app);
  await openCreate(app, 'New quote');
  await app.page.getByPlaceholder(app.t('Client full name')).filter({ visible: true }).first().fill('Rachel Kim');
  const chips = app.page.getByRole('group', { name: app.t('Recent venues') }).filter({ visible: true }).first();
  await expect(chips).toBeVisible();
  return chips;
}

test('recent venues instead of made-up ones; each pick works the distance out again', async ({ app }) => {
  const chips = await openVenueStep(app);
  // Latest date first: Liberty Hall (quote, Jan 7), Greenpoint Loft (quote, Dec 26),
  // Pier 17 Loft (gig, Dec 13), Blue Lantern (gig, Nov 30), Glenwood Manor (gig + quote).
  await expect(chips.getByRole('button')).toHaveText([
    'Liberty Hall',
    'Greenpoint Loft',
    'Pier 17 Loft',
    'Blue Lantern',
    'Glenwood Manor',
    app.t('TBD'),
  ]);
  await expect(app.page.getByRole('button', { name: 'Main Stage' })).toHaveCount(0);
  await expect(app.page.getByRole('button', { name: 'Private Venue' })).toHaveCount(0);

  const line = app.page.getByTestId('quote-travel-line').filter({ visible: true });
  const pill = app.page.getByTestId('quote-travel-pill').filter({ visible: true });
  await chips.getByRole('button', { name: 'Liberty Hall' }).click();
  await expect(venueField(app)).toHaveValue('Liberty Hall');
  await openTravel(app);
  await expect(line).toContainText(app.t('From band HQ: {place}', { place: 'Brooklyn, NY' }));
  await expect(pill).toContainText(/\d+(\.\d)? mi/);
  const first = await pill.textContent();

  // On a phone the venues leave with the pick, as in New gig: an emptied field brings them back.
  const again = async () => { if (!(await chips.isVisible())) await venueField(app).fill(''); };
  await again();
  await chips.getByRole('button', { name: 'Pier 17 Loft' }).click();
  await expect(venueField(app)).toHaveValue('Pier 17 Loft');
  await expect(pill).toContainText(/\d+(\.\d)? mi/);
  await expect(pill).not.toHaveText(first!);

  // TBD: no venue, no distance.
  await again();
  await chips.getByRole('button', { name: app.t('TBD') }).click();
  await expect(line).toHaveCount(0);
  await expect(pill).toHaveCount(0);
});

// Key by key: a fill would hide a box that goes away under the first digit, or whole miles
// shown back while typing (they made "12.25" a 125).
for (const [typed, shown] of [['45', '45 mi'], ['12.25', '12 mi']]) {
  test(`@smoke a venue with no route: "${typed}" miles are typed whole, then the pill says ${shown}`, async ({ app }) => {
    await openVenueStep(app);
    // Nobody knows this place: the band types the distance.
    await app.page.route(/photon\.komoot\.io/, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ type: 'FeatureCollection', features: [] }) }));
    await venueField(app).fill('Corner Room Nobody Knows');
    const pill = app.page.getByTestId('quote-travel-pill').filter({ visible: true });
    const box = pill.getByRole('spinbutton');
    await expect(box).toBeVisible({ timeout: 15_000 });
    await box.click();
    await app.page.keyboard.type(typed, { delay: 40 });
    await expect(box).toBeFocused();
    await expect(box).toHaveValue(typed);
    await box.blur();
    await expect(pill).toContainText(shown);
    await expect(box).toHaveCount(0);
  });
}

test('"Change" opens the price list where the band HQ is set', async ({ app }) => {
  const chips = await openVenueStep(app);
  await chips.getByRole('button', { name: 'Glenwood Manor' }).click();
  await openTravel(app);
  const line = app.page.getByTestId('quote-travel-line').filter({ visible: true });
  await line.getByRole('button', { name: app.t('Change band HQ') }).click();
  await expect(app.page.getByText(app.t('Band home base')).filter({ visible: true }).first()).toBeVisible();
});
