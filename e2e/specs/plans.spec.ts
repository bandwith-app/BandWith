import { test, expect, DEMO_USER_ID, type App } from '../fixtures';
import { bandOf, daysFromNow, expectMemberPlanLine, openPlan, planCard, planSection, switchPlansOn, type Db } from '../support/plans';
import { hubRow, openHub } from '../support/hub';

/**
 * Paid plans, P3a (docs/plans/paid-plans.md §5.1, §5.3): Settings → Plan and
 * the launch notice. The demo answers bw_band_entitlements from its own rows
 * (src/lib/demo/demoClient.ts), so a test turns the plans on by writing
 * platform_switches.plans_enforced, as the server would on 1 January. The
 * plan's lifecycle (trial, paid, past due, grant) is the band-plan model.
 */

const section = (app: App) => planSection(app);

const plansOn = (extra: (db: Db, band: string) => void = () => {}) => (db: Db, { me }: { me: string }) => {
  switchPlansOn(db);
  extra(db, bandOf(db, me));
};

test.describe('Plan, switched off (the beta)', () => {
  test('@smoke admin: Free for now, no meters, no prices', async ({ app }) => {
    await openPlan(app);
    await expect(section(app)).toContainText('Free');
    await expect(section(app)).toContainText(app.t('Free for now: every tool, as your role allows.'));
    await expect(section(app).getByRole('list', { name: app.t('What your band uses') })).toHaveCount(0);
    expect(await section(app).innerText()).not.toMatch(/€|\$|£/);
    await app.check('Plan (beta, admin)');
  });

  // UX audit 12-15 (E-4, W-5): a member gets one plain line, not a card that opens the same card again.
  test('member: one plain line, nothing to open', async ({ app }) => {
    await app.setRole('member');
    await expectMemberPlanLine(app, 'Free');
    await app.check('Plan (beta, member)');
  });
});

test.describe('Plan, switched on (demo)', () => {
  test('@smoke admin on Free: the meters of the counted limits', async ({ app }) => {
    // Every send to a client in the seed moved to an old month: this month's
    // client events start at 0 (the counting itself: demoClientEvents.test.ts).
    await app.editDb(
      plansOn((db) => {
        for (const t of ['quote_links', 'quote_link_retired', 'contracts']) {
          for (const r of db[t] ?? []) if (r.sent_at) r.sent_at = '2020-01-15T12:00:00.000Z';
        }
      }),
    );
    await openPlan(app);
    await expect(section(app)).toContainText(app.t('Everything you need to play, with a few limits.'));
    const meters = section(app).getByRole('list', { name: app.t('What your band uses') });
    await expect(meters).toContainText(app.t('Client events this month'));
    await expect(meters).toContainText(app.t('Storage'));
    await expect(meters).not.toContainText(app.t('Subs'));
    await expect(meters).toContainText(app.t('{used} of {limit}', { used: 0, limit: 7 }));
    expect(await section(app).innerText()).not.toMatch(/€|\$|£/);
    await app.check('Plan (on, Free admin)');
  });

  test('admin on a Pro band offered by BandWith', async ({ app }) => {
    await app.editDb(
      plansOn((db, band) => {
        db.band_plans = [{ band_id: band, plan: 'pro', source: 'grant', status: 'active', grant_until: null }];
      }),
    );
    await openPlan(app);
    await expect(section(app)).toContainText('Pro');
    await expect(section(app)).toContainText(app.t('Offered by BandWith.'));
    await app.check('Plan (on, Pro grant)');
  });

  test('member: the plan only, never how it is paid', async ({ app }) => {
    await app.editDb(
      plansOn((db, band) => {
        db.band_plans = [{ band_id: band, plan: 'pro', source: 'grant', status: 'active', grant_until: null }];
      }),
    );
    await app.setRole('member');
    const row = await expectMemberPlanLine(app, 'Pro');
    await expect(row).not.toContainText(app.t('Offered by BandWith.'));
    await expect(app.page.getByRole('list', { name: app.t('What your band uses') })).toHaveCount(0);
    await app.check('Plan (on, member)');
  });
});

