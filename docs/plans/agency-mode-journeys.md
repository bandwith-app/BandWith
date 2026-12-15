# Agency mode: journeys, flows and the link with the band

Status: **study only, no product code.** Companion to [`agency-mode.md`](agency-mode.md) (the plan). Written 2026-11-30; code facts checked on `origin/main` 58af9cef1 the same day, then reviewed against the code a second time.
**Nothing is built until the owner says go, and the app is not touched for now.**

This document answers four questions, in order:

1. **Who** takes part in one booking, and what each person goes through (journeys, §2–§3).
2. **What happens, step by step**, in every flow, including the ones that go wrong (§4).
3. **How the agency's data and the band's data connect**: which object becomes which, who writes it, in which direction, and when the link stops (§5).
4. **Who is told what, and when** (notifications, §6), and the rules for the hard cases (§7).

New ideas found while mapping the journeys are in §8. Corrections this mapping made to the plan are in §9.

Ground rules used everywhere (from the plan, unchanged):
- One account system and one codebase; the agency is a **workspace** next to bands (D10).
- **The offer is the only bridge.** The agency never reads band tables; the band never reads agency tables. Everything crosses through RPCs with explicit columns, and §5.1 lists every item that crosses.
- **Members see only their own fee and the logistics** (rule of 2026-11-13).
- **Money is recorded, not moved** (D2). No Stripe in this plan.
- Times in the examples are **ET**. Events and bands have no time zone today (178 header); each member has their own (`profiles.timezone`, synced from the device). A venue time zone on agency offers is new.

---

## 1. What exists today and what is new

