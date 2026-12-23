import { test } from '../fixtures';
import { bandOf, openPlan, type Db } from '../support/plans';
const rules = (free: string) => (db: Db) => {
  db.plan_settings = [{ key: 'launch_notice', value: { date: '2027-01-01T10:00:00Z' } }, { key: 'founding_rules', value: { launch_date: '2027-01-01', window_months: 3, free_months: free } }, { key: 'bandleader_band_cap', value: 5 }];
};
const STATES: Record<string, (db: Db, o: { me: string }) => void> = {
  'free-months': (db, { me }) => { rules('all')(db); const b = bandOf(db, me); db.plan_settings = db.plan_settings.filter((x) => x.key !== 'launch_notice' && x.key !== 'founding_rules'); db.platform_switches = [{ key: 'plans_enforced', enabled: true }, { key: 'plans_checkout', enabled: true }]; db.band_plans = [{ band_id: b, plan: 'pro', source: 'grant', status: 'active', grant_reason: 'early_account', grant_until: '2027-04-01T03:59:59Z' }]; },
  founding: (db) => rules('all')(db),
  'no-gig-yet': (db, { me }) => { rules('all')(db); const b = bandOf(db, me); db.events = db.events.filter((e) => e.band_id !== b); },
  window: (db, { me }) => { rules('none')(db); const b = bandOf(db, me); db.events = db.events.filter((e) => e.band_id !== b); db.platform_switches = [{ key: 'plans_enforced', enabled: true }, { key: 'plans_checkout', enabled: true }]; },
};
for (const lang of ['en', 'it'] as const) {
  test.describe(lang, () => {
    test.use({ lang });
    for (const [name, edit] of Object.entries(STATES)) {
      test(`@smoke @laptop @duo-book @desktop shot ${name} ${lang}`, async ({ app }, info) => {
        await app.editDb(edit as never);
        await openPlan(app);
        await app.page.waitForTimeout(800);
        await app.page.screenshot({ path: `e2e/.results/shots/${info.project.name}-${name}-${lang}.png` });
        await app.page.getByTestId('plan-section').filter({ visible: true }).first().screenshot({ path: `e2e/.results/shots/${info.project.name}-${name}-${lang}-section.png` });
      });
    }
  });
}
