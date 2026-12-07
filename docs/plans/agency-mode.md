# BandWith for agencies: one workspace for many bands, wired into the bands' own app

Status: **study only, no product code.** Written 2026-11-30 on top of `main` 8a669af; code facts checked again on `origin/main` 58af9cef1 the same day (see the journeys doc §9).
**Nothing is built until the owner says go.** No migration, no function, no site or Academy change comes from this document.

**Update 2026-12-07:** §16 (new decisions D13–D19, approved by the owner the same day) compares this plan with the app as it is today (paid plans, payouts confirmed, rider and money waves) and lists what changes and what is still missing. Where §16 and an earlier section disagree, §16 wins.

Journeys, flows, the object map with the band and the notification matrix are in [`agency-mode-journeys.md`](agency-mode-journeys.md).

Updated 2026-11-30 (evening) with the owner's decisions on money (§4.6, §4.9, §14 D2 and D9). Later the same evening: the **band pack** (§4.10), more ideas (§12 rows 14–23) and **where agency mode lives** (§14 D10, decided). The screens behind them are local mockups, not in this repository.

Prices, discounts and market sizing are **not** in this repository. They live in a local strategy file (as for `paid-plans.md`). This document names the plan shape only.

The owner's brief (2026-11-30, paraphrased):

> BandWith should also work as a tool for agencies that manage many bands. They send the bands offers, contracts and fees, run the communication and the money (a CRM), and it all connects to the app. What does a band that doesn't use BandWith receive, and how? What does a band on BandWith do instead? Study it well so we can discuss it. Smart ideas are welcome.

Contents

1. Summary
2. Who the agency user is
3. What agencies use today, and the gaps
4. The agency workspace
5. One deal, two sides: the band on BandWith and the band off BandWith
6. Privacy, permissions and data ownership
7. How it fits the current model
8. Plan shape (no prices)
9. Data model sketch
10. Effect on the app, the site and the Academy
11. Phases, MVP first
12. Smart ideas beyond the brief
13. Risks
14. Decisions for the owner
15. Sources checked
16. 12-07 update: what the app does now, and what this plan still misses

---

## 1. Summary

- **An agency is a new kind of workspace, next to bands.** Same account, same app. One person can be an agent in an agency, an admin in their own band and a deputy elsewhere. The workspace switcher shows all of them.
- **The agency owns its business**: roster, clients, venues, deals, its commission and its documents. **The band owns its band**: members, member fees, its own calendar, its other gigs, its chat. Neither side reads the other's tables. Everything that crosses goes through an **offer** between them.
- **The offer is the bridge.** For each act on a deal, the agency sends one offer: date, place, times, the act's fee, deposit and payment terms, logistics, the contract.
  - **Band on BandWith**: the offer lands in the band admins' inbox. They accept, decline or counter in the app. On accept, the gig appears in the band's calendar, still "on hold" for members until it is confirmed. Members then see only what they see today: their own fee and the logistics.
  - **Band not on BandWith**: the offer arrives by email with a link to a page with no account needed (`/offer.html`, built like `/quote.html` and `/deputy.html`). They can accept, decline, counter, sign, write back and add it to their calendar, and download a PDF. One button, "Manage this in BandWith", creates their band **with every booking the agency sent them already in it** (same claim pattern as deputies, `?deputy=<token>`).
- **Avails without phone calls.** An agency asks many acts "are you free on Sat Jun 12?" in one go. **Bands on BandWith answer themselves**: their calendar and the members' free/busy (`bw_band_free_slots`, 095) already know, and only *free / busy / on hold* comes back, never why. Bands off BandWith get a one-tap date page.
- **Money is a ledger, not a payment service** (same rule as update B, which is on hold): who paid what to whom, deposits, the act's net and the agency's commission, with the "commission" or "buy-sell" model per deal. No money moves through BandWith in the MVP.
- **Recommended first target: wedding, event and corporate entertainment agencies** (flat fees, deposits, private clients, many cover/party bands), not concert booking agencies (ticketed shows, venue deal splits, tour routing), where Prism.fm and Gigwell are strong. It is the closest match to what BandWith already does well (quotes, client link, deposits, holds, lineups, deputies), and it is where the 11-23 partner outreach went.
- **Plan shape**: billed per agency, by **seats** (agents) with **roster tiers** (number of acts), and an option for the agency to **cover Pro for the bands on its roster**. The 11-23 outreach promise (agencies 1 year free, then a founding price) becomes a grant, like the founding bands in `paid-plans.md`.
- **MVP** (§11, phase G1): workspace + roster + contacts + pipeline + offers both sides + avails + deal chat + ledger, **all usable offline**. About **5–6 weeks of build** (offline included, §4.11) at the current pace, after the decisions in §14.

## 2. Who the agency user is

Three kinds of people, with different days. The MVP serves the first one well and does not get in the way of the others.