test.describe('The plan card on the first level (owner 12-13)', () => {
  test('@smoke admin on Free, plans on: the card tops the Account hub and Settings & account, with Upgrade', async ({ app }) => {
    await app.editDb(plansOn());
    await openHub(app);
    const card = planCard(app);
    await expect(card).toContainText(app.t('Your band’s plan'));
    await expect(card).toContainText('Free');
    await expect(card.getByTestId('plan-card-upgrade')).toHaveText(app.t('Upgrade'));
    await app.check('Plan card (hub, Free admin)');
    // Settings & account: the plan card is the first entry, the old Plan row is gone.
    await hubRow(app, 'Settings & account').click();
    await app.settle();
    const nav = app.page.getByRole('navigation', { name: app.t('Settings sections') }).filter({ visible: true }).first();
    // On the Duo as a laptop the plan is on the upright half, over the sections.
    const upright = test.info().project.name === 'duo-laptop';
    const plan = upright ? app.page.locator('.bw-hub-fold').getByTestId('plan-card').filter({ visible: true }).last() : nav.getByTestId('plan-card');
    if (upright) expect((await plan.boundingBox())!.y).toBeLessThan((await nav.getByRole('button').first().boundingBox())!.y);
    else await expect(nav.getByRole('button').first()).toHaveAttribute('data-testid', 'plan-card');
    await expect(nav.getByRole('button', { name: new RegExp(`^${app.t('Plan')}\\b`) })).toHaveCount(0);
    await plan.click();
    await app.settle();
    await expect(section(app)).toContainText(app.t('Everything you need to play, with a few limits.'));
    await app.check('Plan card → Plan');
  });

  test('member: the plan as one line under the band, no card, no Upgrade', async ({ app }) => {
    await app.editDb(plansOn());
    await app.setRole('member');
    await expectMemberPlanLine(app, 'Free');
    await app.check('Plan card (hub, member)');
    // Settings & account: the same line, after This phone, and no plan card.
    await hubRow(app, 'Settings & account').click();
    await app.settle();
    const nav = app.page.getByRole('navigation', { name: app.t('Settings sections') }).filter({ visible: true }).first();
    await expect(nav.getByTestId('member-plan-row')).toContainText('Free');
    await expect(nav.getByTestId('plan-card')).toHaveCount(0);
  });

  test('plans off: Free for now, nothing to sell', async ({ app }) => {
    await openHub(app);
    await expect(planCard(app)).toContainText(app.t('Free for now: every tool, as your role allows.'));
    await expect(planCard(app).getByTestId('plan-card-upgrade')).toHaveCount(0);
  });
});

test.describe('Launch notice on Home', () => {
  const withNotice = (db: Db) => {
    db.plan_settings = [{ key: 'launch_notice', value: { date: '2027-01-01' } }];
  };

  test('admin sees it while the plans are off, and can dismiss it', async ({ app }) => {
    await app.editDb(withNotice);
    const notice = app.page.getByTestId('plan-launch-notice').filter({ visible: true }).first();
    await notice.scrollIntoViewIfNeeded();
    await expect(notice).toContainText('2027');
    await app.check('Home with the launch notice');
    await app.page.getByRole('button', { name: app.t('Dismiss plans notice') }).filter({ visible: true }).first().click();
    await expect(app.page.getByTestId('plan-launch-notice').filter({ visible: true })).toHaveCount(0);
  });

  test('members never see it', async ({ app }) => {
    await app.editDb(withNotice);
    await app.setRole('member');
    await app.settle();
    await expect(app.page.getByTestId('plan-launch-notice')).toHaveCount(0);
  });
});

