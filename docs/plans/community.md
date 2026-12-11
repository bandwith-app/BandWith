# Find musicians: a community where musicians, bands and clients find each other

Status: **plan only, no product code.** Written 2026-11-20, on top of `main` 2a712d8.
**Updated 2026-12-10:** clients search across bands from day one, by name or by event (§2.3).
**Updated 2026-12-09, four times.** First, the owner saw a clickable preview and decided to add clients looking for a band, to open the community to people without BandWith, and to change how search looks (§2.1). Then the owner reviewed the goal and decided on one free account for whoever writes, and on starting from deputies in one area (§2.2). Then the owner added that the app itself invites each band to publish its page (§4.8 C). Last, the owner decided what happens with bands that don't use BandWith yet: a private draft and one invitation (§4.8 D). The rest of the file follows the latest decisions.
The direction was agreed with the owner in a brainstorm on 2026-11-20 (answers quoted in §2).
This file holds no prices, plan limits or business numbers. Those stay in the local pricing notes and in the database.

Contents

1. Summary
2. Decisions taken with the owner
3. What exists today (the plan builds on it)
4. Product
5. Messaging: request → accept / decline / block / report
6. Privacy, safety and legal
7. Growing from zero users
8. Branded share cards
9. Where it lives: app and site
10. Data model sketch
11. Costs on the current plans
12. MVP and later phases
13. Prerequisites before opening it to the public
14. How we measure it
15. Risks
16. Open questions
17. Competitors checked

---

## 1. Summary

- **Find musicians** ("Trova musicisti", "Buscar músicos") lets a musician without a band, or a band looking for someone, find each other by distance from where they live.
- **Clients too (2026-12-09).** Someone planning an event can look for a band by place, date, music and budget, and write for free. The message lands in the band admin's chat and can become a quote (§4.8). They can also look up a band they already know by its name (2026-12-10).
- **The goal: no date is lost because someone is missing.** A band finds its missing player, a musician finds a gig or a band, and someone planning an event finds a band.
- **Look freely, sign in to write.** Everything works from the browser, with nothing to install. Searching and looking need no account; a **free account** is asked for only when the person presses Send (§4.9). For musicians and bands that account is BandWith Free.
- Every contact between musicians and bands starts as a **request with a message**. The other person can **accept** (a direct chat opens), **decline** (quietly) or **block and report**.
- Musicians get a **page** (called "showcase" in the older parts of this file, §2.3 row 43): a profile that is useful on its own. It has a shareable link, and bands searching for a deputy or a new member find it.
- Bands publish a **"We're looking for X"** ad: permanent, deputy, or both. They can search the community from **Find a deputy** and from the members and lineup screens.
- **It sells BandWith by what happens after the match.**
  - An accepted deputy request makes the musician a linked deputy, confirmed in the app, who gets that gig's communications.
  - An accepted member request ends in **Invite to the band**, and the musician becomes a full member.
  - A musician who finds other musicians creates the band in BandWith.
- **Free, and it starts in one area: New York**, with deputies first (§7, §12). Other areas follow one at a time. A showcase and a band's event page work anywhere from day one, because they don't need anybody else nearby. The product has to be worth using with zero users nearby. It does that through:
  - showcases that work alone;
  - shareable ad cards that use the existing Facebook and WhatsApp groups to reach people;
  - honest empty states;
  - saved searches with alerts;
  - growth from deputy requests that bands already send.
- **Branded share cards.** Every showcase and ad shared outside BandWith carries a recognisable BandWith card: a dynamic link preview, plus Story and square images to download. The cards show only public fields and always carry a clear button: "View page" or "Reply on BandWith" (§8).
- **The existing direct deputy invite does not change.** It is the claim link sent by WhatsApp, SMS or email to someone the band knows. The community is one more source of deputies. The only change to the invite is an optional one-line "make your page" hint.
- Musicians and band admins are 18 or older; clients confirm they are 18 or older when they create the account (§6.3). Locations are approximate, and nobody's contact details are ever shown. Profiles are private until the person turns visibility on.

## 2. Decisions taken with the owner

| # | Question | Owner's answer (2026-11-20) | What it means here |
|---|---|---|---|
| 1 | Where it lives | "app+pagina web ma in app si puo attivare come funzione: trova un sostituto e, se accetta, si conferma in app e riceve poi le comunicazioni se chiamato in causa" | All of it is in the app; the site has a public page plus showcase pages (§9). Find a deputy feeds into it (§4.4). |
| 2 | Minimum age | 18+ | Age gate at opt-in (§6.3). |
| 3 | Who can write to whom | Everyone, through a request | Anyone can send a request; there are limits and a required message (§5). |
| 4 | Pilot zone | "le community non devono essere un limite iniziale … trovare la soluzione anche con 0 utenti … per i singoli musicisti diventa anche una vetrina" | Open everywhere from day one; the cold start is solved by the product itself (§7). **Changed on 2026-12-09:** it starts in one area (§2.2, row 30). |
| 5 | Showcase on Google | OK to the recommendation | The link can always be shared; Google indexing is a separate opt-in, **off by default**. |
| 6 | Free dates visible to bands | OK to the recommendation | Only **free / busy** per date, never the reason or who the gig is with. |
| 7 | Showcase hint in deputy invites | OK to the recommendation | One optional line in the existing message; no new emails. |
| 8 | Name | OK to the recommendation | "Trova musicisti" / "Find musicians" / "Buscar músicos" (+ fr/de/pt in the app). |
| 9 | Direct deputy invite | "l'invito diretto ad un deputy rimane lo stesso, vero?" | **Yes, unchanged** (§4.4). |
| 10 | Bands looking for a new member | "se volessi (come band) cercare in questa community anche un nuovo membro … pure dovrebbe esserci" | **Yes**: ads and search cover **permanent / deputy / both** (§4.2, §4.5). |
| 11 | Branded sharing | "possiamo creare un design branded di bandwith customizzato (tipo social thumbnail picture per i link dei siti web) cosi da spingere il brand e renderlo riconoscibile?" | **Yes**: dynamic BandWith share cards for showcases and ads, link previews + Story/square images (§8). |
| 12 | Card font (2026-11-21) | "ok usa Geist per le card dinamiche" | Geist + Geist Mono for all community cards (§8.5). |
| 13 | Examples (2026-11-21) | "io vivo nella zona di new york e tu continui a usare riferimenti italiani" | Examples, demo data and units start from the New York area and English (miles in the US); other markets are translations, not the default. |
| 14 | Card visuals (2026-11-21) | "non usiamo foto di background: usa colore e illustrazioni cool, a tema, branded" | No photos on cards; colour + the BandWith mark (§8.6). |
| 15 | Card style (2026-11-21) | "le grafiche sono troppo incasinate e da principiante...deve essere figa, clean e moderna e far venire voglia di cliccare" | One focal point: the mark with its empty cell as "the spot", big type, a real button (§8.6). |

### 2.1 Decisions of 2026-12-09

The owner asked to add "la parte per le persone che cercano artisti/band per il loro evento in base a location, budget, tipo di musica", and later that the community be "aperta anche a chi non ha bandwith". The decisions below were taken on a clickable preview. **Where they differ from the table above or from older text, these win.**

| # | Question | Decision | Where |
|---|---|---|---|
| 16 | Does a client need an account? | No. An email confirmed with a 6-digit code is enough. **Changed, row 27.** | §4.8 |
| 17 | Where does the client read the answers? | On a private page opened from the link in the email, with one email per answer. **Changed, row 27.** | §4.8 |
| 18 | Does the band show its price? | Not by default. The client reads "Fits your budget" or "Starts above your budget". A band can choose to show its starting price. | §4.8 |
| 19 | How does a band appear to clients? | The admin turns on **Open to clients**, off by default. **Refined 2026-12-10:** the admin answers when publishing, with nothing picked in advance (§4.8). A band without BandWith signs up from the browser. | §4.8, §4.9 |
| 20 | Spam and abuse from clients | Confirmed email, one message per band, a small daily cap of bands, no links or phone numbers in the first message, block and report. | §5 |
| 21 | Plan rules | Receiving and answering is always free. The plan's rules apply from the first quote or contract sent. | §4.8 |
| 22 | Agency mode | Separate, and later. It can reuse the same band pages and the same requests for its roster. | — |
| 23 | How much is open without BandWith? | Everything needed, from the browser. BandWith is offered at the quote, the calendar and the stage. **Changed, rows 27 and 28.** | §4.9 |
| 24 | Who sees the musicians? | Open spots are public. The list of musicians only after sign-in. A showcase opens from its own link. | §6.2 |
| 25 | Launch order | Musicians and bands first, then clients, one area at a time, when there are enough bands to show. **Refined, rows 30 and 31. Changed for clients, row 39.** | §12 |
| 26 | How search looks | A sentence to fill in. Results open as a list, with a map as the second view of the same results. | §4.3 |

### 2.2 Second round, 2026-12-09

