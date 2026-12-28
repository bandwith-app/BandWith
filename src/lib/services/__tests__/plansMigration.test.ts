import { describe, it, expect } from 'vitest';
import sql160 from '../../../../supabase/migrations/160_paid_plans.sql?raw';

/**
 * Static guards on the paid plans data layer (P1, migration 160). The
 * rollback-only dry run against the live database checks the behaviour;
 * these keep the files from drifting. The repository is public: prices and
 * limit values are written by hand with the service role, never in a
 * migration.
 */
const noComments = (sql: string) => sql.replace(/--.*$/gm, '');

const ALL = import.meta.glob<string>('../../../../supabase/migrations/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const TABLES = ['plan_limits', 'plan_settings', 'billing_accounts', 'band_plans', 'billing_events', 'band_usage', 'plan_trials'];

// The one runtime write a migration may hold: bw_start_trial (164) inserts the
// caller's own trial row ('pro' / 'trial' / 'trialing', length from
// plan_settings). Exempted by its exact text, once, in that file only.
const TRIAL_START =
  /INSERT INTO public\.band_plans \(band_id, plan, source, status, trial_ends_at\)\s+VALUES \(p_band_id, 'pro', 'trial', 'trialing', now\(\) \+ make_interval\(days => v_days\)\);/;
// And the Bandleader sync (222): it runs for the webhook and the daily job,
// service role only, never when the migration is applied. And the founding
// grant (220): run by hand on launch day with the owner's OK, service role
// only. Each exempted as one whole function, in its own file only.
const BANDLEADER_SYNC = /CREATE OR REPLACE FUNCTION public\.bw_bandleader_sync\(p_account_id uuid\)[\s\S]*?\$function\$;/;
const FOUNDING_GRANT = /CREATE OR REPLACE FUNCTION public\.bw_founding_grant\(\)[\s\S]*?\$function\$;/;
// And the billing path (224): the webhooks' one writer, service role only.
const BILLING_APPLY = /CREATE OR REPLACE FUNCTION public\.bw_billing_apply\(p_provider text, p_event jsonb, p_sandbox boolean DEFAULT false\)[\s\S]*?\$function\$;/;
// And the period-end backstop (241, review 12-13): the daily reconcile job, service role only.
const BILLING_RECONCILE = /CREATE OR REPLACE FUNCTION public\.bw_billing_reconcile\(\)[\s\S]*?\$function\$;/;
// And (244) a waiting subscription taking its band: called by the writer and the daily job only.
const ATTACH_WAITING = /CREATE OR REPLACE FUNCTION public\.bw_billing_attach_waiting\(p_band_id uuid\)[\s\S]*?\$function\$;/;
// And (313) the free months of early accounts: with the grant above on launch day, by hand, and for a
// band made after it, once the grant has been run. Service role and trigger only.
const EARLY_GRANT = /CREATE OR REPLACE FUNCTION public\.bw_early_months_grant\(\)[\s\S]*?\$function\$;/;
// The daily ending notices (216) again: notes to the admins, never a plan.
const ENDING_NOTICES = /CREATE OR REPLACE FUNCTION public\.bw_plan_ending_notices\(\)[\s\S]*?\n\$\$;/;
const EARLY_NEW_BAND = /CREATE OR REPLACE FUNCTION public\.bw_trg_early_months_new_band\(\)[\s\S]*?\$function\$;/;
// And (345) the owners' own bands: from a list written by hand, never in the repository. Service role and trigger only.
const OWNER_BAND = /CREATE OR REPLACE FUNCTION public\.bw_owner_band_give\(p_band_id uuid\)[\s\S]*?\$function\$;/;
// And (347) three writes that give or take no plan: since when a card is refused (once, for the rows of today, and by
// the webhooks' helper), and that a payment made for nothing was told. Exact text or the whole function only.
const PAST_DUE_ONCE = /UPDATE public\.billing_accounts a\s+SET past_due_since = COALESCE\([^;]*WHERE a\.status = 'past_due' AND a\.past_due_since IS NULL;/;
const NOTE_ACCOUNT = /CREATE OR REPLACE FUNCTION public\.bw_billing_note_account\([\s\S]*?\n\$\$;/;
const TWO_TOLD = 'UPDATE billing_accounts SET two_told = r.renews WHERE id = r.id;';
const withoutTrialStart = (path: string, body: string) =>
  path.endsWith('/164_plan_grants.sql')
    ? body.replace(TRIAL_START, '')
    : path.endsWith('/222_plans_bandleader_coverage.sql')
      ? body.replace(BANDLEADER_SYNC, '')
      : path.endsWith('/220_plans_founding_bands.sql')
        ? body.replace(FOUNDING_GRANT, '')
        : path.endsWith('/224_plans_billing.sql') || path.endsWith('/225_plans_billing_plan_change.sql')
          ? body.replace(BILLING_APPLY, '')
          // The payments review (12-13): the same writer again, the whole function only.
          : path.endsWith('/240_billing_paddle_price_payer.sql')
            ? body.replace(BILLING_APPLY, '')
            // 241: the writer, the sync and the reconcile job, each the whole function only.
            : path.endsWith('/241_billing_period_end_backstop.sql')
              ? body.replace(BILLING_APPLY, '').replace(BANDLEADER_SYNC, '').replace(BILLING_RECONCILE, '')
              // 243: the writer again (store events), the whole function only.
              : path.endsWith('/243_billing_store_events.sql')
                ? body.replace(BILLING_APPLY, '')
                // 244: the writer, the daily job and the attach helper, each the whole function only.
                : path.endsWith('/244_billing_one_payment_one_plan.sql')
                  ? body.replace(BILLING_APPLY, '').replace(BILLING_RECONCILE, '').replace(ATTACH_WAITING, '')
                  // 280 (12-20 #174): the writer, the daily job, the attach helper and the sync, each the whole function only.
                  : path.endsWith('/280_founding_price_in_free_months.sql')
                    ? body.replace(BILLING_APPLY, '').replace(BILLING_RECONCILE, '').replace(ATTACH_WAITING, '').replace(BANDLEADER_SYNC, '')
                    // 311 (the App Store review window): the writer and the sync, each the whole function only.
                    : path.endsWith('/311_ios_review_window.sql')
                      ? body.replace(BILLING_APPLY, '').replace(BANDLEADER_SYNC, '')
                      // 313: the founding grant again, the early accounts' and its trigger, each the whole function only.
                      : path.endsWith('/313_early_accounts_free_months.sql')
                        ? body.replace(FOUNDING_GRANT, '').replace(EARLY_GRANT, '').replace(EARLY_NEW_BAND, '').replace(ENDING_NOTICES, '')
                        // 315 (a subscription bought again): the writer, the whole function only.
                        : path.endsWith('/315_store_restart_band.sql')
                          ? body.replace(BILLING_APPLY, '')
                          // 345: one band of the owners, the whole function only.
                          : path.endsWith('/345_owner_bands_bandleader.sql')
                            ? body.replace(OWNER_BAND, '')
                            : path.endsWith('/347_payments_told.sql')
                              ? body.replace(PAST_DUE_ONCE, '').replace(NOTE_ACCOUNT, '').replace(TWO_TOLD, '')
      : body;

describe('160 paid plans', () => {
  const sql = noComments(sql160);

  it('no migration writes plan values, prices or plan rows', () => {
    expect(Object.keys(ALL).length).toBeGreaterThan(100);
    for (const [path, raw] of Object.entries(ALL)) {
      const body = withoutTrialStart(path, noComments(raw));
      for (const t of ['plan_limits', 'plan_settings', 'band_plans', 'billing_accounts']) {
        expect(body, `${path} writes ${t}`).not.toMatch(new RegExp(`INSERT\\s+INTO\\s+(public\\.)?${t}\\b`, 'i'));
        expect(body, `${path} writes ${t}`).not.toMatch(new RegExp(`UPDATE\\s+(public\\.)?${t}\\s+SET`, 'i'));
      }
      expect(body, `${path} turns a plans switch on`).not.toMatch(/'plans_(enforced|checkout|trial)'\s*,\s*true/i);
    }
  });

  it('the free months of early accounts (313) are given by hand, never by a migration, apart from the founding price', () => {
    const body = noComments(ALL[Object.keys(ALL).find((k) => k.endsWith('/313_early_accounts_free_months.sql'))!]);
    expect(body.replace(FOUNDING_GRANT, '').replace(EARLY_GRANT, '').replace(EARLY_NEW_BAND, '').replace(ENDING_NOTICES, '').replace('AFTER INSERT ON public.bands', '')).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/);
    for (const re of [EARLY_GRANT, EARLY_NEW_BAND]) expect(body.match(re)![0]).not.toMatch(/INTO plan_founders/);
    for (const f of ['bw_founding_months_end()', 'bw_early_months_until()', 'bw_plans_start_on()', 'bw_founding_upcoming(uuid)', 'bw_early_months_grant()', 'bw_trg_early_months_new_band()', 'bw_founding_grant()'])
      expect(body).toContain(`REVOKE ALL ON FUNCTION public.${f} FROM PUBLIC, anon, authenticated;`);
  });

  it('the owners\' own bands (345) come from a list that is never in the repository, and no app can call it', () => {
    const raw = ALL[Object.keys(ALL).find((k) => k.endsWith('/345_owner_bands_bandleader.sql'))!];
    const body = noComments(raw);
    expect(body.replace(OWNER_BAND, '').replace('AFTER INSERT OR UPDATE OF role, is_active, user_id ON public.band_members', '').replace("TG_OP = 'INSERT'", '')).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/);
    expect(raw).not.toMatch(/@|[0-9a-f]{8}-[0-9a-f]{4}-/i);
    // Any admin can write anybody down as one: only the owner's own hand gives the plan, or the bands named one by one.
    expect(body).toMatch(/NEW\.user_id = auth\.uid\(\)/);
    expect(body).toMatch(/bw_owner_bands_grant\(p_band_ids uuid\[\]\)/);
    expect(body).not.toMatch(/GRANT EXECUTE/);
    for (const f of ['bw_owner_ids()', 'bw_owner_band_give(uuid)', 'bw_owner_bands_grant(uuid[])', 'bw_trg_owner_bands()'])
      expect(body).toContain(`REVOKE ALL ON FUNCTION public.${f} FROM PUBLIC, anon, authenticated;`);
  });

  it('the App Store review window (311) is never opened by a migration, and its helpers are closed to the app', () => {
    const path = Object.keys(ALL).find((k) => k.endsWith('/311_ios_review_window.sql'))!;
    const body = noComments(ALL[path]);
    expect(body.replace(BILLING_APPLY, '').replace(BANDLEADER_SYNC, '')).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/);
    for (const f of ['bw_ios_review_window()', 'bw_ios_app_request()', 'bw_ios_review_band(uuid)', 'bw_ios_review_payer(uuid)', 'bw_billing_sandbox_bands(uuid)', 'bw_bandleader_sync(uuid)', 'bw_billing_apply(text, jsonb, boolean)'])
      expect(body).toContain(`REVOKE ALL ON FUNCTION public.${f} FROM PUBLIC, anon, authenticated;`);
    expect(body.match(/GRANT EXECUTE ON FUNCTION public\.(\w+)\([^)]*\) TO (\w+);/g)).toEqual([
      'GRANT EXECUTE ON FUNCTION public.bw_checkout_offer(uuid, text) TO authenticated;',
      'GRANT EXECUTE ON FUNCTION public.bw_band_entitlements(uuid) TO authenticated;',
      'GRANT EXECUTE ON FUNCTION public.bw_bandleader_offer() TO authenticated;',
    ]);
  });

  it('the trial start in 164 is the only exempted write, and it is still there', () => {
    const path = Object.keys(ALL).find((k) => k.endsWith('/164_plan_grants.sql'))!;
    const body = noComments(ALL[path]);
    expect(body).toMatch(TRIAL_START);
    expect(body.match(/INSERT\s+INTO\s+(public\.)?band_plans\b/gi)).toHaveLength(1);
  });

  it('the Bandleader sync in 222 is the other exempted write: service role only, still there', () => {
    const path = Object.keys(ALL).find((k) => k.endsWith('/222_plans_bandleader_coverage.sql'))!;
    const body = noComments(ALL[path]);
    expect(body).toMatch(BANDLEADER_SYNC);
    expect(body).toMatch(/REVOKE ALL ON FUNCTION public\.bw_bandleader_sync\(uuid\) FROM PUBLIC, anon, authenticated;/);
    expect(body).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.bw_bandleader_sync/);
  });

  it('the billing path in 224 is an exempted write: service role only, still there', () => {
    const path = Object.keys(ALL).find((k) => k.endsWith('/224_plans_billing.sql'))!;
    const body = noComments(ALL[path]);
    expect(body).toMatch(BILLING_APPLY);
    expect(body).toMatch(/REVOKE ALL ON FUNCTION public\.bw_billing_apply\(text, jsonb, boolean\) FROM PUBLIC, anon, authenticated;/);
    expect(body).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.bw_billing_apply/);
  });

  it('the billing path again in 225 (store plan changes): the whole function only, service role only', () => {
    const path = Object.keys(ALL).find((k) => k.endsWith('/225_plans_billing_plan_change.sql'))!;
    const body = noComments(ALL[path]);
    expect(body).toMatch(BILLING_APPLY);
    expect(body.replace(BILLING_APPLY, '')).not.toMatch(/band_plans|billing_accounts/);
    expect(body).toMatch(/REVOKE ALL ON FUNCTION public\.bw_billing_apply\(text, jsonb, boolean\) FROM PUBLIC, anon, authenticated;/);
    expect(body).not.toMatch(/GRANT EXECUTE/);
  });

  it('the billing path again in 240 (Paddle price and payer, review 12-13): the whole function only, service role only', () => {
    const path = Object.keys(ALL).find((k) => k.endsWith('/240_billing_paddle_price_payer.sql'))!;
    const body = noComments(ALL[path]);
    expect(body).toMatch(BILLING_APPLY);
    expect(body.replace(BILLING_APPLY, '')).not.toMatch(/INSERT\s+INTO|UPDATE\s+\w+\s+SET/i);
    expect(body).toMatch(/REVOKE ALL ON FUNCTION public\.bw_billing_apply\(text, jsonb, boolean\) FROM PUBLIC, anon, authenticated;/);
    expect(body).toMatch(/REVOKE ALL ON FUNCTION public\.bw_billing_sku_for_price\(text\) FROM PUBLIC, anon, authenticated;/);
    expect(body).not.toMatch(/GRANT EXECUTE/);
  });

  it('the period-end backstop in 241 (review 12-13): writer, sync and reconcile only, service role only', () => {
    const path = Object.keys(ALL).find((k) => k.endsWith('/241_billing_period_end_backstop.sql'))!;
    const body = noComments(ALL[path]);
    for (const fn of [BILLING_APPLY, BANDLEADER_SYNC, BILLING_RECONCILE]) expect(body).toMatch(fn);
    const rest = body.replace(BILLING_APPLY, '').replace(BANDLEADER_SYNC, '').replace(BILLING_RECONCILE, '');
    expect(rest).not.toMatch(/INSERT\s+INTO|UPDATE\s+\w+\s+SET/i);
    for (const sig of ['bw_billing_apply\\(text, jsonb, boolean\\)', 'bw_bandleader_sync\\(uuid\\)', 'bw_billing_reconcile\\(\\)', 'bw_band_effective_plan\\(uuid, timestamptz\\)']) {
      expect(body).toMatch(new RegExp(`REVOKE ALL ON FUNCTION public\\.${sig} FROM PUBLIC, anon, authenticated;`));
    }
    expect(body).not.toMatch(/GRANT EXECUTE/);
  });

  it('the store events in 243 (review 12-13): the writer only, service role only', () => {
    const path = Object.keys(ALL).find((k) => k.endsWith('/243_billing_store_events.sql'))!;
    const body = noComments(ALL[path]);
    expect(body).toMatch(BILLING_APPLY);
    expect(body.replace(BILLING_APPLY, '')).not.toMatch(/INSERT\s+INTO|UPDATE\s+\w+\s+SET/i);
    expect(body).toMatch(/REVOKE ALL ON FUNCTION public\.bw_billing_apply\(text, jsonb, boolean\) FROM PUBLIC, anon, authenticated;/);
    expect(body).not.toMatch(/GRANT EXECUTE/);
  });

  it('a subscription bought again in 315: the writer only, service role only', () => {
    const path = Object.keys(ALL).find((k) => k.endsWith('/315_store_restart_band.sql'))!;
    const body = noComments(ALL[path]);
    expect(body).toMatch(BILLING_APPLY);
    expect(body.replace(BILLING_APPLY, '')).not.toMatch(/\b(INSERT|UPDATE|DELETE|GRANT)\b/);
    expect(body).toMatch(/REVOKE ALL ON FUNCTION public\.bw_billing_apply\(text, jsonb, boolean\) FROM PUBLIC, anon, authenticated;/);
  });

  it('one payment, one plan in 244 (review 12-13): writer, daily job, attach helper; only the offer is granted', () => {
    const path = Object.keys(ALL).find((k) => k.endsWith('/244_billing_one_payment_one_plan.sql'))!;
    const body = noComments(ALL[path]);
    for (const fn of [BILLING_APPLY, BILLING_RECONCILE, ATTACH_WAITING]) expect(body).toMatch(fn);
    expect(body.replace(BILLING_APPLY, '').replace(BILLING_RECONCILE, '').replace(ATTACH_WAITING, '')).not.toMatch(/INSERT\s+INTO|UPDATE\s+\w+\s+SET/i);
    for (const sig of ['bw_billing_apply\\(text, jsonb, boolean\\)', 'bw_billing_reconcile\\(\\)', 'bw_billing_attach_waiting\\(uuid\\)']) {
      expect(body).toMatch(new RegExp(`REVOKE ALL ON FUNCTION public\\.${sig} FROM PUBLIC, anon, authenticated;`));
    }
    expect(body.match(/GRANT EXECUTE[^;]*;/g)).toEqual(['GRANT EXECUTE ON FUNCTION public.bw_checkout_offer(uuid, text) TO authenticated;']);
  });

  it('the founding grant in 220 is the other exempted write: service role only, still there', () => {
    const path = Object.keys(ALL).find((k) => k.endsWith('/220_plans_founding_bands.sql'))!;
    const body = noComments(ALL[path]);
    expect(body).toMatch(FOUNDING_GRANT);
    expect(body).toMatch(/REVOKE ALL ON FUNCTION public\.bw_founding_grant\(\) FROM PUBLIC, anon, authenticated;/);
    expect(body).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.bw_founding_grant/);
  });

  it('every table: RLS on, no direct access (read through the RPC only)', () => {
    for (const t of TABLES) {
      expect(sql).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${t} \\(`));
      expect(sql).toMatch(new RegExp(`ALTER TABLE public\\.${t} ENABLE ROW LEVEL SECURITY`));
      expect(sql).toMatch(new RegExp(`REVOKE ALL ON public\\.${t} FROM PUBLIC, anon, authenticated`));
    }
    expect(sql).not.toMatch(/GRANT\s+(SELECT|INSERT|UPDATE|DELETE|ALL)[^;]*ON\s+(TABLE\s+)?public\./i);
  });

  it('no new column on the tables the app already reads (no grant changes)', () => {
    expect(sql).not.toMatch(/ALTER TABLE public\.(profiles|bands|band_members|events)\b/);
  });

  it('bw_band_entitlements: signed-in users only, never anon; members only', () => {
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.bw_band_entitlements\(uuid\) FROM PUBLIC, anon/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.bw_band_entitlements\(uuid\) TO authenticated/);
    expect(sql).toMatch(/bw_is_band_member\(p_band_id\)/);
    expect(sql).not.toMatch(/TO anon/);
  });

  it('the internal plan resolver is not callable from the app', () => {
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.bw_band_effective_plan\(uuid, timestamptz\) FROM PUBLIC, anon, authenticated/);
    expect(sql).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.bw_band_effective_plan/);
  });

  it('billing details only for the payer and admins', () => {
    expect(sql).toMatch(/'is_payer'/);
    expect(sql).toMatch(/bw_is_band_admin\(p_band_id\)/);
    expect(sql).not.toMatch(/provider_customer_id'|provider_subscription_id'/);
  });

  it('the switches are read from platform_switches and absent means off', () => {
    expect(sql).toMatch(/platform_switches/);
    expect(sql).toMatch(/'plans_enforced'/);
    expect(sql).toMatch(/'plans_checkout'/);
  });

  it('webhook events are unique per provider (retries are no-ops)', () => {
    expect(sql).toMatch(/PRIMARY KEY \(provider, event_id\)/);
  });
});