| | Wedding / event / corporate entertainment agency | Booking agency (concerts, clubs, festivals) | Artist manager |
| --- | --- | --- | --- |
| Example (invented, NY area) | "Skyline Entertainment", Long Island, 24 acts: 9 wedding bands, DJs, string quartets, a sax player, ceremony duos | "Hudson Booking", Brooklyn, 12 indie acts touring the Northeast | One manager with 3 artists |
| Who pays | A private couple or a company (end client) | A venue or promoter | — (manager earns on the artist's income) |
| The deal | Flat fee for a package (ceremony + cocktail + reception), deposit at signing, balance before or on the day | Guarantee, or guarantee vs % of door, settlement on the night | Approves deals made by agents; plans the year |
| Money model | Often **buy-sell**: the agency sells at its price and pays the act a fixed fee; the act does not see the client price. Or a **commission** (10–20%) on a price the act sees | **Commission**: about 10% at large agencies, 10–15% boutique, 15–20% regional, on the artist's gross (NY law caps some engagements, §6.5) | Commission (15–20%) on the artist's gross |
| Day to day | Leads from the website, wedding fairs, planners; quotes to couples; checking which band is free; holds; contracts; deposits; final details (timeline, first dance, do-not-play list); day-of contacts; paying the bands | Pitching to buyers; **holds** (1st/2nd/3rd) on venue dates; offers; contracts and riders; advancing the show; settlement | Calendar, approvals, money overview, team communication |
| Tools today | Spreadsheets, Google Calendar, email, WhatsApp/SMS, a generic CRM (HoneyBook, Dubsado), sometimes a niche booking tool | Prism.fm, Gigwell, Muzeek, Overture, spreadsheets, Master Tour for the road | Spreadsheets, shared calendars, Master Tour, Bandsintown for Artists |
| Fit with BandWith today | **High**: quotes, client link, deposits, holds, lineups, deputies, riders and stage plots, setlists, to-dos, payouts (a do-not-play list does not exist yet, see the journeys doc §9) | Medium: holds, contracts, riders; ticketing and settlements missing | Medium: a calendar/money view across bands |

So the agency user's core jobs are: **who is free**, **what did we promise to whom**, **has the money come in and gone out**, **is everything ready for the day**. Most of their pain is in the gap between the agency and the act: chasing availability by text, forwarding details, "did you get the contract?", "what time is load-in?".

## 3. What agencies use today, and the gaps

Prices and the full scan are in the local strategy file (§15). Short version:

| Tool | Built for | What it does well | The gap BandWith can fill |
| --- | --- | --- | --- |
| **Gigwell** (US) | Touring and DJ booking agencies | Contracts with e-sign, payments, itineraries, booking page, mobile app; priced per agent seat, unlimited artists | Built for touring; the artist gets an itinerary, nothing about members, fees, deputies. |
| **Prism.fm** (US) | Venues and promoters first, agencies later | Holds to settlement, offers, commission, deposits, payouts to roster | Venue-centric, sales-led (no public price); no band-side app. |
| **Muzeek** | Artists, venues, promoters, agencies | Availability, confirmations, payments, commission settlements, Xero | Holds and e-sign only on the top tier; no member layer. |
| **Overture** (UK) | Small agencies, **including corporate and wedding acts** | Calendars, availability reports, enquiry form, contracts (Dropbox Sign), invoicing, commission reports, artist app with offline mode, client access | **The closest competitor in spirit.** UK-centred; the artist app is a read-only schedule; nothing inside the band. |
| **Stagent** (NL) | DJ and booking agencies | Contracts, invoices, payments, advancing, statements; priced by artist count | DJ-oriented, holds not a feature; invited artists only view. |
| **SystemOne**, **ABOSS**, **Artwin Live** (EU) | Agencies, artist teams | Requests, availability, e-sign, invoicing, advancing | Artist accounts view-only; per-agent or per-project pricing. |
| **Check Cherry** (US) | Wedding/cover bands and their booking agents | Online booking, contracts, deposits, client portal with song requests, member logins and availability | Single business focus; multi-band agencies not stated; no setlists/stage/rehearsals. Worth watching: it is the nearest US product to our band + client side. |
| **Master Tour**, **Artist Growth** | Tour managers, managers | Tour logistics, management finance | Not booking tools. |
| **Bandsintown** | Artists, venues | Fan reach, listings; "Pro" is for venues | No agency or booking back office. |
| **HoneyBook / Dubsado** | Any service business (used by event agencies) | Proposals, contracts, invoices, client portal | Not music-aware: no roster, avails, commission, lineups, riders. |
| **GigSalad / The Bash** | Lead marketplaces | Leads from clients for a booking fee | Not agency software; agencies use them as a lead source. |
| **Spreadsheets + email + WhatsApp/SMS** | Everyone, especially small agencies | Free, flexible | No source of truth, no history, no privacy, chasing by hand. (Vendors all say this is the incumbent; no independent survey found.) |

Pattern: every agency tool is agent-centric and gives the artist a free, read-only schedule. None covers what happens inside the band (lineup, member fees and payouts, deputies, setlists, rehearsals, per-member privacy).

**The gap, in one line: every booking tool treats the band as a contact at the end of an email. BandWith already *is* the band's tool.** An agency on BandWith gets answers from the band's real calendar, and the band gets the gig straight into the place where it already organises lineups, setlists, rehearsals and payouts. No competitor has both sides.

A second gap: **small agencies** (3–30 acts, 1–3 people), which are most agencies. Most booking software is priced and shaped for big rosters.

### 3.1 Market sample and teardown (11-30)

Desk research on 120 agency websites (80 US, Northeast first; 40 Italy) and a teardown of 10 tools (Stagent, ABOSS, SystemOne, Overture, Gigwell, Prism, Check Cherry, HoneyBook, BandCalendar, LiveDesk). The full notes, counts and sources are in the local strategy folder (§15), not in git.

- **Size [data]:** where a roster is public, three in four US agencies have 15 acts or fewer (median 9); Italy median 10. Most Northeast agencies run their own house bands; about one in six US "agencies" is a single big band with a brand.
- **Tools [data]:** a music-specific booking tool shows up on 3 of 80 US sites and on none of the 40 Italian ones. The real incumbent is a website form + spreadsheet + email/WhatsApp; the largest firms built their own (FileMaker portals and custom platforms).

### 3.2 Where we do better and more intuitively (UX rules for G1–G4)

Each line is a rule for the design, with the competitor gap it answers. Click counts are inferred from vendor guides, not measured.

1. **Avails answer themselves.** The band's and members' calendars answer an avails request with zero clicks for the band. Others block dates by hand or share a Google Calendar.
2. **The band answers in its own app.** Accept, counter, tick, share, from the place it already works. Elsewhere the artist gets a read-only portal or nothing.
3. **Members and deputies inside the yes.** "Drummer missing" shows before the band answers, and the deputy is found right there. No competitor has a member layer.
4. **Real holds.** Rank and expiry, visible to the band. Elsewhere an "option" has no rank or is hidden by default.
5. **Statuses come from facts.** Record the deposit and the deal is confirmed. No cards to drag, no automations to set up. One status chain on both sides.
6. **Zero staffing clicks.** An accepted offer fills lineup and member fees. Check Cherry needs about 6 clicks per musician.
7. **Fewer steps to a signed contract.** Inferred 10–14 on Stagent, 15–20 on SystemOne, 18–22 on ABOSS, 22–28 on Gigwell. Target: 8 or fewer from avails to signed.
8. **Fix a signer without restarting.** A wrong email or a new signer is edited in place; the contract does not go back to draft.
9. **Booking flows into the night.** The couple's songs reach the setlist and Stage; others stop at the invoice.
10. **Fee privacy by default.** Members see only their own fee; no per-person permission ticking.
11. **Phone and offline on both sides.** Prism and LiveDesk have no app, BandCalendar is a web page, none documents offline (D12).
12. **Bands off BandWith answer by link.** Email, SMS or WhatsApp, no account; one tap later brings the history into BandWith.
13. **An act is a real band, not a "brand" slot.** No cap on how many bands an agency shows; Check Cherry caps brands per tier.
14. **Show the band who holds the money.** Every pack and payout line says who collects (D9).
15. **Clear entry.** Public plans, monthly, with a trial; pay for acts booked, never for musicians who answer. Values stay in the local paid-plans doc.

## 4. The agency workspace

Web and iPad first (agencies work on laptops); the phone gets the inbox, the pipeline and quick actions. Built on the existing UI kit and layout rules (Duo postures, iPad `data-bw-wide`).

### 4.1 Roster
- **Acts**: one row per band, artist or duo. An act is either:
  - **Linked**: a band on BandWith that accepted the agency's invitation (§5.3). It shows the band's public profile (name, photo/logo, genres, lineup size, rider/stage plot if the band shares it).
  - **Off-app**: a record the agency keeps: name, contact person, email, phone, lineup size, default fee, notes, files (promo kit, rider PDF).
- Per act: default fee, default commission, travel radius, packages (e.g. "8-piece reception", "acoustic ceremony duo"), tags (wedding, corporate, jazz, Italian music…), the agent in charge.
- **Packages** across acts (wedding agencies sell these): "Ceremony quartet + 10-piece band", with the price the agency sells and the fees it pays each act.

### 4.2 Pipeline (the CRM part)
A board and a list, filtered by agent, act, month, stage:

`Request → Proposal → Offer out → On hold → Contract out → Confirmed → Done → Paid out` (+ `Lost`, `Declined`, `Cancelled`). Steps can be skipped (a client who already chose the act gets a firm offer straight away).

- **Request**: from the client (typed in, or later from an inquiry form, §12). Date, place, type of event, guests, budget, notes.
- **Proposal**: 1–3 options on the agency's client page; the client can hold one.
- **Offer out**: the agency sent **hold requests** or **firm offers** to one or more acts (§5). Several acts can be asked for the same request ("first to hold", or "ask in order").
- **On hold**: every act needed answered **Hold** to a hold request, until a day the agency set (the act may shorten it). Hold rank (1st, 2nd, 3rd) is computed per act and date.
- **Contract out → Confirmed**: every act accepted its **firm offer** and artist agreement; the client contract is out. The deal is confirmed when the deposit is recorded (or on signature, or by hand: an agency setting); confirming the deal confirms each offer and each linked band's gig. `Lost` = the client said no; `Declined` = no act could take it; `Cancelled` = after confirmation.
- **Done → Paid out**: the gig happened; the client's balance came in; the act was paid; the commission is recorded.
- Every card shows: client, date, act(s), client price, act fee, commission, deposit status, the next action and its due date ("1st hold expires Tue", "Balance due Jun 2").

### 4.3 Avails calendar
- One calendar across the roster: per day, each act is **free**, **busy**, **on hold** (with rank) or **unknown**.
- Linked bands: computed from the band's calendar and its members' free/busy (§5.1, privacy in §6). Off-app acts: from their replies to avails requests, plus what the agency typed.
- "Who is free on Saturday June 12 within 40 miles of Garden City?" is one filter.

### 4.4 Contacts
- **Clients** (couples, companies, planners), **venues** (address, load-in notes, curfew, house sound, venue coordinator), **planners and partners**. Each has a history of deals, documents and messages.
- Import from CSV (Google Contacts / spreadsheet).

### 4.5 Documents
- **Client contract** (agency ↔ client) and **artist agreement** (agency ↔ act), from the agency's own templates with merge fields; typed-name acceptance with time and version, as on the quote page today; PDF.
- Riders, stage plots, timelines, do-not-play lists, invoices/payment requests. Stored in an agency bucket; the act's own rider is linked, not copied (§6.3).

### 4.6 Money (ledger only)
- Per deal: client price, deposit(s) and due dates, act fee(s), commission (percent or amount), costs (travel, sound hire), and who collects from the client.
- Two models per deal:
  - **Commission**: the act's fee is the price; the agency's cut is a percentage the act sees.
  - **Buy-sell (markup)**: the agency sells at its price and pays the act a fixed fee; **the act never sees the client price**. With buy-sell, the act collects from the client only on a separate invoice for its own amount, and the app warns that the act will see what it collects (journeys doc §4.14).
- Who collects, three cases seen in the market. **Decided 11-30: all three are supported, with a default set once per agency and a change on any single deal** (agencies mix them by client type: weddings and companies one way, a weekly bar gig another):
  - **Split** (very common with function and wedding agencies): the agency collects the **deposit** (often about its commission) and the act collects the **balance** from the client on the day;
  - **Agency collects everything** and pays the act net (the client sees one price);
  - **Act collects everything** and then owes the agency its commission (invoice). The ledger shows what is due and what was recorded as paid, with method (transfer, Zelle, check, cash, card, other) and date.
- Reports: commission by month / agent / act, pipeline value by stage, deposits outstanding, acts to pay, client balances due, conversion rate (requests → confirmed). CSV export for the accountant.
- **Online payments (Stripe) are not part of this plan.** BandWith records the money; clients keep paying by ACH, Zelle, check, wire or card as today. Stripe stays in "Later" (§11).

### 4.7 Communication log
- Every offer, reply, counter, view ("opened Tue 3:12 pm"), email sent, contract signed, payment recorded and note, on one timeline per deal and per contact.
- **Agency ↔ band chat** per deal for linked bands (a chat kind that only the agency's people and the band's **admins** join; members never). Off-app acts write from their offer page; the agency answers in the app, as on the quote page today.
- In that chat the band admin can pass a message or a document on to the members with **Share with the band** (members get the content, never the chat). The agency's side panel shows the deal card and **readiness signals from the band's app**: lineup filled (count only, names only if the band shares them), setlist ready, stage plot attached. Off-app acts have no signals, only what they tick on their page.

### 4.8 Agency team (seats)
| Role | Sees | Does |
| --- | --- | --- |
| **Owner** | everything, billing | everything, manages seats |
| **Agent** | all deals and the roster (or only "mine", an owner setting); commission on own deals | requests, offers, holds, contracts, messages |
| **Coordinator** | deals and logistics, **no money columns** | timelines, advancing, day-of details, documents |
| **Finance** | money and reports | ledger, payments, exports |

The MVP ships Owner and Agent; Coordinator and Finance come in G3.

**Agent cuts** (G3): per agent, one rule: a share of what the agency keeps (recommended), a share of the client price, or a flat amount per gig. A cut is due only when the client has paid in full. Each agent sees only their own line; the owner sees all; Finance sees totals for payroll.

### 4.9 Money and people screens (agreed in the 11-30 mockups)

Deal cards everywhere use the **date tile** design (variant A, chosen by the owner): date tile with a type-color bar, title, place, act with initials, **one big number** (client value) with "you keep $X · %" under it, and an action strip only when the agency must act.

| Screen | What it holds |
| --- | --- |
| **Money** tab | Four numbers: to collect (with how many late), **held for acts** (client money not yet paid out), to pay acts, kept this month. *Coming in from clients*: next 10 days, later, paid; automatic reminders 3 days before and on the due date, then the item goes to *Needs you*. *Going out to acts*: to pay and paid, under the agency's own rule (e.g. "the week after the gig, once the client paid"); a payout waits, flagged, if the client is late. Next 8 weeks in vs out, with the tight week called out. Money in the account split into held for acts vs the agency's own. W-9 status per act (1099-NEC in January). Export to QuickBooks, Xero or CSV. |
| **Deal → Money** | Where the client's money goes (client → agency → act), deposit and balance status, the money timeline (paid, invoice opened, reminders, due, gig, act payout), **extras priced in advance** with their split (overtime per 30 min, ceremony set, parking at cost), who collects on this deal, what each side sees, what happens on a cancellation. |
| **Offer → Price** step | Commission vs flat fee side by side for the same gig: client price, act's share, what the agency keeps, pros and risks, what each side sees. The agency's default model is preselected. |
| **Band side, phone** | "Skyline paid you $9,500" (the Gallo–Reyes wedding in the mockups) (received date, method, statement link); the leader splits it to members by their usual fees, the rest stays in the band fund; each member sees only their own fee; upcoming payments from the agency, synced. |
| **Act statement** | Monthly, per act (PDF and email, e.g. on the 1st): gigs played and paid, confirmed gigs and when they will be paid, totals for the month and the year, W-9 on file, 1099-NEC note. |
| **Clients** | Clients by kind (planners, venues, companies, couples), events, billed, kept, next event. A planner card shows how much work they send, the win rate and their preferences: planners are the agency's best source of work. |
| **Agents** | Kept per agent for the year, the cut and what is still due, November deal by deal, the cut rule per agent. |

### 4.10 Band pack: to-dos, rider and stage plot from the agency

The agency prepares **what the act must do and know** for a gig once, and both kinds of act receive it.

- **To-dos** per act on the deal (sign the agreement, W-9, lineup names, learn the first dance, setlist draft, van plates, dress code), each with a due date and who it is for. Each act sees only its own tasks.
- **Venue rider**: what the venue gives (power, sound limits, load-in time and gate, green room, meals, parking, what is not allowed). Saved **on the venue** and reused for every gig there.
- **Stage plot**: for a linked band, the plot on that gig in the band's app (`event_stage`, 092: plots are per gig), kept in sync (the agency reads it, never edits it); for an off-app act, a plot the agency draws or uploads, and the act can send its own.
- **Venue templates**: "Oheka Castle · wedding" pre-fills tasks and rider for every new deal at that venue. Saved tasks can be picked one by one.
- **Band on BandWith**: tasks land in the gig's **To-do** (`rehearsal_tasks`) with a "From Skyline" mark and due dates; **reminders before the due date are new** (today only "assigned" and "completed" notify). The venue rider fills the gig's existing **venue provides** list (092); the timeline appears on the gig. The leader shares with members what they need (load-in, dress, meals); fees stay private. The band can add its own tasks next to the agency's ones, and those stay band-only.
- **Band not on BandWith (yet)**: the same pack on its **gig page** (the `/offer.html` link, by email and text): tick boxes, W-9 upload, rider and plot view, no account. A quiet "Manage it in BandWith, free" invites them in; joining keeps the history (G3 claim).
- **Agency side**: progress per act, a reminder 3 days before each due date, late tasks in *Needs you*. "Preview as the band" shows exactly what each act sees.
- **Hidden from acts**: client phone and email (D3), the client price in buy-sell (D7), other acts' tasks.
- Phase: **G2** (tasks, rider, plot, both sides); venue templates and saved tasks in **G3**. Mockups: band pack tab, the two phones side by side.

### 4.11 Working offline (required, D12)

Agents work at venues, wedding fairs and on the road; band leaders are in basements and backstage. Agency mode must **open, read and do most of the work with no signal**, then sync. It is designed in from G1, not added later.

**What BandWith already has** (checked on `origin/main` 58af9cef1):
- An on-device store: IndexedDB `bandwith_offline_db` with a localStorage fallback (`src/lib/offline/storage.ts`); keys are per account and per band (`bw:<user>:<band>:<query>`); sign-out wipes them (except a few kept outboxes).
- Cached reads for bands, members and events (`useData.ts`): the last copy shows at once, then the server's.
- A **mutation queue** per account with retries, back-off, temporary ids and replay of a gig's extras (`syncQueue.ts`, `eventExtras.ts`); today it knows **events only** (create, update, delete).
- The **chat outbox** (#291), the offline banner and the pending count (`useNetworkStatus`), live packs kept for Stage with no signal (`livePackStore.ts`), Stage over Bluetooth between phones.
- The **native app** (iPhone, iPad, Android) opens with no network, because the app is bundled. **The web app does not**: there is no service worker, so app.bandwith.fun needs the network to load.

**What agency mode adds:**

1. **A dedicated agency store.** A separate IndexedDB database (`bandwith_agency_db`), one object store per kind (deals, offers, acts, contacts, venues, messages, ledger, outbox), with indexes on date, stage, act and agent. The band store keeps one JSON blob per screen, which is fine for one band; an agency has hundreds of deals and contacts, and offline it must still **search and filter** ("deals in June", "venues in Suffolk", "Brightwater's next gigs"). Each record keeps its server version and `updated_at`.
2. **What is kept on the device** (the working set, refreshed whenever online):
   - every open deal (request to contract out), every deal from 30 days ago to 120 days ahead, the roster, contacts and venues (with venue rider and load-in notes);
   - for each gig in the **next 14 days**: the full deal: offers, timeline, pack and its progress, day-of contacts, the act's plot snapshot, and the PDFs of the offer and the contracts;
   - the last known avails answer per act and date, with "checked at";
   - the last 200 messages of each deal chat;
   - Money: the numbers and the ledger lines, **only for the roles that see money** (the device keeps exactly what the server returned to that role: a coordinator's phone never holds money);
   - **Tonight**: on the day of a gig, at 2 pm in the venue's time zone, the app loads everything that night needs, so the board works in a castle with no coverage.
   - "**Keep offline**" on any deal pins it with its documents; the budget is about 50 MB per agency, oldest first out.
3. **What can be done offline** (queued, sent when back online, in order):
   - requests, notes, contacts, venues, timelines, pack tasks: created and edited;
   - **hold requests, offers, avails requests and emails: written and queued** in an **Outbox** that says "Sends when you're back online", where each one can be edited or cancelled before it goes;
   - messages (the chat outbox pattern of #291);
   - ledger lines (payment received, payout made), marked "Not synced";
   - Tonight: "arrived", notes, overtime recorded.
4. **What needs a connection**, and says so: confirming a deal (it changes each band's gig and sends the packs), accepting or countering on the band side (a contract, and the hold rank needs the server), claiming an act, unlinking, seats and billing, exports, the repertoire check and automatic avails (computed on the server).
5. **Sync and conflicts.** Every queued write carries a client id (the pattern already used for to-dos, #297), so a retry never doubles it, and the version it was made on.
   - Different fields changed on both sides: both are kept.
   - The same field changed on the server meanwhile: **the server's value stays** and the agent sees "Not applied: Marcus changed load-in to 4:00 pm at 3:12 pm", with **Use mine** (agency-owned fields only; never on anything the band owns).
   - A queued offer whose situation changed (the hold expired, the act declined, the deal was cancelled) is **not sent**; it stays in the Outbox with the reason.
   - Ledger lines are append-only: no conflicts, only duplicates, which the client id removes.
6. **Band side.** Agency items reach a band's existing caches (its gigs, to-dos, stage). New: the **offers inbox** is cached (read offline; Accept and Counter say "needs a connection"); agency-task ticks, "Got it" and deal-chat messages join the queue and the outbox. The band's mutation queue grows from events-only to these types.
7. **Off-app acts.** The `/offer.html` gig page keeps a read-only copy of the last version opened (schedule, address, rider, plot, contacts), with "Saved · updated 3:12 pm"; ticking tasks needs a connection.
8. **Web.** A **service worker** (new) caches the app shell for app.bandwith.fun so the agency web app opens offline, with an "Update ready, reload" prompt after each deploy so nobody runs an old version for days. It ships for the agency web first; turning it on for the band web app is a separate decision, after it proves itself.
9. **Privacy on the device.** The agency store is wiped on sign-out, when the seat is removed (the app learns it on the next contact) and when the agency closes. Data not refreshed for **30 days** is hidden until the device reconnects. **W-9s, tax IDs and signed contracts with signatures are never kept on the device**; the offer and contract PDFs kept for the next 14 days carry no tax data.
10. **What people see.** The existing offline banner, "Updated 3:12 pm" on every screen read from the device, a "Not synced" mark on each queued item, the Outbox with its count, and a "Keep offline" switch per deal.
11. **Tests.** Every agency flow gets an offline case: Playwright offline mode for the web and the service worker, and the emulator pass in airplane mode (iPhone, iPad, Duo postures, Android), per the integration test rule. Conflict cases run against a rolled-back database.

## 5. One deal, two sides: the band on BandWith and the band off BandWith

Example used below (invented): Skyline Entertainment books **The Brightwater Band** (8 piece) for the Rossi–Chen wedding, **Sat Jun 12, 2027, Oheka Castle, Huntington NY**, reception 7:00–11:00 pm, load-in 4:30 pm. Client price $14,500 (buy-sell), act fee $9,000, deposit 50% to the agency at signing, act paid within 7 days after the event.

### 5.1 Avails request (before the offer)
The agent picks the date and 6 acts and sends one request.

| | Band on BandWith | Band off BandWith |
| --- | --- | --- |
| What arrives | Nothing for most requests: **the answer is automatic** if the band turned on "Share availability with Skyline" (§6.2). Otherwise one inbox item for the admins: "Skyline asks: free Sat Jun 12?" with Free / Busy. | Email + SMS/WhatsApp share: "Are you free Sat Jun 12, 2027 (Huntington, NY)?" with a link. |
| What they can do | Admins can let the app answer, or answer by hand. Members are asked only later, through the **date on hold** card, when the band holds or accepts (band setting, §5.2). | One tap: Free / Busy / Maybe, plus a note. No account. |
| What the agency gets | Free / busy / on hold (and rank), never the other gig's name, client or fee. | The answer, the time, the note. |

### 5.2 The offer

**Band on BandWith (linked act):**
- **Who is notified**: the band's **admins** (push + inbox, in their language). Members are not.
- **What the admins see**: agency, agent, date, venue (city and full address), times (load-in, soundcheck, sets), dress code, lineup asked for (e.g. "8 piece with horns"), **the act fee**, deposit terms and when the band gets paid, the agreement PDF, notes, and the **day-of contact** (the agency's coordinator, or the venue's). The **end client's** email and phone are hidden by default (an agency choice per deal, §14 D3). In buy-sell, the client price is never shown.
- **What they can do**:
  - **Hold** (to a hold request; the agency set the expiry, e.g. "until Tue Dec 8", and the band may shorten it) → hold rank on the agency's side.
  - **Accept** (to a firm offer, typed name) → the deal can go to contract.
  - On **Hold or Accept** the band's gig exists as `tentative`, linked to the offer, with an "Agency: Skyline" tag, so the band's calendar shows the date as taken. Today every tentative gig sends members the **date on hold** card (day, time, place only) after about 2 minutes (178 sweep, 111); for agency gigs a **band setting** decides: on hold, on accept (default) or never (new flag the sweep respects).
  - **Counter** (fee and/or terms + note) → the agency gets it in the deal timeline; it accepts or answers with a new offer version.
  - **Decline** (optional reason).
  - **Message** in the deal chat.
- **When it's confirmed** (contracts signed, the agency marks it confirmed or the deposit is recorded): the band's event becomes `confirmed`. From there **it is a normal BandWith gig**: the admin builds the lineup, invites members with **their own fees** (the agency never sees them), adds deputies, the setlist, the rehearsal (and the do-not-play list once it exists, idea 17). Logistics changes made by the agency (time, address, timeline) update the band's event and send the usual "changed" notices to members (the deputy page already shows "what changed").
- **After the gig**: the agency records the payout → the band's admins see "Paid by Skyline $9,000 on Jun 18" on the event's money panel (admins only), and that amount is the gig's income for the band's own payouts to members (Payouts due #74 keeps working unchanged).

**Band off BandWith (off-app act):**
- **What arrives**: an email from `noreply@bandwith.fun` with **reply-to = the agent's email**, the agency's name and logo, in the act's language, with a link to **`/offer.html?t=<64-hex token>`** and the offer PDF attached. The agent can also copy the link to WhatsApp/SMS.
- **The page** (no account; same build and look as `/quote.html` and `/deputy.html`, agency-branded):
  - offer details as above, the agreement to read and accept by typed name (time and version recorded), PDF download;
  - **Accept / Hold / Counter / Decline**, and **Message the agency** (the agency answers in the app; the reply shows here);
  - once accepted: the address and map, **Add to calendar** (one-off .ics, Google Calendar, or a subscription that follows changes, as for deputies), the timeline and day-of contacts, and what changed since they accepted ("Still OK?");
  - **money**: "Deposit received by Skyline", "Your payment: $9,000, due by Jun 19", then "Paid on Jun 18";
  - upload their rider / stage plot / W-9 (agency-only bucket).
- **One link per act, not only per offer**: the act also gets an **act page** (`/offer.html?a=<act token>`) listing every booking with that agency (upcoming, holds, paid), so a band that works often with the agency keeps one bookmark. Rotating the token is one tap for the agency (as deputy tokens, `087_deputy_unlink`).
- **What it costs them**: nothing. **What it never shows**: other acts, other clients, the agency's prices, commission in buy-sell.

### 5.3 Joining BandWith, with history
- On every offer and act page: **"Manage this gig in BandWith (free)"**. It opens the app with `?agency_act=<token>`; the token alone is not enough: the account email must match the act's contact email at the agency, or the agency approves the claim. After sign-up the person creates their band (or picks an existing one where they are admin), and the server **links the act to the band** and **creates the band's events** for every accepted / on hold / confirmed booking, with fees, times and documents. Past paid bookings come as completed events, so the band's income history starts filled.
- From then on the act is "linked": new offers arrive in the app; the off-app page shows "Open in BandWith".
- The same works the other way: a band admin can invite their agency ("Your agency can send you offers and check your availability in BandWith"), which creates the agency workspace on the agency's first sign-in (growth loop, §12).

### 5.4 Who sees what on one deal

| Item | Agency | Band admins (on BandWith) | Band members | Off-app act page | Client |
| --- | --- | --- | --- | --- | --- |
| Date, venue, times, logistics | ✓ | ✓ | ✓ (once confirmed; hold card before) | ✓ | ✓ (client page) |
| Client name | ✓ | ✓ | event title only | ✓ | — |
| Client email/phone | ✓ | only if the agency shares it | — | only if shared | — |
| Client price (buy-sell) | ✓ | — | — | — | ✓ |
| Act fee | ✓ | ✓ | — | ✓ | — |
| Commission (commission model) | ✓ | ✓ | — | ✓ | — |
| Member fees, lineup money | — | ✓ | own fee only | — | — |
| Band's other gigs and why it is busy | — | ✓ | as today | — | — |
| Setlist, do-not-play, timeline | the parts the band shares | ✓ | ✓ | ✓ (timeline) | the client fills the requests |

## 6. Privacy, permissions and data ownership

### 6.1 Rules (they extend the existing ones, they do not change them)
1. **Members see only their own fee and logistics** (decided 2026-11-13). An agency deal never shows members the act fee, the client price or the commission.
2. **Band admins see the band's money**, including what the agency pays the band. They never see the agency's other deals, clients or margins.
3. **The agency sees only what the band shares with it**, the list in the journeys doc §5.1: offers and replies, the logistics it booked, availability as one word, and, only when the band turns each on for that agency, the repertoire check (titles asked only), readiness (yes/no), the gig's plots and inputs (read-only), the lineup count and live status on the night. It never reads `events`, `event_members`, `chats`, `transactions` or any band table. It never sees member names unless the band shares the lineup for a deal (for day-of call sheets).
4. **Everything that crosses goes through SECURITY DEFINER RPCs** with explicit column lists, as `bw_event_private()` (078) and the token RPCs (084, 099) do today. No table grants to `anon`; new `authenticated` grants listed in `columnGrants.test.ts`.
5. **Agency coordinators never see money columns**; finance sees money and no messages (G3).

### 6.2 Availability sharing (per band, per agency)
- In band Settings → Agencies: for each linked agency, **Share availability**: Off / Busy-free only (default) / Busy-free + hold details for this agency's own holds.
- "Busy" is computed on the server from the band's events (any non-cancelled gig or rehearsal that day) and, if the band wants, the members' free count (`bw_band_free_slots`, 095) against a threshold ("busy if fewer than 6 of 8 are free"). Only the word comes back.
- A band can link to **several agencies**; each sees only its own holds and offers. A hold from agency A shows to agency B as "busy" or "on hold" (no name), as the band chooses.

### 6.3 Who owns which data

| Data | Owner | Notes |
| --- | --- | --- |
| Agency, seats, roster records, packages | Agency | |
| Clients, venues, planners | Agency | The band gets only what each offer shares. |
| Deals, offers, contracts with the client, ledger, commission, activity log | Agency | Its business records. |
| The offer as received (a snapshot) and the band's reply | Both | Kept on both sides, frozen per version, as `answer_snapshot` on deputy requests. |
| The band's event created from an offer, its lineup, member fees, setlist, chat | Band | Created by the band's acceptance; the agency can propose logistics changes, the band's event follows them while linked. |
| The artist agreement PDF the band signed | Both | Each side keeps its copy. |
| The band's rider / stage plot / profile | Band | The agency sees the shared version by link (as `rider.html` today), not a copy. |
| Off-app act record and its uploads | Agency | Until the act joins; on joining, the act's own uploads are copied to the band. |

### 6.4 When a band leaves an agency (or the agency drops a band)
- **The link ends at once** for new work: no new hold requests or offers, no more availability, readiness, plots or live status.
- **Confirmed future gigs stay on both sides** (they are contracts) and keep a **deal-scoped link until each is settled**: its deal chat, changes with *Got it*, the pack and the payout record keep working. After settlement the chat becomes read-only and the gig's fields unlock for the band. The band sees a banner on those gigs.
- **Open offers and holds are withdrawn** automatically, with a notice to both.
- **History stays on both sides**: the agency keeps its deal records (it needs them for accounting); the band keeps its events and the money it recorded. Neither side can delete the other's copy.
- **Agency closes its workspace**: the bands keep everything on their side; the agency's data follows the account deletion rules already in the app (export first, then deletion after the grace period).
- **An agent leaves the agency**: their seat is removed; deals stay with the agency and are reassigned.

### 6.5 Legal notes (to check, not conclusions)
- **BandWith is software, never the agent.** It does not find work, does not negotiate, does not take a cut of the act's fee. This matters because acting as an agent can need a licence: in **New York**, whoever procures engagements for artists is a theatrical employment agency and needs a licence (General Business Law art. 11, §§171–172); in **California** the Talent Agencies Act applies. Those are the agency's obligations; the Terms must say BandWith is a tool and the agency is responsible for its own licences.
- Consequences for the product, NY first: GBL §185 caps the fee for theatrical engagements (with a higher cap for orchestra, opera and concert engagements), and Arts and Cultural Affairs Law §37.03 asks contracts to show the gross commission and the agency's licence number. So the commission is **always configurable per deal** (no hard-coded default), the agency profile has a **licence number** field, and the artist agreement template can print both. A lawyer confirms before launch.
- E-signatures by typed name with time and version are what the quote page does today (it does not record the IP; adding it is new if the lawyer wants it); under ESIGN/UETA that is generally valid for service contracts. A lawyer should confirm the wording before agencies rely on it for client contracts.
- **US tax**: agencies paying acts may need W-9s and 1099-NEC; the act page lets the act upload a W-9 to the agency only. BandWith stores it, never files it.
- Terms/Privacy operator update is already due before any paid launch (company & founders note); agency mode adds "agency as controller of its client data, BandWith as processor".

## 7. How it fits the current model

| Today | With agency mode |
| --- | --- |
| `bands` + `band_members (role admin/member)` | New `agencies` + `agency_members (role owner/agent/coordinator/finance)`. `UserRole` in `permissions.ts` stays band-only; agency permissions are a separate map (`agencyPermissions.ts`), so nothing in the band app changes meaning. |
| `events` (band), `quotes` + `quote_links` (client page), `contracts` (admin-only) | The band's event is created by accepting an offer and carries `agency_offer_id`. The agency's deal is **not** a band quote: the agency's client page is a new token page built on the `/quote.html` code (§12, idea 3). Band quotes and contracts stay the band's own tools for its direct clients. |
| Date on hold (178): every `tentative` gig is quote-stage (111), so members get the free/busy card after about 2 minutes | Agency gigs are tentative from hold or accept; a band setting (on hold / on accept / never) and a flag the sweep respects decide when members are asked. |
| Free slots (095): counts only | Reused for automatic avails, returning one word. |
| Deputies (069, 084, 086): token page, claim link, "Deputy gigs" home | Same pattern for off-app acts: token page, act page, claim with history. Code shared where possible (page shell, strings, calendar feed). |
| Rider page (`rider.html`) | The band shares its rider with the agency by the same link. |
| Payouts (057, 093), Payouts due (#74) | Unchanged. The agency's payout becomes the band's income on the event. |
| Notifications (translated, 088–090); to-dos send none today | New types, band admins only: `agency_avails`, `agency_offer`, `agency_hold`, `agency_confirmed`, `agency_pack`, `agency_task_due`, `agency_offer_changed`, `agency_music`, `agency_extra`, `agency_paid`, `agency_link` (matrix in the journeys doc §6). |
| Paid plans (`paid-plans.md`): Free / Pro / Maestro, per band, values in DB | A fourth plan family on the **agency**, same tables pattern: `agency_plans`, keys in `plan_limits` with an `agency_*` prefix. Bands keep their own plan. Maestro is folded into Agency Solo (D5, 11-30): the band side keeps Free / Pro, and "Pro included" is granted by an active agency link. Offers received never count against a band's limits (§8). |
| Stripe Connect (update B, on hold) | Not needed. The ledger works without it. **Withdrawn 12-07:** no Stripe in this plan at all; money between agency and act follows the level-1 payout pattern (§16.2-C). |

## 8. Plan shape (no prices)

Values (prices, seat counts, roster sizes, discounts) only in the local strategy file and later in the database, as for band plans.

- **Billing on the agency workspace**, paid by the owner, independent of the bands' plans.
- **Recommended shape: tiers by roster size, with seats included and extra seats paid.**
  - **Agency Starter**: a small roster and 1–2 seats; full pipeline, offers, avails, ledger.
  - **Agency Pro**: a larger roster, more seats, contracts with own templates, branded client and act pages, reports and exports, roles (coordinator, finance).
  - **Agency Plus** (or "talk to us"): large roster, many seats, priority help, data import done for them.
  - Why tiers by roster and not per band: agencies have many off-app acts that pay nothing and use little; pricing per linked band would punish the agency for bringing bands to BandWith, which is the growth loop we want.
- **Option "cover your roster"**: the agency pays a per-band add-on that gives its linked bands **Pro** while they are on its roster (a `band_plans` row with `source = 'agency'`). It is a selling point for the agency ("free Pro for the bands you book") and puts bands on Pro. When the band leaves the agency, the band falls back to its own plan, with the usual grace and over-limit rules.
- **What stays free for bands**: receiving offers, avails, the act page, accepting, the agency chat. Offers from agencies do not count against `quotes_sent_month` or any band limit.
- **Trial**: one trial per agency workspace (as `plan_trials`).
- **The 11-23 outreach promise**: agencies that answered get **1 year free** (a grant `grant_reason = 'outreach'`, `grant_until` = one year from their start), then a **founding price** locked by a Paddle price ID, exactly like founding bands.
- **Paddle web checkout only** (same as band plans; no in-app purchase for agencies in the MVP, since agency mode is web/iPad-first and sold B2B).

## 9. Data model sketch

Migration block to reserve at build time (e.g. **230–249**). All additive, idempotent, applied by hand after a rollback-only dry run (with the dry-run commit trap rule) and the owner's OK. RLS on every table; no `anon` grants.

| Table | Key columns | RLS / access |
| --- | --- | --- |
| `agencies` | id, name, logo_path, brand_color, country, currency, timezone, default_language, licence_number, created_by | agency members read; owner writes |
| `agency_members` | agency_id, user_id, role (`owner`/`agent`/`coordinator`/`finance`), sees_all_deals, status | same agency only |
| `agency_invitations` | agency_id, email, role, token | owner |
| `agency_acts` | id, agency_id, band_id NULL (linked), name, contact_name/email/phone, lineup_size, default_fee, default_commission_pct, tags[], agent_id, link_status (`off_app`/`invited`/`linked`/`unlinked`), act_token (64 hex) | agency members; band side via RPC only |
| `agency_band_links` | agency_id, band_id, status, share_availability (`off`/`busy_free`/`with_holds`), busy_threshold, linked_at, unlinked_at, unlinked_by | agency members read their rows; **band admins** read/write their band's rows via RPC |
| `agency_contacts` | id, agency_id, kind (`client`/`venue`/`planner`/`other`), name, company, email, phone, address, notes | agency members |
| `agency_deals` | id, agency_id, client_id, venue_id, agent_id, title, event_type, event_date, times, guests, stage (`request`…`paid_out`/`lost`…), money_model (`commission`/`buy_sell`), client_price, currency, collected_by (`split`/`agency`/`act`), share_client_contact bool, next_action, next_action_due | agency members; money columns hidden from coordinators through an RPC view |
| `agency_offers` | id, deal_id, act_id, version, kind (`hold_request`/`firm`), status (`draft`/`sent`/`seen`/`held`/`countered`/`accepted`/`confirmed`/`declined`/`withdrawn`/`released`/`expired`), hold_rank, hold_until, extras jsonb, act_fee, commission_pct/amount, deposit_terms, payment_due, logistics jsonb, agreement_doc_id, token (64 hex), band_event_id NULL, reply_note, counter jsonb, answer_snapshot jsonb | agency members; band admins via `bw_band_agency_offers` / `bw_agency_offer_reply`; anon via `bw_offer_link_view` / `bw_offer_link_reply` (token) |
| `agency_avails_requests` / `agency_avails_answers` | request: agency, dates[], area, note; answer: act, date, answer (`free`/`busy`/`maybe`/`hold`), source (`auto`/`admin`/`link`), answered_at | agency members; band admins / token page via RPC |
| `agency_documents` | id, agency_id, deal_id, kind (`client_contract`/`artist_agreement`/`rider`/`timeline`/`w9`/`other`), version, file_path, accepted_by_name, accepted_at, accepted_ip | agency members; the act sees its own via RPC/token |
| `agency_ledger` | id, deal_id, offer_id NULL, direction (`client_to_agency`/`agency_to_act`/`act_to_agency`/`cost`), amount, currency, due_on, paid_on, method, note, recorded_by | agency owner/agent/finance; band admins see the `agency_to_act` / `act_to_agency` lines of their offers via RPC |
| `agency_activity` | id, agency_id, deal_id, contact_id, act_id, kind, payload jsonb, at, actor | agency members (append-only) |
| `agency_plans` | agency_id, plan, source, status, trial_ends_at, grant_reason, grant_until | as `band_plans` (§3 of `paid-plans.md`) |
| `events` (existing) | + `agency_offer_id` NULL | admin-only column, read through `bw_event_private()`; **not** added to the members' column grant (081) |
| `chats` (existing) | + `type` `agency_deal`, participants = agency people + band admins | existing chat RLS + a guard that only band admins and agency members join |

Storage: bucket `agency-files/<agency_id>/…`, readable by agency members; token pages get short-lived signed URLs for the act's own documents only.

Key RPCs: `bw_agency_send_offer`, `bw_agency_offer_reply` (band admin), `bw_offer_link_view` / `bw_offer_link_reply` / `bw_offer_link_sign` (anon, token), `bw_agency_avails` (returns one word per act and date, linked bands only), `bw_agency_claim_act` (sign-up with history), `bw_agency_unlink`, `bw_agency_record_payment`. Every one with a dry-run test on production in a rolled-back transaction (agency owner / agent / coordinator, band admin, band member, outsider, anon), as for every migration so far.

## 10. Effect on the app, the site and the Academy

**App**
- Workspace switcher: bands, "Deputy gigs", and agencies in one list.
- Agency home (web/iPad first): today's actions, pipeline board, avails calendar, roster, contacts, money, reports, settings (team, templates, branding, plan).
- Band side: **Settings → Agencies** (links, availability sharing, unlink), **offers in the inbox** (admins), an **"Agency" tag and panel** on linked events, the deal chat. Members: no change except the agency name on the gig.
- Six languages from day one (strings via `src/lib/i18n`); the offer and act pages in the act's language; US English by default, miles, $ and 12-hour times for US agencies.
- Every screen through the existing gates: Duo postures, iPad portrait, 10 Playwright profiles, failing-first tests, XState lifecycles (`agency-offer`: draft → sent → seen → held/countered → accepted → confirmed / declined / withdrawn / released / expired; `agency-link`: invited → linked → unlinked).

**Site (bandwith.fun)**
- A **"For agencies"** page (EN/IT/ES dictionaries) with the two-sided story: "Your bands already use BandWith. Book them where they live." Agency pricing on the pricing page when plans go live.
- SEO pages for "booking agency software", "wedding band agency CRM", "band availability calendar for agencies" (with the existing prerender pipeline, #247).

**Academy and handbook**
- New section **"For agencies"** (set up, roster, avails, offers, contracts, money, team).
- New band-side article **"Working with an agency"** (accepting offers, what the agency sees, unlinking).
- Off-app act help as a short FAQ on the offer page itself.
- Both handbook PDFs updated at the end of each phase, demo data with an invented NY agency (release coherence rule).

## 11. Phases, MVP first

Rough build time at the current pace with parallel sessions; each phase ships behind a platform switch (`agency_mode`, off by default, on for chosen agencies first) and goes through the release rules (never auto-released).

| Phase | What | Rough time | Depends on |
| --- | --- | --- | --- |
| **G0 Decisions + legal** | Owner decisions (§14); lawyer read on "software not agent", e-sign wording, NY/CA licences; 2–3 interviews with the outreach agencies | owner time, ~1 week | — |
| **G1 MVP** | Agency workspace + seats (owner, agent); roster (linked + off-app) with **CSV import** of contacts and acts; contacts; pipeline board/list; **offers both sides** (in-app for admins + `/offer.html`): hold requests and firm offers, hold/counter/accept/decline; band gig created on hold or accept, with the members' date-on-hold setting; **avails** (auto for linked bands, one-tap page for off-app); **agency ↔ band deal chat** (admins only); **ledger** with both money models and the three collection cases; confirm on deposit (idea 25); find a replacement (idea 24); activity log; emails via the existing send-email function with agency reply-to; **offline foundations** (§4.11: agency store, working set, Outbox and queue with client ids and conflict rule, offline marks, service worker for the agency web app, offline test cases) | 5–6 weeks | G0 |
| **G2 Contracts, client page, pack** | Agency templates with merge fields; artist agreement + client contract with typed-name acceptance and PDFs; **agency-branded client page** (on the `/quote.html` code: proposal with repertoire match, accept, deposit instructions, balance, **music requests**); hold expiry reminders; act page (all bookings, one link); **band pack** (§4.10) with the new band-side pieces (agency-task origin, admin-only ticks, due reminders); **do-not-play and song requests** on the band's gig; Got it on changes (26); COI tracking (27); quiet hours and digest (31); inquiry form → request | 4–5 weeks | G1 |
| **G3 Growth + team** | **Claim with history** (`?agency_act=`, email match or agency approval); band-invites-agency loop; roles coordinator/finance; agent cuts; act statements and the 1099 pack (33); reports and CSV export; packages across acts; calendar feeds per agent; venue templates and saved tasks; readiness signals; **Tonight**; day-of sheet and multi-act run of show (7, 28); rebook radar (20); price memory (29); response clock (30) | 3–4 weeks | G1, G2 |
| **G4 Billing** | Agency plans in the same entitlement tables (switched off), "cover your roster" add-on, outreach grants, Paddle products | 1–2 weeks | band plans P1–P6 |
| **Later** | Reviews after the gig (21); weather watch (32); ~~Stripe deposits on the client page~~ (withdrawn 12-07, §16.2-C); Google Calendar two-way; email-in parsing (12); concert-booking extras (door deals, settlements) | — | owner's go |

What is deliberately **not** in the MVP: money movement, ticketing and settlements, marketplace/discovery of acts the agency doesn't represent, e-sign with a third-party provider, native-only features.

## 12. Smart ideas beyond the brief

| # | Idea | Worth it? |
| --- | --- | --- |
| 1 | **Avails blast with automatic answers**: one request to 20 acts; linked bands answer from their calendar in seconds; off-app acts get one tap. | **Yes, core of the MVP.** It is the one thing no competitor can do, because they don't have the band's calendar. |
| 2 | **Hold ladder with expiry**: 1st/2nd/3rd holds per act and date, "1st hold expires Fri" reminders, auto-promote the 2nd hold when the 1st releases (with a notice to both). | **Yes, G2.** Standard practice, painful by hand. |
| 3 | **Agency-branded client page** reusing `/quote.html`: the couple sees the package, accepts, gets deposit instructions, fills the wedding questionnaire (first dance, do-not-play, timeline), which flows to the band's setlist as suggestions (the do-not-play list per gig is new band-side work). | **Yes, G2.** Huge time saver for wedding agencies, reuses existing code; the questionnaire → setlist link is unique. |
| 4 | **Commission math done for you**: per deal model (commission / buy-sell), deposit split, act net, "agency owes act $X by Jun 19", monthly commission per agent. | **Yes, MVP (ledger).** No money movement. |
| 5 | **First band joins → the rest follow**: every offer page invites the act to manage the gig in BandWith with its history; the agency sees "6 of 24 acts on BandWith: their avails answer themselves" and can invite the rest in one go. | **Yes, G3.** It is the growth engine. |
| 6 | **Band invites its agency**: a band admin sends the agency a link; the agency's workspace opens with that band already linked. | **Yes, G3.** Cheap, and our current users are bands. |
| 7 | **Day-of sheet** generated from the deal + the band's lineup (names only if shared), rider, stage plot, timeline, venue notes and contacts; one link for the venue coordinator and the planner. | **Yes, G3.** Uses data we already have. |
| 8 | **Client protection**: client email/phone hidden from acts by default, with a deal-level switch. | **Yes, MVP.** Agencies will ask about it first. |
| 9 | **Agency roster page** (public, branded) with "Request this act" → a request in the pipeline. | Later. Overlaps with the community plan (#252); needs moderation and SEO work. |
| 10 | **"Cover your roster"**: the agency pays Pro for its linked bands. | **Yes, with G4.** Sells both plans at once. |
| 11 | **Lineups from freelancers** (a wedding agency assembling a band from single musicians), using the deputy flow per musician. | Later. Powerful for event agencies, but it is a second product; first see if agencies ask. |
| 12 | **Reading client emails into a request** (paste or forward an inquiry, the app fills the request). | Later, small and nice; after G2. |
| 13 | **Concert-booking extras**: door deals, guarantee vs %, settlement sheets, ticket counts. | Not now. Different market, strong competitors. |
| 14 | **Band pack** (§4.10): to-dos, venue rider and stage plot prepared by the agency; in the band's To-do and gig if linked, on the gig page by link if not. | **Yes, G2.** Daily pain for agencies, and the best showcase of the linked band. |
| 15 | **Venue templates**: tasks and rider saved per venue (and per event kind), pre-filled on every new deal there. | **Yes, G3.** Small, saves the same 20 minutes on every gig. |
| 16 | **Proposal with repertoire match**: the client gets 2–3 acts on one page, price all in, a clip, and "your must-play songs: 10 of 10 in their repertoire", read from the linked bands' songs; one tap holds the date. | **Yes, G2** (on the client page). Only possible because the bands' repertoire is in BandWith. |
| 17 | **Music requests checked against the repertoire**: the couple's first dance, must-play and do-not-play are checked as they type ("they play it" / "they'll learn it"); they land in the band's setlist tagged *Couple*, songs to learn get a task, do-not-play songs are blocked on that gig. | **Yes, G2**, extends idea 3. |
| 18 | **Tonight**: a live board for the agency on gig nights: arrival, soundcheck, sets, overtime agreed, from the bands' own app (Stage progress only if the leader shares it; no lyrics, no fees). Overtime confirmed by the client becomes a line on the final invoice and the act's pay. | **Yes, G3**, linked bands only, leader opt-in. |
| 19 | **Readiness signals** in the agency ↔ band chat (lineup filled, setlist ready, stage plot attached) and **Share with the band** for admins (§4.7). | **Yes, G1 for the chat, G3 for the signals.** |
| 20 | **Rebook radar**: events that come back every year (galas, holiday parties, anniversaries) surface 10 months later with last year's act, price and client notes, one tap to send a new avails request. | **Yes, G3.** Repeat business is the cheapest work an agency gets. |
| 21 | **Reviews after the gig**: a short rating from the client and the planner the Monday after; it feeds the act's score on proposals and the planner card. | Later, after G2; needs a clear rule on what acts can see. |
| 22 | **Inquiry form** for the agency's own site: the request lands in the pipeline with date, budget and kind already filled. | **Yes, G2** (moved up from Later); small, and it starts every deal. |
| 23 | **Quick avails from the phone**: an agent at a venue or a fair asks "who is free Sat, Jun 12?" and sends the request in three taps. | **Yes, with the mobile agency mode** (D10). |

Ideas 24–33 (replacement in one tap, confirm on deposit, "Got it" on changes, COI tracking, multi-act run of show, price memory, response clock, quiet hours, weather watch, 1099 pack) came from mapping the journeys: see [`agency-mode-journeys.md`](agency-mode-journeys.md) §8.

## 13. Risks

- **Scope**: a CRM is a big surface. Holding the MVP to the two-sided offer, avails and the ledger is what keeps it shippable. Everything else waits for real agency feedback.
- **Data leaks across bands and agencies**: a new role across tenants is the riskiest change to RLS since the 2.x privacy work. Mitigation: no table grants across sides, RPCs with explicit columns, a cross-tenant test matrix in the dry runs and in e2e, a Claude review on every SQL PR (usage budget rule).
- **Being seen as the agent** (licensing, liability): no cut of fees, clear Terms, the agency does the deal.
- **Agencies are desktop-heavy and expect imports** (spreadsheets, contacts, past deals). Without a decent CSV import the first week is painful; CSV import is in G1 for contacts and acts, deals later.
- **Email deliverability and spoofing**: we send on the agency's behalf; keep `noreply@bandwith.fun` as sender with the agency as reply-to (never send "from" the agency's domain), within the Resend Pro volume.
- **Bands may fear the agency seeing too much**: the "what the agency sees" panel in band Settings and the Academy article must be clear; availability sharing defaults to free/busy only.
- **Support load** for a one-person team: start with a few agencies from the 11-23 outreach, behind the switch.
- **Timing**: plans go live on 1 January and the refactor is due before the official release; agency mode should not start before the band plans are switched on and stable.

## 14. Decisions for the owner

1. **D1 First target**: wedding/event/corporate agencies first (recommended), or concert booking agencies, or managers?
2. **D2 Money models**: support both "commission" and "buy-sell" from the MVP (recommended), or only one? And confirm **ledger only, no money through BandWith** for now. **Decided 11-30: both models, chosen per deal with an agency default; ledger only, no Stripe in this plan.**
3. **D3 Client contacts**: hidden from acts by default with a per-deal switch (recommended)?
4. **D4 Off-app acts**: a link per offer **and** one act page with all their bookings (recommended), or per offer only?
5. **D5 Plan shape**: tiers by roster size with seats included (recommended) or per seat only; "cover your roster" add-on yes/no; outreach agencies 1 year free then founding price as promised. Values are discussed on the local pricing file. **Decided by the owner 11-30: four tiers by roster size (seats included, extra seats and a yearly discount); Pro included for active roster bands (at least one gig through the agency in the last 6 months, whoever owns the band); Maestro folded into Agency Solo; Italy on the same numbers in euro, VAT excluded.** Values stay in the local pricing file. **To review:** `docs/plans/paid-plans.md` and its DB plan rows still define a band-side Maestro tier; folding it into Agency Solo needs a plan update (what existing Maestro features map to, migration of any Maestro subscriber, Academy/site copy) before any build. No migration or app change until the owner gives a new go. **Superseded 12-05:** Maestro became Bandleader, Agency Solo is gone and agency mode is out of the price list; how agency plans fit when they return is in §16.2-A and D13–D16 (decided 12-07).
6. **D6 Avails**: linked bands answer **automatically** from their calendar when they turn sharing on (recommended), or always by hand?
7. **D7 Band-side visibility of commission**: in the commission model the act sees the percentage; in buy-sell it never sees the client price. OK?
8. **D8 When**: start G0 (interviews with 2–3 outreach agencies + lawyer read) now, and build G1 after the band plans are on (January), or earlier?
9. **D9 Who collects** (added 11-30): **decided: all three cases (agency collects, act collects, split), a default per agency and a change per deal.**
10. **D10 Where it lives** (added 11-30): a separate agency app, a web-only app, or part of BandWith with an agency account? **Decided 11-30: part of BandWith, one account system and one codebase, with an *agency workspace* you switch to like a band.** The full agency work (pipeline, money, reports, band pack) is designed **desktop-first** and used in the browser at app.bandwith.fun; the native app gets a **light agency mode** for what happens on the move (messages, quick avails, Tonight, push for answers and late payments), loaded only for agency accounts. Not a separate native app: two store listings, two TestFlight/APK tracks and two reviews for a one-person team, and the agency would lose the link with the bands that is the reason to choose BandWith. Not web-only: agents live on the phone and need push. Agency billing runs through Paddle on the web only, as for the band plans. Mind the refactor (huge files, §13 timing): agency screens go in their own lazy-loaded chunks. **12-07:** the store apps now sell plans through RevenueCat, so "Paddle on the web only" is revised: agency plans are sold in the stores too (§16.2-B, D14 decided 12-07).
11. **D11 Hold model** (added 11-30): **decided: one offer object with versions: hold request → held → firm offer → accepted → confirmed** (plus countered, declined, withdrawn, released, expired). The agency sets the hold expiry, the act may shorten it; rank is computed per act and date; the band's gig is tentative from hold or accept, and a band setting decides when members get the date-on-hold card (on hold, on accept by default, never). Details in the journeys doc §4.5.
12. **D12 Offline** (added 11-30): **decided by the owner: agency mode must work offline**, with a dedicated store on the device and sync when back online (§4.11): read and search the working set, queue most writes in an Outbox, server's value wins on conflicts with *Use mine* for agency fields, contracts and confirmations need a connection, a service worker for the agency web app, no tax data kept on the device.

13. **D13–D19** (added 12-07): **decided by the owner on 12-07**, all as recommended; see §16.4.

## 15. Sources checked

- Code on `main` 8a669af, re-checked on `origin/main` 58af9cef1 (journeys doc §1 and §9): `src/lib/permissions.ts`, `src/quote.ts` (+ `/quote.html`), `src/deputy.ts` (+ `/deputy.html`), `src/lib/deputyClaim.ts`, `src/lib/dateHolds.ts`, `src/lib/dateHoldRules.ts`, `src/lib/bandAvailability.ts`, `src/lib/freeSlots.ts`, `src/lib/inviteFee.ts`, `rider.html`; migrations 002 (events, quotes), 006 (contracts), 057 (payouts), 069/084/086 (deputies), 081 (event column grants), 095 (free slots), 099 (quote link), 100/101 (anon revokes), 178 (date on hold); plans `paid-plans.md`, `next-big-updates.md` (update B, §6), `community.md`.
- Web, 2026-11-30: vendor pages of Gigwell, Prism.fm, Muzeek, Overture (bookingwithoverture.com), Stagent, SystemOne, ABOSS, Artwin Live, Check Cherry, GigSalad and The Bash help pages, Bandsintown venues help; holds glossaries (Daysheets, Ticket Fairy); NY GBL §§171, 172, 185 and ACA §37.03 (nysenate.gov); AFM booking agents page; The Knot wedding band cost study.
- Competitor and market notes with links and prices: local strategy file `~/Developer/BandWith-strategy/2026-11-30-agency-mode/` (not in git).

## 16. 12-07 update: what the app does now, and what this plan still misses

Written 2026-12-07, re-checked on `origin/main` 734f256bd. Still **study only**: nothing here is a go to build. Where this section and an earlier one disagree, **this section wins** (the earlier text stays for the record).

Since 11-30 the app shipped the paid plans (Free / Pro / Bandleader, 216–227), payouts confirmed by the musician (M1, 221), the rider/stage/finance waves (204–213), Regia for a member (219), public gig pages (226), band colors and logos, and the live-ready songs. The owner also decided on 12-05 that **agency mode is out of the price list for now** (Maestro and Agency Solo are gone; Bandleader replaces Maestro) and that member payouts stay **level 1 forever** (guided links + "Received"; the automatic split is eliminated).

### 16.1 Already in the app, reusable as is

| New since 11-30 | Where | What the agency plan reuses |
| --- | --- | --- |
| Billing: `billing_accounts`, Paddle + RevenueCat webhooks, web checkout, store purchases, transfer between payers | 224, 225, #484, #485, #499 | G4 no longer builds billing: agency plans are new SKUs on the same accounts and webhooks. |
| Bandleader coverage: one payer covers several bands, `band_plans.covered_until`, stable order, "never covers a band with an active grant" | 222, #480 | "Pro included for roster bands" is the same mechanism with a new source (§16.2-A). |
| Band time zone (`bands.time_zone`) and monthly counts in the band's zone | 216 | Quiet hours, hold expiry and "Tonight" can use the band's zone. Correction 8 of the journeys doc is half solved: **events** still have no zone (the venue zone on offers stays new). |
| One client-event limit (`client_events_month`), counted at the first quote or contract send | 217 | An agency gig makes no band quote, so it does not count by construction; the plan only needs the explicit exemption in §16.2-E. |
| Founding bands grant | 220 | Precedence with agency coverage (§16.4 D16). |
| Payouts paid and confirmed: shares locked until `events.payment_status = 'paid'`, Pay button with the member's own method, "Received", admin close after 30 days | 221, #475 | The **agency → act** payout uses the same level-1 pattern (§16.2-C). The lock is the hinge between the agency's money and the band's members. |
| Payout method and date, statement PDF per musician, "My money" for members | 207, #422, #425 | Act statement (§4.9) reuses the statement generator; the act's preferred payout method is the band's own. |
| Gig expenses with mileage out of the band fund | 204, #417 | "Act collects everything": the commission owed to the agency is a band expense line. |
| One amount per gig, tied to the accepted quote, override with a reason | #416 | On an agency gig the agreed amount is the **accepted offer's act fee** instead of a quote (§16.2-D). |
| Numbered invoice and receipt for the final balance | 211, #432 | "Split" and "act collects": the act invoices its part to the client with the existing invoice. |
| Money overview, clients who owe, CSV exports, year-end pack, W-9 on file, 1099-NEC check | 212, 213, #435, #437 | The band's view of agency gigs (the agency is the payer that owes); the agency's own 1099 pack (idea 33) copies the W-9 flag and the check. |
| Band rider template (a band-wide plot every new gig starts from), tech pack PDF (US Letter in the US), venue page where the venue answers "looks good / needs changes" | 208, 210, #430, #424, #431 | Band pack (§4.10): the agency reads the band's tech pack by link; correction 5 of the journeys doc is outdated (a band-wide plot now exists). Venue answers have a home (§16.2-G). |
| Regia: an admin names a member as stage manager of one event | 219, #474 | "Tonight" (idea 18): the opt-in stays with the band's **admins**, not the stage manager; the agency never learns who runs Regia. |
| Live-ready songs ("Ready for Live"), offline member packs, follow the tempo | #448, #452, #453, #455 | Readiness signal "setlist ready" (idea 19) can read Ready for Live instead of a new flag. |
| Public gig page `bandwith.fun/g/<code>` and share card | 226, #490 | A rule is needed for private client events (§16.2-F). |
| Color per band on the calendar, band logo in switchers | #487, #488 | Roster and avails calendar show each act with its own color and logo; the workspace switcher already lists bands with logos. |
| Quote + invoice redesign (Stage ticket look) | #409 | The offer page and the agency client page start from this look. |
| Stale-tab reload after a release | #468, 162 | Half of the "Update ready, reload" need of §4.11-8; the service worker itself is still missing. |

### 16.2 What the plan must change because the app moved

**A. Plans and prices (D5 superseded).** The 11-30 D5 ("Maestro folded into Agency Solo") is **replaced** by the 12-05 decision: Bandleader covers one person's own bands, Agency Solo does not exist, agency mode has no plans until a new go. When agency plans come back:
- **Decided 12-07 (D13):** the **entry agency tier sits above Bandleader** and includes it: an agency owner's own admin bands are covered as Bandleader covers them, plus the roster tools. A Bandleader who opens an agency moves up with the usual plan change (225), no double payment.
- "**Pro included** for bands with at least one gig through the agency in the last 6 months" is modelled as a `band_plans` row with a new source `agency`, read as Pro, with `covered_until` = last agency gig + 6 months (+ the usual 14-day grace). It counts as a **grant** for the 222 rule, so Bandleader never covers it twice and the Bandleader cap frees up.
- **Decided 12-07 (D15):** a band that **already pays its own Pro** is not double-charged: as in 222, agency coverage starts when the band's own subscription ends, and the app shows that date. No refunds mid-period.
- Values stay in the local strategy folder; the 11-30 roster tiers need a fresh look against the 12-05 band prices before any number is written.

**B. Billing channel (D10 to revise).** D10 said "agency billing through Paddle, web only". Since 12-06 the store apps sell Pro and Bandleader through RevenueCat. The light agency mode in the native app unlocks paid features, and Apple asks for in-app purchase for features bought elsewhere unless the sale is to an organization for its staff (App Store Review Guidelines 3.1.3(b)/(c); one-seat agencies are single users). **Decided 12-07 (D14):** the agency SKUs exist in Paddle **and** in the stores through RevenueCat, like Pro and Bandleader; the web stays the main channel. To check at App Review, not assumed. **Decided 12-07 (D14).**

**C. Agency → act money follows the level-1 rule.** No Stripe anywhere in this plan (11-30 "tutto tranne Stripe"; 12-05 level 2 eliminated for good). The "Later: Stripe deposits on the client page" line in §11 and the Stripe row in §7 are **withdrawn**. The agency pays an act the way an admin pays a member today: the act's own payout method, a **Pay** button that opens the link or copies the details, the payout is *sent*; the **band admin taps "Received"** to close it. Same 30-day admin close rule on the agency side. The act's commission owed to the agency ("act collects everything") uses the same pattern in the other direction.

**D. The three "who collects" models meet the band's M1 lock.** The band's `payment_status` decides when members' shares unlock, so each model must say when an agency gig is "paid in full" for the band:

| Model (D9) | The band's agreed amount | "Paid in full" for the band (unlocks members) | Band-side records |
| --- | --- | --- | --- |
| Agency collects everything | the act fee in the accepted offer | the band admin confirms "Received" on the agency's payout | the agency shows as the payer in the money overview ("clients who owe") |
| Split (agency deposit, act balance) | the act fee = the balance the act collects | the band records the client's balance (existing invoice + receipt) | the deposit the agency keeps is never band income |
| Act collects everything | the client price (commission model) or the act's own invoice (buy-sell, with the §4.6 warning) | the band records the client paid in full | the commission is an expense line owed to the agency, paid with the level-1 Pay pattern |

"Fee vs quote" (F1) becomes "fee vs offer" on agency gigs: the amount is locked to the accepted offer version; a counter accepted by the agency updates it.

**E. Plan limits on the band side.** Agency gigs never count toward `client_events_month`, even if the band sends its own contract or invoice on that gig (exempt by `events.agency_offer_id`); agency files live in the agency bucket and never count against the band's storage. A claim with history (§5.3) must not trip the "Free bands as admin per person" cap when the person links an existing band.

**F. Public gig pages (226) and private clients (D17, decided 12-07).** A wedding or a corporate party booked by an agency is private by default. New rule: on an agency gig the band's **Public gig** switch is off and locked unless the agency allows it on that deal (one switch per deal, default off for private events, on for public shows). The public page never names the agency or the client.

**G. Venue page and band pack.** The venue already answers on the band's venue page (210). On an agency deal the agency holds the venue contact, so the agency is the one who sends the band's venue page to the venue coordinator (link read through an RPC, never a copy), and both sides see the answer. The venue rider the agency saves on the venue (§4.10) fills the gig's *venue provides* list as planned.

**H. Date on hold.** Unchanged since 11-30: every `tentative` gig still sends members the date-on-hold card after about 2 minutes (111/178). The band setting "on hold / on accept / never" for agency gigs is still to build.

**I. Estimates.** The "5–6 weeks" for G1 predates the 12-01 rule (estimates at real pace). At the pace of the plans work (L0–L9 in about 3 calendar days), a rough re-estimate is **G1 about 2–3 weeks**, **G2 about 1 week**, **G3 about 1 week**, **G4 2–3 days** (billing exists). New tenant RLS and offline make G1 the long pole. Re-estimate per wave when the owner says go.

### 16.3 Still fully missing

Nothing of the agency side exists: no agency workspace, tables, RPCs, offer or act page, avails, pipeline, agency ↔ band chat type, ledger, agency store or Outbox. Band-side prerequisites found on 11-30 and **still open** on 734f256bd:

1. To-dos send no notifications (`notifyTaskAssigned` still has no caller); due-date reminders are new.
2. No do-not-play list or song requests per gig.
3. Quote acceptance records name, version, snapshot and time, **not the IP**.
4. No time zone on **events** (bands have one since 216).
5. The offline mutation queue knows **events only** (`create_event`, `update_event`, `delete_event`); the chat has its own outbox.
6. **No service worker**: app.bandwith.fun still needs the network to open.
7. The date-on-hold sweep has no per-band setting (§16.2-H).
8. Agency tasks need admin-only ticks (today any member who sees a gig ticks any of its to-dos, 071).
9. Live status (Stage sync) is not shared outside the band; the Tonight feed is new.

Data model notes for §9 (when built): reuse `billing_accounts` for agency subscriptions instead of a separate `agency_plans` billing path; the `band_plans` source `agency` of §16.2-A; `public_gigs` gains no column (the agency switch lives on the offer).

### 16.4 New decisions (added and decided 12-07)

**Decided by the owner on 2026-12-07** ("per il piano agenzia approvo tutto", relayed by the hub): D13–D19 are approved as recommended. Agency mode stays a study: nothing is built until a new go (D19).

| # | Question | Decision (12-07) |
| --- | --- | --- |
| D13 | Agency plans when they return: entry tier above Bandleader and including it? | **Decided:** **Yes**: one ladder, Bandleader → agency tiers, no overlap. |
| D14 | Agency billing also in the store apps (RevenueCat), not only Paddle on the web? | **Decided:** **Yes**, same SKUs everywhere; web stays the main channel. |
| D15 | A band that pays its own Pro and joins a roster: agency coverage starts when its subscription ends? | **Decided:** **Yes**, as Bandleader does (222). |
| D16 | A founding band covered by an agency: keeps its founding price for when the coverage ends? | **Decided:** **Yes**, the founding lock survives coverage. |
| D17 | Public gig page on agency gigs: off and locked unless the agency allows it per deal? | **Decided:** **Yes**. |
| D18 | In "split" and "act collects" the act must bill the client: share the client's billing contact with the act on those deals even if D3 hides it by default? | **Decided:** **Yes**, billing contact only (name, email), phone stays hidden. |
| D19 | Restart: keep agency mode parked until the band plans have run for some weeks after launch, then G0 (2–3 agency interviews + lawyer read)? | **Decided:** **Yes**, no build before. |