test.describe('Plan before the plans start (Dec 23)', () => {
  // Three weeks from now, whenever this runs.
  const launch = new Date(Date.now() + 21 * 86_400_000);
  const launchDay = [launch.getFullYear(), launch.getMonth() + 1, launch.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  const before = (db: Db) => {
    db.plan_settings = [{ key: 'founding_rules', value: { launch_date: launchDay, window_months: 3, free_months: 'all' } }];
  };

  test('@smoke admin: both plans, the start date and what the band gets, nothing to buy', async ({ app }) => {
    await app.editDb(before);
    await openPlan(app);
    const s = section(app);
    await expect(s).toContainText(app.t('The founding price is yours'));
    await expect(s).toContainText(String(launch.getFullYear()));
    await expect(s.getByTestId('plans-ahead').locator('[data-plan]')).toHaveCount(2);
    await expect(s).toContainText(app.t('For people who run two or more bands.'));
    await expect(s.getByTestId('plan-checkout')).toHaveCount(0);
    await expect(s.getByRole('button')).toHaveText([app.t('See the prices')]);
    await app.check('Plan before the plans start');
  });

  test('a band whose rehearsals and gigs are gone: Pro free all the same, and what to do for the founding price', async ({ app }) => {
    await app.editDb((db, { me }) => {
      before(db);
      const band = bandOf(db, me);
      db.events = db.events.filter((e) => e.band_id !== band);
    });
    await openPlan(app);
    const s = section(app);
    await expect(s).toContainText(app.t('Create a rehearsal or gig before {date} to get the founding price too.').split('{date}')[0]);
    await expect(s).not.toContainText(app.t('The founding price is yours'));
  });
});

test.describe('Grants: the Pro trial and its end (P5)', () => {
  const trialOpen = (db: Db) => {
    switchPlansOn(db);
    db.platform_switches.push({ key: 'plans_trial', enabled: true });
    db.plan_settings = [...(db.plan_settings ?? []), { key: 'trial_days', value: 14 }];
  };
  const trial = (app: App) => app.page.getByTestId('plan-trial').filter({ visible: true });

  test('@smoke admin of a band that never had a plan: starts the Pro trial, no card', async ({ app }) => {
    await app.editDb(trialOpen);
    await openPlan(app);
    await expect(trial(app)).toContainText(app.t('Try Pro free for {days} days', { days: 14 }));
    expect(await trial(app).innerText()).not.toMatch(/€|\$|£/);
    await app.check('Plan with the trial offer');
    await trial(app).getByRole('button', { name: app.t('Try Pro') }).click();
    await expect(section(app)).toContainText('Pro');
    await expect(trial(app)).toHaveCount(0);
    await app.check('Plan on the Pro trial');
  });

  test('members are never offered the trial', async ({ app }) => {
    await app.editDb(trialOpen);
    await app.setRole('member');
    await expectMemberPlanLine(app, 'Free');
    await expect(app.page.getByTestId('plan-trial')).toHaveCount(0);
  });

  test('the last week of a trial: a card on Home for the admin', async ({ app }) => {
    await app.editDb((db) => {
      switchPlansOn(db);
      db.band_plans = [{ band_id: bandOf(db, DEMO_USER_ID), plan: 'pro', source: 'trial', status: 'trialing', trial_ends_at: daysFromNow(3) }];
    });
    const card = app.page.getByTestId('plan-ending').filter({ visible: true }).first();
    await card.scrollIntoViewIfNeeded();
    await expect(card).toContainText(app.t('Then the band is on Free: nothing is deleted.'));
    await app.check('Home with the trial ending');
  });
});

test.describe('Bandleader (L5, plan §0.2)', () => {
  const SECOND = 'e2e-band-hudson-horns';
  /** Plans on, a second band the demo user runs, and the cap; Velvet Static has client sends this month. */
  const twoBands = (extra: (db: Db, band: string, me: string) => void = () => {}) => (db: Db, { me }: { me: string }) => {
    switchPlansOn(db);
    const band = bandOf(db, me);
    db.plan_limits = [...db.plan_limits.filter((r) => !(r.plan === 'free' && r.key === 'client_events_month')), { plan: 'free', key: 'client_events_month', value: 1 }];
    db.plan_settings = [...(db.plan_settings ?? []), { key: 'bandleader_band_cap', value: 5 }];
    db.bands.push({ id: SECOND, name: 'Hudson Horns', created_by: me, created_at: '2026-01-10T12:00:00.000Z' });
    db.band_members.push({ id: 'e2e-bm-hudson', band_id: SECOND, user_id: me, role: 'admin', is_active: true });
    extra(db, band, me);
  };
  const card = (app: App) => app.page.getByTestId('plan-bandleader').filter({ visible: true });

  test('@smoke admin of two bands, one needs Pro: Pro on that band costs less', async ({ app }) => {
    await app.editDb(twoBands());
    await openPlan(app);
    await expect(card(app)).toContainText(app.t('Only {band} needs Pro right now. Pro on that band costs less than Bandleader.', { band: 'Velvet Static' }));
    await expect(card(app)).toContainText('Hudson Horns');
    await expect(card(app)).toContainText(app.t('On Free, at a Free limit.'));
    await expect(card(app)).toContainText(app.t('On Free.'));
    expect(await card(app).innerText()).not.toMatch(/€|\$|£/);
    await app.check('Plan with the Bandleader comparison');
  });

  test('the payer: both bands covered by one Bandleader plan', async ({ app }) => {
    await app.editDb(
      twoBands((db, band, me) => {
        db.billing_accounts = [{ id: 'e2e-bandleader', payer_user_id: me, plan: 'bandleader', status: 'active', provider: 'paddle', current_period_end: daysFromNow(20) }];
        db.band_plans = [band, SECOND].map((b) => ({ band_id: b, billing_account_id: 'e2e-bandleader', plan: 'bandleader', source: 'paddle', status: 'active' }));
      }),
    );
    await openPlan(app);
    await expect(section(app)).toContainText('Bandleader');
    await expect(section(app)).toContainText(app.t('Covered by your Bandleader plan.'));
    await expect(card(app)).toContainText(app.t('Your Bandleader plan covers {count} of {cap} bands.', { count: 2, cap: 5 }));
    await app.check('Plan covered by Bandleader');
  });

  test('one band only, or a member: never offered', async ({ app }) => {
    await app.editDb((db) => switchPlansOn(db));
    await openPlan(app);
    await expect(section(app)).toContainText(app.t('Everything you need to play, with a few limits.'));
    await expect(app.page.getByTestId('plan-bandleader')).toHaveCount(0);
  });
});

test.describe('Founding bands (L6, plan §0.4)', () => {
  const founding = (app: App) => app.page.getByTestId('plan-founding').filter({ visible: true }).first();
  const foundingBand = (db: Db, band: string, until: string) => {
    db.plan_founders = [{ band_id: band, reason: 'founding', window_until: until, granted_at: daysFromNow(-10), ended_at: null }];
    db.band_plans = [{ band_id: band, plan: 'pro', source: 'grant', status: 'active', grant_reason: 'founding', grant_until: until }];
  };
  const parts = (app: App, key: string) => app.t(key, { date: '\u0000' }).split('\u0000').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

  test('@smoke admin of a founding band: Pro free until the window ends, the price kept if chosen before', async ({ app }) => {
    await app.editDb(plansOn((db, band) => foundingBand(db, band, daysFromNow(80))));
    await openPlan(app);
    await expect(founding(app)).toContainText(app.t('Founding band'));
    const [before, after] = parts(app, 'Pro is free until {date}. Choose a plan by then and the founding price stays for as long as the plan is active.');
    await expect(founding(app)).toContainText(new RegExp(`${before}.+${after}`));
    expect(await founding(app).innerText()).not.toMatch(/€|\$|£/);
    await app.check('Plan of a founding band');
  });

  test('after the window, no founding price bought: nothing to show', async ({ app }) => {
    await app.editDb(plansOn((db, band) => foundingBand(db, band, daysFromNow(-1))));
    await openPlan(app);
    await expect(founding(app)).toHaveCount(0);
  });

  test('members never see it', async ({ app }) => {
    await app.editDb(plansOn((db, band) => foundingBand(db, band, daysFromNow(80))));
    await app.setRole('member');
    await expectMemberPlanLine(app, 'Pro');
    await expect(app.page.getByTestId('plan-founding')).toHaveCount(0);
  });

  // 12-20 #174 (migration 280): the founding price can be bought during the free months.
  test('@smoke checkout open in the free months: subscribe at the founding price, told the first payment is today', async ({ app }) => {
    await app.editDb(
      plansOn((db, band) => {
        foundingBand(db, band, daysFromNow(80));
        db.platform_switches = [...db.platform_switches.filter((r) => r.key !== 'plans_checkout'), { key: 'plans_checkout', enabled: true }];
      }),
    );
    await openPlan(app);
    const checkout = app.page.getByTestId('plan-checkout').filter({ visible: true }).first();
    await expect(checkout).toContainText(app.t('Choose Pro for this band'));
    await expect(checkout).toContainText(
      app.t('The founding price stays for as long as you subscribe. Subscribing ends the free months: the first payment is today. The price and any taxes show before you pay.'),
    );
    expect(await checkout.innerText()).not.toMatch(/€|\$|£/);
    await app.check('Plan of a founding band, checkout open');
    await checkout.getByRole('button', { name: app.t('Monthly') }).first().click();
    await expect(app.page.getByTestId('plan-checkout')).toHaveCount(0);
    await expect(founding(app)).toContainText(app.t('Your plan keeps the founding price for as long as it stays active.'));
    await app.check('Plan of a founding band after subscribing');
  });

  test('the two prices never run into each other: side by side when they fit, else one under the other', async ({ app }) => {
    await app.editDb(
      plansOn((db, band) => {
        foundingBand(db, band, daysFromNow(80));
        db.platform_switches = [...db.platform_switches.filter((r) => r.key !== 'plans_checkout'), { key: 'plans_checkout', enabled: true }];
      }),
    );
    await openPlan(app);
    const prices = app.page.getByTestId('plan-prices').filter({ visible: true }).first();
    await expect(prices.getByRole('button')).toHaveCount(2);
    // The room a 320, 360 and 400 px phone leaves; the demo has no prices, so the longest ones are written in.
    const look = (words: [string, string] | null, size: number) =>
      prices.evaluate(
        (box, { words, size }) =>
          [256, 296, 336].map((width) => {
            box.style.width = `${width}px`;
            const buttons = Array.from(box.querySelectorAll('button'));
            buttons.forEach((b, i) => {
              if (words) b.querySelector('span')!.textContent = words[i];
              b.style.fontSize = `${size}px`;
            });
            const [a, b] = buttons.map((x) => x.getBoundingClientRect());
            const right = box.getBoundingClientRect().right;
            return {
              side: Math.abs(a.top - b.top) < 1,
              even: Math.abs(a.width - b.width) < 1,
              apart: a.right <= b.left || a.bottom <= b.top,
              inside: buttons.every((x) => {
                const [q, w] = [x.getBoundingClientRect(), x.querySelector('span')!.getBoundingClientRect()];
                return q.right <= right + 1 && w.left >= q.left - 1 && w.right <= q.right + 1 && w.top >= q.top - 1 && w.bottom <= q.bottom + 1;
              }),
            };
          }),
        { words, size },
      );
    for (const r of await look(null, 14)) expect(r).toEqual({ side: true, even: true, apart: true, inside: true });
    for (const words of [
      ['$19.99 a month', '$199.99 a year'],
      ['199,99 € pro Monat', '199,99 € pro Jahr · 17 % gespart'],
      ['R$ 109,90 por mês', 'R$ 1.099,90 por ano · economize 17%'],
    ] as [string, string][]) {
      for (const r of await look(words, 28)) expect(r, words.join(' / ')).toMatchObject({ side: false, apart: true, inside: true });
    }
  });

  test('an offer from BandWith that is not the founding months: nothing to buy', async ({ app }) => {
    await app.editDb(
      plansOn((db, band) => {
        db.plan_founders = [{ band_id: band, reason: 'partner', window_until: null, granted_at: daysFromNow(-10), ended_at: null }];
        db.band_plans = [{ band_id: band, plan: 'pro', source: 'grant', status: 'active', grant_reason: 'partner', grant_until: null }];
        db.platform_switches = [...db.platform_switches.filter((r) => r.key !== 'plans_checkout'), { key: 'plans_checkout', enabled: true }];
      }),
    );
    await openPlan(app);
    await expect(section(app)).toContainText('Pro');
    await expect(app.page.getByTestId('plan-checkout')).toHaveCount(0);
  });
});

test.describe('Checkout on the web (L7, plan §9)', () => {
  const checkout = (app: App) => app.page.getByTestId('plan-checkout').filter({ visible: true }).first();
  const open = (db: Db, { me }: { me: string }) => {
    switchPlansOn(db);
    db.platform_switches = [...db.platform_switches.filter((r) => r.key !== 'plans_checkout'), { key: 'plans_checkout', enabled: true }];
    db.band_plans = (db.band_plans ?? []).filter((r) => r.band_id !== bandOf(db, me));
  };

  test('@smoke admin on Free buys Pro: the plan is Pro, no price in the app', async ({ app }) => {
    await app.editDb(open);
    await openPlan(app);
    await expect(checkout(app)).toContainText(app.t('Choose Pro for this band'));
    // What the plan gives (App Store 3.1.2(c)): no numbers while the server has no limit for admins.
    await expect(checkout(app)).toContainText(app.t('Everything in Free, plus more room for client events, admins and storage, and the click apart from the backing track.'));
    expect(await checkout(app).innerText()).not.toMatch(/€|\$|£/);
    await app.check('Plan with the checkout');
    await checkout(app).getByRole('button', { name: app.t('Monthly') }).first().click();
    await expect(section(app)).toContainText('Pro');
    await expect(app.page.getByTestId('plan-checkout')).toHaveCount(0);
    await app.check('Plan after buying Pro');
  });

  test('with the limits written: the card says the numbers', async ({ app }) => {
    await app.editDb((db, ctx) => {
      open(db, ctx);
      db.plan_limits.push({ plan: 'free', key: 'admins', value: 1 });
    });
    await openPlan(app);
    await expect(checkout(app)).toContainText(
      app.t('Everything in Free, plus unlimited client events, up to {admins} admins and {storage} GB of storage, and the click apart from the backing track.', { admins: 3, storage: 10 }),
    );
    await app.check('Plan with the checkout and its numbers');
  });

  test('checkout closed: no buttons', async ({ app }) => {
    await app.editDb((db, ctx) => {
      open(db, ctx);
      db.platform_switches = db.platform_switches.filter((r) => r.key !== 'plans_checkout');
    });
    await openPlan(app);
    await expect(app.page.getByTestId('plan-checkout')).toHaveCount(0);
  });

  test('members never see it', async ({ app }) => {
    await app.editDb(open);
    await app.setRole('member');
    await expectMemberPlanLine(app, 'Free');
    await expect(app.page.getByTestId('plan-checkout')).toHaveCount(0);
  });
});
