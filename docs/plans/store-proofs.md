# Paid plans: proving purchase, renewal, cancel, refund and restore

Feedback 12-20 #173. Before `plans_checkout` is turned on (1 January, only with
the owner's OK), each way to pay is tried once on the owner's **test band**
(the band in `plan_settings.billing_sandbox`), with test money only. Nothing
here sells anything: with `PADDLE_ENV` not `production`, and for the stores'
sandbox purchases, the server applies events only to the listed test band and
records the rest (`sandbox_not_listed`).

After each step, run the read-only check and read its row:

```bash
npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/billing_proofs.sql
```

`seen = true` is the proof. `notes` lists any error the server recorded
(`band_paid_by_other`, `sandbox_not_listed`, …): it must be empty or expected.
In the app, **Settings › Plan** on the test band must read the same plan.

## What the owner sets up (once, outside the repository)

| Where | What |
|---|---|
| Paddle sandbox (sandbox-vendors.paddle.com) | Products and prices (monthly, yearly, founding monthly, founding yearly, for Pro and Bandleader); a notification destination to `…/functions/v1/paddle-webhook` with `subscription.*`, `transaction.completed`, `adjustment.created`, `adjustment.updated` |
| Supabase › Edge Functions › Secrets | `PADDLE_ENV=sandbox`, `PADDLE_API_KEY_SANDBOX`, `PADDLE_CLIENT_TOKEN_SANDBOX`, `PADDLE_WEBHOOK_SECRET_SANDBOX`, `REVENUECAT_WEBHOOK_AUTH`, `REVENUECAT_API_KEY`, `REVENUECAT_PROJECT_ID` |
| Database (SQL editor, by hand) | `plan_settings.billing_products` (each SKU with its plan, offering, period and Paddle price id) and `plan_settings.billing_sandbox` (`{"band_ids": [<test band>], "user_ids": [<owner>, <second test account>]}`); the second account is an admin of the test band, for the restore step |
| App Store Connect › Users and Access › Sandbox | A sandbox Apple Account; on the iPhone, Settings › App Store › Sandbox Account |
| Google Play Console › Settings › License testing | The tester's Google account; install the app from the internal testing track |
| RevenueCat | Webhook to `…/functions/v1/revenuecat-webhook` with the `Authorization` value above; the App Store and Play products mapped to the SKUs |

## The steps, on each of web, iPhone and Android

| # | Step | Web (Paddle sandbox) | iPhone (TestFlight, sandbox account) | Android (internal testing, license tester) |
|---|---|---|---|---|
| 1 | Purchase | Settings › Plan › Monthly; pay with Paddle's test card | Settings › Plan › Monthly; confirm with the sandbox account | Settings › Plan › Monthly; the test card "always approves" |
| 2 | Renewal | Paddle sandbox › Developer tools › Simulations › a renewal to the webhook (or wait a cycle) | Sandbox renews monthly plans every 5 minutes | Test subscriptions renew every 5 minutes |
| 3 | Cancel | Settings › Plan › Manage billing › Cancel | Settings › Plan › Manage subscription › Cancel | Settings › Plan › Manage subscription › Cancel |
| 4 | Refund | Paddle sandbox › the transaction › Refund (full) | Apple's sandbox has no refund button: the server side is proven by the recorded-event tests (CANCELLATION by customer support); the first real refund is watched with this query | Play Console › Order management › Refund and revoke |
| 5 | Restore | — (the subscription lives on the Paddle customer) | On a second test account that is also an admin of the test band: Settings › Plan › Restore purchases moves it (TRANSFER). The same account restoring sends no TRANSFER | Same, on a second test account that is also an admin of the test band |

A founding band (12-20 #174) repeats step 1 with the founding window open: the
plan screen says the first payment is today, the account is saved with the
founding price, and a refund inside the window gives the band back its free
months.

When every row reads `true` (Paddle's restore reads empty; Apple's refund stays
`false` in the sandbox, see step 4), the hub tells the
owner; turning `plans_checkout` on stays the owner's call.

## App Review: the review window (311)

App Review may sign up with a new account instead of the review login. With
`plan_settings.ios_review_window` = `{"since": "<date, time and zone>", "until": "<the same>"}`
a band made since then sees the App Store sandbox purchases, in the iPhone and
iPad app only, and Apple's sandbox events for it are accepted. Missing, over or
malformed = closed. The owner opens it by hand before a review.

- All four products show with one band: Bandleader, which needs two bands everywhere
  else, is offered in the window to someone whose bands are all new (or the listed test
  band, for the listed accounts).
- **Close it before the version is released** (release: manual, and always set
  `until`): the server can't tell a customer's App Store app from the reviewer's,
  and there a purchase is a real payment.
- TestFlight testers can't be told apart either: one who makes a band in the window
  sees the same buttons and can make free test purchases.
- The read-only check above leaves these purchases out: they prove nothing about
  the test band.
- Closing it: the row goes, or `until` passes. Renewals of the review purchases are
  then only recorded, a sandbox Bandleader stops covering at the next daily sync, a
  sandbox Pro ends with its period and the days of grace.