The owner asked for a light sign-up, "google, apple, e metodo classico", so that "i messaggi sono sempre provenienti da persone registrate", with the free version of BandWith for musicians. The six points below came out of that review and were all accepted. **They win over §2 and §2.1.**

| # | Question | Decision | Where |
|---|---|---|---|
| 27 | Who needs an account, and when? | Anyone who **writes**, at the moment they press Send. Searching and looking stay open. The message already written is never lost. | §4.9 |
| 28 | Does the app install by itself? | No: phones and stores don't allow it. The musician's account is already BandWith Free and works in the browser. The app is offered after the first message, to get the answer on the phone. | §4.9 |
| 29 | How do people sign in? | Google, Apple, or an email with a 6-digit code. No password to invent. | §4.9 |
| 30 | Where does it start? | From **deputies**, the most urgent need, in **one area: New York**, with the first bands invited by hand. Then one area at a time. | §7, §12 |
| 31 | Do clients have to wait? | No. Every band gets an **event page** to share from day one, "Write to us for your event". Searching across all bands comes later. **Changed, row 39:** the search opens on day one too. | §4.8 |
| 32 | What do we count? | Messages that get an answer, and dates that get covered. Not downloads. | §14 |
| 33 | How does a band find out it can be listed? | **The app asks it:** at the end of the setup for a new band, once on Home for a band that already uses BandWith. The page is filled in from the band's own data, and goes public only when an admin publishes it. | §4.8 C |
| 34 | Does the band's audio and video become public? | Only what an admin picks, one by one. Rehearsal recordings stay with the band. | §4.8 C |
| 35 | Can we add bands that only have public contacts? | Only as a **private draft with an invitation**. The band checks the page and publishes it itself. Nothing goes online without its yes. | §4.8 D |
| 36 | What if the band doesn't answer? | One email, no reminder. The draft is deleted after 30 days and was never online. | §4.8 D |
| 37 | What if the link reaches the wrong person? | Whoever publishes confirms they speak for the band, and the invited address is told too, so the real band can take the page down. | §4.8 D |
| 38 | Who checks before sending? | A person re-reads every draft. A lawyer reviews the email and the texts before the first real invitations. | §4.8 D, §13 |

### 2.3 Third round, 2026-12-10

The owner asked to see the beginning (the public page, the search, the sign-up) and decided the five points below. **They win over the tables above.**

| # | Question | Decision | Where |
|---|---|---|---|
| 39 | When can clients search across bands? | **From day one.** | §4.8 B, §12 |
| 40 | By name, or by event? | Both. The band's name for who knows it, otherwise their own criteria: "entrambe: se la conosce la puo cercare direttamente, se no lcerca tra quelle disponibili in base ai suoi criteri" | §4.3, §4.8 B |
| 41 | What does a visitor see of the musicians, without an account? | "Sì, senza nomi": how many are free, how many haven't said (row 45), what they play and how far. Names, videos and fees after signing in. | §4.9, §6.2 |
| 44 | Is a band that shares its page only by link found by its name? | **No.** Asked whether only the bands that choose to be found come up, by name too: "Sì, solo loro" (2026-12-11). One switch, **Open to clients**, with one meaning. | §4.3, §4.8 |
| 45 | Is a musician who never said which days are free counted as free? | **No.** Asked whether they are counted apart, not among the free ones, with the band able to write to all of them: "Sì, a parte" (2026-12-11). | §4.3, §4.6 |

Proposed to the owner, and in this plan unless the answer is no:

| # | Question | Proposal | Where |
|---|---|---|---|
| 42 | Can a musician be found without answering an ad? | Yes: **"Make your page"** stands next to the search, and is the main button when there are no open spots. | §4.1 |
| 43 | One word for what people publish | **"Page"** everywhere, for musicians and for bands. "Showcase" was the working name: where this file still says it, it means the musician's page. Nobody using the product reads that word. | all |

## 3. What exists today (the plan builds on it)

Checked on `main` 2a712d8.

