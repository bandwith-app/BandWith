# Paid plans: Free, Pro, Bandleader (technical plan)

Status: written 2026-11-18 on top of `main` 5b96d22; P1–P5 built switched off (160–164). **Revised 2026-12-05: read §0 first.**
**Nothing goes to production without the user's explicit confirmation**: no migration applied, no Paddle account change, no web deploy, no APK, no TestFlight.

**Prices and limit values are enforced and charged from outside this repository**: the database (rows written with the service role, never by a migration) and Paddle and the stores (price IDs). The only exception (owner's decision B, 2026-12-06) is what the public sees on the site's pricing page: those figures live in `site/src/content/pricing.ts` (`FIGURES`) and in §0.8, kept equal by `site/test/pricing-doc.test.ts`. Margins, reasoning and strategy stay out of the repository. App and server tests use fake values.

Contents

0. What changed on 2026-12-05 (read first)
1. Summary and order of work
2. What exists today
3. Data model: entitlements in the database
4. Enforcement on the server
5. The app: plan screen, limit prompts, over-limit behaviour
6. Grants: trial, founding bands, partner band
7. Old app versions and the minimum version
8. Store rules: Apple and Google (superseded by §0.5)
9. Paddle integration
10. Phases and PRs
11. Testing and the release gate
12. Timeline to mid-December and 1 January
13. Decisions for the user
14. Sources checked

---

## 0. What changed on 2026-12-05 (read first)

The owner revised the plans on 2026-12-05. This section is the rule in force; where the older sections below disagree, this one wins. Prices and limit values are enforced from the database, Paddle and the store products; the public figures of the pricing page are in §0.8.

### 0.1 Plans

- Three plans: `free`, `pro` (per band) and **`bandleader`**: one person's subscription that gives Pro to several bands that person runs. **Maestro is gone**: the value `maestro` (160) is renamed to `bandleader` (216). There are no `maestro` rows anywhere (checked: `band_plans`, `billing_accounts`, `plan_limits` are empty in production).
- **Agency mode is out of the plans** for now (study only, PR #406).
- **Gig Pass** (a one-off purchase for one client event) comes **after** the launch, as its own phase. Nothing in this plan builds it.
- The principle: you pay only to work with clients as a business. Music, Live mode, the stage manager (Regia), offline packs, people (members and deputies) and every piece of money data are never limited.

### 0.2 Bandleader rules

- A `billing_accounts` row with `plan = 'bandleader'` covers the bands where the payer is an **active admin**, up to `plan_settings.bandleader_band_cap`. Each covered band gets a `band_plans` row (`plan = 'bandleader'`, resolved as Pro) pointing at that account.
- **Offered only to a person who is admin of at least two bands.** A person with one band never sees it.
- **The app compares with the real need** before payment: if only one of the person's bands needs Pro, it says Pro on that band costs less.
- Every band stays separate (its own brand, songs, documents, admins and storage). No shared storage pool.
- **A band already on Pro paid by the same person** joins with the unused value credited (provider proration). **A band on Pro paid by someone else** joins only when that subscription ends; the app shows the date. Never a double charge, never a cancellation on someone else's behalf.
- **The payer stops being admin of a covered band**: the band stays covered to the end of the paid period, then falls to Free, with a notice.
- **Leaving Bandleader**: the payer picks which band keeps Pro; the others fall to Free (nothing deleted, §4.2).
- One person, no seats: the bands' other admins never pay.
- **Built in L5 (222):** `bw_bandleader_sync(account)` (service role: the webhook in L7 and a daily job at 08:20 UTC) writes the covered bands' `band_plans` rows. Order: bands already covered, then bands on Pro paid by the same person, then the oldest; a band with an active grant or a plan another person pays is never taken. The payer leaving a band sets `band_plans.covered_until` to the period's end, and the resolver (SQL and `resolvePlan`) reads Free from then. A membership change re-runs the sync (never blocking the change). `bw_bandleader_offer()` gives the app the caller's admin bands, who pays for each, which need Pro and the cap; Settings → Plan shows the Bandleader card only to an admin of two or more bands while the plans are on. **Bandleader bands read the `plan_limits` rows with `plan = 'bandleader'`: the owner's limits file must carry them, with Pro's values.** `plan_settings.bandleader_band_cap` must be written before the first Bandleader account (the sync refuses without it).

### 0.3 Limit keys in force

| Key | Rule |
| --- | --- |
| `client_events_month` (**new**, 217) | The first **successful send to the client** of a **new engagement** (a gig's first quote link or first contract, whichever comes first) in the calendar month. Revisions, resends, retries, the contract, the balance request, invoice and receipt of the same engagement never count again. Drafts, previews, the venue page, riders and deputy requests never count. A gig copied from an old one is a new engagement. Replaces `quotes_sent_month` and `contracts_sent_month`. |
| `admins` | unchanged |
| `storage_mb` | Only the band's own paths count (members' personal notes and files never do). Over the quota files stay readable, playable and downloadable, offline packs stay; only new uploads are refused. |
| `analytics_days` | unchanged: a view window on the Analytics charts only. CSV exports, the year-end pack, W-9/1099, the money overview and "who owes" are never limited. |
| `branding` | unchanged; documents already sent keep the look they were sent with. |
| `bands_as_admin` | Free bands a person administers. Being a member or deputy of other bands is always free. |

**Removed** (218): `deputies`, `custom_templates`, `gear_items`. Their guards are dropped and the keys disappear from the app; deputies, templates, gear and to-do lists are unlimited on every plan.

**The month is the band's.** New column `bands.time_zone` (IANA name, 216): new bands take the creating device's zone; existing bands are backfilled from an admin's device zone when known, else `America/New_York`. Every monthly count and the plan-ending notices use it (replacing the hard-coded `Europe/Rome` of 160–164). The app shows the day the monthly allowance renews before a send. A change of zone applies from the next month.

### 0.4 Other rules

- **Limits, trial and checkout switch on the same day**: the day a payment path works. This replaces decision 2 of §13 (limits on 1 January even without Paddle).
- **The trial is ours, not the provider's**: Pro for `plan_settings.trial_days`, once per account, no card (`bw_start_trial`, 164). Store and Paddle products carry no free trial.
- **Founding bands** (replaces the `min_members`/`active_days` rule of 164, 220): a band that **created at least one rehearsal or gig during the beta** (before the launch date), with no minimum of members; test bands are excluded by id (`plan_settings.founding_rules.exclude_band_ids`). They get Pro for the founding window; activating a paid plan **within the window** gives the founding price, kept while the subscription stays active (monthly ↔ annual keeps it; going back to Free ends it; a payment recovered in time keeps it). A payer who is admin of a founding band gets the founding Bandleader price. The partner band keeps Pro forever (not extended to other bands).
- **The stage manager (Regia)** can be given by an admin to a member for one gig (219). Not a plan feature.
- **Members are paid for real** (221, not a plan feature): see the M1 phase below.
- **Renewal**: the day is always on the plan's page for who pays (347); no reminder of ours is promised (Paddle sends one only where the law asks for it, Google Play sends its own, Apple documents none for a plain yearly renewal). Cancellation in one step (store or Paddle portal).
- **Two admins who both pay for one band** (347): the first one holds the band, the other waits behind it and takes over when the first ends. Each is told in Plan, the one that waits also on Home, and both by an inbox note once per paid period (`bw_two_payers_notices`, job `bw-two-payers`, daily 15:20 UTC). Nothing is canceled for them.
- Members never see prices: "Ask your band admin".

### 0.5 Billing providers (decided 2026-12-05)

- **In the app: in-app purchase** (Apple IAP on iOS, Google Play Billing on Play builds). **On the web and in the GitHub APK: Paddle.**
- **RevenueCat** unifies them: entitlements `pro` and `bandleader`; two offerings, standard and founder, with **the same package ids**, so the paywall code is the same and the app picks the offering by the band's founder status. Product identifiers are the same SKU labels in every store and in Paddle (`custom_data.sku`); the list of ids lives in the owner's local billing file, not here.
- **The band's plan stays in our database**: RevenueCat (and Paddle) webhooks → our Edge Function → `billing_accounts` / `band_plans`. RevenueCat's app user id is the payer's user id; the band id travels with the purchase. The app never trusts a client-side receipt for limits.
- §8.2 option A is superseded: in-app purchase is offered in the app (sandbox on TestFlight and in RevenueCat's Test Store until the store products exist).
- Owner-only setup still missing: Paddle verification and sandbox, the Paddle key in RevenueCat, App Store key and subscriptions, Play service account and products.

### 0.6 Phases from 2026-12-05 (replaces §10 for the remaining work)

Each PR: failing-first tests, lint + types + vitest before push, required checks green, merged after checks, no `[deploy]`. Migrations: rollback dry run without the file's own `BEGIN;`/`COMMIT;`; **additive** ones are applied after a clean dry run (owner's standing OK, notice after); anything that changes an existing function, constraint, policy or grant waits for the owner's explicit OK. Every new screen checked on the simulators and every Duo posture before merge.

| Phase | Content | Migration | Depends on |
| --- | --- | --- | --- |
| L0 | This revision | — | — |
| S1 | Site: plans page and Terms, Privacy and refund policy (seller: an individual), for Paddle's review | — | owner OK on the texts |
| L1 | `maestro` → `bandleader` (constraints, resolver, `plans.ts`, texts, fixtures); `bands.time_zone` + backfill; monthly counts in the band's zone | 216 (changes constraints and functions: explicit OK) | L0 |
| L2 | `client_events_month` key and guard; old send keys retired | 217 (explicit OK) | L1 |
| L3 | Guards for deputies, templates and gear dropped; storage paths checked; prompts and meters for removed keys gone | 218 (explicit OK) | L2 |
| L4 | Regia for a member, per gig, enforced on the server | 219 | — (parallel) |
| M1 | Member payouts: shares locked until the client paid in full; per-member "Pay" (prefilled link where one exists, copy recipient + amount for bank-app rails, free text "Other", cash and check; methods by member country; no dedicated method for Russia); a payout closes only when the member taps "Received"; reminders after 3 days; payout details visible only to the member and the band's admins | 221 (new table + grants: explicit OK) | — (parallel) |
| L5 | Bandleader in the app and on the server (§0.2) | 222 (adds a column and functions; changes the resolver: explicit OK) | L1 |
| L6 | Founding report and grant with the §0.4 rule; founding status in Settings → Plan | 220 (replaces 164's report: explicit OK) | L1 |
| L7 | Billing: webhooks → our tables (Paddle, RevenueCat), Paddle web checkout and portal; sandbox first | 224 + functions | L5, L6 |
| L7b | RevenueCat SDK in the iOS and Play builds (store purchase, localized price, founder or standard offering); renewal notice, daily reconciliation | functions | L7 |
| L8 | Plan screen and prompts in every language; Academy, both handbooks, demo data | — | L1–L7 |
| L9 | Release gate: everything with plans off (identical to today) and on in demo; simulators, Android emulator, Duo postures; launch drill on the owner's test band | — | all |

**Built in L8:** the plans' Academy articles (`academy/content/plans.ts`, seven articles in the basics area, translated in `academy/content/i18n/<lang>/plans.ts`) and the handbook chapter `ch-plans.html` (both editions) sit behind the docs switch `plans`, **off until the launch** (§0.7 step 3 flips it); they name no price and no limit value and link to bandwith.fun/pricing. Texts always shown were brought in line with the app: no per-person Pro tag, no "Requires a Pro account to co-manage", no plan picker in Create band, **Plan** in the list of Settings sections. The plan strings use one word for "plan" in every language (German *Tarif*, French *formule*, as Settings shows) and Portuguese uses *você* like the rest of the app (`src/lib/i18n/__tests__/planTerms.test.ts`). Storage on the plan screen and in the limit sheet reads in GB from 1 GB up, as the pricing page writes it. The demo carries the plan rows (`src/lib/demo/planRows.ts`) built from the public figures in `site/src/content/limits.ts`, which the pricing page's `FIGURES` also reads, so the Academy screenshots show what bandwith.fun/pricing says (`src/lib/demo/__tests__/demoPlans.test.ts` fails if they drift); no price enters the app or the demo, and the public demo keeps the plans off (the Academy captures switch them on in their own seed).

### 0.7 Launch

1. Release with the plans **off** (web, APK, TestFlight), by the owner, so installed builds carry the code.
2. Founding report read by the owner.
3. On the day the payment path works, with the owner's word: founding and partner grants, minimum version, `plans_enforced`, `plans_trial` and `plans_checkout` on together. The same day the docs switch `plans` goes on (L8: Academy and both handbooks, `docs/release-checklist.md`).

### 0.8 Public figures (pricing page, decision B 2026-12-06)

What bandwith.fun/pricing shows, and nothing else: the same values as `FIGURES` in `site/src/content/pricing.ts` (`site/test/pricing-doc.test.ts` fails when the two differ). The database rows (`plan_limits`, `plan_settings`) and the Paddle/store prices must match them at launch; they are written by hand, with the owner's go.

| Figure | Value |
| --- | --- |
| `pro.month` | $14.99 |
| `pro.year` | $149 |
| `bandleader.month` | $24.99 |
| `bandleader.year` | $249 |
| `bandleader.bands` | 5 |
| `founding.pro.month` | $8.99 |
| `founding.pro.year` | $89 |
| `founding.bandleader.month` | $14.99 |
| `founding.bandleader.year` | $149 |
| `founding.months` | 3 |
| `trialDays` | 14 |
| `free.price` | $0 |
| `free.clientEvents` | 1 |
| `free.admins` | 1 |
| `free.storage` | 1 GB |
| `free.chartDays` | 30 |
| `free.bandsAsAdmin` | 2 |
| `pro_.admins` | 3 |
| `pro_.storage` | 10 GB |

---

## 1. Summary and order of work

- **Billing is per band.** One admin pays. Members and deputies never pay. **Bandleader** (was Maestro, §0) is one payer account covering several Pro bands.
- **Free has every tool but the click apart from the backing track.** Limits are on quantity and customisation only. Each limit is a key with a value per plan, stored in the database.
- **Everything is built switched off.** The global switch `plans_enforced` stays off until 1 January. While it is off, every band behaves exactly as today in the beta (everything unlimited, `IS_BETA` semantics).
- **On 1 January the switch is flipped server-side, with no new release.** The app and the server read the same switch.
- **The server enforces the limits** (RLS, triggers, RPC guards), not only the UI. An old build that does not know about plans still cannot go past a limit; it just gets a less friendly message (§7).
- **Paddle comes last** (web checkout, webhook → subscription row). It needs no native release: the app only opens `app.bandwith.fun/plans` in the browser.

Agreed order (main session, 2026-11-18):

1. This plan.
2. Rehearsal A2–A4 finish (parallel session, one PR at a time).
3. Plans built **switched off** (§10, P1–P5), before the deposit tweaks.
4. Release candidate with plans off, released **by mid-December** on web, APK and TestFlight, so installed builds carry the code before 1 January.
5. 1 January: `plans_enforced` on and the minimum version raised, server-side, with the user's confirmation.
6. Paddle checkout (P6), as soon as the VAT number and the Paddle account are verified.

## 2. What exists today

On `main`:

- `src/lib/beta.ts`: `IS_BETA = true` (compiled in), `isPaidTier(tier)`, `hasPlanFeature(tier) = IS_BETA || isPaidTier(tier)`.
- `profiles.sub_tier` (`free_member`, `single_band`, `multi_band`, `unlimited`): the plan is **on the person**, not on the band. Nothing writes it except by hand.
- `src/app/AuthenticatedApp.tsx` (~line 1580): band-creation limit per `sub_tier`, `Infinity` while `IS_BETA`.
- `src/lib/bandMembership.ts`: `canCoManage = hasPlanFeature(subTier)` (co-admins).
- `BandMembersView.tsx`: a "Pro" badge from the member's `sub_tier`.
- `UpgradePricingSheet.tsx`, `CreateBandModal.tsx`, `NoBandRehearsalModal.tsx`: placeholder plans, "Coming soon", beta wording.
- `quote_links` + `bw_quote_link_mark_sent` (099): the one server choke point where a quote becomes "sent". Contracts have `status` `draft → sent` (006).
- `band_deputies` (069, 086), `band_members.role = 'admin'`, `inventory`, `gear_kits`, `task_templates`, storage buckets per band.
- Android: `src/lib/androidUpdate.ts` + `ApkUpdatePlugin` check GitHub releases and install in the app (from 1.0.3). iOS: TestFlight only, no in-app update prompt. Web: no service worker, so a reload always gets the latest build.

From **PR #207 (rehearsal A1b), still open on 2026-11-18**:

- Migration `130_feature_flags.sql`: `platform_switches (key, enabled)` (global, off = kill switch) and `band_features (band_id, key, enabled)`. RLS on, no grants; read through `bw_band_features(band)`.
- `src/lib/flags.ts`: `resolveFlag` (platform off wins, then band, then code default), cached per band on the device, refreshed every 10 minutes at most.

This plan **reuses** that layer for the switches (`plans_enforced`, `plans_checkout`, `plans_trial`) and **depends on #207 being merged**. Plan values (which plan, which limits) do not fit in booleans, so they get their own tables (§3).

## 3. Data model: entitlements in the database

Migration block reserved for this work: **160–169** (A uses 130–134, B uses 140–154). All migrations additive, idempotent, applied by hand after a rollback-only dry run and the user's OK.

### 3.1 Tables (P1, migration 160)

| Table | What | Who writes |
| --- | --- | --- |
| `plan_limits (plan, key, value)` | One row per plan and limit key. `value` is an integer; `NULL` = unlimited. Plans: `free`, `pro`, `maestro`. **The migration creates the table empty.** | service role only (SQL from a local, uncommitted file) |
| `plan_settings (key, value jsonb)` | Non-limit terms: trial length, founding window end, Maestro band cap, grace days. Empty in the migration. | service role only |
| `billing_accounts (id, payer_user_id, plan, status, provider, provider_customer_id, provider_subscription_id, current_period_end, cancel_at, updated_at)` | One per paying subscription. A Pro subscription covers one band; a Maestro subscription covers up to the Maestro cap. | webhook / service role |
| `band_plans (band_id PK, billing_account_id NULL, plan, source, status, trial_ends_at, past_due_since, grant_reason, grant_until, updated_at)` | **The band's current plan**, one row per band. `source`: `paddle`, `apple`, `google`, `grant`, `trial`. No row = Free. | webhook / RPCs below / service role |
| `billing_events (provider, event_id, received_at, type, payload jsonb, processed_at, error)` | Every webhook event, unique on `(provider, event_id)`, for idempotency and replay. | webhook |
| `band_usage (band_id, key, period_start, value)` | Counters that are expensive to compute live (storage bytes, sends this month). Updated by triggers. | triggers |
| `plan_trials (user_id PK, band_id, started_at)` | One trial per account. A table instead of the `profiles.trial_used_at` column first planned, so the `profiles` grants and old builds stay untouched (decided in P1). | `bw_start_trial` |

Grants: `plan_limits`, `plan_settings`, `billing_*`, `band_usage` get **no** table grants to `anon` / `authenticated`; everything is read through RPCs. `band_plans` likewise. Columns the app reads are listed in `columnGrants.test.ts` only if a direct grant is ever added (none planned).

### 3.2 Switches (rows in `platform_switches`, from #207)

| Key | Off | On |
| --- | --- | --- |
| `plans_enforced` | today's beta: every band unlimited, no plan UI beyond "Free during the beta" | limits apply, plan screen live |
| `plans_checkout` | no buy buttons anywhere; `paddle-checkout` refuses | web checkout available |
| `plans_trial` | `bw_start_trial` refuses | trial can be started |

The webhook ignores the switches: money already in flight is always recorded.

### 3.3 Read path (P1)

`bw_band_entitlements(p_band_id uuid) returns jsonb` (SECURITY DEFINER, `authenticated` only, active members of the band only):

```
{
  enforced: bool,                 // plans_enforced
  plan: 'free' | 'pro' | 'maestro',
  source, status, trial_ends_at, grant_until,
  is_payer: bool,                 // caller is the payer (sees billing links)
  limits: { <key>: int | null },  // from plan_limits for this plan
  usage:  { <key>: int },         // only for keys with a counter
  checkout: bool                  // plans_checkout
}
```

- Members get `plan` and `limits` (they need them to understand a prompt) but **not** billing details (`is_payer` false, no provider IDs, no period end).
- `src/lib/plans.ts` (pure, P1): `resolvePlan(row, now)` (status + trial + grant + grace → effective plan), `limitFor(ent, key)`, `canUse(ent, key, used)`, `isOverLimit`. A table of cases in vitest.
- `src/lib/usePlan.ts`: same caching pattern as `flags.ts` (memory → device → RPC, TTL 10 minutes, refresh on resume and after a limit error).
- Built in P1 (migration 160): `bw_band_effective_plan(band, at)` is the one SQL resolver (internal, not callable by the app), checked case by case against `src/lib/__fixtures__/planCases.json` in the dry run; `bw_band_entitlements` also returns `is_admin` and, for admins while plans are off, `notice` (§5.3). A key with no row in `plan_limits` is unlimited, so flipping the switch before the values are written limits nothing. Past due with no `grace_days` written keeps the plan until the provider cancels.
- When `enforced` is false the app treats every limit as unlimited, the same as `IS_BETA` today. `IS_BETA` becomes `!ent.enforced`, read from the server, and `beta.ts` is deleted at the end of P3.

### 3.4 Limit keys

Values are per plan in `plan_limits`, never in code. Keys, and where each is counted:

| Key | Counted on | Enforcement |
| --- | --- | --- |
| `quotes_sent_month` | `quote_links` going `draft → sent` this calendar month (Europe/Rome), resends free | server (`bw_quote_link_mark_sent`) |
| `contracts_sent_month` | `contracts.status` going to `sent` this month | server (trigger) |
| `deputies` | rows in `band_deputies` for the band | server (trigger) |
| `admins` | `band_members` with `role = 'admin'` | server (trigger on insert/update) |
| `custom_templates` | custom quote/contract/task templates the band created (built-ins never count) | server (trigger) |
| `gear_items` | rows in `inventory` for the band (personal gear excluded, 110) | server (trigger) |
| `storage_mb` | bytes in the band's storage paths (`band_usage`) | server (storage insert policy) |
| `analytics_days` | how far back analytics and money history go | UI only (the band's own data, see §4.3) |
| `branding` (0/1) | logo, signature, colours, no "Made with BandWith" | client page RPC + PDFs (§4.3) |
| `bands_as_admin` | Free bands an account administers; Maestro cap | server (`bands` insert trigger) |

Drafts are never limited: only sending is.

## 4. Enforcement on the server

### 4.1 One guard function (P2, migration 161)

`bw_plan_guard(p_band_id uuid, p_key text, p_add int default 1)`:

- returns immediately when `plans_enforced` is off (so P2 can merge and be applied in November with **zero effect**);
- reads the band's effective plan (same rules as `resolvePlan`, written once in SQL and checked against the TS table of cases by a shared fixture);
- compares usage + `p_add` with the limit;
- on refusal raises `SQLSTATE 'P0001'` with message `BW_PLAN_LIMIT:<key>` and a `HINT` in plain English: *"Your band's Free plan limit is reached. Update BandWith to see the options."* Old builds that show `error.message` show something understandable; new builds map the code to the limit prompt (§5).

It is called from:

- `bw_quote_link_mark_sent` (first send only);
- a `BEFORE UPDATE` trigger on `contracts` when `status` becomes `sent`;
- `BEFORE INSERT` triggers on `band_deputies`, `inventory` (band gear), the template tables;
- a `BEFORE INSERT OR UPDATE OF role` trigger on `band_members` when the result is `admin`;
- a `BEFORE INSERT` trigger on `bands` (counts the creator's Free bands; Maestro cap per billing account);
- storage: an `INSERT` policy on `storage.objects` for band buckets that calls a `STABLE` check on `band_usage`, plus a trigger that keeps `band_usage.storage_bytes` up to date on insert/delete.

Triggers skip the service role (imports, admin scripts, the Mirage import) and the demo.

Built in P2 (migration 161), with these choices:

- **Counted live** (`bw_plan_count`), not with `band_usage` counters: nothing can drift, and every count is an indexed `count(*)` on the band. `band_usage` stays (empty) for later if a count ever gets expensive.
- **Only `authenticated` callers are limited** (`auth.role()`): the service role, SQL and imports always pass.
- **Contracts**: the first send is when `sent_at` goes from empty to set; resends (which move `sent_at`) are free; **riders never count** (they are technical sheets, not sales).
- **Templates**: the band's own to-do templates (`task_templates`, not `is_default`); quote and contract wording are not separate tables, so there is nothing else to count.
- **Storage**: a `RESTRICTIVE` insert policy on `storage.objects` (`bw_plan_storage_ok`) for `song-files/<band>/`, `band-branding/<band>/` and `quotes/quotes/<band>/`; avatars and personal files never count. It fails **open** on any error, so a bug can never block uploads. Old builds see a generic upload error when it refuses; new builds show the storage prompt (P3b).
- **`bands_as_admin`**: when creating a band, the Free bands the person is an active admin of.
- The refusal carries `DETAIL = BW_PLAN_LIMIT:<key> used=… limit=…` for support.

### 4.2 Downgrade and over-limit

Nothing is ever deleted or hidden because of a plan.

- Over a limit after a downgrade (Pro ended, trial ended, grant ended): existing rows stay readable and editable; only **adding** more is refused.
- Admins over the limit: during the grace period (`plan_settings.grace_days`) nothing changes; after it, only the payer (or the band creator if there is no payer) keeps admin rights and the others become members. The app warns the band before. (Decided 2026-11-18, §13.)
- Storage over the limit: files stay; new uploads are refused.
- `past_due` from Paddle: Pro continues until Paddle's dunning ends (`subscription.canceled` or `past_due` beyond grace), then Free. The days count from the first refusal, once. In the App Store and on Google Play the last day is the store's own grace (347).

### 4.3 What is UI-only, and why

- `analytics_days`: analytics and the money history are computed from the band's own events, which members already read for other screens. Hiding old rows at the RLS level would break the calendar and gig history. The limit is a **view window** in `analytics.ts`; not a security boundary.
- `branding`: quote, contract and setlist PDFs are generated on the device. The public client page (`/quote.html`) gets `branding` from its existing anon RPC, so the "Made with BandWith" mark there is decided on the server. A modified client could remove the mark from its own PDFs; acceptable.

### 4.4 Dry runs (each server PR)

Rollback-only, on production, as today: admin of a Free band / Pro band / grant band / trial band, member, outsider, anon; with `plans_enforced` off (nothing changes) and **on inside the transaction** (every limit refuses exactly at the limit + 1, resends and drafts still pass, the service role passes).

## 5. The app: plan screen, limit prompts, over-limit behaviour

### 5.1 Plan screen (P3a)

`Settings → Plan` (replaces `UpgradePricingSheet`; `CreateBandModal` and `NoBandRehearsalModal` lose their placeholder tiers):

- The band's plan, its source in words ("Pro, paid by <admin name>", "Pro, founding band until …", "Pro, offered by BandWith", "Trial, 9 days left"), and a usage meter for each counted limit.
- For the payer: **Manage subscription** (Paddle customer portal, in the browser).
- For admins who are not the payer: who pays.
- For members: the plan only, no prices, no buttons.
- Prices come from Paddle (`Paddle.PricePreview`, localised, VAT included) on the web, never hardcoded. In the app the screen links to the web page (§8).

Built in P3a, with these choices:

- **Where**: Settings → Plan (a section of the app settings, shown when a band is selected), with the plan's name as the row's value. The placeholder sheet with invented tiers and prices (`UpgradePricingSheet`) and the plan picker in Create band are gone; a new band is always Free.
- **Members** see "Your band is on {plan}. Your band admin looks after the plan." and no meters; **admins** see how it is paid (trial days left, offered by BandWith, paid by you / another admin, failed payment) and, once the plans are on, a meter per counted limit that has a number.
- **Who pays**: "Paid by another admin of the band", without the name (the payer's name would need a new field in the RPC; not worth it before P6).
- **Co-admins** follow the band's `admins` limit (`canCoManage(plan, activeAdmins)`), not the person's `sub_tier`; the per-person "Pro" badge is gone. `src/lib/beta.ts` is deleted; `profiles.sub_tier` is still written by onboarding but no longer read for plans.
- **Creating a band** always opens the form; the server decides (161 `bands_as_admin`) and P3b shows the refusal.
- **The launch notice** is a dismissible card at the top of Home for admins (once per band and date), opening Settings → Plan.
- **Web link**: "See the plans on the web" only when `plans_checkout` is on, for admins, never on iOS.

### 5.2 Limit prompts (P3b)

Every limit has one prompt, opened from the action that hit it (before the server call when `usePlan` already knows, and again from the `BW_PLAN_LIMIT:<key>` error when it did not):

| Where | Prompt |
| --- | --- |
| Send quote / Send contract | "This month's sends on Free are used. Your draft is saved." + plan options (admin) |
| Add deputy / Make admin / Add gear / New template | the limit, what is already there, plan options |
| Upload (song files, rider, stage plot, avatar is exempt) | storage meter + options |
| Analytics older than the window | a blurred band "Older history is on Pro" |
| PDFs and client page on Free | the "Made with BandWith" mark, with a "Remove the mark" link for the admin |
| Create a second band as admin | "Your account runs one Free band. Make this band Pro, or join it as a member." |

Rules for prompts:

- Members never see prices or upgrade buttons: "Ask your band admin".
- A prompt never blocks reading, never interrupts a gig or rehearsal Live mode, never appears on Stage.
- Each prompt is translated (6 languages, `t()`), fits every Duo posture, portals to `<body>`, passes axe.
- One analytics event per prompt shown/acted on, through the existing analytics hook (no new provider).

Built in P3b (part 1, the prompts), with these choices:

- **One wiring for every screen**: the Supabase client's `fetch` (`planAwareFetch`, `src/lib/planLimit.ts`) reads a failed response once (a clone) and turns `BW_PLAN_LIMIT:<key>` into the app-wide event `bw:plan-limit`; `PlanLimitSheet` (in the app shell, portalled, z 320) shows it. No screen needs its own code, and old screens get the prompt too. The demo raises the same refusal as 161 and reports it the same way.
- **Prompts open from the server's refusal**, not from a guess on the device: the numbers are always the server's, and the draft or form stays as it was (the item sheet, the quote, the contract). The services that rewrap errors (gear, templates, contracts, quote links, member role, deputies, Create band) say "Your band’s plan has no room for this." instead of a raw code or "Only band admins can do this".
- **Storage**: a refused upload on a band bucket is only a *possible* limit (the storage policy's error does not name it); the sheet opens only when the band's fresh entitlements confirm it is full.
- **Admins**: the limit, what is already there, "See your plan" (Settings → Plan) and "Not now". **Members**: "Ask your band admin about the plan" and OK. No prices and no web link in the prompt (the plan screen has those rules; never on iOS). **Second band**: the account wording, OK only.
- **Never over Stage / Live mode** (`.bw-stage`): the refusal is dropped there, the action's own message still says why.
- **No analytics event**: the app has no product analytics hook to send it to; not adding a provider for this.

Built in P3b (part 2), with these choices:

- **Analytics window** (`src/lib/analyticsWindow.ts`): with an `analytics_days` number, Analytics counts only the gigs inside the window; months wholly before it are dimmed, and a line says "Your plan shows the last {days} days. Older history is on Pro." Home's totals and the calendar are untouched (§4.3: a view, not a boundary).
- **The mark** (`branding` = 0 and the plans on, `madeWithMark`): "Made with BandWith" at the foot of quote and setlist PDFs; the client's quote page shows it as a link to bandwith.fun, decided on the server (**163**: `bw_band_shows_mark`, internal; `bw_quote_link_view` is 099 plus `made_with`).
- **Contracts and riders** already said "Generated with BandWith · date" before the plans: kept while the plans are off, and on a plan that has no branding; a plan that includes branding prints "Generated on date" (`bandWithFooter`).
- No "Remove the mark" link inside the PDF: the admin finds it on Settings → Plan.

Built in P3b (part 3, upgrade nudges; owner 2026-12-13, "Sì, costruisci gli avvisi di upgrade"):

- **The same sheet, two moments.** The heads-up (`src/lib/planNudge.ts`, `hit.near`) opens right after the action that used the month's last client event (a quote or contract reached the client: QuoteShareModal, ContractsView) or filled the band's storage past 90% (`uploadSongFile`). It shows once per band, limit and month (`bw-plan-nudge:<band>:<key>:<YYYY-MM>` on the device), to admins of a Free band only, with the plans on only (`limitFor` knows no limit while `plans_enforced` is off). It is never over Stage / Live (it waits and is not counted as shown), and a member never sees one. Admins get no heads-up: naming an admin is a choice already. The block at the limit is the sheet as before.
- **"Upgrade to Pro"**: with `plans_checkout` on (the entitlements' `checkout`, admins only), the admin's way to the plan reads "Upgrade to Pro" instead of "See your plan". It opens Settings → Plan, where buying happens under each store's rules (in-app purchase on iOS and Android, Paddle on the web). The trial button stays first, at a limit reached only (never in the heads-up).
- **No dead ends**:
  - "Make admin" over the admins limit opens the sheet instead of a disabled row;
  - storage full when accepting a suggested song (or moving its files) opens the sheet (`storageFullError(bandId)`);
  - the Analytics window line has a "See your plan" link for admins (`openPlanScreen`, the `bw:open-plan` event the sheet listens to).
- **Copy**:
  - second band: "No room for another Free band" + the real number from the refusal (2 at launch), not "One Free band per account";
  - "room for one admin" in the singular.

### 5.3 Before the switch: the beta notice (P3a)

While `plans_enforced` is off and `plan_settings.launch_notice` is set, admins see one dismissible card: plans arrive on a date, the founding offer applies to their band (computed server-side, §6). The date and wording come from the database, so the card can be turned on on the planned notice day without a release.

### 5.4 Launch checklist: limits, settings, switches

On 2026-12-13 production has **no `plan_limits` rows** and `plan_settings` holds only `billing_products`, `billing_sandbox` and `bandleader_band_cap`. A key with no row is unlimited, so turning `plans_enforced` on today would limit nothing, and with no `trial_days` the trial is never offered. Writing these rows is a **data change**: it needs the owner's explicit OK on launch day (no standing OK covers it). In order:

1. **Rows of `plan_limits`**, the public figures of `site/src/content/limits.ts` (the same ones the demo reads, `src/lib/demo/planRows.ts`):

   | plan | client_events_month | admins | storage_mb | analytics_days | branding | bands_as_admin |
   | --- | --- | --- | --- | --- | --- | --- |
   | free | 1 | 1 | 1024 | 30 | 0 | 2 |
   | pro | null | 3 | 10240 | null | null | null |
   | bandleader | null | 3 | 10240 | null | null | null |

   ```sql
   INSERT INTO public.plan_limits (plan, key, value) VALUES
     ('free','client_events_month',1), ('free','admins',1), ('free','storage_mb',1024),
     ('free','analytics_days',30), ('free','branding',0), ('free','bands_as_admin',2),
     ('pro','client_events_month',NULL), ('pro','admins',3), ('pro','storage_mb',10240),
     ('pro','analytics_days',NULL), ('pro','branding',NULL), ('pro','bands_as_admin',NULL),
     ('bandleader','client_events_month',NULL), ('bandleader','admins',3), ('bandleader','storage_mb',10240),
     ('bandleader','analytics_days',NULL), ('bandleader','branding',NULL), ('bandleader','bands_as_admin',NULL)
   ON CONFLICT (plan, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
   ```

2. **`plan_settings`**: `trial_days` = 14 (`LIMITS.trialDays`), and `grace_days`, the owner's number (§4.2; with none, past due keeps the plan until the provider cancels).
3. **Check before the switch** (read-only):
   - `SELECT plan, key, value FROM plan_limits ORDER BY 1, 2;` gives 18 rows that match the table;
   - `bw_band_entitlements` on a test band (GB Admin Band) with plans still off says `enforced: false`;
   - the site's pricing page says the same figures (`limits.ts`).
4. **Switches, together, on the owner's word** (§0.5 step 3): `plans_enforced`, `plans_trial`, `plans_checkout`, then the docs switch `plans`.
5. **After the switch**, on the test band only:
   - `bw_band_entitlements` returns the limits and `checkout: true` for the admin;
   - a second client event in the month opens the block with "Upgrade to Pro";
   - the heads-up showed once after the first.

   Never test on real bands.

## 6. Grants: trial, founding bands, partner band

All grants are `band_plans` rows with `source = 'grant'` or `'trial'`, so the app has one code path.

- **Trial** (P5): `bw_start_trial(band)` by an admin; refuses if `plans_trial` is off, if the caller's `profiles.trial_used_at` is set, or if the band already had a plan. Length from `plan_settings`. No card. Offered on the plan screen and on the first limit prompt.
- **Founding bands** (P5): a SQL function `bw_founding_candidates()` returns the bands that qualify (rules from the pricing decision: created before launch, enough members, recent gig or rehearsal). It is **run as a report first** and shown to the user; the grant is applied by a separate statement only with the user's OK, on launch day, with `grant_reason = 'founding'` and `grant_until` from `plan_settings`. The founding price lock is a Paddle price ID attached to the band's checkout (§9), not a database price.
- **Partner band (Mirage Music)**: `grant_reason = 'partner'`, `grant_until = NULL` (forever). Applied by hand, when the user says it is ready. Not counted as a paying band in reports.
- **Ending a grant** (founding window over, no subscription): the band falls to Free with the over-limit rules (§4.2). The app warns the payer before the end (in-app card + push + email through the existing templates, user-approved before deploy).

Built in P5 (migration 164), with these choices:

- **Trial**: `bw_trial_offer(band)` / `bw_start_trial(band)`. Pro, for `plan_settings.trial_days` (a number, 1–90), only while `plans_trial` is on; an admin, once per account (`plan_trials`), never on a band that already had a `band_plans` row. Refusals `BW_TRIAL:not_admin | off | used | band_had_plan`. The app offers it on Settings → Plan and as the first button of an admin's limit prompt. No card, no price.
- **Founding report**: `bw_founding_candidates()` reads `plan_settings.founding_rules` (`{"launch_date", "min_members", "active_days"}`) and lists the bands created before the launch with enough active members and a gig or rehearsal (not cancelled) in the days before it, leaving out bands that already have a plan row (the partner band, earlier grants). Service role / SQL only; no rules = no rows. Dry run on 2026-11-19 with the rules written only inside the transaction: 2 bands.
- **Applying the founding grant** (by hand, on launch day, only with the user's OK, after reading the report):

  ```sql
  INSERT INTO public.band_plans (band_id, plan, source, status, grant_reason, grant_until)
  SELECT c.band_id, 'pro', 'grant', 'active', 'founding',
         (SELECT (s.value #>> '{}')::timestamptz FROM public.plan_settings s WHERE s.key = 'founding_window_end')
    FROM public.bw_founding_candidates() c
  ON CONFLICT (band_id) DO NOTHING;
  ```

- **Partner band** (by hand, when the user says so): `INSERT INTO public.band_plans (band_id, plan, source, status, grant_reason) VALUES ('<band id>', 'pro', 'grant', 'active', 'partner');` (no `grant_until` = forever).
- **Before the end**: a card on Home for the admins in the last 7 days of a trial or a grant (`PlanEndingCard`, dismissed per band and date), and a daily job (`bw-plan-ending-notices`, 08:10 UTC) that leaves an inbox note to each admin 7 days and 1 day before, in their language, once each, only while `plans_enforced` is on.
- **Not yet**: the push for that note (the push dispatcher `bw_trg_dispatch_push` would need `system/plan_ending` added; a one-line change, kept for the release candidate) and the email (needs the user's approval of the template first).

Built in L6 (migration 220), replacing 164's report and the two hand-written statements above:

- **Rules**: `plan_settings.founding_rules` = `{"launch_date": "YYYY-MM-DD", "window_months": n, "exclude_band_ids": [...], "partner_band_ids": [...]}`, written by hand in the database (never in this repository). The launch day starts at midnight in New York. No rules = no candidates and no grant. Since 313, `"free_months": "all"` also gives Pro free for the same months, without the founding price, to the bands of everyone who had an account before the launch.
- **Report** `bw_founding_candidates()` (service role): every band created before the launch with at least one `events` row created before it, not excluded, plus the partner bands; with members, first event, events before the launch, current plan.
- **Grant** `bw_founding_grant()` (service role, launch day, with the owner's OK after the report; idempotent): `plan_founders` gets one row per band (`founding` with `window_until` = launch + window, or `partner`); `band_plans` gets the Pro grant (`founding` until the window's end, `partner` forever) unless the band already pays or holds a live grant. Returns the counts. `BW_FOUNDING_RULES_MISSING` without the rules.
- **Price kept**: `billing_accounts.founding` is set by checkout (L7) when a plan is bought at the founding price inside the window; the band keeps it while that account is active, trialing or past due. `plan_founders.ended_at` ends it by hand.
- **App**: `bw_founder_status(band)` (admins only) → `{founder, partner, window_until, bandleader_founder}`; Settings → Plan shows a "Founding band" note to admins (`src/lib/founding.ts`). No prices in the app or the repository: checkout (L7) picks the founder offering.
- **Owner data before launch** (database only): the launch date, `window_months` = 3, the test bands' ids in `exclude_band_ids`, the partner band's id in `partner_band_ids`.
- **Owner decisions (2026-12-06)**: no minimum of members (the rule above). `exclude_band_ids` holds the test bands and one more beta band the owner took out of the founders; `partner_band_ids` holds the partner band. Bands are named only in the database (this repository is public); the report must match these decisions when `founding_rules` is written at launch, with the owner's go.

## 7. Old app versions and the minimum version

Server enforcement means an old build **cannot** get Pro for free: the limit is checked in the database. What an old build lacks is the explanation (no plan screen, no prompt; at best the plain-English `HINT`). So the minimum version is about clarity, not security.

### 7.1 Minimum version (P4, migration 162)

- `app_versions (platform, min_version, latest_version, store_url, message_key)` for `ios`, `android`, `web`; read by anon RPC `bw_app_version(platform)` (it must work before sign-in).
- `src/lib/minVersion.ts` (pure): compare with `compareVersions` from `androidUpdate.ts`; returns `ok`, `soft` (newer exists) or `blocked` (below `min_version`).
- **Blocked** shows a full-screen, translated "Update BandWith" with one button. Data is not touched; signing out still works.
  - **Android**: the button runs the existing in-app APK installer (`ApkUpdatePlugin`), forced mode.
  - **iOS (TestFlight)**: opens TestFlight (`itms-beta://`), later the App Store page.
  - **Web**: reloads. A long-open tab checks `bw_app_version('web')` on resume against the build's own version (stamped at build time), and reloads at the next safe moment (never during Live mode).
- Checked at start and on resume, at most every 6 hours, cached on the device; offline never blocks.

Built in P4, with these choices:

- **What is compared**: iOS the build number (`CFBundleVersion`, e.g. `202611172157`), Android the version name (`1.0.8`), the web the bundle's build stamp (`yyyymmddhhmm` UTC, `VITE_WEB_BUILD` from `vite.config.ts`, overridable with `BW_WEB_BUILD`). Versions must match `^[0-9]+(\.[0-9]+)*$`; the store URL must start with `https://`, `itms-beta://` or `itms-apps://` (checks in 162).
- **Only a fresh answer blocks**: the screen needs a server answer from this session; a cached or failed check never blocks, so a gig with no signal is never stopped.
- **Live mode first**: while Stage / Live mode is on screen (`.bw-stage`) nothing is shown; it is checked again every 15 s.
- **The web reloads once on its own** per minimum (sessionStorage), then shows the screen with **Reload**.
- **iOS**: "Open TestFlight" while `store_url` is empty or not `https://`, "Update" with the App Store page later. **Android**: the in-app installer when it finds the update, otherwise the fixed latest-APK link.
- The app underneath is `inert` and hidden from screen readers while the screen is up; **Sign out** stays.
- Rows are written by hand (SQL) on the day; the table starts empty, so nothing changes until then.

### 7.2 What to set on 1 January

- `min_version` for iOS and Android = the plans-off release (the mid-December build). Builds older than that are the ones that cannot show the block screen either; they keep working, hit server limits with the plain `HINT`, and Android ones still get the existing update offer.
- Push to testers on the notice day: "Update before 1 January".
- Revokes or column changes that would break old builds still wait for every build to update (the 119 rule).

## 8. Store rules: Apple and Google (superseded by §0.5)

> 2026-12-05: in-app purchase in the app (Apple IAP, Google Play Billing) and Paddle on the web and the GitHub APK, unified by RevenueCat (§0.5). The analysis below is kept for the record.

### 8.1 Apple, as of 2026-11-18

- **3.1.1**: features or subscriptions unlocked **in the app** must use in-app purchase (IAP).
- **3.1.3(b) Multiplatform services**: a subscription bought on the web may be used in the iOS app **provided it is also available as IAP**. BandWith is not a "reader" app (3.1.3(a) is for magazines, books, music, video), so the reader-app exemption does not apply.
- **United States storefront**: since the April 2025 Epic v. Apple injunction, apps may show buttons and links to web purchase, and Apple charges **0%** on them today. The Ninth Circuit allowed a "reasonable" commission in principle; the district court has not set one, Apple has proposed rates, and the Supreme Court has the contempt question. **This can change during 2027.**
- **European Union storefronts** (new terms, effective 2026-10-01): developers pick IAP, alternative in-app payment, link-out to the web, or a mix, and keep the choice for 12 months. **IAP is no longer required alongside the others.** Commission: IAP 26% (15% in the Small Business Program, and for subscriptions after the first year), alternative processing 20% (10%), **link-out 15% (10% in the Small Business Program)**. Link-out needs the external purchase entitlement and Apple's reporting.
- **Rest of the world**: IAP only; no links or prices pointing to the web.
- **Small Business Program** (under $1M a year): IAP 15% outside the EU.
- **TestFlight**: purchases in TestFlight are sandbox only (free). Real sales on iOS need the App Store release, which is not planned yet.

### 8.2 Options for iOS

| Option | What iOS users see | Cost on iOS sales | Work | Risk |
| --- | --- | --- | --- | --- |
| **A. No sales on iOS until the App Store, then IAP at the same price** (recommended) | Now: the plan, the limits and the usage; no prices, no buy button, no link or hint to the web. The admin's prompt names the limit only. At App Store launch: IAP for Pro and Maestro + on the US storefront a link to the web | IAP 15% (Small Business); US web link 0% today | now: none; at App Store launch: StoreKit 2 + App Store Server Notifications v2 → `band_plans` (~1 day wall-clock) | low; the IAP margin is lower but still fine (pricing doc) |
| B. Web link-out where allowed (US + EU), no IAP | admin sees a link to the web in US/EU; nothing elsewhere | US 0% (may change), EU 10% + reporting; rest of world: cannot sell | per-storefront logic, EU entitlement, reporting | Apple review outside US/EU; US rate may change; non-EU/US admins stuck on iOS |
| C. IAP only on iOS from the start | same as A, but needs the App Store now | 15% | StoreKit now, App Store listing now | App Store submission is not wanted yet |

**Decided by the user on 2026-11-18: A.** It matches the 2026-11-18 pricing decision (Paddle on the web, iOS without prices until the App Store, then IAP at the same price). For the testers on TestFlight on 1 January, the admin who wants Pro pays on the web (from a computer, Android, or the iPhone's browser); the iOS app then shows Pro because the plan is on the band.

### 8.3 Google

- Android ships as an **APK outside Google Play** (GitHub releases). Play's billing rules do not apply: the app may open `app.bandwith.fun/plans` in the browser and show prices. No fee beyond Paddle's.
- If the app moves to Google Play later: since 2026-06-30 (EEA, UK, US, first $1M a year) Play Billing for subscriptions is 15% (10% service + 5% billing), alternative billing or external links 10%. **Recommendation then: external link to Paddle (10%).**
- Android developer verification for sideloaded apps reaches other countries in 2027: the APK will need registering in the Android Developer Console. Not a plans issue, but a release one.

## 9. Paddle integration (P6, after the VAT number and Paddle verification)

- **Model**: Paddle Billing as merchant of record. Products `pro` and `maestro`, prices monthly/yearly + founding prices, all created in the Paddle dashboard by the user (sandbox first). Price IDs go into `plan_settings`, not into code.
- **Checkout**: web only, `app.bandwith.fun/plans`, Paddle.js overlay. `customData = { band_id, payer_user_id, billing_account_id? }` set by a small Edge Function `paddle-checkout` that checks the caller is an admin of the band, the band is not already paid, `plans_checkout` is on, and returns the transaction to open. The Android app opens this page in the browser; iOS does not link to it (§8).
- **Webhook**: Edge Function `paddle-webhook` (`--no-verify-jwt`), verifies the `Paddle-Signature` header (`ts=…;h1=…`; HMAC-SHA256 of `ts:raw_body` with the destination's secret; Paddle's default timestamp tolerance of 5 seconds; more than one `h1` during secret rotation), stores the event in `billing_events` (unique `event_id`, so retries are no-ops), then applies it:
  - `subscription.created / activated / updated / resumed` → `billing_accounts` + `band_plans` (plan from the price ID, status, period end);
  - `subscription.past_due / paused / canceled` → status, grace;
  - `transaction.completed / payment_failed` → recorded for the payer's history;
  - `adjustment.created` (refund, chargeback) → recorded; a full refund ends the plan. Paddle keeps the subscription running unless it is canceled too: until then it is known as refunded (347), the payer can't buy a second one, and the owner's evening email keeps it.
  Out-of-order events are resolved by `occurred_at`; the newest wins.
- **Customer portal**: `paddle-portal` returns a Paddle customer-portal session URL for the payer (cancel, change card, invoices). No billing UI of our own.
- **Test mode**: Paddle sandbox (separate API key and webhook secret in Supabase secrets with a `_SANDBOX` suffix; `Paddle.Environment.set('sandbox')` when the build or the switch says so). Sandbox test cards and Paddle's webhook simulator. Recorded, scrubbed events in `supabase/functions/paddle-webhook/fixtures/` and a `scripts/paddle-replay.sh` that posts them signed with a test secret to `supabase functions serve`.
- **Demo adapter**: in demo mode the plans page shows a fake checkout that writes `band_plans` locally, so e2e and XState run without Paddle.
- **Kill switch**: `plans_checkout` off hides every buy button and makes `paddle-checkout` refuse; the webhook keeps processing. `plans_enforced` off returns everyone to unlimited instantly (the emergency brake if enforcement misbehaves).
- **Ops**: a daily reconciliation job compares Paddle subscriptions with `band_plans` and reports differences (same pattern as B7 in the payments plan).

Built in L7 (migration 224, functions `paddle-webhook`, `revenuecat-webhook`, `paddle-checkout`, `paddle-portal`):

- **One writer**: `bw_billing_apply(provider, event, sandbox)` (service role). Each webhook checks its provider (Paddle-Signature with the destination secret; RevenueCat's Authorization value), turns the event into one shape (`supabase/functions/_shared/billing.ts`) and calls it. Every event is stored once in `billing_events`; a late event (older than the account's last) is skipped; payments and refunds are recorded only.
- **Pro** writes the band's row (`source` = paddle/apple/google), never over another payer's live paid plan (flagged `band_paid_by_other` for a refund) and never with an ended subscription over a live grant. A subscription keeps the band it was bought for. **Bandleader** re-runs the coverage (222).
- **Founding price** (`billing_accounts.founding`): kept once given; given only when the founding status (220) allowed it at the time of the event. A founder price bought without it is applied and flagged (`founder_price_without_founder_status`).
- **Checkout**: `bw_checkout_offer(band, plan)` (signed-in admins) says whether the caller may buy and at which offering; `paddle-checkout` picks the price id from `plan_settings.billing_products` and returns what Paddle.js opens. The app shows "Choose Pro" / "Choose Bandleader" (monthly, yearly) on the web only; Paddle's overlay shows the price and taxes. `paddle-portal` gives the payer Paddle's portal ("Manage billing").
- **Sandbox**: while `PADDLE_ENV` is not `production` (and for RevenueCat's SANDBOX events), events and checkouts touch only `plan_settings.billing_sandbox` (`{"band_ids": [...], "user_ids": [...]}`); everything else is recorded and refused. The listed test band can check out while `plans_checkout` is off.
- **Owner setup** (secrets and settings, never in the repository): `PADDLE_ENV`, `PADDLE_API_KEY_SANDBOX`, `PADDLE_CLIENT_TOKEN_SANDBOX`, `PADDLE_WEBHOOK_SECRET_SANDBOX`, `REVENUECAT_WEBHOOK_AUTH`, `REVENUECAT_API_KEY` (v2 secret key, Customer information read only: a `TRANSFER` carries no product, so the webhook reads the receiving customer's subscriptions and applies them to the new payer and their `band_id`) and `REVENUECAT_PROJECT_ID`; `plan_settings.billing_products` (`{"<sku>": {"plan", "offering", "period", "paddle_price_id"}}`) and `billing_sandbox`.
- **Apple**: one subscription group allows one live subscription per Apple ID, so a person who pays Pro for a second band in the iOS app does it through Bandleader or on the web (L7b: the app sends them to Manage subscription).

Built in L7b (migration 225; `@revenuecat/purchases-capacitor`, `src/lib/storePurchase.ts`):

- **Where**: the iOS app buys through the App Store, the Android app through Google Play, when the build has its RevenueCat public key (`VITE_REVENUECAT_IOS_KEY`, `VITE_REVENUECAT_ANDROID_KEY`, local `.env.production`, never in the repository). Without a key the iOS app shows no buy button and the Android app keeps the link to the web; the demo uses its local adapter (`bw_demo_checkout`) on every platform.
- **Same decision as the web**: `bw_checkout_offer` says whether this admin may buy and at which offering. The app picks the RevenueCat offering `default` (standard) or `founder`, then the package (`$rc_monthly`, `$rc_annual`, `bandleader_monthly`, `bandleader_annual`); product ids are the skus of `billing_products`. The buttons show the store's own price string, in the buyer's currency; no price is in the code.
- **Who and which band**: RevenueCat's app user id is the payer's user id; `band_id` is set as a subscriber attribute right before the purchase. `revenuecat-webhook` reads both and calls `bw_billing_apply` like Paddle does.
- **Store rules on the screen**: auto-renew text, Terms of Service and Privacy Policy, Restore purchases; the payer's "Manage subscription" opens StoreKit's own Manage subscriptions sheet on iOS (it lists TestFlight and sandbox subscriptions, which the App Store account page leaves out; the page stays the fallback) and Google Play's subscriptions page on Android; the plan is read again when the sheet closes. A cancelled purchase is no error; a pending one (Ask to Buy, slow card) says the plan starts when the store confirms.
- **Apple, one subscription per account**: if the account already has a BandWith subscription in the App Store, the app sends it to Manage subscription instead of buying a second one, which Apple would turn into a change of the first. Changing plan inside the App Store keeps the same subscription (migration 225): Pro → Bandleader applies at once (`PRODUCT_CHANGE` to a higher plan, and the `RENEWAL` that follows); Bandleader → Pro and monthly ↔ yearly apply at the renewal, whose `RENEWAL` carries the new product. Back on Pro, the subscription keeps its own band (or, bought as Bandleader, the band attribute when its payer runs it, else the first band it covered) and its other bands are released at once. Play changes are not offered by the app (a second band is a second subscription there).
- **SDK version**: pinned to 14.2.0. 15.x needs `PurchasesHybridCommon` 21.x, which the CocoaPods trunk does not carry; moving to 15.x means moving the iOS app to Swift Package Manager.
- **Test Store**: the webhook reads only App Store and Play events (`store` = `APP_STORE` / `PLAY_STORE`), so a purchase in RevenueCat's Test Store shows the sheet but writes no plan. Real sandbox tests need the App Store / Play products (owner setup).

## 10. Phases and PRs

> 2026-12-05: P1–P5 are built (switched off). The remaining work follows §0.6.

Every PR: failing-first tests, the 5 required CI checks green, merged after checks, **no `[deploy]`**. Migrations applied by hand only after the dry run and the user's OK. Each phase ends at "merged + applied"; the release is separate (§11).

| Phase | PR content | Tests written first | Depends on |
| --- | --- | --- | --- |
| **P1 Data + read path** | migration 160 (tables, empty), `bw_band_entitlements`, switches rows absent (= off), `src/lib/plans.ts`, `usePlan.ts`, demo adapter | vitest: `resolvePlan` table (free, pro, trial active/ended, grant forever/ended, past_due in/after grace, maestro member band), `limitFor`, enforced off = unlimited; static migration guards (no `INSERT INTO plan_limits` in any migration, no grants); `columnGrants.test.ts` unchanged | #207 merged |
| **P2 Server guards** | migration 161: `bw_plan_guard`, triggers and policy of §4.1, `band_usage` counters + backfill | SQL dry run (rollback) per limit, enforced off and on; static guard that every trigger calls `bw_plan_guard`; vitest for the error mapping `BW_PLAN_LIMIT:<key>` | P1 |
| **P3a Plan screen** | Settings → Plan, launch-notice card, `IS_BETA` read from the server, `sub_tier` no longer read (column kept), `canCoManage` from the band plan | vitest components; e2e `plans.spec.ts` @smoke on 10 profiles (admin/member, enforced off and on via demo); XState model `band-plan` (free → trial → free; free → pro → past_due → pro / free; grant → free) | P1 |
| **P3b Limit prompts** | every prompt of §5.2, the mark on PDFs and client page, analytics window | e2e: each limit as admin and member, draft saved after refusal, prompts absent on Stage/Live; axe; i18n keys; Duo postures | P2, P3a |
| **P4 Minimum version** | migration 162 `app_versions` + `bw_app_version`, `minVersion.ts`, block screen, Android forced update, iOS TestFlight link, web reload | vitest `minVersion` table; e2e block screen on 10 profiles; Maestro (native) for the Android forced update and the iOS button | none (can run in parallel with P2/P3, files disjoint) |
| **P5 Grants** | `bw_start_trial`, `bw_founding_candidates` (report), partner grant procedure, grant-end warnings (in-app + push text; email template only after the user approves it) | SQL dry runs; vitest for grant states; e2e trial start | P2 |
| *Release candidate (plans off)* | emulator gate, Academy + both handbooks, crawler | §11 | P1–P5 |
| **P6 Paddle** | `paddle-checkout`, `paddle-webhook`, `paddle-portal`, web `/plans` page, fixtures + replay, reconciliation job | Deno: signature (valid, tampered, wrong secret, old timestamp), idempotency (same event ×10 in parallel = one effect), out-of-order, every event type → expected row; e2e with the demo adapter | VAT number + Paddle sandbox account; P1–P5 |
| **P7 iOS IAP** (only at App Store submission) | StoreKit 2 subscriptions, App Store Server Notifications v2 → `band_plans` (`source = 'apple'`), restore purchases, US web link | Deno: notification signature (JWS) and states; Maestro on the iOS sim with a StoreKit config file | App Store submission decided |

**P6 needs no native release**: checkout and portal are web pages and Edge Functions. It ships with a web deploy and a function deploy, both on the user's word.

## 11. Testing and the release gate

The rules of `next-big-updates.md` §8 apply unchanged (failing-first, 10 device profiles, XState in the required "E2E lifecycles" check, Maestro for native-only paths, axe, 6 languages, Academy then both handbook PDFs, crawler re-run). Additions for plans:

- **Enforced off must equal today.** e2e runs every existing spec with `plans_enforced` off; the plans-off release must be indistinguishable from the beta, except the Settings → Plan entry and the notice card.
- **Enforced on, in demo.** The demo adapter flips the switch locally, so the full limit matrix runs in CI without touching production.
- **Server matrix.** The rollback dry runs of §4.4 are pasted in each server PR.
- **Emulator gate at the release candidate**: `scripts/emulator-check.sh` on the exact commit + `--duo-ok`; on the iPhone, iPad, Android emulator and Duo sim, each prompt and the plan screen in every posture, with enforced off and with enforced on (demo). The block screen on iOS and Android.
- **Launch-day drill (before 1 January, in a rollback transaction and then for real on the user's own test band)**: flip on, hit a limit from an old build and from the new build, start a trial, flip off again.

## 12. Timeline to mid-December and 1 January

> 2026-12-05: superseded by §0.6–§0.7. The launch is the day a payment path works.

Wall-clock, with the pace seen so far (A1b: about 20 minutes of coding and 20 minutes of CI). A typical PR here is 30–90 minutes of coding plus about 20 minutes of CI, plus the migration dry run and the user's OK where there is a migration. The user's answers and OKs are the slowest part.

| When | What |
| --- | --- |
| 18 Nov | This plan merged |
| 18–19 Nov | Rehearsal A2–A4 finishing (parallel session) |
| from ~19–20 Nov, on the user's go | P1 → P2 → P3a → P3b, P4 in parallel, P5 (about 6–8 PRs, ~1.5–2 working days of wall-clock including CI; migrations 160–162 applied after the user's OK) |
| ~24–27 Nov | Release candidate with plans off: emulator gate, Academy, handbooks (~half a day plus fixes) |
| early Dec | Planned notice to beta bands (the card of §5.3 switched on from the database; email on the user's OK) |
| by mid-Dec | **Release by the user**: web deploy, APK, TestFlight. About two weeks for testers to update |
| after release | Deposit tweaks (payments plan) |
| as soon as VAT + Paddle sandbox exist | P6 Paddle in sandbox (~half a day + sandbox runs), then live keys after verification; web + functions deploy on the user's word |
| before 1 Jan | Founding report shown to the user; launch-day drill |
| **1 Jan** | With the user's confirmation: founding and partner grants applied, `min_version` raised, `plans_enforced` on, `plans_trial` on, `plans_checkout` on if Paddle is live |

Slack: about two weeks before mid-December (A2–A4 end earlier than first planned, so the build can start as soon as the rehearsal session is done and the user says go). The risk is outside the code: VAT number and Paddle verification (§13, decision 2).

## 13. Decisions for the user

1. ~~**iOS sales (§8.2)**~~ **Decided 2026-11-18: A.** No sales, prices or web links on iOS while on TestFlight; IAP at the same price (plus the US web link) when the App Store submission is decided (P7).
2. ~~**If Paddle is not live on 1 January**~~ **Decided 2026-11-18:** switch the limits on anyway (founding bands have their free months, new bands get the trial); `plans_checkout` is turned on the day Paddle is verified.
3. ~~**Admins over the limit after a downgrade (§4.2)**~~ **Decided 2026-11-18:** after the grace period only the payer (or the band creator) stays admin; the others become members, warned before.
4. ~~**Minimum version on 1 January (§7.2)**~~ **Decided 2026-11-18:** block builds older than the mid-December release, with an "Update" button.
5. **Google Play**: ~~stay APK-only~~ **Decided 2026-12-05:** Play builds use Google Play Billing through RevenueCat; the GitHub APK keeps Paddle on the web (§0.5).
6. **Decided 2026-12-05:** Maestro becomes Bandleader; agency mode out; Gig Pass after launch; one client-event key; deputies, templates and gear unlimited; Regia for a member; founding rule of §0.4; limits only with checkout; trial on our server (§0).

## 14. Sources checked (2026-11-18)

- Apple App Review Guidelines 3.1.1, 3.1.1(a), 3.1.3(a), 3.1.3(b): https://developer.apple.com/app-store/review/guidelines/
- Apple, changes for apps in the EU (2026-08-18; IAP 26%/15%, alternative processing 20%/10%, link-out 15%/10%, choice kept 12 months): https://www.apple.com/newsroom/2026/08/apple-announces-changes-for-apps-in-the-european-union/
- Apple Small Business Program: https://developer.apple.com/app-store/small-business-program/
- Epic v. Apple, US link-outs (0% since April 2025; commission to be set by the district court; Supreme Court review): https://www.macrumors.com/2026/06/30/apple-epic-games-supreme-court/, https://9to5mac.com/2026/05/06/supreme-court-rejects-apples-stay-request-epic-games-case-to-head-back-to-district-court/, https://macdailynews.com/2026/08/14/u-s-supreme-court-clears-path-for-app-store-commission-showdown-as-apple-must-defend-its-rates-in-lower-court/
- Google Play service fees from 2026-06-30: https://support.google.com/googleplay/android-developer/answer/112622, https://support.google.com/googleplay/android-developer/answer/17161464
- Android developer verification: https://android-developers.googleblog.com/2026/06/android-developer-verification.html
- Paddle Billing webhooks and signature verification: https://developer.paddle.com/webhooks/signature-verification
- Paddle sandbox: https://developer.paddle.com/build/tools/sandbox
