# Rider, stage plot and money: from "works" to "pro"

Status: **study only (2026-12-01). Nothing is built.** Plan written on `main` 8cd6b53b9 after the owner asked to "reason about what we have and what we can do".
**Decisions D1–D9 approved by the owner on 2026-12-01** as recommended (§7), in their words: "Sì, approvo" ("Yes, I approve").
No code, migration, deploy or merge happens until the owner says go, wave by wave; no wave has a go yet.

Out of scope, on purpose:
- **Stripe and moving money** (collecting from clients in the app, paying members from the event balance) stay **parked**. Everything below *records* money; BandWith never sends it.
- **Agency mode** (study PR #406) is not touched. Where an item would matter to agencies it says so, nothing more.
- **Fiscal e-invoicing** (Italy SDI, ritenuta d'acconto) is not attempted. Italian wording keeps "Richiesta di saldo", never "Fattura".

Mockups (phone, iPad, venue page, one-page PDF) and the market research are kept outside the repo; the owner has them.

Contents

1. What exists today
2. What we found trying it (demo, phone · iPad)
3. What professionals expect
4. Proposal: three waves
5. Rough time
6. Risks
7. Decisions for the owner (each with a recommendation)
8. Later, not planned now

---

## 1. What exists today

### 1.1 Rider & stage (per gig)

- **Data**: one `event_stage` row per band gig (migration 092). JSON columns: `plots` (up to 6 layouts, items `player | wedge | speaker | di`, x/y 0–1, audience below, width/depth in meters), `inputs` (source, mic, kind mic/DI, who; channel = position), `mixer`, `band_brings`, `venue_provides`, `venue_agreed`. Every active member reads it; whoever manages the event writes it. Sanitised by `src/lib/stagePlot.ts`.
- **Starter from the lineup**: an admin opening an empty gig gets a plot and an input list suggested from the lineup (`starterStage`, instrument presets, `syncInputs` keeps channels in step with plot items).
- **Editing**: the plot by finger on phone and iPad (#158, `StagePlotView.tsx`), input list editor, "who brings what". Duo Laptop uses `FoldSplit` (plot on the Display, lists on the Deck, #130).
- **The rider document** is a `contracts` row with `type = 'rider'`: free-text "Notes & terms" pre-filled with 7 standard lines (stage size, power, sound, times, backstage, hospitality, parking), version number, sent / seen (093). The **rider PDF** (`contracts.ts`) prints the details, then the stage plot, input list and who brings what.
- **Venue page** `/rider.html?t=…` (093, `src/rider.ts`): read-only, no account, 5 languages; returns the rider, the gig's times and venue, and the stage — never the client or the fee. The first open by someone outside the band stamps **"seen"** for the band.
- **Readiness** counts the rider ("Rider v3 · sent to the venue").
- **iPad composer** can set the stage and "create rider" while the gig is being created (`composerStage.ts`).

### 1.2 Money

- **Quotes**: per-band numbering (043), band pricing settings (logo, brand color, bank US/EU/UK, own Stripe *link*, tax/VAT, deposit %, validity, travel and mileage rules), PDF, client page `/quote.html` with accept / decline (099+), redesigned as the "Stage ticket" on page, PDF and emails (#409).
- **Deposit and final balance** (168 and later): admin records the deposit received (method transfer / cash / other); final balance request with due date, email / WhatsApp / copy, reminder, "Mark as paid" → gig `payment_status = paid`. Client page shows how to pay (bank rows, the band's own payment link, cash).
- **Gig fee and payouts**: gig fee (admin only via `bw_event_private`), per-musician fee on `event_members`, **paid toggle per musician** (057, 093), **Mark all as paid**, band fund = fee − musician fees. Home "Payouts due" (#74).
- **Analytics** (admins): total revenue, monthly breakdown, revenue by gig type (#79), payouts card, **member stats** (#81: played, coming up, rehearsals, earned, paid).
- **Ledger**: `transactions` (005) income / expense with category, optional `event_id` / `quote_id`; admin-only since 071. Shown in the Finance card.
- **Deputies**: `band_deputies.default_fee`, offered fee per gig, deputy sees only their own fee (084, 086).
- **Privacy rule (decided 2026-11-13)**: members see only their own fee and payout; everything else money-related is admin-only (071, 076–081, 083).

## 2. What we found trying it (demo, phone 390 · iPad 1180)

Layout is sound on every device and posture already checked on 2026-11-13 (phone, iPad both orientations, Duo every posture, light/dark). The gaps are about content:

1. **Metric only.** A Brooklyn band sees "6 × 4 m", and the standard rider asks for "two separate 16 A outlets". US venues think in feet and 20 A / 120 V circuits.
2. **Two numbers for one gig.** The wedding demo shows gig fee $3,200 while the accepted quote is $3,600; the balance sheet warns about it. One gig should have one agreed amount.
3. **Band fund ignores expenses.** A van rental is recorded against the gig in `transactions`, but the gig's band fund is fee − musicians only.
4. **"Total revenue" mixes booked and future.** Analytics shows $13.2K for 2026 including December gigs not yet played or paid. There is no collected / still to collect / net.
5. **Input list is thin.** Columns are source, mic, who. Engineers ask for stand, 48V and notes; the starter has one vocal mic for a five-piece where keys also sings.
6. **The plot can't say what venues ask most**: where the power drops are, how big the drum riser is, which channel is where (numbers on the drawing).
7. **No monitor mixes.** Wedges are drawn, but nobody can say who hears what.
8. **"Venue agreed" is a tick the admin sets by hand**, although the venue already opens our page.
9. **Every gig starts from scratch** (lineup starter). Bands reuse the same rider for months; there is no band-level rider to start from.
10. **Payouts have no "how" or "when"** (Zelle, cash, check; date), and a musician has no statement to keep.
11. **No export** anywhere: nothing for an accountant, no CSV of the input list for a console.

## 3. What professionals expect

Summary of the desk research (tools, real touring riders, accounting practice); full notes and sources are local.

**Front-of-house engineer / venue production manager**
- Input list table: ch #, source, mic/DI, stand, 48V, insert, notes; numbers that match the plot.
- Monitor / IEM mix list: mix #, wedge or in-ear, who, what they want.
- Stage plot with stage size, audience direction, risers with dimensions, power drops, amps and DIs.
- **One page** (plot + inputs + mixes) with date, version and "replaces previous", plus a day-of-show phone of someone physically with the band (not the agent).
- Two lists: what the band brings / what the venue provides; load-in, parking, schedule, curfew.
- Stage-plot tools on the market are cheap and thin. Almost none export the input list as CSV, almost none share by link, **none tracks that the venue has seen or approved the rider**: BandWith's venue page is already ahead and is the place to build on.

**Booker / agency / accountant**
- Quote, numbered invoice and receipt as separate documents; deposit and balance with due dates and reminders; partial payments.
- Expenses per gig (mileage, rentals, subs, commission) → profit per gig and per year.
- Per-member settlement: owed, paid, date, method.
- Year-end: totals per musician; in the US a W-9 on file and the 1099-NEC threshold (**$2,000 for payments made in 2026**, up from $600). Mileage needs dated rates (sources report two IRS rates for 2026, 72.5¢ to Jun 30 and 76¢ from Jul 1; both figures to be checked on irs.gov before they reach product copy).
- CSV export, cash basis (by payment date).
- The closest band app has a strong internal ledger (who holds cash, members see only their share) but weak client-facing billing and no per-gig rider link; another has client portal + reminders + payouts but no stage plot. **Nobody joins rider, gig and money in one place**; that is BandWith's angle.

## 4. Proposal: three waves

Ordered by value ÷ effort. Each item lists data impact: **none** (app only), **json** (inside existing JSON), or **migration**.

### Wave 1 — quick wins that fix what looks wrong today

| # | Item | What | Data |
|---|---|---|---|
| R1 | **US units and defaults** | Units from the band's country (US → feet, 20 A / 120 V; elsewhere meters, 16 A / 230 V), switchable in Band settings. Plot still stores meters; display converts. Standard rider lines in the right units. | none |
| F1 | **One amount per gig** | A gig made from an accepted quote takes the quote total; changing it asks for a new quote version (or an explicit override with a reason). Money tab shows the client side (agreed, deposit with date and method, balance due date, paid) above the band side. | none |
| F2 | **Gig expenses → real band fund** | "+ Expense" on the gig: mileage (miles × dated rate, prefilled from the pricing travel rules), rental, sub/deputy, commission %, parking, food, other. Band fund = fee − musicians − expenses. Admin only. | migration (miles, rate on `transactions`) |
| R2 | **Pro input list** | Columns stand (tall / short / boom / round / clip / none), 48V, notes; backing vocal channels from the lineup ("sings"); **CSV for the console** from the app (the venue page gets it in R5). | migration (see risk 6.1) |

### Wave 2 — the venue hand-off and paying musicians properly

| # | Item | What | Data |
|---|---|---|---|
| R3 | **One-page tech pack PDF** | US Letter / A4 one page: plot + inputs + monitors + power, version, "replaces v3", day-of-show contact, schedule (load-in, soundcheck, doors, sets, curfew). Free-text terms and hospitality move to an optional page 2. | json (contact on `event_stage`) |
| R4 | **Plot a venue can act on** | Channel numbers on each item (derived from the input list), **riser** (size and height), **power drop** (count, amps), mic stand, IEM pack, SR / SL labels. Same finger editing; layers portal to body; FoldSplit on Duo Laptop. | json, gated (risk 6.1) |
| R5 | **Venue page upgrade** | `/rider.html` shows the same blocks as the PDF, day-of-show contact, PDF and CSV downloads. | migration (`bw_rider_view` returns new keys) |
| F3 | **Payouts: how and when** | Marking a musician paid records method (Zelle, Venmo, PayPal, cash, check, bank), date and an optional note; **statement** PDF per musician per period. Each musician only ever sees their own. | migration (`event_members` columns, RPC) |
| F4 | **"My money" for members** | Own gigs, fee, paid / due, year total, download own statement. Uses the existing member-only RPCs. | none |

### Wave 3 — templates, venue answer, invoices, overview, export

| # | Item | What | Data |
|---|---|---|---|
| R6 | **Band rider (template)** | One rider per band (plots, inputs, monitors, power, brings / provides, hospitality). New gigs copy it; a gig can change its copy ("2 changes for this gig"); "Update gigs coming up" asks one by one, a rider already sent gets a new version. | migration (`band_stage`) |
| R7 | **Monitor mixes** | Mix #, wedge / IEM, who, what they want; wedges on the plot carry the mix number. | migration (column) |
| R8 | **Venue answers on the page** | "Looks good" / "Needs changes" + name, role, note, no account. Sets "venue agreed", pushes admins, shows on the rider card and in readiness. Rate-limited, token-scoped. | migration (anon RPC) |
| F5 | **Numbered invoice and receipt** | The final balance becomes an **invoice** with its own per-band series (INV-2026-014), issue and due date, payer block; a **receipt** when marked paid. Italian keeps "Richiesta di saldo / Ricevuta" with a "not a fiscal invoice" line. | migration (counter) |
| F6 | **Money overview** | Replaces "Total revenue" with Booked · Collected · To collect · Musicians · Expenses · Net; month chart (cash basis); profit per gig; clients who owe (late in red, one-tap reminder); musicians' year totals. iPad two columns, phone and Duo stacked. | migration (aggregate RPC, admin only) |
| F7 | **Exports** | CSV (income, expenses, payouts, by payment date) and a **year-end pack**: totals per musician / deputy, W-9 on file flag and 1099-NEC threshold for US bands ("not tax advice"); totals per musician for other countries. | migration (W-9 flag) |

## 5. Time (calendar time, at agent pace)

Corrected on 2026-12-01 at the owner's request: estimates are **calendar time at the pace of the agents**, not person-days. The machine is always on, nothing else slows it down, and these are integrations of what already exists. For scale: #113 (+4k lines) and #409 (+2.9k lines) went from plan to merge in a few hours.

| Wave | Items | Calendar time |
|---|---|---|
| 1 | R1 · F1 · F2 · R2 | **about 1 day** |
| 2 | R3 · R4 · R5 · F3 · F4 | **1–1.5 days** |
| 3 | R6 · R7 · R8 · F5 · F6 · F7 | **1.5–2 days** |
| **Total** | Academy, handbook PDF, site and demo data kept coherent inside each wave | **about 3–5 days** |

What actually sets the pace (not the coding):
- **CI and the merge queue**: about 1 hour per PR from push to merge.
- **One local run at a time**: Playwright and the iOS / Android simulators share the machine, so device passes queue up.
- **Emulator gate + Duo**: every touched screen on phone, iPad (both orientations) and every Duo posture before a build.
- **Owner's OK on migration SQL**: each migration waits for the owner to read it; it is applied only at the release.
- **Usage quota**: long agent runs can pause until the quota resets.
- **App adoption**: the new stage-plot objects (R4) are switched on by a flag only once enough people run the new iOS / Android builds (risk 6.1), so they reach users after the app update spreads, not on merge day.

Waves can ship on their own; inside a wave the rider items (R) and money items (F) touch different files and can run in parallel sessions.

## 6. Risks

1. **Installed apps erase what they don't know.** `asStageData` rebuilds every plot item and channel with known keys only, and turns an unknown item kind into a `player`. An older iOS / Android build saving the stage would drop 48V/stand and turn a riser into a musician. Options: (a) new fields in **new columns** old apps never write (recommended for inputs and monitors), (b) new plot kinds behind a **flag** turned on once the minimum app version has them (as `live_pack` was), (c) a server trigger that merges unknown keys back. Plan uses (a) + (b).
2. **Public page = anon surface.** R5/R8 add anon-callable RPCs: token-scoped, rate-limited, every new readable column needs its own GRANT (rule since 100/101), PGlite tests for every refusal, dry run with BEGIN/COMMIT stripped.
3. **Money correctness.** Rounding (always 2 decimals, `quoteMath`), currency per band, cash vs booked dates, partial payments. Every number on the overview must match the gig cards: one pure module + golden tests.
4. **Privacy regressions.** Expenses, invoices and the overview are admin-only; members' statements come only from member-scoped RPCs. Each wave gets a privacy test (member sees only own line).
5. **Tax wording.** 1099 / W-9 / mileage are helpers, never advice; the rates live in one dated table to update yearly.
6. **Email reputation.** Automatic client reminders are left for later (§8) so nothing is sent without the admin pressing a button.
7. **Duo and iPad portrait.** The plot editor grows new tools: must fit the closed rail, book, laptop and landscape postures and iPad portrait; menus portal to body.

## 7. Decisions for the owner

**Approved 2026-12-01: all nine as recommended.** Asked "Approvi le scelte consigliate D1–D9?" ("Do you approve the recommended choices D1–D9?"), the owner answered: "Sì, approvo" ("Yes, I approve"). This approves the choices only, not the start of any wave.

| # | Question | Recommendation (approved 2026-12-01) |
|---|---|---|
| D1 | Units: automatic from the band's country, or ask every band? | **Automatic from the country, changeable in Band settings.** |
| D2 | Band rider: copied into each gig, or live-linked? | **Copied, with "2 changes for this gig" and "Update gigs coming up".** A sent rider must never change under the venue's feet. |
| D3 | Let the venue answer "Looks good / Needs changes" on the page, without an account? | **Yes.** It's the step no competitor has, and it replaces a manual tick. |
| D4 | Who may add expenses? | **Admins only** (like the ledger today). Members can ask in chat; reimbursements later. |
| D5 | Gig amount vs accepted quote: lock to the quote? | **Lock, with an override that asks for a reason** (agency-style deals, cash discounts). |
| D6 | Numbered invoice in English, "Richiesta di saldo" in Italian, separate series per band? | **Yes**, with a "not a fiscal invoice" line where a fiscal one exists (Italy). |
| D7 | US tax helpers (W-9 flag, 1099 threshold, dated mileage rates)? | **Yes, US bands only, in the year-end pack, labeled "not tax advice".** |
| D8 | Order of waves? | **1 → 2 → 3.** Wave 1 fixes what looks wrong to a US band today; wave 2 is what venues and musicians feel; wave 3 is the "pro" layer. |
| D9 | Free vs paid plans for these features? | **Decide with the paid-plans doc** (values stay out of the repo); nothing here depends on it. |

## 8. Later, not planned now

- **Automatic reminders to clients** (deposit / balance before and after due date): needs a scheduler and an email policy; opt-in per quote.
- **Advance checklist** per gig (parking, house engineer, backline rental, curfew, hospitality, settlement terms) folded into readiness.
- **Structured hospitality rider** (meals, green room, drinks) as page 2 of the tech pack.
- **Day sheet** for the band from the same data (call times, sets, contacts, address).
- **Stage plot templates** shared between bands (community).
- Parked by the owner: collecting money and paying members through the app (Stripe Connect); agency workflows (#406).