- **Chat:** `chats` has `type chat_type` with `'direct'` already in the enum (002), plus `chat_participants` and `messages`. Community chats are direct chats with `band_id` null. Their RLS must be checked and extended for two people who share no band.
  - Sync is Realtime first: `src/lib/chatSync.ts` falls back to a 10 s poll only while the channel is down (#206, 758385f). Nothing to fix here.
- **Push and email:**
  - `send-push` sends pushes. BEFORE INSERT triggers (088–090) translate their text from `profiles.preferred_language`.
  - `send-email` sends email through Resend, from `noreply@bandwith.fun`.
- **Deputies:**
  - `band_deputies` (069) is the band's private list of people. `band_deputies.user_id` links a deputy to their account through the claim link `?deputy=<token>` (086).
  - `deputy_requests` (084) holds one request per gig and person, with its token. `/deputy.html` is the page where a deputy without an account answers. The **Deputy gigs** home serves accounts without a band, and deputy pushes are translated (088).
  - The UI is in `src/app/components/band/AskDeputySheet.tsx`, `DeputiesSection.tsx` and `src/app/components/deputy/*`. The lifecycle is in `docs/lifecycles/deputy.md`.
- **Instruments:** `src/lib/instruments.ts` has multilingual canonical keys (`bass`, `drums`, `keys`, …). It already matches deputies to the missing instrument (#84).
- **Band invitations:** `band_invitations` (007, admin policies 166) are email-based, with `pending | accepted | declined | expired`. A community member request gets turned into one server-side, so the band never sees the invitee's email.
- **Plan limits:** `plan_limits` and the plan guards (160–164, all off today) still apply when an accepted request adds a member or deputy. The community itself is never limited by plan.
- **Other things to reuse:**
  - `feature_flags` (130) for launching behind a switch.
  - `beta_waitlist` (128, retention 169).
  - The site in `site/` (EN/IT/ES, `src/content/features.ts`).
  - GA4, which is opt-in.

## 4. Product

### 4.1 Musician page

Off by default. The musician turns it on from their profile or from the "Find musicians" entry.

**"Make your page" on the site (2026-12-10).** A musician doesn't have to answer an ad to be found. The button is in the "Find a gig" search and in the "You play?" section, and it becomes the main one when no band is looking. The account comes first (§4.9), then four answers: name, instrument, town, date of birth. The page is ready but private, until the musician presses "Show me to bands".

| Field | Notes |
|---|---|
| Display name | First name and last initial by default ("Leo M."), editable. |
| Photo | Optional; the existing avatar, shown inside the app only. **Never on share cards** (§8.3). |
| Instruments | Several, canonical keys from `instruments.ts`, one main. Free text allowed for instruments not in the list. |
| Genres | A closed list (translated) + one free tag. |
| Level | Hobby / semi-pro / pro. |
| Looking for | Any of: a permanent band, original project, covers / events, **deputy work**. |
| Availability | Evenings / weekends / rehearsals per week (rough), and, for deputy work, **free / busy per date** (§4.6). |
| Area | A town or postcode picked from a list, and the furthest the person will travel. Never a street (§6.1). |
| Links | 1–3 YouTube / SoundCloud / Spotify / Instagram links, shown as embeds or link cards. **No uploads**, so no storage cost. |
| Bio | Short, plain text, no links in the first version. |
| Public link | `bandwith.fun/m/<handle>`, shareable once the showcase is visible. Google indexing is a separate toggle, off by default. |

### 4.2 Band ad: "We're looking for X"

- It is created by a band admin from the band's settings or from the members screen, or from the browser by a band that doesn't use BandWith (§4.9).
- **Fields:**
  - the instrument(s) wanted;
  - **permanent / deputy / both**, or **one gig** with its date;
  - genres;
  - level;
  - area (the band's town, approximate) and travel range;
  - a short text;
  - optionally the band's public links.
- **Status:** open / filled / closed. An ad closes by itself once the band fills it, or after a period of no activity. Stale ads are what people complain about in Facebook groups and classifieds.
- **Open spots:** a public list of the open ads, on the site and in the app. It shows the band, the town, the instrument and, for one gig, the date. It shows no contact details.
- **An accepted member closes the ad.** The other people who answered get a kind "no".
- **Share card:** every ad has a ready-made image and text to share ("Velvet Static is looking for a bassist, Jersey City, NJ"). It links to a public page where the only action is to reply, from the browser or in the app. The cards are designed in §8.

### 4.3 Search

**One way to search, for everyone** (decided 2026-12-09): the person completes a sentence, and every highlighted word can be changed.
- Client: "We're planning a wedding in Nyack, NY on Sat, May 15. We'd love soul & Motown for about $5,000."
- Band: "We need a bass player for one gig on Sat, Dec 19."
- Musician: "I play sax near Queens, NY. Show me gigs and bands."

The sentence arrives **blank**. The site never guesses the town or the instrument.

**A client has a second way: the band's name (2026-12-10).** The "Find a band" tab shows both at once, the name field first and the sentence under it. The name search:
- shows the music and the town next to each name, so two bands with the same name can be told apart;
- works anywhere, also where the community is not open yet, because a band's own page works anywhere;
- forgives small spelling mistakes;
- finds only bands with **Open to clients** on (§4.8). When nothing comes up, the answer is always the same sentence: check the spelling, the band may not be on BandWith, or it may share its page only by link. It never reveals that a band exists but chose not to be found;
- offers a way on: search by event, or copy a short message that asks the band for its link.

**After the search** the sentence folds into one line, still editable, so the first results show without scrolling, on a phone too.

**List and map:**
- Results open as a **list**. A **List / Map** switch shows the same results, with the same filters, on a dot map. It works the same on the site and in the app.
- The map lights up the **area around a town**, never an address. It uses the grid of §6.1.
- It frames itself on the results, so two of them already fill it. With one result the switch disappears and the list stays.
- Names on the map never cover another point.

**Near misses stay visible** under the results, with the reason: "Busy that day" or "Starts above your budget".

**Filters:**
- **Client searching for a band:** event type, town, date, music (up to three, or any), budget (or "not sure yet"), distance and band size.
- **Musician searching for bands:** by instrument wanted, permanent / deputy / both, distance, genre and level.
- **Band searching for musicians:** by instrument, **permanent / deputy / both**, distance, genre, level, and for deputies **free on a date**, with who hasn't said their days after them, counted apart (§4.6).
- Results are ordered by distance, then by real recent activity. Nobody can pay to rank higher. Distances are rounded (§6.1).
- **Honest empty state:**
  - "No drummer within 15 mi yet. The nearest is about 40 mi away." (miles in the US and UK, km elsewhere, from the device locale)
  - Then: widen the radius / save this search and we'll tell you / share your ad (with ready-made text).
  - Never fake or padded numbers.
- **Few bands, or none, for a client.** It will be normal in the first weeks, so it is a designed screen and not an error:
  - one band: it comes first, then how to see more;
  - none free that day: the day after or before, a wider distance, any music. **Each choice says how many bands it finds, and a choice that finds none is not shown**;
  - no band at all yet: say that we have just opened, take an email for this event only (it stops after the date), and keep the name search in view.
- **Area not open yet:** an email for when it opens, and the name search, which works everywhere.
- **Saved search with alert:** a push as soon as a match appears (an email for people without the app), and at most one email digest a week, which respects the Resend limits (§11).

### 4.4 Deputies: the existing flow, plus the community

**What stays exactly as it is:**
- The band's own deputy list (`band_deputies`).
- **Ask by WhatsApp / SMS / email** with the claim link.
- **Ask in the app** for linked deputies.
- `/deputy.html`, the Deputy gigs home, and the deputy pushes.

**What is added:**

1. **Find a deputy** (`AskDeputySheet`, opened when a member declines a gig) gets a third source under the band's list: **"Search the community"**.
   - It is pre-filled with the missing instrument (from the lineup role through `instruments.ts`), the gig date and the band's area.
   - It shows showcases marked "deputy work" that are **free** on that date, then the ones who haven't said, marked and counted apart (§4.6).
   - The band's own list always comes first. The community steps forward when nobody on it can.
   - A showcase can say how many songs of that gig's setlist the person already plays. It shows the count only, never their song list.
2. **Request for this gig.** The request carries the gig's basics: date, town (not the street), role, and the fee if the admin chooses to show it.
   - It does **not** show the band's private data or anybody else's fee. The venue's name and the setlist open up after a yes.
   - **Next person:** the admin can let the app ask the next person on the list if nobody answers in time, or if the answer is no.
   - The musician can answer from the browser, as on `/deputy.html` today.
3. **The musician accepts.**
   - The person is added to `band_deputies` with `user_id` set, as if they had opened a claim link.
   - A `deputy_requests` row is created for the gig.
   - The musician confirms with the existing answers (Yes / Not sure / No), in the app or on the browser page. A musician found in the community always has an account (§4.9). People on the band's own list can still answer from `/deputy.html` without one, as today.
   - From then on they get **only the communications for the gigs they are called for**, through the existing deputy channels. The members-only privacy rules stay as they are: a deputy sees only their own fee and the logistics.
4. **After the gig**, the band is asked "Call Nadia again?". A yes keeps the person on the band's own list, so next time the search starts there.
   - A showcase can show **"Called back by 4 bands"**. It is a count from real gigs, with no names, and it replaces stars and reviews, which this plan does not have.
5. **One optional line in the existing invite message:** "Make your page on BandWith, so other bands can find you too."
   - It goes in the WhatsApp / SMS / email text the band already sends.
   - It sends no extra email.

### 4.5 New permanent member

- A band can search for **permanent** or **both**, from the community entry and from the **members screen** ("Looking for someone? Search the community").
- When a gig's lineup has a gap and the band has no deputy for that instrument, the lineup screen offers **"Search the community"** too.
- **Accepting a member request:**
  1. The chat shows the admin **Invite to the band**.
  2. A server-side RPC creates a `band_invitations` row for the musician's account, without exposing their email to the band.
  3. The musician accepts in the app and becomes a full member, with the normal roles and privacy rules.
  4. Plan limits on members apply as they do for any invite.
- A band can also invite a person as a deputy first and a member later. The chat keeps both buttons.

### 4.6 Free / busy dates

- **Who sets them:** the musician, by hand (tap dates as busy), plus, if they use BandWith, **automatically from their calendar**. A gig or rehearsal they are confirmed for, in their own band or as a deputy, makes that date busy.
- **What bands see:** free, busy or "hasn't said yet" per date, for deputy searches only. Never the reason, the band or the place.
- **"Free" must be true (decided 2026-12-11, row 45).** A new page starts with no busy dates. That default, the "All free" nobody has touched, means **"hasn't said yet", never "free"**:
  - a musician counts as **free** on a date only after saying something about their days at least once: a busy date, "I'm free except...", or a BandWith calendar that is in use;
  - the others are counted apart and never hidden: "3 bass players are free. 2 more haven't said." They come after the free ones, clearly marked, and the band can write to them in the same way;
  - when none is free but some haven't said, the search says so: "2 keys players haven't said yet". It never reads as an empty result;
  - on their own page, the musician sees "Dates: Add", not "All free", until they say something;
  - the app asks for the days right after the page is made, and again when they are old. How old is a value in the database.
- **Bands that mark their dates by hand** (§4.8 B): the same rule is proposed, not decided. The owner was asked about musicians.
- **Why it matters:** it is a reason for musicians to keep using BandWith even while they don't need a band.

### 4.7 After the match

- An accepted request opens a direct chat. The chat header carries the context: the ad, deputy for a gig, or member.
- **Actions in that chat:**
  - **Invite to the band**;
  - **Add as a deputy**;
  - **Ask for this gig**;
  - for a musician without a band, **Start a band with these people**. It creates the band and moves the people into a band chat.
- An "Invite your drummer / your band" link appears on the showcase and in chats.

### 4.8 Clients: looking for a band for an event

A client is someone planning a wedding, a party, a company event or a night in a venue. They don't play, and they may never open the app. They reach a band in two ways, both from day one (2026-12-10).

**A. From the band's own event page (phase 1, anywhere).** The band puts the link in its Instagram bio, on its site or in a message. The client picks a date and writes to that band only. It works with a single band, so it does not wait for the community to grow.

**B. From the search across bands (phase 1).** By name anywhere, by event in the open areas, New York first. New York opens without waiting for a minimum number of bands: the screens for few or no bands (§4.3) carry the first weeks. The areas that follow keep their threshold (§7).

1. **Search on the site.** Either the band's name, or the sentence of §4.3: event type, town, date, music, budget. Results show the **bands' names**, because these bands chose to be public; only musicians stay without a name until sign-in (§4.9). Results by event are bands that turned on **Open to clients**, play that music, reach that town and are free that day. The free days come from the band's calendar or, for a band without BandWith, from the dates it marks by hand.
2. **The band's page:** music to listen to first, part of the repertoire, lineup, how far the band travels, and whether it is free on the client's date. No phone, no email, no member names beyond what the band makes public.
3. **Write to the band.** The event's details are already in the message. The client adds a few lines.
4. **Sign in to send** (§4.9): Google, Apple, or an email with a 6-digit code. The message is kept and leaves as soon as the client is in.
5. **The message lands in the band admin's chat** as a client conversation, with the event's details on top and a note that says if the band is free that day. The band sees "Grace W.", not the email or the surname.
6. **The admin answers**, or turns it into a **quote** with the event's details already filled in. It continues in the existing quote flow.
7. **The client reads in their messages**, in the browser. It has the same conversation and the quote. Each answer sends one email with a link to it.
   - The client's account is **light**: messages, quotes and their own details. It has no band, no calendar and no BandWith pitch.
8. **If the band can't,** the admin picks a reason that stays private. The client gets a kind "no" with other bands that are free that day.

**Budget and price**
- A band can set a starting price. It is **private by default** and only decides between "Fits your budget" and "Starts above your budget".
- Budgets are picked from a few steps and searches are rate-limited, so nobody can work out a private price by trying one budget after another.
- The band can choose to show it on its page.

**Free for the band.** Appearing, receiving messages and answering is always free. Where plan rules are on, they look at an event only once a quote or a contract is sent for it, as for any other client event. A message never counts. There is no commission and no paid ranking.

**Two switches, for admins, both off until an admin publishes the page:**
- **Event page:** the band's public page and its link. Anyone who has the link can write.
- **Open to clients:** clients can find the band, **by its name anywhere and by event in the open areas**.

**Where the admin chooses (2026-12-10).**
- **When publishing the page:** "Who can find your page?" with two answers of equal weight, "Only people with the link" and "Any client looking for a band". **Nothing is selected on arrival, and "Publish" becomes active only after the admin picks one.** The screen says it can be changed any time in Settings.
- **Later:** in the band's settings, under "Your page", with the two switches apart. Turning on the second one says first what clients will see and what they won't.
- Turning **Event page** off turns the other one off too. Turning off **Open to clients** leaves the link working.
- **A link-only page is not found by name (decided 2026-12-11, row 44).** Only the bands that chose to be found come up.

Clients see free / busy only (§4.6).

**C. The app invites the band to publish its own page (phase 1).**

- **New band:** the last step of the setup asks "Want to get asked to play?" and says three things: clients write to you, you find deputies here too, nothing is public yet. Two buttons: "See our page" and "Not now".
- **Band that already uses BandWith:** one card on Home, for admins only, shown once. After "Not now" it stays in the band's settings and does not come back.
- **Deputies** are offered when they are needed: "Search the community" from the lineup gap (§4.4).
- **The admin checks the page before it goes up:**

| On the page | Where it comes from |
|---|---|
| Name and music | Asked when the band is created |
| How many they are and what they play | The band's members, without names |
| Songs | The repertoire |
| Dates | The calendar, free / busy only |
| Town and how far they travel, audio and video | Asked in this step |

- **The yes is explicit.** No box ticked in advance, nothing hidden in the Terms. Publishing turns on the **Event page** switch only. **Open to clients** follows the answer the admin gives in the same step: nothing is picked in advance, the admin chooses (2026-12-10).
- **Audio and video are picked one by one, all off at the start.** Files uploaded for rehearsals are private by nature, and some are recordings by other artists. The page prefers links to the band's own videos and music.
- **Members appear by name only if each of them says yes.** An admin decides for the band, not for the people in it.
- A band with little data yet (one member, no songs) sees what is still missing and can publish later. Empty rows are never shown to clients.

**D. Bands that don't use BandWith yet: a private draft and one invitation (phase 1).**

We prepare the page, the band publishes it.

1. **We fill in only the name, the music and the town**, from the band's own public website or page. No audio, no video, no photos, no names of people.
2. **The draft is private.** Only the link in the email opens it. It is not in our search, it is not on the site, and search engines are told to stay out (`noindex`, not in the sitemap).
3. **One email, to the address the band publishes for contacts.** It says who we are, why we write, where the data comes from, that it is free, our postal address, and how to say no.
4. **The band decides:**

| The band | What happens | What we keep |
|---|---|---|
| Says yes | It fixes the page, adds what it wants and publishes it. The free account is asked for only here (§4.9). | The page, which the band can take down at any time |
| Says no | The draft is deleted at once, after one confirmation | Only the email address, on a list of people we don't write to |
| Doesn't answer | The draft is deleted after 30 days. No reminder. | Only the email address, on the same list |

- **Whoever publishes confirms two things:** they play in or manage the band and can publish for it, and they are 18 or older. We also email the invited address, so a band that didn't publish the page can take it down.
- **The same question when the band publishes its draft:** "Who can find your page?", with nothing selected in advance (2026-12-10).
- **A person re-reads every draft** before its invitation leaves. Drafts are never created or sent in bulk by a script.
- **No real invitation leaves before a lawyer has reviewed** the email, the texts and the list of addresses we keep (§13).

**When nothing fits:** the same honest empty state as §4.3. It gives what really exists (another day, a wider distance, any music, each with its count), and an email when a band is free.

### 4.9 Accounts: look freely, sign in to write

The community is open to people who don't use BandWith yet. They do everything from the browser, with nothing to install.

| Who | Without an account | To write or be listed | What the account is |
|---|---|---|---|
| **Musician** | Look at open spots, band pages and shared pages. **In a search for players: how many are free, how many haven't said, what they play and how far, without names** | Make a page, answer an ad or a gig request, see names, videos and fees | **BandWith Free**, ready in the browser |
| **Band** | The same | See who the musicians are, create its page, publish an open spot, answer messages | **BandWith Free**, with the band already created |
| **Client** | Search bands by name or by event, with their names, open their pages, write the message | Press Send | A **light account**: messages and quotes only |

- **The account is asked for once, at Send.** Never to search, look or open a link. One exception, for the privacy of musicians: who they are opens after signing in (row 41). The text already written is kept on the device and sent right after signing in.
- **Three ways in:** Google, Apple, or an email with a 6-digit code. Google and Apple exist in the app today. The 6-digit code exists too, but only to confirm a sign-up that also asks for a password; here the code alone is enough. People who already have a password keep using it, from a "Log in" link that is always next to the three ways in. The search or the text already written is kept there too.
- **One account per person, with roles.** A client who also plays turns on the musician side later, without a second account.
- **It is clear what is being created.** The screen says "Your free BandWith account". News by email is a separate choice, off by default.
- **The app comes second.** After the first message: "Get the answer on your phone", with the store buttons and "Stay in the browser". Nothing is lost by saying no.
- **Existing links without an account stay as they are:** the direct deputy invite (§4.4), `/deputy.html` and the quote link.
- **Signed in**, in this plan, means any of these accounts. Only musicians and bands can browse the list of musicians; a light client account cannot.
- The browser pages and the app show **the same conversation**. There is no second messaging system (§9). Messages that clients already send from a quote link are stored apart today (`quote_activity`), so the two have to be joined (§16).
- **An account is not a guarantee.** It makes blocking and limits work, but the limits, the first-message rules and the reports of §5 stay.

## 5. Messaging: request → accept / decline / block / report

This is the flow between musicians and bands. Client messages (§4.8) use the same limits, block and report, but the band answers directly: there is no accept step.

1. **Request**
   - A message of 20–500 characters is required. No links and no phone numbers or emails in the first message; they are detected and refused with a clear hint.
   - The context comes with it: ad, deputy for a date, or member.
2. **The recipient sees** who is writing (display name, instruments, rounded distance, level), the context and the message.
3. **Accept** opens a direct chat (`chats.type = 'direct'`).
4. **Decline** is quiet. The sender sees "Not available" and nothing more, and cannot send another request to that person for a cooling-off period.
5. **Pending requests** expire after a set time and show the sender "No answer". The sender sees all their requests on one page (waiting, yes, not available) and can take one back.
6. **Block** works from a request, a chat or a showcase.
   - Neither person can find, see or message the other again, and any chat between them is hidden for both.
   - It is silent: the blocked person is not told.
7. **Report** works from a request, a chat, a showcase or an ad.
   - Reasons: spam, harassment, fake profile, under 18, other.
   - A report blocks automatically, and it goes into the moderation queue (§6.4).

**Anti-spam:**
- Only one open request per pair of people.
- A daily request limit per account. It is lower for new accounts and grows after accepted requests.
- Every sender has an account with a confirmed email (§4.9).
- **Clients:** one open message per band, and a small daily cap of bands. The values live in the database, like the other limits.
- Server-side checks in the RPC, not just in the UI.
- An account is suspended automatically after several reports from different people, pending review.

## 6. Privacy, safety and legal

### 6.1 Location

- The person picks a town or postcode from a list, never a street address.
- **What we store:**
  - that town's centre, **snapped to a coarse grid** (about 2–3 mi / 3–5 km);
  - the town's name for display.
- **What we show:**
  - distances in rounded bands, in the viewer's unit: "< 3 mi", "~5 mi", "~15 mi", "~30 mi", "30+ mi" (or "< 5 km" … "50+ km"). Stored in km, shown in miles for US/UK locales;
  - the town name;
  - on the map, the lit area around the town, drawn from the same grid.
- The grid plus the rounding stops anyone working out a home position by searching from several places.
- No GPS. If a "use my position" helper is added later, it only picks the nearest town on the device and never sends coordinates.

### 6.2 Visibility and data

- **Who sees what:**
  - Nothing is visible until the person turns it on.
  - **Open spots (ads)** are public: anyone can see the list, on the site and in the app.
  - **The list of musicians** opens only after signing in (§4.9), never to clients. Without an account, a search for a player answers with two counts (free, and haven't said), the music and a rounded distance for each, and nothing that tells who they are: no name, photo, video, fee or link (row 41). A single showcase also opens from its own link, and shows on Google only after the separate indexing opt-in.
  - **Band event pages** are public while the admin keeps them on, and disappear as soon as they turn them off. They can be found, by name or by event, only with **Open to clients** on. The search never confirms that a hidden or link-only page exists.
  - **Client requests** are seen only by the band's admins and by the client, in their own messages after signing in.
- **Client data:** the email and the surname are hidden from the band until the client shares them or a quote needs them. The link in the email opens the conversation only for the signed-in client.
- **Never shown:** the email, the phone number, the exact area, or which bands someone plays in (unless they choose to list them).
- **Inactive profiles** are hidden after a period with no real activity. "Active this week" is based on real app use, not log-ins faked by the system.
- **GDPR:**
  - explicit consent to publish;
  - the person can turn it off at any time (hidden at once);
  - deleting the account removes the showcase, ads, requests and community chats (cascade);
  - data export follows the existing account export, if there is one, or it is added.
  - Data is hosted in the US (Supabase, Oregon), so the Privacy Policy must say so.
- **Not readable by anon:**
  - community tables are not granted to `anon` (rule since 100/101);
  - public showcase pages, open spots and band pages are served by functions that return only the fields each one may show;
  - searches without an account are limited per device and network, and the musicians' one never returns an id, so nobody can copy the lists.

### 6.3 Age

- **18+ only.** The person enters a date of birth (self-declared) when turning the showcase on, and also to send or answer requests between musicians and bands. Under 18 cannot turn it on. Clients confirm they are 18 or older when they create the account; they give no date of birth.
- The date of birth is stored privately, only to enforce the rule, and is never shown.
- "Under 18" is a report reason; such an account is hidden at once, pending review.

### 6.4 Moderation for a one-person team

- **The design does most of the work:**
  - between musicians and bands, a request comes before any chat;
  - the first message is required and has no links;
  - there are limits, blocks and the 18+ rule.
- **Conversations from the browser** can be reported and blocked exactly like those in the app, by both sides.
- **Queue:**
  - Reports are stored, and the owner gets an email with a link to an admin-only review screen.
  - Actions: dismiss / hide the content / suspend the account, each with a short reason. The person concerned gets that reason, which is the DSA "statement of reasons".
  - Several reports from different people suspend the account automatically until review.
- **Contact:** a visible "Report a problem" address (an existing `@bandwith.fun` alias).

### 6.5 Legal and store rules

- **App Store Review Guideline 1.2 (user-generated content).** Apple requires a filter for objectionable content, reporting with a timely response, blocking of abusive users, and published contact information. Without these, the build is rejected. Google Play has an equivalent UGC policy.
- **EU Digital Services Act.** Any hosting service must have a notice-and-action mechanism and give a statement of reasons when it removes content. Small companies are exempt from the heavier duties, but not from these.
- **Terms and Privacy Policy** must cover user content, moderation, the age rule, approximate location, the US hosting, and the light client account. They also need the operator update, which is still postponed: it is selling as an individual.
- Not legal advice: the Terms and Privacy text gets a check before the public launch.

## 7. Growing from zero users

**It starts in one area, New York, and from one need: deputies** (2026-12-09; it replaces the earlier "no pilot zone"). An empty community is the biggest risk, and a few people in the same area are worth more than many people spread out.
- **Why deputies:** it is the most urgent need, it has a date, and the bands already in BandWith have it today.
- **The first bands are invited by hand**, each with its own trusted deputies.
- **The next area opens** when enough searches in the first one find somebody (§14). The switch and the threshold are per area, in the database.
- **Outside the open area** nobody hits a wall: the direct deputy invite, the showcase link and the band's event page work anywhere, and so does looking up a band by name. The search says where the community is today and offers an alert for the person's own town.

The community is a product, so it has to be convincing with few people nearby. That works on two principles: **it is useful when you are alone**, and **every action creates a link that brings someone else in**.

1. **A showcase that is useful alone.** It is a clean musician card with a link, for an Instagram bio, a WhatsApp status or a reply in a Facebook group. Its value doesn't depend on other users. Every share is an ad for BandWith, through the branded card in §8.
2. **Ad share cards.** A band's "looking for a bassist" goes where musicians already are (Facebook groups, Instagram, WhatsApp, classifieds), and the replies come back into BandWith. We use the existing groups to reach people, we don't compete with them, and we never scrape them. The branded card (§8) makes every post recognisably BandWith.
3. **Honest empty states.** Tell people the truth, offer the nearest result, a wider radius, a saved search and a share. A useful empty screen keeps the person. A fake count loses their trust, which is BandMix's most common complaint.
4. **Saved searches with alerts.** They turn "nobody yet" into "we'll tell you", and every new showcase can wake someone up.
5. **Growth from deputy requests that bands already send.**
   - Every claim link a band sends goes to a real, known musician; it also carries the one-line showcase hint (§4.4).
   - Deputies who accept become showcases. This grows wherever BandWith bands already play.
6. **Bands already in BandWith.**
   - "Search the community" appears at the moment of need: a member declines, or the lineup has a gap.
   - With no results, the same sheet offers to share an ad card, so the need itself recruits.
7. **Invites everywhere.** Invite your drummer, invite your band, and create the band from a group of matches.
8. **Content and the site.**
   - A "Find musicians" page on bandwith.fun, in EN, IT and ES.
   - Later, city × instrument pages ("drummer wanted in Brooklyn", "bass player Jersey City", and the same in IT/ES for those markets), but only where enough real, indexable showcases exist. Empty pages are thin content and hurt the brand.
   - The social video series can carry a "find a deputy in two minutes" episode.
9. **The beta waitlist and a partner band.**
   - One announcement to the waitlist, phrased as an opt-in ("turn on your showcase"), sent only after the Terms and Privacy update.
   - A partner band and its deputies are the first real showcases and the first real ads, with their consent.
10. **Event pages bring clients in, band by band.** The page is something a band wants to share, so every band brings its own clients, also where the search is not open. The search by name and by event adds the clients who don't have a link (2026-12-10). A client who writes to a band also meets the BandWith name.
11. **Brand fit.** It stays a tool for working bands, not a social network: no feed, likes, followers or public comments. Showcases, ads, requests and then the band in BandWith.

## 8. Branded share cards

The owner asked for this on 2026-11-20: whatever people share from the community should carry a custom BandWith design, like a social thumbnail for a link, so the brand gets pushed and becomes recognisable.

Every shared link is an ad for BandWith. The card is what people see in WhatsApp, Facebook, X, LinkedIn and iMessage before they tap.

### 8.1 Mockups

These use fake demo data in English: the site's persona Leo M. (Brooklyn, NY) and the demo band Velvet Static (Jersey City, NJ). Second version after the owner's feedback: clean, one focal point (the BandWith mark, its empty cell = "the spot"), Geist (§8.5), no photos (§8.6).

| Musician showcase, link preview 1200×630 | Band ad, link preview 1200×630 |
|---|---|
| ![Musician showcase card](community/01-musician-showcase-1200x630.jpg) | ![Band ad card](community/02-band-ad-1200x630.jpg) |

Showcase as a Story, 1080×1920: [`community/03-showcase-story-1080x1920.jpg`](community/03-showcase-story-1080x1920.jpg).

### 8.2 Which cards

| Card | Shared from | Link | CTA on the card |
|---|---|---|---|
| **Musician showcase** | the showcase (app) and its public page | `bandwith.fun/m/<handle>` | "View page →" (the page then offers "Make your page") |
| **Band ad** ("We're looking for X") | the ad (app), Find a deputy / members with no results, the public ad page | `bandwith.fun/b/<band-slug>` (the band's open ads; `?a=<code>` picks one) | "Reply on BandWith →" |
| **"Found my band"** (phase 3) | offered to both people after an accepted member invite | the band's public page or the BandWith home | "Find your band on BandWith" |

- A deputy request for a specific gig is private and **never** gets a card.
- The "found my band" card names both the person and the band, so it is made only if **both** say yes, each on their own device.

### 8.3 Dynamic data: only public fields

**What can appear on a card:**

| Data | Showcase | Band ad | Rule |
|---|---|---|---|
| Display or stage name | ✓ (the headline) | — | As shown on the showcase ("Leo M." by default). Long names step the font size down; two lines at most. |
| Headline | — | "<Instrument> wanted." (the second word in lime) | Built from the wanted instrument, translated. |
| Instruments | up to 2, as text in the sub-line ("Bass & backing vocals") | the wanted one | Canonical keys from `instruments.ts`. The **main** instrument's icon sits in the mark's spot (§8.6); icons from the app's `public/icons/instrument-*.svg` (10 instruments + "other"). |
| Genres | up to 2, in the sub-line, only if it fits | 1, in the sub-line | From the closed list, translated. Dropped first when space is short. |
| City | ✓ (in the small label) | ✓ (in the small label) | The town label only. **Never a distance, a postcode or a grid cell.** |
| Status | "● Available for deputy gigs" (if on) | "Permanent spot" / "Deputy spot" / "Permanent or deputy" / "One gig" (no date on the card), in the sub-line | |
| Band name | — | ✓ (in the small label, lime) | The ad is public by the admin's choice. No band logo: it would fight the mark. |
| Button + short URL + BandWith logo | ✓ | ✓ | Logo top left; button and URL bottom left, always in the same place. |

**Never on a card:** photos (of the person or as a background; the owner decided on 2026-11-21 that cards are colour + branded illustrations only), phone, email, exact or approximate position, distance, fees, dates or free/busy, the level (it can read as a judgement), and the bands someone plays in.
- **Why so strict:** once a card has been shared, the image stays in other people's chats and in WhatsApp's or Facebook's caches. Hiding the showcase later cannot take it back. Only fields the person already made public go on it.

### 8.4 Formats

| Format | Size | Used for | How it is delivered |
|---|---|---|---|
| Link preview (OG + Twitter `summary_large_image`) | 1200×630 | WhatsApp, Facebook, X, LinkedIn, iMessage, Telegram | `og:image` / `twitter:image` on the public page; the platforms fetch it themselves |
| Story | 1080×1920 | Instagram and Facebook Stories, WhatsApp status | "Download image / Share" button |
| Square | 1080×1080 | Instagram feed, groups | "Download image / Share" button |

- **Instagram Stories don't show link previews.** That is why the Story and square images are offered as files to share. The person adds Instagram's own link sticker, and the card shows the short URL as text in case they don't.
- **Story layout:** the top ~250 px and bottom ~340 px stay free of important content, because the Instagram and WhatsApp interface covers them.
- **Sharing:**
  - In the app, the native share sheet (`@capacitor/share`, already a dependency), with the image file and the link.
  - On the web, the Web Share API with the file where the browser supports it, otherwise a plain download.
- **Text:** "Download image" saves the card. "Share" sends the card and the link, with a short text in the person's language: "My musician showcase on BandWith: bandwith.fun/m/leo-m".

### 8.5 How it is built

- **Generated on the server, on demand, then cached.** It is not generated in the browser, so every platform's crawler gets the same image.
  - **Recommended:** a Vercel function on the **site project** (`site/api/`, next to `geo.js`), using `@vercel/og` (Satori + resvg): JSX-like layout → PNG, about 1 s cold, cheap.
  - **Alternative:** a Supabase edge function (also Satori). It would add egress on the plan we are trying to protect, so the site project is the better host.
- **Data:** one `SECURITY DEFINER` RPC granted to `anon`, the same pattern as the quote-link RPCs (099):
  - `bw_community_public_card(kind, key)` returns **only** the public fields in §8.3;
  - only for showcases or ads that are visible and have their link enabled;
  - otherwise it returns nothing.
  - The public pages have their own functions (§6.2), because they can show more than a card, such as the date of a one-gig spot.
- **Cache and refresh:**
  - The image URL carries a version, the hash of the public fields + `updated_at` + language: `/api/card/m/leo-m.png?v=3f9a&lang=en`.
  - The page's `og:image` always points at the current version, so editing the showcase produces a new image.
  - The CDN caches each version for a long time (`s-maxage` + `stale-while-revalidate`).
  - Platforms keep their own copy. Facebook's Sharing Debugger can refresh it for a test, but we can't force it for people.
- **Fallback:**
  - If the profile is hidden or deleted, or rendering fails, the endpoint returns a **static card** for that kind and language: "Find musicians near you · BandWith".
  - The static cards are built once with the existing `site/tools/og-cards.mjs` pipeline (#248).
  - The page never has a broken or empty preview.
- **Languages:**
  - The card follows the page language: `/m/leo-m`, `/it/m/leo-m`, `/es/m/leo-m`.
  - When shared from the app, it follows the app language, mapped to EN/IT/ES for the site. Other app languages fall back to EN until the site has them.
  - Instruments and genres come from the same dictionaries as the app and the site (`instruments.ts` labels, the site's `dict/*.json`).
- **Fonts (decided by the owner on 2026-11-21: Geist):**
  - The #248 cards render the display face (`neue-haas-grotesk-display`) through Adobe Fonts in a browser at build time. An on-demand server renderer needs the font files themselves, and the Adobe Fonts licence does not let us put those files on a server.
  - So the community cards use **Geist** (OFL, by Vercel): Geist Bold / SemiBold for the big uppercase lines and chips, and **Geist Mono** for the labels, the pill and the URL. Geist Mono is already self-hosted on the site.
  - The font files (`.ttf` / `.woff`, since Satori does not read `.woff2`) are bundled with the function.
  - The community's static fallbacks use Geist too, so every community card looks the same. The site's page cards from #248 stay as they are.
  - The logo is an SVG, so it is unaffected.
- **The mark instead of images:** the right side of every card is the BandWith mark drawn as inline SVG, with the spot and the instrument icon chosen from the card's data (§8.6). Nothing is fetched and no photo is stored.
- **Size and speed:** under ~300 KB per PNG (WhatsApp is picky with large previews). Satori gives JPEG-like sizes with flat colours, so this is easy.

### 8.6 Brand rules (so every card is recognisable)

Owner feedback on 2026-11-21: the first illustrated version was "troppo incasinata e da principiante". The cards must be **clean, modern and make people want to tap**. The rules that came out of that:

- **One idea per card, one focal point.** Few words, lots of empty space, no decoration that doesn't carry meaning. Out: dot textures, rings, equalizers, chip rows, full-width bars.
- **No photos, ever.** Colour and the brand's own shape only (owner, 2026-11-21).
- **The hero is the BandWith mark itself**, drawn large on the right, tone-on-tone (dark blocks `#151515` on Ink `#0a0a0a`, hairline edge). Its **empty top-middle cell is "the spot"**, the only coloured thing on the card:
  - **musician showcase:** the spot is **filled lime** with the main instrument in ink. The musician completes the band.
  - **band ad:** the spot is a **dashed lime outline** with the wanted instrument in lime. That's the place waiting to be filled.
  - A soft lime halo behind the spot; nothing else glows.
  - It reads as BandWith at a glance, and it tells the story without words.
- **Type does the rest** (Geist, §8.5):
  - a small mono label: the role or band name in lime, then the city in grey;
  - a huge headline in sentence case with tight tracking: "Leo M." or "Drummer **wanted.**" (second word in lime);
  - one grey sub-line: instruments, genre or spot type;
  - for showcases, one status line with a lime dot: "Available for deputy gigs".
- **A real button, not a banner:** a lime pill with an ink circle arrow ("View page →", "Reply on BandWith →"), with the short URL next to it in grey mono. It looks tappable, which is what drives clicks.
- **Fixed layout:** logo top left; text column left; mark right (vertically centred on link previews, above the text on Stories); button bottom left. The same positions on every card, in every language.
- **Colours:** Ink, white and greys, plus Lime for exactly three things: the spot, the label's first word and the button (plus the ad's "wanted."). No other colours, no emoji, no user-chosen themes.

### 8.7 Growth and measurement

- **Every card has a button:** "View page" on showcases, "Reply on BandWith" on ads. On the public page, the main action is "Contact" (showcase) or "Reply" (ad); "Make your page" comes second.
- **Shared links carry UTM tags:** `utm_source=share`, `utm_medium=<whatsapp|instagram|copy|…>` when the share sheet tells us, and `utm_campaign=showcase|ad|found-band`. The page's canonical URL strips them.
- **What we count:**
  - **shares** — a GA4 event in the app (opt-in) and on the site (consent mode, as on bandwith.fun today);
  - **opens** — page views with those UTM tags;
  - **sign-ups and showcases created after an open** — the same UTM, kept through sign-up;
  - **replies to ads** that started from a shared link.
- **What we don't count:** image fetches. They are crawlers, not people, so they never count as opens.
- A share per person is never stored as a row. The counts are aggregated.

## 9. Where it lives: app and site

| | App (web, iOS, Android) | Site (bandwith.fun) |
|---|---|---|
| Showcase and ad editing | ✓ | ✓ in the browser, with the same account (§4.9) |
| Search for musicians, requests, chat, block, report | ✓ | ✓ in the browser, after signing in |
| Open spots | ✓ | ✓ public list |
| Band event page and writing to that band | ✓ to set it up and share it | ✓ (phase 1) |
| Search across bands by name or by event (clients) | — | ✓ (phase 1) |
| Client conversation and quote | ✓ for the band, in the admin's chat | ✓ for the client, in their messages |
| **Event page** and **Open to clients** switches, starting price | ✓ | ✓ in the browser |
| Find a deputy / members / lineup entry points | ✓ | — |
| Public showcase page `/m/<handle>` (opt-in link) | opens in the app if installed | ✓ (public fields only, "Contact", dynamic share card §8) |
| Public ad page (share card target) | opens in the app if installed | ✓ ("Reply", dynamic share card §8) |
| Share card renderer (`site/api/`, `@vercel/og`) | uses it for "Download image / Share" | ✓ (§8.5) |
| "Find musicians" landing (EN/IT/ES), with the three searches: player, gig, band | — | ✓ |
| City × instrument pages | — | later (phase 4), only above a minimum of real profiles |

**Why:**
- The chat, push, calendar and the conversion into a band live in the app, where the bands already work.
- The site brings in people who don't have the app: public pages that can be shared and found, with one call to action.
- **One messaging system, two windows.** A conversation opened from the browser is the same conversation the admin sees in the app, with the same limits, block and report. It must not become a second chat to moderate.

## 10. Data model sketch

These are sketches, not final DDL. Use the next free migration block when work starts, and reserve it for this update; check `supabase/migrations` and the open PRs first.
- Everything is additive.
- RLS is on for every table.
- Nothing is granted to `anon`; public showcases, open spots and band pages read through functions that return only the fields each one may show (§6.2).
- Each new readable column gets its own GRANT, under the column-grant rule.

**`community_profiles`** — a musician's showcase; one per user.
- `user_id` is the PK and references auth.users, `on delete cascade`.
- Fields:
  - `visible bool` (default false), `link_enabled bool`, `indexable bool` (default false), `handle` (unique);
  - `display_name`, `instruments text[]` (canonical keys), `main_instrument`, `genres text[]`, `genre_tag`, `level`;
  - `looking_for text[]` (`band`, `originals`, `covers`, `deputy`);
  - `area_label`, `area_cell` (the snapped grid cell, or lat/lng already rounded), `travel_km`;
  - `links jsonb` (max 3, validated URLs), `bio`;
  - `last_active_at`, `created_at`, `updated_at`.
- RLS: the owner reads and writes their row. Signed-in users read only through the search RPC.

**`community_private`** — data used only to enforce the rules.
- `user_id`, `birth_date`.
- Only the owner and the RPCs can read it.

**`community_band_ads`** — a band's "looking for".
- Fields:
  - `id`, `band_id`;
  - `instruments text[]`, `kind` (`permanent` | `deputy` | `both` | `one_gig`), `event_date` nullable, `genres`, `level`;
  - `area_label`, `area_cell`, `travel_km`, `body`;
  - `status` (`open` | `filled` | `closed`), `created_by`, `last_active_at`, timestamps.
- RLS: band admins write. Anyone reads open ads, through a function that returns only public fields.

**`community_busy_dates`** — the musician's busy dates, set by hand.
- `user_id`, `date`.
- Calendar-derived busy dates are computed in the RPC, not copied here.
- The musician's page also keeps **when they last said something about their days** (empty = never). An empty list of busy dates alone never counts as free (§4.6).

**`community_requests`**
- Fields:
  - `id`, `from_user`, `to_user`;
  - `from_band_id` nullable (when a band admin writes as the band), `ad_id` nullable;
  - `context` (`ad` | `deputy` | `member` | `musician`), `event_id` nullable (deputy for a gig);
  - `message`, `status` (`pending` | `accepted` | `declined` | `expired` | `withdrawn`), `chat_id` nullable, timestamps.
- Constraint: one open request per (from, to).
- Inserts and updates happen **only through RPCs** (`bw_community_request`, `bw_community_answer`), which check the limits, blocks, the 18+ rule and the email confirmation.

**`community_blocks`**
- `blocker`, `blocked`, `created_at`, with a unique pair.
- Every search and request RPC excludes both directions.

**`community_reports`**
- `id`, `reporter`, `target_user`, `target_kind` + `target_id`, `reason`, `note`, `status`, `action`, `action_reason`, timestamps.
- Only admins of the platform read it.

**`community_band_pages`** — what a client sees of a band (2026-12-09).
- `band_id` (PK), `page_on bool` and `open_to_clients bool` (both default false), `slug`, `genres`, `area_label`, `area_cell`, `travel_km`, `links`, `bio`.
- `starting_price` with its currency, and `show_price bool` (default false). The search function returns only "fits / starts above" unless `show_price` is on.
- RLS: band admins write. Clients read only through a function.
- `open_to_clients` can be true only while `page_on` is true.

**Band search `bw_band_search`** (phase 1), callable without an account.
- By name: normalised text with a small tolerance for typos, only rows with `open_to_clients`, any area. It returns name, music, town and slug.
- By event: the same filter, plus the open area, music, reach, free or busy that day, and "fits / starts above" for the budget. It returns near misses with their reason, and the counts for the other choices of §4.3.
- Rate-limited. An empty answer is identical whether the band doesn't exist, is hidden or is link-only.

**`community_client_alerts`** — "email me when a band is free".
- `id`, `email`, `event_date`, `town_label`, `area_cell`, `music`, `budget`, `confirmed_at`, `expires_at`. Deleted after the event's date, or with one tap in the email.

**`community_client_requests`** — a client's message to a band.
- `id`, `band_id`, `client_user_id`, `event_type`, `event_date`, `town_label`, `music`, `budget`, `source` (`page` | `search`), `status`, `chat_id` nullable, timestamps.
- The band reads the client's first name and initial through a function; the email stays in the account.
- A quote started from it keeps the link to the request, so the event's details are copied once.

**Accounts (2026-12-09):** everyone who writes has a normal auth user, so showcases, ads, requests and chats all point to a real `user_id`, and a band created in the browser is a real band. What is new is the **kind of account**: a light client must not land in the band home, must not get onboarding messages meant for bands, and must not count as a musician. The quote link (099) and the deputy answer page (084) keep working without an account.

**`community_areas`** — where the community is open.
- `area_cell` or label, `deputies_open bool`, `clients_open bool`, thresholds, timestamps. Admins of the platform write; the search functions read it.

**Search RPC `bw_community_search`**
- Inputs: the parameters (instrument keys, kind, radius band, date, genre, level), using the caller's own area from their profile or band.
- Steps:
  1. a bounding box on the grid cells;
  2. haversine distance;
  3. remove blocks, hidden or inactive profiles and the caller;
  4. rounded distance band, public fields only;
  5. limit and page.
- It needs no PostGIS or earthdistance; it can move to them later if the table grows large.

**When a request is accepted** (server-side):
- A direct chat is created (`chats.type = 'direct'`, `band_id` null, two participants).
- In the deputy case, a `band_deputies` row is linked (`user_id`) and a `deputy_requests` row is created for the gig.
- In the member case, a `band_invitations` row is created for the invitee's account.

**Pushes:**
- New request, accepted, a saved search matched, and a gig request.
- Translated by the existing trigger pattern (088–090), and they respect the notification preferences.

## 11. Costs on the current plans

- **Search** is one small RPC returning only a few columns, with no Realtime on the directory. Its egress is low.
- **Chats** use the existing Realtime-first sync (#206), so their cost grows with the messages sent, not with polling.
- **Showcases** have no uploads (links and embeds only) and reuse avatars. Storage does not change.
- **Email** for alerts is at most one digest a week per person; other alerts go by push, or by email for people without the app. A client's alert is about one event and ends with it. Sign-in codes and one email per answer to a client (§4.8) come on top. Sign-ups from community growth still cost 2 emails each, and Resend Free stops at 100 a day. The scaling plan (`docs/plans/scaling-and-costs.md`) already says to move to Resend Pro on days with a public push.
- **Public pages and share cards** are site pages and one image function on Vercel. They are cached per version on the CDN, so each card is rendered about once per change, not once per view. They read Supabase through one small RPC that returns a few public fields.
- **The real growth risk is the Free plan itself**: no backups, the pause after inactivity, and the egress ceiling. That is why Supabase Pro is a prerequisite (§13).

## 12. MVP and later phases

Every phase:
- ships behind a `feature_flags` switch (130) with a kill switch;
- follows the existing gates: failing-first tests, e2e on the 10 profiles, an XState lifecycle model, emulator passes including every Duo posture, axe, all app languages, Academy and handbook updates.
- Releases stay manual.

**Phase 1 — Musicians and bands, starting in New York (MVP)**
- It opens with **deputies** in New York, with the first bands invited by hand, then one area at a time (§7).
- **The band's event page**, anywhere: link to share, date, message into the admin's chat, and the step from message to quote (§4.8 A).
- **The search across bands for clients (moved here from phase 2 on 2026-12-10):** by name anywhere, by event around New York, with near misses, the private starting price, the screens for few or no bands, and the email alert (§4.3, §4.8 B).
- **Open to clients**, chosen when publishing the page and changed in the band's settings (§4.8).
- Limits on how many bands a client can write to, and other free bands suggested when a band can't.
- **The invitation in the app** at the end of the setup and once on Home, with the page already filled in (§4.8 C).
- **Private drafts with one invitation** for New York bands that don't use BandWith yet (§4.8 D).
- **Accounts at Send:** Google, Apple or an email code, BandWith Free for musicians and bands, a light account for clients, and the app offered after the first message (§4.9).
- Musician page (opt-in, 18+, approximate area, links), with a public link page on the site and **"Make your page"** as its own way in (§4.1).
- Band ad with **permanent / deputy / both**, and its public page.
- **Branded share cards (§8):** dynamic 1200×630 link previews for showcases and ads, Story 1080×1920 and square 1080×1080 through "Download image / Share", static fallbacks, EN/IT/ES, UTM on shared links.
- Search as a sentence, with List / Map (§4.3), an honest empty state, and saved searches with push alerts.
- **Open spots**, public, including one-gig ads.
- Free / busy dates, by hand and from the calendar (§4.6).
- Deputies from the community with the next person asked automatically, songs in common, and "called back by" (§4.4).
- Everything usable from the browser, with nothing to install (§4.9).
- Request → accept / decline / block / report, then a direct chat.
- After a match: **Invite to the band**, **Add as a deputy**, **Ask for this gig** (the deputy flow in §4.4, steps 2–3).
- Entry points:
  - "Find musicians" in the app;
  - **Search the community** in Find a deputy;
  - the members screen and the lineup gap.
- The one-line showcase hint in the existing deputy invite.
- The moderation queue (email + admin screen), limits and auto-suspension.
- The "Find musicians" landing page on the site (EN/IT/ES).
- Academy articles, handbook pages, Terms and Privacy text.

**Phase 2 — More areas**
- The searches by area, for players and for bands, open in the next areas one at a time, each with its own switch.
- An area opens only when there are enough musicians and bands there to show. The thresholds are set in the database.

**Phase 3**
- The "Found my band" share card (§8.2), only with both people's consent.
- "Start a band with these people" from a group of matches.
- The weekly email digest for saved searches.
- Referral links with non-cash rewards. What the reward is gets decided then, with no numbers here.

**Phase 4**
- City × instrument pages on the site, only above a minimum of real, indexable showcases, in EN/IT/ES.
- A "real, active band" badge from real activity.
- Recommendations ("3 new drummers near you").

## 13. Prerequisites before opening it to the public

1. **Supabase Pro**, with the spend cap on, before public growth. It brings backups, no pause, and much more egress (`docs/plans/scaling-and-costs.md` §5). The chat polling fix is **already done** (#206).
2. **Terms and Privacy Policy updated** for user content, moderation, 18+, approximate location, US hosting, the light client account and the operator (§6.5).
3. **App Store 1.2 / Google Play UGC** requirements in place: filter, report, block and contact.
4. **Resend Pro on announcement days**, as the scaling plan already says. Client conversations send a sign-in code and one email per answer, and event pages start in phase 1, so the email estimate comes first.
5. **Someone who reads the reports every day**, including those from browser conversations, with a known response time.
6. **The first bands in New York**, invited and with their showcases and trusted deputies in place before the search opens. From 2026-12-10 the clients' search opens at the same time, so some of these bands need **Open to clients** on, by their own choice.
7. **A lawyer's review of the private drafts** (§4.8 D): the invitation email, the page texts and the do-not-write list, before the first real invitation leaves.

## 14. How we measure it

The data is aggregated, from database queries and the existing opt-in GA4 events. Nothing is tracked per person outside the app's own data.

- **The two numbers that matter (2026-12-09): messages that get an answer, and dates that get covered.** Downloads and sign-ups are not a goal: a person who signs up and finds nobody is a loss.
- **North star:** accepted requests per month that end up in BandWith: a member invite accepted, a deputy linked and confirmed for a gig, or a band created.
- **Sign-in at Send:** how many people who press Send finish signing in and send. If many stop there, the sign-in is too heavy.
- **Funnel:**
  1. showcases and ads published;
  2. searches;
  3. searches with at least 3 results within 15 mi / 25 km (liquidity, per area);
  4. requests sent;
  5. % accepted;
  6. time to first answer;
  7. % that turn into a member, deputy or band.
- **The invitation in the app:** how many admins see it, open their page and publish it.
- **Private drafts:** how many invitations are sent, opened, published, refused or left without an answer.
- **Clients:** event pages shared and opened, messages sent from them; searches by name that find the band; searches by event with at least one band that fits, per area; alerts asked for and alerts that found a band; % answered and time to first answer; quotes sent from a message; events confirmed.
- **Growth loops** (see §8.7 for how shares are counted):
  - shares of showcases and ads;
  - visits to the public pages, and sign-ups that start from them;
  - deputies who accepted a claim link and then turned on a showcase;
  - saved searches that sent an alert, and the requests that followed.
- **Business** (once paid plans are live): bands whose first member, deputy or creation came from the community, and how many of them are on a paid plan later.
- **Health:**
  - reports and blocks per 100 requests;
  - % of requests never answered;
  - visible showcases active in the last 30 days;
  - auto-suspensions overturned in review.

## 15. Risks

| Risk | Mitigation |
|---|---|
| Empty community: searches with no results | Starts from deputies in one area with bands invited by hand (§7); showcases that work alone, share cards, honest empty states, saved searches with alerts, growth from deputy invites (§7) |
| People stop at the sign-in | Asked only at Send, one tap with Google or Apple, no password, the message is kept |
| A light client account confused with a band account | Its own home, no band onboarding, clear words on the sign-in screen |
| Spam or harassment, with one person moderating | An account for every sender, request first, required message with no links, limits, block, report with auto-block, auto-suspension, 18+ |
| Clients who find no band and don't come back | Honest screens for few or no bands, with other days, distances and music that really have one; an email when a band is free; the name search always in view. The search by event opens one area at a time |
| A search reveals bands that don't want to be found | Only **Open to clients** pages come up, by name too; the same answer for a band that isn't there and one that is hidden |
| A count of free musicians that isn't true | Only people who said something about their days count as free; the others are counted apart and can still be asked (§4.6) |
| Bands flooded by vague or fake requests | Account with a confirmed email, event details required, one message per band, daily cap, block and report |
| Bands feel pushed to compete on price | Price private by default, no paid ranking, no commission |
| Ghost profiles (the competitors' main flaw) | Hide after inactivity, "active" based on real use, ads close themselves |
| Location privacy | Town only, snapped grid, rounded distances, no GPS |
| Store rejection | App Store 1.2 / Play UGC checklist in the MVP |
| Costs at growth | Supabase Pro before opening, Realtime chats (done), no uploads, push before email |
| Brand drift into a social network | No feed, likes or followers; every screen leads to a band, a gig or a deputy |
| Legal | Terms and Privacy update + DSA notice and action before public launch |

## 16. Open questions

- The grid size (2–3 mi / 3–5 km) and the distance bands: to confirm on real towns, starting with the New York area (dense boroughs vs. suburban NJ/Long Island), then Europe.
- Whether a band admin writes as themself or as the band, and how replies to the band are shared among admins.
- The inactivity period before a showcase hides, the request expiry, the cooling-off period after a decline, and the daily limits. These are product values, to set in the database at build time.
- Whether the fee is shown in a community deputy request, or only after the musician accepts.
- How the light client account is marked and kept apart from band accounts (home, onboarding, emails, statistics), and how it turns into a musician account.
- Whether the existing sign-up code also serves as the sign-in without a password, or needs its own email.
- How the client conversation and the messages clients already send from a quote link become one thread.
- Whether open spots and band pages can be listed on Google by default, or only with an opt-in like showcases.
- How many bands and deputies an area needs before it opens, and how many bands before its client search opens, for the areas after New York.
- Which of the existing languages the public site pages need beyond EN/IT/ES.
- Whether "Download image" adds a small QR code to the Story and square images, for people who see them without a tappable link.

## 17. Competitors checked

Brief scan, 2026-11-20 (Trustpilot, App Store reviews, guides). These are user reviews, not verified facts.

- **BandMix**:
  - messaging needs a paid plan, and often the person receiving cannot reply;
  - profiles shown as "active" that never answer;
  - complaints about renewals and cancelling.
- **Vampr**:
  - floods of connection requests with no message and no way to ignore or decline;
  - dormant accounts are never removed;
  - messaging is rated poorly.
- **Bandmates and similar apps**: private messages need a paid plan; some paying users report months without an answer.
- **"Join My Band"**: not found as an active product.
- **Craigslist "musicians" section** (the US default): plain text ads with no profiles, no samples to listen to and no verification; scammers and spam are common, and contact goes through an anonymous email relay with no accept/decline. (From general knowledge, not checked in this scan.)
- **Local Facebook groups and classifieds** (also checked for Italy: Subito, Musicofili, Mercatino Musicale, Villaggio Musicale):
  - old ads that are never closed;
  - no filter by distance or instrument;
  - phone numbers in plain text;
  - no verification.
- **The gap:** all of them stop at the match. Nobody helps with what comes next (rehearsals, gigs, deputies, getting paid), which is what BandWith already does. This plan's advantages are free messaging, a request before any chat between musicians, no ghost profiles, approximate location, and one tap from a match into a band.

Sources: [BandMix on Trustpilot](https://www.trustpilot.com/review/www.bandmix.com?page=4), [Vampr reviews](https://justuseapp.com/en/app/1069819177/vampr-find-meet-musicians/reviews), [Bandmates on the App Store](https://apps.apple.com/app/id1465299575), [Aranzulla: siti per cercare musicisti](https://www.aranzulla.it/siti-per-cercare-musicisti-1452368.html).