| Already in BandWith (reused) | Where | New for agency mode |
| --- | --- | --- |
| Band event: status `draft` / `tentative` / `confirmed` / `cancelled` / `completed`; `start_time`, `end_time`, `load_in_time`, `soundcheck_time`; `venue_name`, `venue_address`, `venue_city`; `dress_code`; `fee`; `payment_status` (`pending` / `partial` / `paid` / `tbd`); client fields. Money and client columns are admin-only | `events` (002); 078, 081 | `events.agency_offer_id` (admin-only) and a **lock** on the fields the agency owns while linked |
| Any `tentative` gig counts as a quote-stage gig: after about 2 minutes the sweep sends every active non-admin member the **date on hold** card (day, time, place) to answer free/busy | `bw_event_is_quote` (111), `event_date_holds` and sweep (178) | A **per-band setting** for agency gigs: ask members on hold, on accept, or not at all (a flag the sweep respects) |
| Event to-dos: title, due date, assignee, notes; templates with "days before the event". **No notification is sent today** (`notifyTaskAssigned` exists but has no caller; `task_completed` is only a type). Any member who can see the event can tick a task; admins can delete | `rehearsal_tasks` (008, used for every event; RLS 071), `task_templates` | An **origin** on a to-do ("From Skyline"); ticks sent back to the agency; **agency tasks ticked by admins only and not deletable** (new RLS and trigger); due-date reminders; assigned/completed notices |
| Stage per gig: up to 6 plots, input list, mixer, **band brings**, **venue provides**, "venue agreed". Plots are per gig; a plot can be duplicated inside the same gig only | `event_stage` (092) | Lines in *venue provides* written by the agency and marked; reusing a plot from an earlier gig |
| Read-only rider by link: rider, times, venue, stage; never client or fee | `/rider.html`, `bw_rider_view` (093) | The same view for the agency, by RPC |
| Free slots: how many members are free, counts only | `bw_band_free_slots` (095) | Reused to answer avails with one word |
| Client page by link: quote, accept by typed name (name, version, snapshot, time), balance. **No IP is recorded** | `/quote.html`, `quote_links` (099, 168, 183, 185) | The agency's **client page** on the same code; music requests; IP capture if the lawyer wants it |
| Token pages with no account, claim with history, token rotation | `/deputy.html`, deputies (069, 084, 086), `087_deputy_unlink` | `/offer.html` for off-app acts, act page, claim with history |
| One chat per gig; `chats.type` is `direct`, `group`, `band` or `event` | `chats` (002, 193) | Chat type **`agency_deal`**: agency people + band **admins** only |
| Member payouts: per-member fee and "paid" | `event_members.fee`, `paid_at` (057), Payouts due (#74) | Nothing: the agency's payment becomes the gig's income; members are paid as today |
| Stage sync between the band's own devices only: live pack (198), song cues, arrangements, tempo maps (201–203), stage keys for active members (087, 190), clock topic (191) | Live v2 | An **opt-in status feed** to the agency (set and song number only) |
| Translated notifications; chat notifications server-only | 088–090, 192, 194 | New `agency_*` types (§6) |
| On-device store (IndexedDB, per account and band, wiped on sign-out); cached reads; a mutation queue for **events only**; chat outbox; live packs offline. The native app opens offline; **the web app has no service worker** | `src/lib/offline/*`, `useData.ts`, `livePackStore.ts` (#291, #297) | A dedicated **agency store**, an Outbox for agency writes, the queue extended to agency and band-side agency items, a service worker for the agency web app (plan §4.11) |
| — | — | **Do-not-play list** and **song requests** per gig; **repertoire check** for outsiders (§9) |

---

## 2. Who takes part

The example is the one used in the plan and the mockups (invented, New York area):
**Rossi–Chen wedding, Sat Jun 12, 2027, Oheka Castle, Huntington NY.** Booked by **Skyline Entertainment** (Garden City, NY, 24 acts). Cocktail hour on the terrace, 5:30–6:30 pm: **Uptown Brass** (4 players, not on BandWith). Reception 7:00–11:00 pm: **The Brightwater Band** (8 players, on BandWith).

Money (buy-sell, agency collects): client price **$17,900** (reception $14,500 + cocktail hour $3,400); act fees **$9,000** and **$2,400**; Skyline keeps **$6,500**. Deposit 50% (**$8,950**) to Skyline at signing; balance (**$8,950**) due **Wed Jun 2**, 10 days before. Pre-priced extra in both offers: overtime, each 30 minutes, **$1,000** to the client, **$800** to Brightwater. Acts paid within 7 days after the gig, by **Sat Jun 19**.

| Person | Side | Uses | What they care about |
| --- | --- | --- | --- |
| **Dana**, owner of Skyline | Agency | Web on the laptop all day; the app on the phone at venues and at night | The right act on every date, margin, no surprises on the day, getting paid |
| **Marcus**, agent | Agency | Same; sees his own deals (owner setting) | Fast answers, his cut |
| **Coordinator** (G3) | Agency | Web | Logistics, timelines, packs; **no money columns** |
| **Alex Lane**, leader of Brightwater | Band, on BandWith (admin) | BandWith app | A good gig, a fair fee, notice, the lineup sorted, paid on time |
| **Sam**, Brightwater's trumpet | Band member | BandWith app | When, where, what to wear, what to play, **own fee** |
| **A deputy** for Sam | Band, deputy | `/deputy.html` or the app | Same as Sam, for one gig |
| **Terrence Hall**, leader of Uptown Brass | Act, **not** on BandWith | Email, text, the `/offer.html` page | Clear terms, few clicks, paid on time |
| **The couple** (Rossi–Chen) | Client | Agency-branded client page by link | The right music, one price, no stress, the first dance right |
| **Ella Brooks**, planner (Brooks & Co. Events) | Partner | Email, client page, day-of sheet | Reliable acts, one contact, a timeline that holds |
| **Oheka's captain** | Venue | Day-of sheet link | Load-in on time, sound limits kept, plates on the gate list |

---

## 3. Journey maps

One table per person, along the same ten stages. **Bold** in "BandWith moment" marks what only works because the band is on BandWith.

Stages and dates: **1** Inquiry (Mon Nov 30) · **2** Avails (Mon Nov 30) · **3** Proposal (Tue Dec 1) · **4** Hold (Tue Dec 1 → Tue Dec 8) · **5** Offer and contracts (Fri Dec 4 → Mon Dec 7) · **6** Confirmed (Fri Dec 11) · **7** Advancing (Sat Jan 9 → Sat Jun 5) · **8** Day of (Sat Jun 12) · **9** Settlement (Sun Jun 13 → Sat Jun 19) · **10** After (Mon Jun 21 →).

### 3.1 Dana (agency)

| Stage | Doing | Pain today | BandWith moment | What gets written |
| --- | --- | --- | --- | --- |
| 1 Inquiry | Ella's email: wedding, Jun 12, Oheka, budget about $18k | Retyping into a spreadsheet | Inquiry form or pasted email → a **Request** with date, venue, kind, budget filled | `agency_deals` (stage `request`), client and planner contacts |
| 2 Avails | Who is free Jun 12 within 40 miles, for a reception and a cocktail hour | 10 texts, answers over two days | One avails request to 6 acts; **linked bands answer in seconds from their own calendar**; off-app acts get a one-tap page | An avails request, one answer per act and date |
| 3 Proposal | 2–3 options to the couple | PDFs, links, "which video?" | Client page with the options, price all in, clips, **"your must-play songs: 9 of 10 in their repertoire"** (bands that allow the check) | Proposal on the client page; deal stage `proposal` |
| 4 Hold | Keep the date while the couple decides | Forgetting to release; double holds | **Hold request** to each act, with an expiry Dana sets (Tue Dec 8); rank and reminders | Offer v1 (hold request) → `held`, `hold_rank`, `hold_until`; deal `on_hold` |
| 5 Offer and contracts | Firm offer to each act; client contract | Email ping-pong, "did you sign?" | Firm offer in the band's app / on the act's page; accept by typed name or counter; client signs on the client page | Offer v2 `accepted`; documents with time and version |
| 6 Confirmed | Deposit in → confirmed | Telling every act by hand | Recording the deposit confirms the deal, **turns the band's gig confirmed** and sends the packs | Ledger line; deal `confirmed`; offers `confirmed` |
| 7 Advancing | W-9, lineup names, plates, timeline, music | Chasing by text for months | Band pack with due dates and reminders; progress per act; **Brightwater's ticks come from their own To-do** | Pack tasks and their completion |
| 8 Day of | Is everyone there? Overtime? | Calling leaders during dinner | **Tonight**: arrivals and set progress from the band's app (if shared); overtime accepted by the couple on their page | Day-of entries; an extra line on the deal |
| 9 Settlement | Invoice the extra, pay the acts | Sums by hand, late payouts | Invoice for the extras (the balance was paid by Jun 2); payouts on the agency's rule; **"Paid by Skyline" lands on the band's gig** | Ledger lines; act statements |
| 10 After | Thank-you, review, next booking | Forgotten | Review request; planner card updated; rebook radar for repeat events | Review, activity |

### 3.2 Alex (band admin, on BandWith)

| Stage | Doing | BandWith moment | What Alex sees |
| --- | --- | --- | --- |
| 2 Avails | Nothing, if sharing is on | **The app answers "free" for Jun 12** from the band calendar and the members' free count | Settings → Agencies → Skyline: what was answered and when |
| 4 Hold | Holds the date | Push "Skyline asks you to hold Sat Jun 12 until Tue Dec 8" → **Hold** (can shorten the expiry) | A **tentative** gig tagged "Agency: Skyline · hold". Members get the date-on-hold card only if the band's setting says "ask members on hold" (§4.5) |
| 5 Offer | Reads the firm offer, accepts | Fee, times, venue, dress, extras, terms, agreement; accept by typed name, or counter | The gig stays tentative, now "accepted"; members get the date-on-hold card if the setting is "on accept" (the default) |
| 6 Confirmed | — | Push "Confirmed by Skyline"; the gig → **confirmed** | Pack: tasks in the gig's To-do marked "From Skyline", venue lines on the stage, timeline on the gig |
| 7 Advancing | Lineup with members' own fees, setlist, rehearsal | All as today. Agency tasks are ticked by admins; **Share with the band** for what members need | Agency chat for questions (admins only) |
| 8 Day of | Plays | Optional: share live status with Skyline (set and song number) | Overtime agreed: fee $9,000 + $800 |
| 9 Settlement | Pays members | "Paid by Skyline $9,800 on Jun 18" on the gig; `payment_status` = paid; Payouts due shows what to pay members | Monthly statement from Skyline |
| 10 After | — | — | Next offers from Skyline in the same place |

### 3.3 Sam (member) and the deputy

| Stage | What Sam sees | What Sam never sees |
| --- | --- | --- |
| 4–5 | The **date on hold** card when the band's setting sends it: day, time, place; Sam answers free/busy | Agency, fee, client |
| 6–7 | The confirmed gig as any other: times, venue, dress, setlist, rehearsal, **own fee**; what Alex shares from the pack (load-in, meals, parking) | Act fee, client price, commission, agency chat, other members' fees |
| 8 | Stage as usual | — |
| 9 | "Paid" on own fee when Alex marks it (057) | When or how much Skyline paid the band |

A deputy sees exactly what a deputy sees today (deputy page or app), nothing about the agency.

### 3.4 Terrence (act not on BandWith)

| Stage | Doing | BandWith moment |
| --- | --- | --- |
| 2 Avails | Text from Skyline: "Free Sat Jun 12, Huntington?" | One-tap page: Free / Busy / Maybe + note, no account |
| 4 Hold | Email: "Skyline asks you to hold Sat Jun 12" | `/offer.html`: Hold / Decline, with the expiry |
| 5 Offer | Email with the firm offer and PDF | Same link: accept by typed name, counter, or message Dana |
| 6–7 | Same link, now the **gig page** | To-do with tick boxes, W-9 upload, venue rider, stage plot, timeline, add to calendar (follows changes), "what changed since you accepted" |
| 9 | — | "Your payment: $2,400, due by Jun 19" → "Paid on Jun 18" |
| any | — | **Act page**: one bookmark with every booking from Skyline; "Manage it in BandWith (free)" brings them all in (§4.15) |

### 3.5 The couple and the planner

| Stage | The couple | Ella (planner) |
| --- | --- | --- |
| 3 | Client page with the options, clips, repertoire match; **Hold** one | Sees the same page when Dana copies her in |
| 5–6 | Contract by typed name; deposit instructions; receipt when recorded | Copy of the contract and receipt if Dana chooses |
| 7 | **Music**: first dance, must-play, do-not-play; timeline v1 → v2; balance by Jun 2 | Edits the timeline; it reaches both acts |
| 8 | Accepts overtime on the page ("30 min, $1,000") | Day-of sheet: who, where, when, phones |
| 9 | Invoice for the overtime; pays it | — |
| 10 | Review request | Planner card: events sent, win rate |

---

## 4. Flows

Each flow: **trigger → steps → result on each side**, then edge cases. Diagrams are Mermaid (they render on GitHub).

### 4.1 Deal lifecycle

```mermaid
flowchart LR
  A[Request] --> P[Proposal to client]
  P --> B[Offer out: hold requests]
  B --> C[On hold]
  C --> D[Contract out: firm offers and client contract]
  D --> G{Deposit recorded?}
  G -- yes --> H[Confirmed]
  G -- no, due date passed --> X[Needs you]
  H --> I[Advancing: pack, music, timeline]
  I --> J[Day of]
  J --> K[Done: extras invoiced]
  K --> L[Paid out: acts paid]
  P -. client says no .-> N[Lost]
  B -. every act declines, none found .-> Q[Declined]
  H -. cancelled .-> Z[Cancelled]
```

Deal stages (agency only): `request → proposal → offer_out → on_hold → contract_out → confirmed → done → paid_out`, plus `lost` (the client said no or went quiet), `declined` (no act could take it) and `cancelled` (after confirmation).

- A deal can skip steps: a direct client who already chose the act goes from `request` to a firm offer.
- **Contract out** needs every act on the deal to have accepted its firm offer; **confirmed** is then set by recording the deposit (or by hand, or on signature, an agency setting). Confirming the deal is what turns each offer `confirmed` and each linked band's gig `confirmed`. The direction is always deal → offers → gigs.

### 4.2 Inquiry → request

1. Trigger: an email, a call, the agency's **inquiry form** (plan §12, idea 22), or a planner.
2. The agent creates a **request**: date (or up to 3 dates), venue (picked or new), kind (wedding, corporate, private, other), guests, budget, notes, client and planner.
3. The app shows the agency's own deals and holds on that date.
4. Result: a card in *Request*, with "Next: check avails".

Edge cases: date not fixed yet (avails asks for all dates); a known client (history shown); an inquiry an act passed to the agency (the act is preselected).

### 4.3 Avails (one request, many acts)

```mermaid
flowchart TD
  R[Agent sends avails: Sat Jun 12, 6 acts] --> L{Act linked to a band?}
  L -- no --> O[Email and text with one-tap page]
  O --> OA[Free / Busy / Maybe + note]
  L -- yes --> S{Band shares availability with this agency?}
  S -- no --> P[Push to band admins: Free or Busy?]
  P --> PA[Admin answers]
  S -- yes --> C{Band gig or rehearsal that day, not cancelled?}
  C -- yes --> BUSY[busy, or held if it is this agency's own hold]
  C -- no --> T{Threshold set?}
  T -- no --> FREE[free]
  T -- yes --> FS[Free members count, 095] --> TH{count >= threshold?}
  TH -- yes --> FREE
  TH -- no --> BUSY
  BUSY --> RES[One word back to the agency]
  FREE --> RES
  PA --> RES
  OA --> RES
```

- The agency gets **one word per act and date** (`free`, `busy`, `maybe`, or `held` when it is its own hold) and the source (`auto`, `admin`, `link`). Never the other event's name, client or fee.
- "Busy" counts every non-cancelled event that day, tentative ones included (the band's own quote-stage gigs and other agencies' holds). A band can mark rehearsals as ignored for avails.
- An answer older than 48 hours shows "checked 3 days ago" and is checked again when the agency sends a hold request.

Edge cases: a band linked to two agencies (each sees the other's hold as plain "busy"); an event past midnight (its date counts).

### 4.4 Proposal to the client

1. The agent picks 1–3 acts among the free ones and a price for each option (the act fee stays hidden in buy-sell).
2. **Repertoire match** (linked bands that allow it, §5.1): the agent names the client's songs; an RPC answers only "in repertoire" or "not" for each title asked, never the list.
3. The client page shows the options, clips (the act's links), price all in, "Hold this date".
4. The client taps **Hold** → the deal moves to *Offer out* and the agent sends hold requests (§4.5). The client's hold is free and lasts 7 days by default.

Edge cases: the client asks for a change → new proposal version, the old link shows "updated"; two clients want the same act and date → the second request gets a 2nd hold at best.

### 4.5 Holds

One object carries the whole negotiation with an act: the **offer**, in versions. A version is either a **hold request** (date, times, venue, proposed fee, an expiry set by the agency) or a **firm offer** (all terms, extras, the artist agreement). An agency can send a firm offer straight away.

```mermaid
stateDiagram-v2
  [*] --> Sent: hold request or firm offer sent
  Sent --> Seen: act opens it
  Seen --> Held: act holds (hold request)
  Seen --> Accepted: act accepts (firm offer, typed name)
  Seen --> Countered: act counters
  Seen --> Declined: act declines
  Countered --> Sent: agency sends a new version
  Countered --> Accepted: agency accepts the counter
  Held --> Sent: agency sends the firm offer
  Held --> Released: agency releases
  Held --> Expired: hold_until passed
  Held --> Declined: act drops the hold
  Accepted --> Confirmed: deal confirmed
  Sent --> Withdrawn: agency withdraws
  Accepted --> Withdrawn: deal cancelled before confirmation
  Confirmed --> [*]
  Released --> [*]
  Expired --> [*]
  Declined --> [*]
  Withdrawn --> [*]
```

Offer statuses: `draft`, `sent`, `seen`, `held`, `countered`, `accepted`, `confirmed`, `declined`, `withdrawn`, `released`, `expired`. A confirmed gig cancelled later follows §4.17.

Rules:
- **Expiry**: the agency proposes `hold_until`; the act may shorten it when holding, never extend it. Reminders to both 48 hours before and on the morning of the expiry.
- **Rank** (1st, 2nd, 3rd) is computed per act and date from every hold and tentative gig, whichever agency or client it is for. The agency sees its own rank only. A band can choose to show agencies "held" without the rank (a 2nd hold tells the agency that someone else is ahead, as in the trade).
- **Promotion**: when a hold ahead is released or expires, the next one moves up; the band admins confirm with one tap, or it happens by itself if the band turned that on.
- **The band's gig** is created, `tentative`, when the act **holds or accepts**, so the band's own calendar shows the date as taken. Because every tentative gig today sends members the date-on-hold card, agency gigs follow a **band setting**: ask members *on hold*, *on accept* (default) or *never* (new flag respected by the 178 sweep).
- **Changes before confirmation** are new versions; the act answers again.

### 4.6 Offer to a band on BandWith

```mermaid
sequenceDiagram
  autonumber
  participant Ag as Agency (Dana)
  participant S as BandWith server
  participant Ad as Band admins (Alex)
  participant M as Members
  Ag->>S: Send firm offer (fee, times, venue, extras, terms, agreement)
  S->>Ad: Push and inbox "New offer from Skyline"
  Ad->>S: Accept (typed name), Counter or Decline
  alt Accept
    S->>S: Band gig tentative (created now, or already there from the hold)
    S->>Ag: Offer accepted
    opt Band setting: ask members on accept
      S->>M: Date on hold card (day, time, place)
      M->>Ad: Free or busy
    end
    Ag->>S: Deposit recorded, deal confirmed
    S->>Ad: Gig confirmed, band pack delivered
    Ad->>M: Lineup invites with each member's own fee (as today)
  else Counter
    S->>Ag: Counter (fee, terms, note)
    Ag->>S: New version, or accept the counter
  else Decline
    S->>Ag: Declined (reason optional)
  end
```

Every version is frozen (`answer_snapshot`), so both sides can always see what was agreed.

### 4.7 Offer to an act not on BandWith

1. The agent sends the hold request or offer; the leader gets an email from `noreply@bandwith.fun` with **reply-to the agent**, the agency's name and logo, the PDF, and the link `/offer.html?t=<token>`. The agent can copy the link to text or WhatsApp.
2. The page shows the same version: **Hold**, **Accept** (typed name; time and version recorded), **Counter**, **Decline**, **Message**.
3. After acceptance, the same link becomes the **gig page** (pack, rider, plot, timeline, calendar, money status).
4. The act page (`/offer.html?a=<act token>`) lists every booking with this agency.

Edge cases: the email bounces (the agent sees it and texts the link); the link is forwarded (the page shows only this act's offer; the agency rotates the token in one tap, as `087_deputy_unlink` does for deputies); two people from the act open it (the first acceptance counts; the second sees "Accepted by Terrence on Dec 7").

### 4.8 Counter

- A counter carries the fields the act wants changed (fee, hours, terms) and a note. The agency **accepts the counter** (it becomes the accepted version) or sends a new version.
- One open version at a time; a new version replaces the previous one, which shows "Replaced by a newer offer".

### 4.9 Contracts and deposit → confirmed

1. The **artist agreement** (agency ↔ act) is accepted with the firm offer, by typed name.
2. The **client contract** (agency ↔ client) is signed on the client page.
3. The deposit is **recorded** in the ledger (method, date, amount).
4. When every act has accepted and the agency's rule is met (deposit recorded by default; or on signature; or by hand), the deal becomes **confirmed**: each offer → `confirmed`, each linked band's gig → `confirmed`, the **band packs** go out (§4.10), the client gets the receipt.

Edge cases: a partial deposit (the deal stays *Contract out* with "Deposit $4,000 of $8,950"); confirming by hand without a deposit (allowed, logged with who did it); the client signs but never pays (*Needs you* on the due date, then every 3 days; holds stay until the agency releases them).

### 4.10 Band pack

```mermaid
flowchart LR
  T[Venue template: Oheka Castle wedding] --> P[Pack on the deal: tasks, venue rider, timeline]
  P --> Q{Act linked?}
  Q -- yes --> A1[Tasks into the gig's To-do, marked From Skyline]
  Q -- yes --> A2[Venue rider into the gig's stage, venue provides]
  Q -- yes --> A3[Timeline on the gig]
  Q -- no --> B1[Gig page: tick boxes, W-9 upload, rider, plot, timeline]
  A1 --> D[Done ticks go back to the agency]
  B1 --> D
  D --> E[Agency: progress per act, reminders, late tasks in Needs you]
```

Rules:
- **Tasks** are written on the agency side per act, with a due date and "for whom". In a linked band they become gig to-dos (`rehearsal_tasks`) with an origin mark. **Only band admins can tick them**, and the band cannot delete them; it can mark one "not needed" with a note the agency sees (new RLS and trigger, since today any member who can see the gig can tick any task). The admin may assign a task to a member; the agency never sees who.
- **Venue rider** lines go into the gig's **venue provides** (092), marked "from Skyline"; the band can comment, not change them. The band's own plots, inputs and *band brings* stay the band's; the agency reads them (as `/rider.html` does) and never edits them.
- **Reminders** (new, like every to-do notice): 3 days before and on the due date, to the band admins (linked) or by email to the leader (off-app); late tasks go to the agency's *Needs you*.
- **Changes after delivery** show "Updated by Skyline" and need **Got it** (§4.12).

### 4.11 Music requests (the couple → the band)

1. The couple fills first dance, must-play and do-not-play on the client page.
2. For a band that allows the repertoire check, each title gets "they play it" or "they'll learn it" (§5.1 limits: titles asked only, rate-limited, no list).
3. **Send to the band**: requests land on the gig as **suggestions** in the setlist editor, tagged *Couple*; songs to learn become a to-do for the admin; **do-not-play** songs are stored on the gig, and the app warns anyone who adds one to that gig's setlist.
4. The setlist stays the band's. The couple's page shows "Placed in set 2" without the full setlist unless the band shares it.

All of step 2–3 is new band-side work (§9).

### 4.12 Changes after confirmation

```mermaid
sequenceDiagram
  autonumber
  participant Ag as Agency
  participant S as BandWith server
  participant Ad as Band admins
  participant M as Members on the gig
  Ag->>S: Change load-in 4:30 to 4:00 pm
  S->>S: Update the band gig (field owned by the agency)
  S->>Ad: Changed by Skyline: load-in 4:00 pm. Got it?
  S->>M: Usual "gig changed" notice (time and place only)
  Ad->>S: Got it
  S->>Ag: Brightwater acknowledged
```

- Fields the **agency owns** while linked: date, `start_time`, `end_time`, `load_in_time`, `soundcheck_time`, venue, `dress_code`, the act fee. The band sees them locked, with **Ask for a change** (opens the agency chat with the field prefilled).
- Fields the **band owns**: lineup, members' fees, setlist, rehearsals, plots, inputs, notes, its own to-dos.
- A **date change** or a **fee change** is never silent: it is a new offer version the band must accept.
- Unacknowledged changes go to the agency's *Needs you* after 24 hours (48 hours for gigs more than 30 days away).

### 4.13 Day of (Tonight)

- The Tonight board shows each gig's timeline from the offer, plus, **only if the leader turned sharing on for this agency**: "arrived" (one tap by an admin, new) and "set 2 · song 4 of 12" from Stage. No lyrics, no members' names, no fees.
- Off-app acts show the planned times only; the agent can mark "arrived" by hand.
- **Overtime**: a **pre-priced extra** accepted by the act in the firm offer (client $1,000, act $800 per 30 minutes). The couple accepts it on their page; it becomes an extra line on the deal and on the act's pay, without a new offer version, because its price was agreed in advance. Unpriced extras need a new version.

### 4.14 Settlement and payouts

```mermaid
sequenceDiagram
  autonumber
  participant C as Client
  participant Ag as Agency
  participant S as BandWith server
  participant Ad as Band admins
  Note over C,Ag: Balance $8,950 was due and paid by Jun 2
  Ag->>C: Invoice for the extras ($1,000 overtime)
  C-->>Ag: Pays outside BandWith (ACH, Zelle, check, card)
  Ag->>S: Record the client payment
  Ag->>S: Record payout to Brightwater $9,800 ($9,000 fee + $800 overtime)
  S->>Ad: Paid by Skyline $9,800 on Jun 18
  S->>S: Band gig fee $9,800 with the overtime line, payment_status paid
  Ad->>Ad: Pays members by their own fees (Payouts due, as today)
```

- The offer keeps the base fee and the extras as separate lines; the band's gig `fee` shows the total once an extra is agreed ("$9,000 + overtime $800").
- Payout rule per agency ("7 days after the gig, once the client paid in full"); a payout waits, flagged, if the client is late; the band sees "Expected Jun 19" and, if the agency chooses, "waiting for the client".
- **Who collects** follows D9. When the **act collects** (all or the balance), the band records what it received and the agency sees its commission due from the act. In **buy-sell**, collection by the act is allowed only when the client gets a separate invoice from the act for the act's own amount; the app warns that the act will see what it collects (never the agency's total).
- Each month the act gets a **statement** (PDF + email; in the app for linked bands).
- A missing W-9 never blocks recording a payout; the statement and the Money tab flag it.

### 4.15 An off-app act joins BandWith (claim with history)

```mermaid
flowchart TD
  A[Terrence taps Manage it in BandWith on the act page] --> B{Has a BandWith account?}
  B -- no --> C[Sign up with the email code]
  B -- yes --> D[Sign in]
  C --> V{Account email = the act's contact email at the agency?}
  D --> V
  V -- no --> W[Agency approves the claim first]
  W --> E
  V -- yes --> E{Admin of a band already?}
  E -- no --> F[Create Uptown Brass]
  E -- yes --> G[Pick the band, or create a new one]
  F --> H[Server links the act to the band]
  G --> H
  H --> I[Held, accepted and confirmed bookings become band gigs with fees, times, documents, pack tasks]
  I --> J[Past paid bookings become completed gigs: income history starts filled]
  J --> K[Off-app page now says Open in BandWith]
```

Rules: the act token alone is **not** enough to claim, because a forwarded link would hand a stranger the act's bookings, fees and W-9; the email must match the act's contact on file, or the agency approves. One act links to one band. The agency is told ("Uptown Brass is now on BandWith: their avails can answer themselves"). The act's uploads (W-9, rider PDF) are copied to the band; the token pages stop accepting answers and point to the app.

### 4.16 A band invites its agency

1. Band Settings → Agencies → **Invite your agency** (email or link).
2. The agency's first sign-in creates its workspace (trial, plan §8) with this band already **linked** and availability sharing at the band's chosen level.
3. If the agency already exists, its owner accepts the link request.

### 4.17 Cancellations and replacements

| Who cancels | What happens | Money (recorded, per the contracts) |
| --- | --- | --- |
| **Client** | Deal → `cancelled`; every offer → `withdrawn` with the reason; band gigs → `cancelled` with the usual notice to members | Deposit kept or refunded per the client contract; the act's cancellation fee per the artist agreement, as a ledger line |
| **Act**, before the gig | *Needs you* at once; **Find a replacement** pre-fills an avails request with the same date, area, hours and fee (§8, idea 24); the agency decides when to tell the client | Per the artist agreement |
| **Act**, a member is ill | The band sends a deputy as today; the agency sees nothing about members | — |
| **Act** cannot play at all on the day | As "before the gig", urgently | Per the artist agreement |
| **Agency** withdraws | Offers withdrawn, gigs cancelled, reason shown | Per the artist agreement |
| **Weather / venue** | The deal is flagged; a new date is a new offer version | Per the contracts |

### 4.18 Unlink

- **What stops at once**: new hold requests and offers, availability, the general agency inbox.
- **What stays until each gig is settled**: for every confirmed future gig, its **deal chat**, changes with *Got it*, the pack, and the payout record keep working, so a gig contracted while linked still reaches the band. The agency can no longer read readiness, plots or live status.
- **After the gig is settled**: the deal chat becomes read-only; both sides keep their history (plan §6.4).
- Open hold requests and offers are withdrawn, with a notice to both.

### 4.19 Offline and sync

The rules are in the plan's §4.11 (D12). The flow, with the agent at Oheka with no signal on Fri Jun 11:

```mermaid
sequenceDiagram
  autonumber
  participant A as Dana's phone (agency store)
  participant Q as Outbox and queue
  participant S as BandWith server
  participant M as Marcus (online)
  Note over A: No signal. Deal, timeline, pack and contacts read from the device
  A->>Q: Edit load-in 4:30 to 4:00 pm (client id, base version 7)
  A->>Q: Message to Brightwater (chat outbox)
  A->>Q: Hold request to Uptown Brass for another date
  M->>S: Changes load-in to 3:45 pm (version 8)
  Note over A: Signal back
  Q->>S: Load-in edit on version 7
  S-->>A: Not applied: Marcus changed it to 3:45 pm (version 8). Use mine?
  Q->>S: Message sent
  Q->>S: Hold request: still valid, sent
  S-->>A: Store refreshed, Outbox empty
```

- Everything read offline shows "Updated <time>"; everything written shows "Not synced" until the server takes it.
- A queued item that is no longer valid (the hold expired, the deal was cancelled) stays in the Outbox with the reason, never sent blindly.
- On the band side the same happens with agency-task ticks, *Got it* and deal-chat messages; Accept and Counter wait for a connection.

---

## 5. How the agency and the band connect

### 5.1 Everything that crosses

| Item | Becomes, on the other side | Direction | Who can change it | After unlink |
| --- | --- | --- | --- | --- |
| Hold request held, or firm offer accepted | Band **gig**, `tentative`, `agency_offer_id` set (admin-only) | Agency → band, created by the act's answer | Created once; then as below | Stays; deal-scoped link until settled (§4.18) |
| Deal confirmed | Gig `confirmed` | Agency → band | Agency | — |
| Offer logistics: date, `start_time`, `end_time`, `load_in_time`, `soundcheck_time`, venue, `dress_code` | Same gig columns | Agency → band | Agency only; the band uses Ask for a change; date by a new version | Unlocked after the gig is settled |
| Act fee and agreed extras | Gig `fee` (admin-only, 078/081), with the extra lines | Agency → band | Agency, by a new version (extras pre-priced) | Kept |
| End client | Gig title ("Rossi–Chen wedding"); client fields = the **agency's contact** (the agent); the end client's email and phone only if shared (D3) | Agency → band | Agency | Kept |
| Payout recorded | Gig `payment_status` = paid + "Paid by Skyline" line (admins) | Agency → band | Agency | Kept |
| Pack tasks | Gig to-dos (`rehearsal_tasks`) marked "From Skyline"; admin-only tick | Agency → band; ticks band → agency | Agency writes; band admins tick or mark not needed | Plain to-dos |
| Venue rider lines | Gig stage, **venue provides** (092), marked | Agency → band | Agency | Stay, unmarked |
| Timeline (run of show) | A block on the gig (new) | Agency → band | Agency (the planner edits through the agency) | Last version stays |
| Music requests, do-not-play | Setlist suggestions tagged *Couple*; do-not-play on the gig (new) | Client → band, through the agency's client page | Client until the lock date, then the band | Stay |
| Deal chat | Chat type `agency_deal`, admins only | Both ways | Both | Open until settled, then read-only |
| Band's plots, inputs, band brings | Read-only view for the agency | Band → agency | Band | Stops |
| Lineup | Count of confirmed players; names only if shared for the day-of sheet | Band → agency | Band | Stops |
| Readiness | Lineup filled, setlist ready, plot attached (yes/no each) | Band → agency | Band | Stops |
| Availability | One word per date | Band → agency | Computed | Stops |
| **Repertoire check** | "In repertoire / not" per title asked; never the list; up to 15 titles per request, rate-limited per token | Band → agency and client page | Band opt-in per agency (default off) | Stops |
| Live status on the night | Set and song number; "arrived" | Band → agency | Band opt-in per agency | Stops |
| Members' names and fees, payouts, deputies, chats, other gigs, the setlist itself | **Never crosses** | — | Band | — |

### 5.2 One gig, two views

```mermaid
flowchart LR
  subgraph AG[Agency workspace]
    D[Deal] --> O[Offer to Brightwater]
    D --> O2[Offer to Uptown Brass]
    D --> L[Ledger]
    D --> PK[Pack]
  end
  subgraph BW[Brightwater band]
    E[Gig, tentative then confirmed]
    TD[To-do]
    ST[Stage: venue provides]
    EM[Lineup and members' fees]
    SL[Setlist]
  end
  subgraph UB[Uptown Brass, no account]
    GP[Gig page by link]
  end
  O -- hold or accept creates --> E
  PK -- tasks --> TD
  PK -- venue rider --> ST
  L -- payout --> E
  E -- readiness, plots, availability --> O
  O2 --> GP
  GP -- ticks, W-9, answers --> O2
```

---

## 6. Notifications

Today: to-dos send nothing; chat notifications are server-only; the rest is translated (088–090). New types are **admin-only on the band side**, translated with the recipient's language, and land in the agency's inbox on the agency side.

| Event | Agency | Band admins (linked) | Members | Off-app leader | Client |
| --- | --- | --- | --- | --- | --- |
| Avails request (no auto answer) | — | push + inbox `agency_avails` | — | email + text | — |
| Hold request or offer sent, new version | — | push + inbox `agency_offer` | — | email | — |
| Held, accepted, countered, declined | inbox + *Needs you* | — | — | email copy | — |
| Hold expiring (48 h, morning of) | inbox | push `agency_hold` | — | email | — |
| Hold promoted to 1st | — | push `agency_hold` | — | email | — |
| Gig tentative (band setting) | — | — | date-on-hold card (178) | — | — |
| Deal confirmed | — | push `agency_confirmed` | usual gig invite once the admin adds them | email | receipt |
| Pack delivered | — | push `agency_pack` | — | email | — |
| Task due in 3 days / today (new) | — | push `agency_task_due` | — | email | — |
| Task late | *Needs you* | — | — | — | — |
| Logistics changed after confirmation | — | push `agency_offer_changed` + Got it | usual "gig changed" notice | email + "Still OK?" | — |
| Change not acknowledged after 24 h | *Needs you* | reminder | — | reminder | — |
| Music requests sent | inbox | push `agency_music` | — | — | confirmation |
| Overtime agreed | *Needs you* | push `agency_extra` | — | email | receipt |
| Payout recorded | — | push `agency_paid` | — | email | — |
| Client late on a payment | *Needs you* | — | — | — | reminders: 3 days before, on the day, then weekly |
| Act joins BandWith | inbox | — | — | — | — |
| Link ended | inbox | push `agency_link` | — | — | — |

Quiet hours: nothing from an agency is pushed to a band admin between 10 pm and 8 am in that person's own time zone (`profiles.timezone`), except on the day of a gig.

---

## 7. Rules for the hard cases

1. **Double booking across agencies**: holds, tentative gigs and confirmed gigs from anyone count for "busy" and rank; each agency sees only its own holds.
2. **The band's own gig over an agency hold**: adding a gig on a held date warns "You hold Jun 12 for Skyline" and offers to release the hold (the agency is told).
3. **Admin changes**: if a band has no admin left, open offers wait and the agency sees "No admin to answer"; a new admin inherits the agency link and its chats.
4. **Agent leaves the agency**: the owner reassigns the deals; the band sees the new agent in the chat.
5. **Time zones**: offers store the venue's time zone (new); times are shown in it, with the zone named when it differs from the viewer's.
6. **Currency**: one currency per deal; no conversion in the MVP.
7. **Offline** (plan §4.11, D12): both sides read their working set with no signal and queue most writes; accepting or countering an offer, confirming a deal and claiming an act need a connection (they are contracts or change the other side) and say so.
8. **Privacy check on every new surface**: a test that a band member, a deputy, another agency and an anonymous visitor get nothing they should not, using the role matrix of the plan's §9 (agency owner / agent / coordinator, band admin, band member, outsider, anon).
9. **Data retention**: deleting an agency or a band never deletes the other side's copy of a shared deal (plan §6.4).

---

## 8. More ideas from the journeys

Numbers continue the plan's §12 (1–23).

| # | Idea | Worth it? |
| --- | --- | --- |
| 24 | **Find a replacement in one tap** when an act cancels: avails request pre-filled with the same date, area, hours and fee; the agency decides when to tell the client. | **Yes, G1** (it is a prefilled avails request). The worst day of an agency's year, solved in a minute. |
| 25 | **Confirm on deposit**: recording the deposit confirms the deal, turns the band gigs confirmed and sends the packs, in one step. | **Yes, G1.** Removes three manual steps on every booking. |
| 26 | **"Got it" on changes**: any change after confirmation needs a tap from each act; unacknowledged changes go to *Needs you*. | **Yes, G2.** Most day-of problems start with a change nobody read. |
| 27 | **Certificate of insurance (COI) tracking**: many US venues ask each act for a COI naming the venue; the venue record says "COI required", the pack adds the task, the act uploads it, the agency sees the expiry. | **Yes, G2.** Common with NY/NJ venues and hotels; none of the tools in the plan's §3 lists it for bands. |
| 28 | **Multi-act run of show**: one timeline for the whole event (ceremony quartet, cocktail brass, reception band, DJ) with the hand-offs, sent to each act and the planner. | **Yes, G3**, with the day-of sheet (idea 7). |
| 29 | **Price memory**: when the agent prices an act, "last 5 similar gigs with this act: $8,500–9,500", from the agency's own deals only. | **Yes, G3.** Agency's own data only. |
| 30 | **Response clock**: "Brightwater answers avails in 4 min on average, Uptown Brass in 6 h", from the avails history, private to the agency. | **Yes, G3.** It also shows the value of being on BandWith without saying it. |
| 31 | **Quiet hours and digest** for bands: non-urgent agency messages grouped into one evening digest. | **Yes, G2.** Keeps band admins on side. |
| 32 | **Weather watch** for outdoor slots: a heads-up 72 hours before if rain is likely, with the plan B from the venue record. | Later. Needs a weather source. |
| 33 | **Year-end 1099 pack**: per act, the total paid in the calendar year and W-9 status, CSV for the accountant. | **Yes, G3**, with act statements. BandWith prepares the numbers, never files. |

---

## 9. Corrections this mapping made to the plan

Checked against the code (`origin/main` 58af9cef1) and fixed in `agency-mode.md` in the same change:

1. **Do-not-play does not exist today.** The plan listed it among what BandWith does. It is new band-side work: a do-not-play list per gig and song requests as setlist suggestions.
2. **To-dos send no notifications today.** `notifyTaskAssigned` has no caller and `task_completed` is only a type. Assigned, completed and due-date notices are all new.
3. **Agency tasks need their own rule.** Today any member who can see a gig can tick any of its to-dos (071). Agency tasks need admin-only ticks and no delete.
4. **Date on hold is automatic, not optional.** Any `tentative` gig is a quote-stage gig (111) and the 178 sweep sends members the date-on-hold card after about 2 minutes. Agency gigs need a band setting (on hold / on accept / never) the sweep respects.
5. **Stage plots are per gig.** `event_stage` (092) holds up to 6 plots per gig; there is no band-wide plot and no copy from an earlier gig (only duplicating a plot inside the same gig). The venue rider maps onto the gig's existing **venue provides** list.
6. **Live status is not shared outside the band.** Stage sync and stage keys reach only the band's active members; the Tonight feed is new and opt-in.
7. **The client page has no music questionnaire** and the quote acceptance records name, version, snapshot and time, **not the IP**.
8. **No time zone on events or bands** (178). The venue time zone on offers is new; quiet hours use each person's `profiles.timezone`.
9. **The hold model is one model**: hold request → held → firm offer → accepted → confirmed, on one offer object with versions, with the same statuses in the plan's §4.2, §5.2, §9 and §10. **Decided by the owner on 11-30 (plan D11).**
10. **Claim with history needs more than the token**: an email match with the act's contact, or the agency's approval.
11. **The repertoire check is a new crossing** with its own limits (band opt-in, titles asked only, rate limit), now listed in the plan's privacy rules.
12. **Buy-sell and "act collects"** conflict: the act would learn what it collects; allowed only with a separate invoice from the act, with a warning.
13. **Unlink keeps a deal-scoped channel** until each contracted gig is settled.
14. Small fixes: "Saturday June 13" (a Sunday) → Jun 12; act paid by Jun 19 (not 20); balance due Jun 2 (not Jun 6); 24 acts; token rotation precedent is `087_deputy_unlink`; `chats.type`, not "kind".

### 9.1 Re-check on 2026-12-07 (`origin/main` 734f256bd)

- **Correction 5 is partly outdated:** a band-wide rider and stage plot now exists (208, band rider template every new gig starts from), with a tech pack PDF and a venue page where the venue answers (210). Plots are still kept per gig.
- **Correction 8 is half solved:** bands have a time zone (216); events still have none.
- **Corrections 1, 2, 3, 4, 6, 7 still hold:** no do-not-play list, to-dos send no notifications, any member ticks any to-do, date on hold is automatic for every tentative gig, live status stays inside the band, quote acceptance records no IP.
- **New hinge for §4.14 (settlement):** since 221 a band's members are paid only once the gig is paid in full (`events.payment_status`), and a payout closes when the musician taps "Received". How each "who collects" model sets that status is in the plan's §16.2-D.
- Full gap list and new decisions D13–D19: plan §16.
