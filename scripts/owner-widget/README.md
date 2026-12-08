# Owner stats widget

A private counter on the owner's home screen: new sign-ups and bands, the
totals since the start, active users and bands, who comes back, the app's
errors, beta seats and waitlist, Live this week, and plan limit warnings
(Resend emails of the billing month, Supabase egress as 30-day users).

| Piece | Where |
| --- | --- |
| Edge function (read-only, token-gated, 60 s cache) | `supabase/functions/owner-stats/index.ts` |
| Its rules (NY days, test exclusion, limit levels, Resend plan and month, token) | `supabase/functions/_shared/owner-stats.ts` |
| Tests | `src/lib/__tests__/ownerStats.test.ts`, `scripts/owner-widget/owner-widget.test.ts` |
| iPhone widget (Scriptable; small, medium, large, extra large) | `scripts/owner-widget/bandwith-stats-ios.js` |
| Android widget (HTTP Shortcuts) | `scripts/owner-widget/bandwith-stats-android.js` |
| Owner's Mac helper (token, URL, QR, check) | `scripts/owner-widget/owner-stats.sh` |
| Install guide (Italian, for the owner) | `scripts/owner-widget/GUIDA.md` |

**Android choice:** HTTP Shortcuts. It is free and open source, sends the
token in a header (never in the URL), runs on a repeating schedule and has a
home-screen widget that shows a variable's text. KWGT's free version can't
send headers or import presets, and a web page widget would put the token in
a URL.

## Widget layout (v4, 11-30)

B · Ink. One padding (16 pt) and one gap (8 pt); no fixed widths, so the
same script fits an iPhone, the Duo closed and open, and an iPad. Deltas are
words ("+1 vs ieri", "come ieri"), never "=".

- **Small:** sign-ups and bands today, the last 7 days in a line (as in v3).
- **Medium:** sign-ups and bands today; beside them the last 7 days and the
  total since the start; activation and bands at risk in a line at the foot.
- **Large:** the same top; 14-day bars (zero days are the baseline only) with
  the 30-day sign-ups; nine labelled cards in three rows: people (in a band,
  active 7 d, users 30 d against the limit), new people (activated, came
  back, app errors: red when there are some), bands (active of the total, at
  risk, Live this week). Beta seats and emails moved to the detail.
