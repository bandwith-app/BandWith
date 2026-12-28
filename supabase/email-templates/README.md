# BandWith Email Templates

Every email BandWith sends, designed as one system that matches the app: big uppercase display type, mono labels, pill buttons with ↗, and the dot/dash pattern from the welcome screen.

## The rule: Lime or Ink

Every email uses the same structure. Only the hero card changes, and **intent** decides which one:

| Hero | Used for | Look |
|---|---|---|
| **Lime** | Band moments: people joining, invites, news | Lime `#D5FB46` card, black type, white CTA |
| **Ink** | Account and security: sign-in, passwords, codes, expiries | Ink `#050505` card, white type, lime CTA |

Shared structure: page `#E5E3E0` → hero card (logo, pattern, mono kicker, headline, body, optional details table, CTA) → light info card `#F2F0ED` (fallback link, "not you?") → footer (motto, why you got it, Privacy · Terms, plus Unsubscribe on marketing).

Type: `Neue Haas Grotesk Display Pro` → `Helvetica Neue` → Arial for display and text; `SF Mono` → Menlo → Consolas for labels. Email clients rarely load web fonts, so Helvetica Neue is what most people see.

## Templates

### Supabase Auth (Go templates; paste in Dashboard → Authentication → Email Templates)

| File | Supabase template | Hero | Variables |
|---|---|---|---|
| `confirm-signup.html` | Confirm signup | Lime | `{{ .Token }}` `{{ .ConfirmationURL }}` `{{ .Email }}` `{{ .SiteURL }}` |
| `reset-password.html` | Reset password | Ink | `{{ .ConfirmationURL }}` `{{ .Email }}` `{{ .SiteURL }}` |
| `magic-link.html` | Magic link | Ink | `{{ .ConfirmationURL }}` `{{ .Email }}` `{{ .SiteURL }}` |
| `change-email.html` | Change email address | Ink | `{{ .ConfirmationURL }}` `{{ .Email }}` `{{ .NewEmail }}` `{{ .SiteURL }}` |
| `reauthentication.html` | Reauthentication | Ink | `{{ .Token }}` `{{ .Email }}` `{{ .SiteURL }}` |

**Confirm signup: a code, and the link below it.** The app's "Check your email" step asks for the code (`{{ .Token }}`) and signs the person in with it, so a phone app never hands over to the browser. The link (`{{ .ConfirmationURL }}`) stays in the email as the button "Confirm with this link" (its name says what it does when a screen reader lists the links): app versions already installed only know the link. The app asks for exactly `SIGNUP_CODE_LENGTH` digits (`src/lib/signupCode.ts`, 6), so the project's Authentication → Sign In / Providers → Email → **Email OTP length** must be the same number; the same setting sizes the Reauthentication code. A code lasts as long as **Email OTP expiration** (3600 s by default). Subject in the dashboard: `Your BandWith code is {{ .Token }}` (the subject takes the same variables as the body), so the code is in the notification and in the inbox list, where a phone can offer to copy it; the preview line says it again. No other template has the code in its subject.

**Sign-in emails in the person's language** (`confirm-signup`, `magic-link`, `reset-password`, `change-email`; `reauthentication` stays English). Supabase renders them, not `send-email`, so each file chooses inside: `.Data.language` (the account's own data: the app writes it at sign-up and when the language changes, `src/lib/i18n/serverLocale.ts`), English when it is missing or another language. The words are in `_source/auth_words.py`; `python3 _source/build.py` writes the four files and `sign-in-subjects.txt`. To put them live: in Dashboard → Authentication → Email Templates, paste each file into its template's message body and its line of `sign-in-subjects.txt` into the subject, then send yourself one of each.

### App emails (sent by the `send-email` Edge Function via Resend)

Placeholders are `{{Name}}`. Values must be HTML-escaped and links checked against the allowed hosts before they are substituted, as `send-email` already does.

