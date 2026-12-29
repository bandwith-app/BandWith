import type { Article } from './types';

/**
 * Paid plans (Free, Pro, Bandleader), written ahead of their launch. Shown
 * only while the docs switch `plans` is on (./switches.ts); they join the
 * basics area after its own articles. Link to these articles only from each
 * other: an article that is always shown must not link here.
 *
 * No price and no limit value is written here, nor where to read them on the web: this
 * guide is inside the store apps too. The app shows them in Plan (docs/plans/paid-plans.md §0.8).
 */
export const plansArticles: Article[] = [
  {
    id: "plans-overview",
    title: "Plans: Free, Pro and Bandleader",
    summary: "What each plan gives a band, what is never limited, and who pays.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["plan", "plans", "pricing", "price", "subscription", "free", "pro", "bandleader", "limits", "upgrade", "paid"],
    related: ["plan-screen", "plan-limits", "pro-trial", "choose-a-plan", "bandleader-plan", "founding-band"],
    body: [
      {
        type: "p",
        text: "The plan belongs to the band, not to a person. Every band starts on **Free**: music, the stage, your people and your money are free on every plan. **Pro** is for one band that works with clients, or wants the click apart from the backing track. **Bandleader** gives Pro to several bands run by the same person, with one payment. When a plan can be chosen, an admin sees the prices and the exact numbers in **Plan**.",
      },
      {
        type: "table",
        head: ["Plan", "For"],
        rows: [
          ["**Free**", "Every band: everything you need to play, with a limit on how many of a few things"],
          ["**Pro**", "One band that works with clients often, or wants the click apart from the backing track: more client events, admins, storage and chart history, and no BandWith mark on the documents"],
          ["**Bandleader**", "One person who runs two or more bands: Pro on each of them, up to a number of bands"],
        ],
      },
      {
        type: "list",
        title: "What a plan counts",
        items: [
          "**Client events this month**: a gig counts once, the first time a quote or a contract reaches its client. The month follows the band's time zone.",
          "**Admins**: how many people run the band.",
          "**Storage**: the band's own files. Members' personal notes and files never count.",
          "The history in the **Analytics** charts.",
          "The click apart from the backing track, on one side: with Pro.",
          "The “Made with BandWith” mark on quote and setlist PDFs.",
          "How many Free bands one person runs as admin.",
        ],
      },
      {
        type: "list",
        title: "Never limited, on any plan",
        items: [
          "Songs, setlists, the song screen and playback, with the backing track as it is.",
          "Setlists kept on the device for no signal.",
          "Members and subs.",
          "Rehearsals, polls, chat, to-do lists and gear.",
          "Fees, payouts, the money overview, exports and the year-end documents.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Sees the plan, what the band uses, and chooses or changes the plan. One admin pays; the other admins never do." },
          { role: "member", text: "Sees which plan the band is on. Members never pay and never see prices: a prompt about the plan tells them to ask a band admin." },
        ],
      },
      { type: "note", tone: "tip", text: "Going back to Free never deletes anything. What is over a Free limit stays, readable and usable; only new things over the limit wait for room." },
    ],
  },
  {
    id: "plan-screen",
    title: "See your band's plan",
    summary: "The plan card on the Band page shows admins the band's plan; tap it for what the band uses and what you can do next. Members see it as one line.",
    roles: ["admin", "member"],
    kind: "task",
    keywords: ["plan", "settings", "usage", "meter", "storage used", "client events", "admins", "subscription"],
    related: ["plans-overview", "plan-limits", "choose-a-plan"],
    body: [
      {
        type: "steps",
        items: [
          "Open **Band** (the last tab). Admins see the dark **Your band’s plan** card after their own things, with the plan of the band they are in. Members see one line after their own things instead: the plan the band is on, and that the admin manages it.",
          "Tap the card. For an admin of a Free band it carries **Upgrade**.",
        ],
      },
      { type: "shot", id: "plans-screen", caption: "The plan for an admin on Free: the trial, the checkout and what the band uses." },
      {
        type: "list",
        title: "What the screen shows",
        items: [
          "The band's name, the plan (**Free**, **Pro** or **Bandleader**) and one line about it: the days left of a trial, until when a plan offered by BandWith lasts, or who pays.",
          "For admins, **What your band uses**: **Client events this month**, **Admins** and **Storage**, each with a meter. A meter turns red when the band is over the number.",
          "When the band can try Pro: **Try Pro free for … days** ([[pro-trial]]).",
          "When a plan can be chosen here: **Choose Pro for this band** and, for an admin of two or more bands, **Choose Bandleader** ([[choose-a-plan]]).",
          "For an admin of two or more bands: the **Bandleader** card ([[bandleader-plan]]).",
          "For a founding band: the **Founding band** card ([[founding-band]]).",
          "For whoever pays, an admin or not: **Manage billing** or **Manage subscription**.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Everything above." },
          { role: "member", text: "The plan's name and “Your band is on … Your admin manages the plan; you never pay for the band.” No meters, prices or buttons. A member who pays for the band reads “Paid by you.” and gets **Manage billing** or **Manage subscription**." },
        ],
      },
      { type: "p", text: "The same card is on the **Band** page. Before the plans start, admins also see a card on Home with the day they start. Tap it to open the plan, or tap the cross to hide it." },
    ],
  },
  {
    id: "plan-limits",
    title: "When the band reaches a limit",
    summary: "What happens when a band on Free has no room for a new client event, admin, file or band.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["limit", "no room", "storage full", "client event", "make admin", "upgrade", "plan prompt", "analytics history"],
    related: ["plans-overview", "plan-screen", "pro-trial", "choose-a-plan"],
    body: [
      {
        type: "p",
        text: "When an action needs more room than the plan has, a sheet titled **Your plan** says what is full. Nothing already there is touched, and what you were writing stays saved.",
      },
      { type: "shot", id: "plans-limit", caption: "The limit sheet for an admin, when this month's client event is used." },
      {
        type: "table",
        head: ["What is full", "What happens"],
        rows: [
          ["Client events this month", "**No room for a new client event this month**. The quote or contract stays as a draft. Revisions, resends and the later documents of the same gig never count again."],
          ["Storage", "**Your band’s storage is full**. Files already there stay readable, playable and downloadable; a new upload waits for room."],
          ["Admins", "**No room for another admin**. In **Members**, **Make admin** is grayed out with the number of admins the plan has room for."],
          ["Free bands you run", "An account runs a limited number of Free bands as admin. To run one more, make one of yours Pro, or let someone else create it and invite you."],
          ["Chart history", "**Analytics** shows the last days the plan includes, with a line that says so. Exports and the money overview are never cut."],
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "The sheet has **See your plan** and **Not now**, and **Try Pro** when the band can try Pro." },
          { role: "member", text: "The sheet names the admin, for example “Alex Kim, the admin, looks after the plan.”, with a button to message them, and **Close**." },
        ],
      },
      { type: "note", tone: "tip", text: "The sheet never opens over the song screen or the playback screen. A count that renews each month starts again on the first day of the band's month." },
    ],
  },
  {
    id: "pro-trial",
    title: "Try Pro free",
    summary: "Start a Pro trial for your band: no card, once per account.",
    roles: ["admin"],
    kind: "task",
    keywords: ["trial", "free trial", "try pro", "no card", "pro trial ends"],
    related: ["plans-overview", "plan-screen", "choose-a-plan"],
    body: [
      {
        type: "steps",
        items: [
          "Open **Band** (the last tab) and tap the **Your band’s plan** card.",
          "Under **Try Pro free for … days**, tap **Try Pro**. The band is on Pro at once.",
        ],
      },
      { type: "p", text: "A limit sheet offers the trial too: tap **Try Pro** there." },
      {
        type: "list",
        items: [
          "No card is needed, and nothing is charged when the trial ends.",
          "Each account can start one trial. A band that already had a plan has no trial.",
          "In the last week a card on Home says when the trial ends (a tap on it opens the plan), and a note arrives in the inbox 7 days and 1 day before.",
          "When it ends the band is on Free again: nothing is deleted. To keep Pro, choose it before the end ([[choose-a-plan]]).",
        ],
      },
    ],
  },
  {
    id: "choose-a-plan",
    title: "Choose Pro or Bandleader",
    summary: "Pay for a plan on the web or in the phone and tablet apps, change it, or cancel it.",
    roles: ["admin"],
    kind: "task",
    keywords: ["buy", "pay", "subscribe", "upgrade", "monthly", "yearly", "annual", "cancel", "manage billing", "manage subscription", "restore purchases", "invoice", "receipt"],
    related: ["plans-overview", "plan-screen", "bandleader-plan", "founding-band"],
    body: [
      {
        type: "steps",
        items: [
          "In the band that needs the plan, open **Band** (the last tab) and tap the **Your band’s plan** card (**Upgrade** on Free).",
          "Under **Choose Pro for this band** (or **Choose Bandleader**), tap the monthly or the yearly button. Each shows its price; on the web the yearly one also says how much it saves. Taxes, if any, show before you pay. While the price loads the buttons read **Monthly** and **Yearly**.",
          "Pay in the window that opens. The price and any taxes show there before you pay.",
          "Back in the app, **Payment received, turning your plan on** shows until the plan arrives, usually within a few moments. There is nothing to buy meanwhile, and you can leave the page.",
        ],
      },
      {
        type: "devices",
        rows: [
          { devices: ["web"], text: "The payment is a secure checkout in the browser. Receipts arrive by email." },
          { devices: ["phone", "tablet"], text: "The payment goes through your App Store or Google Play account. Under the buttons: when the plan renews, **Terms of Service**, **Privacy Policy** and **Restore purchases** (for a plan bought on another device with the same store account)." },
        ],
      },
      {
        type: "list",
        title: "Change or cancel",
        items: [
          "Whoever pays sees **Manage billing** (plans paid on the web) or **Manage subscription** (plans paid in a store). Change the card, switch between monthly and yearly, or cancel there.",
          "From Pro to Bandleader: in the App Store it starts at once. On the web and in Google Play, cancel Pro first, then choose Bandleader: it covers the band when Pro ends.",
          "In a store, a move down or a switch between monthly and yearly starts at the next renewal; the store says when.",
          "A canceled plan lasts to the end of the period that is paid. Then the band is on Free: nothing is deleted.",
          "When a payment doesn't go through, whoever pays sees it at the top of Home and in **Plan**, with the last day to update the card. The band keeps its plan until that day. Choose **Update card**: there is nothing to buy again.",
          "When two admins both pay for the same band, each one is told in **Plan** and in the inbox which plan is in use. The band needs only one: cancel the other.",
        ],
      },
      { type: "note", tone: "privacy", text: "One admin pays for the band. The other admins and the members never pay, and members never see prices." },
    ],
  },
  {
    id: "bandleader-plan",
    title: "Bandleader: Pro on every band you run",
    summary: "One plan for the person who runs two or more bands, and how it covers them.",
    roles: ["admin"],
    kind: "reference",
    keywords: ["bandleader", "several bands", "multiple bands", "two bands", "one payment", "bands you run"],
    related: ["plans-overview", "choose-a-plan", "several-bands"],
    body: [
      {
        type: "p",
        text: "**Bandleader** is offered only to an admin of two or more bands. It gives Pro to the bands you run as admin, up to a number of bands, with one payment. Each band stays separate: its own name, songs, documents, admins and storage.",
      },
      { type: "shot", id: "plans-bandleader", caption: "The Bandleader card for an admin of two bands." },
      {
        type: "list",
        title: "The Bandleader card in Plan",
        items: [
          "A line that compares with what you need: when only one band needs Pro, it says that Pro on that band costs less.",
          "**Bands you run**: each band with one line, for example **Covered by your Bandleader plan.**, **On Free, at a Free limit.**, or **On Pro, paid by another admin.** with the day it can join.",
        ],
      },
      {
        type: "list",
        title: "How bands join and leave",
        items: [
          "A band on Pro that you pay in the App Store joins at once, with the unused time credited by Apple. A Pro you pay on the web or in Google Play is canceled first, and its band joins when it ends. A band on Pro that another admin pays joins only when that plan ends: nobody pays twice and nothing is canceled for someone else.",
          "A band with Pro offered by BandWith keeps it and doesn't take a place.",
          "When you stop being admin of a covered band, it stays covered to the end of the paid period, then goes back to Free.",
          "When you go back to Pro, one band you run keeps Pro and the others go back to Free when the change starts. Nothing is deleted.",
          "The bands' other admins never pay.",
        ],
      },
    ],
  },
  {
    id: "founding-band",
    title: "Founding bands",
    summary: "Bands that planned a rehearsal or a gig before the plans started get Pro for a while and keep a lower price.",
    roles: ["admin"],
    kind: "reference",
    keywords: ["founding", "founder", "early", "discount", "founding price"],
    related: ["plans-overview", "choose-a-plan"],
    body: [
      {
        type: "p",
        text: "A band that created at least one rehearsal or gig before the plans started is a founding band. From the day they start it is on Pro for free for a few months, and its admins see the **Founding band** card in **Plan** with the end date.",
      },
      {
        type: "list",
        items: [
          "Choose Pro or Bandleader before that date and the founding price stays for as long as the plan stays active.",
          "You can subscribe at any point in those free months. The first payment is the day you subscribe, and the free months end then. If the plan ends before they would have, the band is back on them until their date.",
          "Switching between monthly and yearly keeps it. A payment recovered in time keeps it.",
          "Going back to Free ends it.",
          "An admin of a founding band gets the founding price on Bandleader too.",
        ],
      },
    ],
  },
];