- **Extra large (v4.1, iOS 27's 4 × 6 size):** the large one with a spacer
  between every block, then beta seats, 30-day users and the month's emails as bars
  (lime, their limit colour from 70%), then the best day. The 30-day users
  are a bar here, so their card is the open invitations instead. `layoutFor`
  picks the drawing: `small`, `medium` and `large` as iOS says; any other
  home-screen size is the tall one, except `extraLarge` on an iPad (wide, as
  high as the large one), which gets the large drawing. Until v4.1 an unknown
  size fell back to the medium drawing, half empty in a tall box. Scriptable's
  name for the new size was not checked on a device: a word in the widget's
  Parameter field (`alto`, `grande`, `medio`, `piccolo`) wins over iOS. The
  layout was checked in an HTML mock at 328 × 540 pt (the open Duo, measured
  from the owner's screenshot) and 321 × 500 pt, not in Scriptable.
- **Android:** HTTP Shortcuts' variable widget has a fixed text size (only
  background colour and a static title can be set), so 5 short labelled
  lines, the totals among them. Not seen on a device: if the fifth line is
  cut, the widget is made one row taller.
- **Detail (tap):** everything, grouped into sections (v4: totals, active
  users, who comes back, app errors).

A layout change alone needs no deploy: re-paste the scripts
(`owner-stats.sh copy-ios`, `copy-android`). v4 also adds fields to the
answer, so the function is deployed first; a script pasted before that shows
dashes for the new numbers, and a v3 script keeps working with the new answer.

**v4.2 (11-30), Resend Pro:** the email limit is the Resend billing month
(50,000, from the 27th, 00:00 UTC) instead of 24 h against 100. The answer
gains `limits.email_month` and `emails_24h` (information only);
`limits.email_24h` stays, always `{ used: null, limit: null, level:
"unknown" }`, so a script before v4.2 shows "Email 24 h: – su 100, n/d" (its
own fallback for the limit), never a monthly number under a 24 h label. Its
dot follows `limits.level`, which already counts the month. Re-paste the
iPhone script to see the month; the Android text only shows the dot and needs
no re-paste. `scripts/owner-widget/legacy/` keeps the v4.1 script for that test.

## The answer

`GET /functions/v1/owner-stats` with `x-owner-token: <token>` (or
`Authorization: Bearer <token>`) → JSON, aggregate counts only. The one
exception (owner's decision, 11-29) is the **names of bands at risk**: band
names only, never people, emails or ids.

```json
{
  "v": 1, "generated_at": "…", "tz": "America/New_York", "today": "2026-11-29",
  "signups": { "today": 3, "yesterday": 4, "yesterday_by_now": 2, "d7": 14, "d30": 52, "series14": [ … ], "record_today": false, "best_day": { "day": "2026-11-27", "count": 7 } },
  "bands":   { "today": 1, "yesterday": 0, "yesterday_by_now": 0, "d7": 4, "d30": 15, "series14": [ … ] },
  "active_bands_7d": 9,
  "activation_48h": { "activated": 5, "signups": 14 },
  "at_risk": { "count": 2, "names": ["Alpha Quiet", "Zebra Quiet"] },
  "sources_7d": { "languages": { "en": 8, "it": 4, "unknown": 2 }, "platforms": { "ios": 6, "android": 5, "unknown": 3 } },
  "invites_pending": 6,
  "beta": { "taken": 138, "cap": 300, "state": "open", "waitlist": 12 },
  "live_week": { "total": 3, "rehearsals": 2, "gigs": 1, "since": "2026-11-23" },
  "limits": { "level": "warn",
    "email_24h":   { "used": null, "limit": null, "level": "unknown" },
    "email_month": { "used": 412, "limit": 50000, "level": "ok", "since": "2026-11-27", "renews": "2026-12-27", "source": "header" },
    "mau_30d":     { "used": 64, "limit": 10000, "level": "ok" } },
  "emails_24h": 37,
  "excluded": { "bands": 3, "accounts": 7 },
  "errors": [],
  "totals": { "accounts": 86, "accounts_in_band": 61, "bands": 23, "bands_active_7d": 9 },
  "active_users": { "d7": 31, "d30": 64 },
  "returning": { "active": 4, "signups": 11, "from": "2026-11-16", "to": "2026-11-22" },
  "app_errors_24h": { "count": 5, "prev_24h": 2, "top_screen": { "name": "Stage", "count": 3 }, "top_version": { "name": "1.0.18", "count": 4 }, "platforms": { "ios": 3, "android": 2 } }
}
```

Two tokens open it: the owner's `OWNER_STATS_TOKEN` and, optionally, the
partner's own `OWNER_STATS_PARTNER_TOKEN` (same answer; `revoke-partner-token`
unsets it without touching the owner's). A missing or wrong token, or a
secret that is unset or shorter than 32 characters, gets `404` and reads
nothing. Only `GET`/`HEAD`. A failed read
of one source names it in `errors` and counts it as empty; a failure of the
whole load answers `503` and is not cached.

### Definitions

- **Days and weeks**: New York calendar days; weeks start on Monday. `d7` and
  `d30` include today. `yesterday_by_now` is yesterday up to the same time of
  day, the fair comparison for the ▲/▼.
- **Sign-ups**: accounts from the auth admin list, not anonymous, not test;
  an email sign-up never confirmed after 2 days stops counting (as
  `bw_beta_taken`, migration 128).
- **Test bands**: GB Admin Band, Velvet Static, Gli Sprucidi, and Apple's review bands ("App Review Band", "App Review Band 2"…), by name.
  **Test accounts**: `beta_capacity_exempt`, example/test addresses
  (`@example.com`, `.test`, `+test@`), and members of a test band who are in
  no real band. Mirage Music is real and counts.
- **Active bands (7 d)**: real bands with an event created or edited, a chat
  message (an event chat counts for the event's band), a setlist edit or a
  Live rehearsal.
- **Beta**: `bw_capacity_status()` (the site's counter); waitlist = rows of
  `beta_waitlist` not invited yet.
- **Live this week**: rehearsals run in Live mode (`rehearsal_sessions`
  started since Monday) + gigs dated Monday..today, not cancelled, that
  someone holds a Live pack for (`live_pack_status`). Stage stores nothing
  when a gig is played, so this is "Live-ready", not "played".
- **Emails of the month** (Resend Transactional Pro since 2026-11-27: 50,000
  a month, no daily limit, renewing on the 27th; `RESEND_PLAN` in
  `_shared/owner-stats.ts`): from the most recent 27th, 00:00 UTC, against
  50,000. One `GET /emails?limit=100` call; if its `x-resend-monthly-quota`
  header (documented as the month's used quota, not documented per
  endpoint) is a whole number not below the emails already seen this month,
  it is the month (`source: "header"`) and the list is only read for the last
  24 h. Otherwise the list is read back to the 27th, 20 pages (2,000 emails)
  at most: `source: "list"`, or `"list_capped"` when it stopped (a lower
  bound, shown as "almeno …"). Resend keeps 30 days, so on the last day of a
  31-day month the 27th's emails may be gone from the list. `emails_24h`: the
  last 24 h from the same pages, information only. Uses
  `OWNER_STATS_RESEND_KEY` if set, else `RESEND_API_KEY`; a sending-only key
  can't list → `null`, level `unknown`.
- **MAU proxy (30 d)**: distinct real accounts with a sign-in, a push-token
  refresh (each app launch), a chat message, an event they created or a
  Live rehearsal they started, against 10,000 (Supabase Pro since 11-30: 250 GB egress ÷ ~23 MB
  per monthly user, rounded down; `SUPABASE_PLAN` in the shared module).
  The function sends the limit, so phone scripts need no new paste.
- **Activation 48 h**: of the last 7 days' sign-ups (`signups`), those who,
  within 48 h of signing up, were in a real band (`band_members.joined_at`)
  that had at least one event created by then (gig or rehearsal, any
  status). Joining a band that already has events counts at once; a band
  creator counts once they add a first event within the 48 h.
- **At risk**: real bands created before the 14-day window (14 New York
  days including today) with no activity in it (events created or edited,
  chat, setlist edits, Live rehearsals). `count` is `null` if one of those
  sources could not be read; `names` lists up to 30, sorted.
- **Sources (7 d)**: the last 7 days' real sign-ups by
  `profiles.preferred_language` and by the platform of their latest push
  token (`unknown` without one, e.g. web-only). No new tracking.
- **Record**: `record_today` when today's real sign-ups beat every earlier New
  York day (`best_day`); never on the first day with sign-ups.
- **Invites pending**: `band_invitations` with status `pending`, not
  expired, of real bands, to non-test addresses.
- **Levels**: `ok` < 70% ≤ `warn` < 90% ≤ `alert`; `unknown` without a
  number. `limits.level` is the worst known one.
- **Totals** (v4): `accounts` is every sign-up since the start, by the same
  rules as the daily sign-ups (real, not anonymous, an email sign-up never
  confirmed after 2 days is out), so it is the daily numbers added up;
  `accounts_in_band` are those in at least one real band. `bands` is every
  real band; `bands_active_7d` equals `active_bands_7d`. A total is `null`
  when its source (accounts, bands or members) could not be read.
- **Active users** (v4): distinct real accounts seen in the last 7 / 30 New
  York days (today included) through a sign-in (`last_sign_in_at`), a
  push-token refresh (each launch of the phone app), a chat message they
  sent, an event they created or a Live rehearsal they started. Edits of
  events and setlists carry no person, so they count for bands only. A web
  user who stays signed in and only looks leaves no trace: the number is a
  floor. `d30` is the MAU number of `limits.mau_30d`.
- **Returning** (v4): the sign-ups of 8 to 14 days ago (`from`..`to`, New
  York days; same rules as the totals), and how many of them are among the
  7-day active users. Their sign-up-day sign-in is before the window, so
  only a later visit counts.
- **App errors 24 h** (v4): rows of `client_errors` (174, the app's
  JavaScript crash reports) in the last 24 hours, the 24 hours before, the
  screen and app version with the most reports and a tally by platform. The
  function selects `created_at, platform, app_version, route` only: never
  the message or the stack. The table keeps no person by design, so there
  is no "distinct users" and our own test accounts are in the count; only
  people who left "Send crash reports" on are in it. Native crashes are in
  Crashlytics. `count` is `null` (and `errors` names `app_errors`) if the
  table could not be read.

## Deploy checklist

Nothing is deployed by merging. When the owner gives the go:

1. **Secret (the owner, on their Mac, from an up-to-date checkout):**
   `bash scripts/owner-widget/owner-stats.sh new-token`. It makes a
   48-character token, keeps it in the Mac's Keychain, sets
   `OWNER_STATS_TOKEN` with `supabase secrets set --env-file` and copies it.
   Nobody else sees it.
   *Optional:* if the check below shows `"errors": ["resend"]`, the owner
   creates a Resend API key with full access and sets it as
   `OWNER_STATS_RESEND_KEY` (same `--env-file` way).
2. **Deploy (from a clean worktree of main):**
   `npx -y supabase@latest functions deploy owner-stats --no-verify-jwt --project-ref <prod ref>`
3. **Verify:** `bash scripts/owner-widget/owner-stats.sh check` → `404`
   without the token, `200` with it, `excluded.bands` = 3, `errors` empty,
   numbers that match the dashboard (sign-ups today, beta taken = the site's
   counter).
4. **Phones:** `GUIDA.md`.

**Updating the function (v4):** steps 2 and 3 only, the token stays. In the
check, the answer now has `totals`, `active_users`, `returning` and
`app_errors_24h`, and `errors` must not name `app_errors` (it would mean the
service role cannot read `client_errors`). Then the phones re-paste the
scripts (GUIDA.md, "Aggiornare il widget").

**Rollback:** `npx -y supabase@latest secrets unset OWNER_STATS_TOKEN --project-ref <prod ref>`
(everyone gets 404 at once) or `supabase functions delete owner-stats`.
No database changes to undo.

**Cost:** one call reads the auth user list, bands, memberships, pending
invitations, the last 7 days' sign-ups' profiles and their bands' events,
the last 30 days of events, messages, setlists, push tokens and Live rehearsals,
and the last 48 hours of crash reports (4 short columns; the table's own
caps allow 1000 a day at most), selecting only ids, timestamps and labels; the answer is cached for 60 s, and the
widgets ask every 15–30 minutes.