| File | `send-email` type | Hero | Variables |
|---|---|---|---|
| `band-invite.html` | `onboarding_invite` | Lime | `BandName` `InviterName` `Role` `InviteURL` `To` `AppURL` |
| `invite-reminder.html` | `onboarding_reminder` | Lime | `BandName` `InviterName` `Role` `InviteURL` `ExpiresIn` ("in 3 days") `ExpiresInLabel` ("In 3 days") `To` `AppURL` |
| `member-joined.html` | `member_joined` (to admins) | Lime | `BandName` `NewMemberName` (name, or the address) `HeroName` (name, or "A new member": an address doesn't fit the headline) `AppURL` |
| `invite-expired.html` | `invite_expired` (to the inviting admin) | Ink | `BandName` `InviteeName` `Role` `AppURL` |
| `welcome.html` | `welcome` (after email confirmation) | Lime | `NameSuffix` (", Alex", or ", " + the address) `To` `AppURL` |
| `product-update.html` | product news (broadcast) | Lime | `IssueLabel` `Preheader` `Headline` `Intro` `CtaLabel` `CtaURL` `Item1–3Title/Text` `Item1–2URL` `UnsubscribeURL` `AppURL` |
| `band-nudge.html` | `band_nudge` (to a quiet band's admins) | Lime | every word is a value in the admin's language (EN, IT, ES, FR, DE, PT) from `supabase/functions/_shared/band-nudge.ts`: `Subject` `Preheader` `Kicker` `BandName` `Headline` `Greeting` `Intro` `CtaLabel` `CtaURL` `StepsTitle` `Step1–2Title/Text/Cta/URL` `HelpTitle` `HelpText` `FooterReason` `UnsubscribeLabel` `UnsubscribeURL` |
| `sub-withdrawn.html` | `sub_withdrawn` (to a sub with no BandWith account) | Lime | US English (the sub has no account, so no language): `Subject` (fixed text, never the band's words) `DeputyName` `BandName` `EventName` `EventDate` `Venue` `GigList` (several gigs: one row each, date · title · venue) from `supabase/functions/_shared/sub-withdrawn.ts`; `StopURL` in the footer ("Stop these emails"); no button (nothing to do, no app to open) |
| `sub-notice.html` | `sub_notice` (to a sub with no BandWith account) | Lime | every word is a value in the language of the admin who asked them, written by the database (298, `bw_sub_email_enqueue`) and checked in `supabase/functions/_shared/sub-notice.ts`: `Subject` (fixed text, never the band's words) `Kicker` `BandName` `Headline` `Intro` `CtaLabel` `LinkURL` (their page; none for a cancel) `WhenLabel` `When` `WhereLabel` `Where` `FooterReason` `StopLabel` `StopURL` |

`band-invite`, `invite-reminder`, `member-joined`, `invite-expired` and `welcome` are sent in the reader's language (EN, IT, ES, FR, DE, PT; somebody invited without an account reads the inviter's). So are `sub-rehearsal` and `sub-withdrawn`, in the language of who asked the sub, and the template's own lines of `band-nudge`: their sentences are translated in `supabase/functions/_shared/band-email-words.ts`. A sentence changed or added in one of these needs its row there (`src/lib/__tests__/bandEmails.test.ts`).

**The app, small, after the main button.** Invite, reminder, confirmation and welcome have the two store links in the light card (`store_links` in `build.py`), never a second button.

**Names, not addresses.** Wherever an email names a person, it shows their name and falls back to their address only when there is no name. Sign-up saves the part of the address before the @ as `full_name` when no name was given, so `send-email` treats that as no name. The inviter's name is read on the server, not taken from the app.

### Who sends what

| Email | Trigger |
|---|---|
| Auth emails | Supabase Auth, automatically |
| `onboarding_invite` | The app, when an admin invites a new address (`invitations.ts`) |
| `member_joined` | Database: the `member_joined` notification (046) for each **admin** recipient → `bw_dispatch_email` (063), unless they turned email off |
| `welcome` | Database: once per user when `auth.users.email_confirmed_at` is set (063), logged in `bw_email_log` |
| `onboarding_reminder` | Database: daily job `bw-invite-emails` (pg_cron, 08:00 UTC, 064; rule since 230) → when a pending invite runs out on day 7 without a reminder, it gets 7 more days, once, and the invited address gets the reminder with the same Join button |
| `invite_expired` | Same job → once to the admin who sent it, when an invite runs out after its reminder (day 14), for invites that expired in the last 3 days |
| `band_nudge` | Database: daily job `bw-band-nudges` (pg_cron, 15:00 UTC = 10 AM New York, 230) → to the admins of a band with no activity for more than 7 days: once per quiet spell, one email per person (all their quiet bands), at most one every 7 days. Never our own bands (test names, or an admin in `beta_capacity_exempt`). Same opt-out and unsubscribe link as product news. Each step's button opens the app on it: `/?go=invite\|gig\|setlist&band=<id>` (`src/lib/emailAction.ts`) |
| `sub_withdrawn` | Database: the sub email outbox of 292 (`bw_sub_email_reserve`, dispatched at once and by the cron job `bw-sub-email-flush`) → a sub with no account who answered, from the address on file, when a request of theirs for a gig still to come is withdrawn (cancelled in Find a sub, the sub deleted from Subs, the gig deleted or called off; never "Already covered" or a move), within the caps and unless they stopped these emails. send-email claims the row (`bw_sub_email_claim`), then `bw_sub_email_sent`, or `bw_sub_email_release` when it fails (5 attempts within a day). One-click `List-Unsubscribe` headers from `_shared/sub-email.ts`, answered at `?stop=<token>` |
| `sub_notice` | Database: the same outbox, filled by 298 (a gig they were asked for changed, two minutes later so a second change joins it; cancelled or deleted, at once) and 301 (the day before, if they said yes) → a sub with no account, within the same caps and unless they stopped these emails |
| `product_update` | By hand, with the owner's OK: insert a row in `bw_product_updates`, test with `select bw_send_product_update('<id>', array['<user id>']::uuid[])`, then send with `select bw_send_product_update('<id>')` (065). Everyone with a confirmed account, unless they turned off Product news or Email (opt-out); once per person per issue; 20 per Resend batch call |

Database calls authenticate with `x-bw-dispatch-secret` (Vault `bw_email_dispatch_secret`, checked by `bw_verify_email_dispatch_secret`) and pass the gateway with the public anon key from Vault `bw_anon_key`. The function looks up every address from the ids it receives, and re-checks invitations at send time (accepted or declined ones are skipped). `band_invitations.reminder_sent_at` / `expiry_notified_at` make each email go out once; `invite-member` resets them when an address is invited again.

### Product news: consent and unsubscribe

Product news is opt-out: Settings → Notifications → **Product news** (`notification_preferences.product_updates`), and the Email switch turns it off too. Every issue carries a personal link to `/unsubscribe.html?u=<user id>&s=<HMAC>` (Vault `bw_unsubscribe_secret`, `bw_unsubscribe_sig` for the server only) and the same link in the `List-Unsubscribe` header. The page asks for one click, then calls `bw_email_unsubscribe`, which checks the signature. In `Headline`, line breaks become `<br>`.

## Logos

Emails load two hosted PNGs (2× resolution, shown at 172px wide):

- `assets/logo-mono-black.png` → Lime hero
- `assets/logo-white-lime.png` → Ink hero

They must be in the public `assets` bucket of Supabase Storage under the same names:
`https://elvlzpowkohjbhxjasvd.supabase.co/storage/v1/object/public/assets/<name>.png`

## Editing

The HTML files are generated. Edit `_source/build.py`, then:

```bash
cd supabase/email-templates/_source && python3 build.py
```

It writes `out/<name>.html` (real) and `out/<name>.preview.html` (logos inlined, sample data). Copy the real files up one level. `board.py` lays previews side by side (desktop and 320px mobile) for review.

Checked at 640px and 320px widths. A media query shrinks the headline on phones and again under 375px.

## Deliverability

- Send from a verified domain with SPF, DKIM and DMARC; set `EMAIL_FROM` once the domain is verified in Resend.
- Use custom SMTP (Resend) in Supabase Auth so auth emails come from the same domain.
- Before switching, test in Gmail (web and iOS), Apple Mail and Outlook.

Previous versions are in git history. Local working copies may also keep them in `_legacy/` (not committed).
