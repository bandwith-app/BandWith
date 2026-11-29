# Owner stats widget

A private counter on the owner's home screen: new sign-ups and bands, active
bands, beta seats and waitlist, Live this week, and free-plan limit warnings.

| Piece | Where |
| --- | --- |
| Edge function (read-only, token-gated, 60 s cache) | `supabase/functions/owner-stats/index.ts` |
| Its rules (NY days, test exclusion, limit levels, token) | `supabase/functions/_shared/owner-stats.ts` |
| Tests | `src/lib/__tests__/ownerStats.test.ts`, `scripts/owner-widget/owner-widget.test.ts` |
| iPhone widget (Scriptable) | `scripts/owner-widget/bandwith-stats-ios.js` |
| Android widget (HTTP Shortcuts) | `scripts/owner-widget/bandwith-stats-android.js` |
| Owner's Mac helper (token, URL, QR, check) | `scripts/owner-widget/owner-stats.sh` |
| Install guide (Italian, for the owner) | `scripts/owner-widget/GUIDA.md` |

**Android choice:** HTTP Shortcuts. It is free and open source, sends the
token in a header (never in the URL), runs on a repeating schedule and has a
home-screen widget that shows a variable's text. KWGT's free version can't
send headers or import presets, and a web page widget would put the token in
a URL.

## The answer

`GET /functions/v1/owner-stats` with `x-owner-token: <token>` (or
`Authorization: Bearer <token>`) → JSON, aggregate counts only:

```json
{
  "v": 1, "generated_at": "…", "tz": "America/New_York", "today": "2026-11-29",
  "signups": { "today": 3, "yesterday": 4, "yesterday_by_now": 2, "d7": 14, "d30": 52, "series14": [ … ] },
  "bands":   { "today": 1, "yesterday": 0, "yesterday_by_now": 0, "d7": 4, "d30": 15, "series14": [ … ] },
  "active_bands_7d": 9,
  "beta": { "taken": 138, "cap": 300, "state": "open", "waitlist": 12 },
  "live_week": { "total": 3, "rehearsals": 2, "gigs": 1, "since": "2026-11-23" },
  "limits": { "level": "warn",
    "email_24h": { "used": 41, "limit": 100, "level": "ok" },
    "mau_30d":   { "used": 64, "limit": 85,  "level": "warn" } },
  "excluded": { "bands": 3, "accounts": 7 },
  "errors": []
}
```

A missing or wrong token, or no `OWNER_STATS_TOKEN` (or one shorter than 32
characters), gets `404` and reads nothing. Only `GET`/`HEAD`. A failed read
of one source names it in `errors` and counts it as empty; a failure of the
whole load answers `503` and is not cached.

### Definitions

- **Days and weeks**: New York calendar days; weeks start on Monday. `d7` and
  `d30` include today. `yesterday_by_now` is yesterday up to the same time of
  day, the fair comparison for the ▲/▼.
- **Sign-ups**: accounts from the auth admin list, not anonymous, not test;
  an email sign-up never confirmed after 2 days stops counting (as
  `bw_beta_taken`, migration 128).
- **Test bands**: GB Admin Band, Velvet Static, Gli Sprucidi (by name).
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
- **Email 24 h**: Resend's list of sent emails (`GET /emails`), last 24 h,
  against 100/day. Uses `OWNER_STATS_RESEND_KEY` if set, else
  `RESEND_API_KEY`; a sending-only key can't list → `null`, level `unknown`.
- **MAU proxy (30 d)**: distinct real accounts with a sign-in, a push-token
  refresh (each app launch), a chat message, an event they created or a
  Live rehearsal they started, against ~85 (free-plan egress).
- **Levels**: `ok` < 70% ≤ `warn` < 90% ≤ `alert`; `unknown` without a
  number. `limits.level` is the worst known one.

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

**Rollback:** `npx -y supabase@latest secrets unset OWNER_STATS_TOKEN --project-ref <prod ref>`
(everyone gets 404 at once) or `supabase functions delete owner-stats`.
No database changes to undo.

**Cost:** one call reads the auth user list, bands, memberships and the last
30 days of events, messages, setlists, push tokens and Live rehearsals,
selecting only ids and timestamps; the answer is cached for 60 s, and the
widgets ask every 15–30 minutes.
