# Stage manager on a laptop: the web app offline ("Regia da laptop")

Status: **Plan APPROVED by the owner 2026-12-01 (all recommended defaults, §12), build ON HOLD — nothing built.** Planned on top of `main` 58af9cef1 (2026-11-30); §5.5 added 2026-12-01. Build starts only on the owner's go.
No migration is applied by this plan; the two it needs (a flag row, §9, and the daily job's nudges, §5.5) are written at build time and applied by the owner's release.

Contents

1. What the owner wants
2. What exists today
3. Installable web app (PWA): manifest, service worker, updates
4. The show pack: what the laptop keeps for the next gigs
5. Stage manager mode with no internet, and the members' phones
6. Browsers
7. Sync and conflicts when the network comes back
8. Security and privacy on the laptop
9. Flags, kill switch, migration
10. Phases, time, risks
11. Tests
12. Decisions for the owner
13. Later, not planned now
14. Sources checked

---

## 1. What the owner wants

The owner's question (2026-11-30, paraphrased): *can BandWith be used offline from the web, by a stage manager or admin who doesn't play, or who prefers a laptop?*

The hub's answer, accepted by the owner: **yes**, as "Regia da laptop":
- the web app **installs** on the laptop and **opens with no internet**;
- the laptop **keeps everything the next gigs need** (setlist, lyrics and chords, audio, run of show, rider, stage plot, contacts);
- the **Stage manager mode** (live leader, Regia audio) runs on the laptop at a venue with no internet, and the musicians' phones still follow.

Who it is for: an **admin** of the band, at the side of the stage or at the mixer, often not playing. The laptop is plugged into the mixer for the Regia audio (`docs/plans/stage-manager-mode.md` §3.4) and runs the show: which song is next, the time, the order, the struck-off songs, the count-in.

Supported: **Chrome and Edge on macOS and Windows** (and ChromeOS). Safari works for reading, with limits (§6).

## 2. What exists today

Checked on `origin/main` 58af9cef1. Most of the offline engine already exists for the native apps; the web is missing the shell and the "ahead of time" part.

| Piece | Today | Web gap |
|---|---|---|
| **App shell** | Native apps bundle the web build (Capacitor), so they open with no network. | **No service worker, no web manifest.** app.bandwith.fun needs the network to load at all. `index.html` has `theme-color` and an `apple-touch-icon` only. |
| **On-device store** | IndexedDB `bandwith_offline_db` with a localStorage fallback (`src/lib/offline/storage.ts`), keys `bw:<user>:<band>:<query>`, dropped on role change and at sign-out. Cached reads for bands, members, events (`useData.ts`). | Works on the web already. |
| **Live pack** | One pack per event (`src/lib/livePack.ts`, `livePackStore.ts`, key `live_pack:<eventId>`): event basics, setlist and sets, lyrics, chord chart, key, BPM, tempo map, arrangement, voice parts, cues, my own notes and files, a rehearsal's band notes, the stage key. Never fees, contracts, quotes, the client. Swept 24 h after the event and at once when the event is cancelled, declined or I'm out of the lineup. | Stage on the web already **reads** a pack (`readPack`) and `savePackSongs` keeps the songs when an event is opened online. But **downloads ahead of time are native only** (`useLivePackPrefetch.ts:79`, `ahead: Capacitor.isNativePlatform()`), and my files are native only (`livePackFiles.ts:16`). |
| **Regia audio** | `src/lib/regiaAudio.ts`: the Regia device downloads the setlist's audio before the gig. Native: Filesystem (NoCloud). **Web: IndexedDB as a Blob**, wiped at sign-out (`clearDownloadedAudio`). Prefetch window 3 days, admins, confirmed gigs (`audioPrefetch.ts`). | Already works on the web while the page is open. Nothing makes the browser keep it (no `navigator.storage.persist()`). |
| **Live sync** | Realtime channel per gig (085, 191), Lamport `seq`, leader = admin. Bluetooth between phones (#93, 087): the **leader phone is a BLE peripheral**, members are centrals that read and subscribe; frames signed by the leader with the gig's ECDSA key (190, `stageSign.ts`); clock characteristic for the count-in and click (`StageBlePlugin.swift`, `stageBleSync.ts`). | **Bluetooth is native only** (`stageBleAvailable = Capacitor.isNativePlatform()`). With no internet, a laptop leader reaches nobody. |
| **Writes offline** | Mutation queue per account (`syncQueue.ts`), the Stage outbox (`liveOutbox.ts`: reorder, struck-off, notes), the chat outbox, rehearsal notes outbox; refused changes kept (`keepRefused`). | Work on the web already. |
| **Rider, stage plot, run of show** | `event_stage` (092: plots, inputs, mixer, band brings, venue provides), event times (`load_in_time`, `soundcheck_time`, `start_time`, `end_time`), venue, dress code, notes, lineup. | **Not in the live pack.** Read online from the event screen only. |
| **Sign-out wipe** | `signOutWipe.ts` + `clearOfflineCache` + `clearDownloadedAudio`: packs, audio, stage keys go; pending outboxes are kept per account. | Must also cover what this plan adds (show pack, the signing key, the laptop's opt-in). |
| **Build / deploy** | Vite multi-page build (`index.html` + `deputy`, `rider`, `quote`, `unsubscribe` pages) plus the Academy (`academy/`, served at `/academy/`). `scripts/deploy-web.sh` → Vercel, app.bandwith.fun. `vercel.json` has a noindex header and one rewrite. Web build stamp `VITE_WEB_BUILD` and the minimum-version gate (`minVersion.ts`, never blocks offline). | The service worker must leave the Academy and the four public pages alone, and must never be part of the native bundle. |

Plans this builds on: `stage-manager-mode.md` (Regia audio, §3.4 laptop row), `live-offline-and-tempo.md` (live pack; §12 parked "web app offline (service worker / PWA)"), `live-v2-and-feedback.md` (one Play, follow modes). The agency plan (draft PR #406, §4.11 item 8) needs the **same service worker** for the agency web app; §3.6 below is the shared foundation, and nothing here touches agency code or docs.

## 3. Installable web app (PWA): manifest, service worker, updates

### 3.0 No desktop app: how a web page opens with no internet
The owner asked (2026-11-30): *if the browser can't reach the internet, how do I get to Stage live mode without a desktop app?*
- The **service worker** is a small script the browser keeps for app.bandwith.fun. On the **first visit with internet** it saves a copy of the app itself (HTML, JavaScript, styles, fonts, icons) inside the browser.
- Later, with **no internet**, typing app.bandwith.fun (or clicking the installed icon) still works: the browser asks the service worker, which answers from that saved copy instead of the network. The app starts, reads the session and the **show pack** from the browser's storage (§4), and opens Stage.
- So it stays **the same website**: nothing to build, sign or ship to a store, and every deploy updates it (§3.4). "Install" is only the browser's own feature (an icon and a window of its own), not a separate app.
- What it needs: one visit with internet after this ships, being signed in, and the show pack downloaded before the gig (§4.3). If the browser's data for the site is cleared, it needs the internet once again.

### 3.1 What the person sees
- In Chrome/Edge, the address bar offers **Install BandWith**; BandWith also shows its own **"Install on this laptop"** row in Settings › Offline & live and on the setup card (§4.4), because the browser's icon is easy to miss.
- Installed, BandWith opens in **its own window** with its icon in the Dock / Start menu / taskbar, and **opens with no internet**: the last data on the laptop shows with the usual offline banner.
- On Safari (macOS Sonoma or later) the same row says **"File › Add to Dock"**, which also protects the data from Safari's 7-day clean-up (§6).

### 3.2 Manifest
`public/manifest.webmanifest`, linked from `index.html` only (not from the public pages):
- `name` "BandWith", `short_name` "BandWith", `id` "/", `start_url` "/?source=pwa", `scope` "/", `display` "standalone", `display_override` ["window-controls-overlay", "standalone"];
- `background_color` / `theme_color` from the theme tokens (`--bg` #E5E3E0 light; the dark value is set at runtime as today);
- icons 192, 512 and a 512 maskable from `public/brand/app-icon*.png` (exported to `public/icons/`);
- `shortcuts`: "Tonight's show" (`/?open=next-show`), "Calendar".
- No `related_applications` nudge to the stores (the owner can add it later).

### 3.3 Service worker: scope of what it does
One service worker, **`/sw.js`**, built from `src/sw/` with **`vite-plugin-pwa` in `injectManifest` mode** (Workbox precaching, our own code for everything else; MIT, Google's Workbox under it). Handwritten alternative: about a day more, no dependency; not recommended.

It does **only the app shell**:
- **Precache** the main app's built files (`dist/index.html`, `dist/assets/**` of the main entry, fonts, icons, the manifest). Not the Academy (`academy/**`), not `deputy.html`, `rider.html`, `quote.html`, `unsubscribe.html` and their chunks, not `splash/`, not source maps.
- **Navigation fallback**: a same-origin navigation that fails offline gets the cached `index.html`. Deny list: `/academy/`, `/auth/callback` (needs the network anyway; must never get a stale shell mid sign-in), the four public pages, `/.well-known/`.
- **Runtime cache** (stale-while-revalidate, capped): same-origin static images and fonts only.
- **Never**: Supabase (REST, Realtime, Storage, Functions), any other origin, any non-GET, anything with an `Authorization` header. The fetch handler simply doesn't answer those, so the browser does what it does today. **All user data lives in the app's own IndexedDB stores** (§4), never in the service worker's caches, so one wipe at sign-out covers it.
- Budget: the precache is measured at build in W1; target **≤ 15 MB**. If the lazy chunks push past it, the rarely used chunks (import tools, PDF, MusicXML) are cached on first use instead of precached.

### 3.4 Updates (never during a show)
- Vercel serves `/sw.js` and the manifest with `Cache-Control: no-cache` (new `headers` entries in `vercel.json`), so the browser sees a new deploy within minutes of the next visit; the app also checks every 60 min and when the window gets focus.
- A new version **waits** (`registerType: 'prompt'`). The app shows **"Update ready · Reload"** (the existing toast style) — **but never while Stage is open, a count-in or Regia audio is running, or the outbox has unsent changes.** It waits for the show to end; at the next launch the new version is used.
- The minimum-version gate (`minVersion.ts`) keeps its rule: offline or no answer, never blocks. When it says "update required" online, the waiting version is applied at the next safe moment (same rule as above), not mid-song.
- Old caches are deleted on activate (Workbox `cleanupOutdatedCaches`).

### 3.5 Native apps and other pages
- **The native apps never register it.** Registration runs only when `!Capacitor.isNativePlatform()` and the flag is on (§9). `scripts/native-web-strip.mjs` also strips `sw.js` and the manifest from the native copy, with a test.
- `deputy.html`, `rider.html`, `quote.html`, `unsubscribe.html` don't register it and aren't controlled in practice (they're excluded from precache and navigation fallback).
- The site (bandwith.fun) is a separate Vercel project and is not touched.

### 3.6 Built to be reused (agency web mode)
The service worker is generic; surfaces plug in on the app side, not in the worker:
- `src/sw/sw.ts` — precache, navigation fallback, the deny list, update messages. No band or agency logic.
- `src/lib/pwa/register.ts` — registration, the update prompt, `canUpdateNow()` hooks: any surface can say "not now" (Stage says so during a show; the agency's Tonight board can say so later).
- `src/lib/pwa/persist.ts` — `navigator.storage.persist()` and `estimate()`, with the "space used" numbers for Settings.
- `src/lib/offline/surfaces.ts` — a small registry: each offline surface (band show pack now; the agency store later) registers its **store name, its wipe function and its "ready" check**. Sign-out, role change and the kill switch walk the registry, so a new surface can't forget to wipe.
- The agency plan's own store (`bandwith_agency_db`) and its Outbox stay its own; it only adds itself to the registry.

## 4. The show pack: what the laptop keeps for the next gigs

### 4.1 What's in it
The **show pack** = the existing **live pack** (§2) **plus a stage manager layer**, kept only on a laptop or device marked "Ready for offline shows" (§4.4) by an **admin**:

| Part | From | Size (typical) |
|---|---|---|
| Live pack (setlist, sets, lyrics, chords, tempo map, arrangements, voice parts, cues, my notes, a rehearsal's band notes) | `livePackStore.refreshPack`, unchanged | 20–60 KB per song → **about 0.5–1.5 MB** for a 20-song night |
| **Run of show**: load-in, soundcheck, doors, sets and breaks, end; dress code; the event notes | `events` (columns already read by the event screen, `gigTiming.ts` for after-midnight shows) | < 5 KB |
| **Rider & stage**: plots, input list, mixer, band brings, venue provides | `event_stage` (092) | < 50 KB |
| **People for the night**: lineup with instrument and role, deputies for this gig, each person's phone **only if the event screen already shows it to an admin** | `event_members`, `band_deputies`, `profiles` | < 10 KB |
| **Venue and day-of contact**: venue name, address, the venue contact's name and phone | `events` | < 2 KB |
| **Regia audio** (gigs only, songs with audio) | `regiaAudio.ts`, IndexedDB Blobs, unchanged | 3–10 MB per song → **50–200 MB** a night |
| **The gig's signing key** (to lead over Bluetooth, §5.4) | `bw_stage_signer` (190) | < 1 KB, stored as a **non-extractable** WebCrypto key |

**Never in it** (and checked by a test on the pack builder): fees, member fees, payouts, deposits, the client's name, email, phone and billing details, quotes, contracts, signed PDFs, tax data, transactions, other members' personal notes, signed Storage URLs (they expire anyway), push tokens.

### 4.2 Storage layout (IndexedDB)
- **`bandwith_offline_db`** (existing, keyed per user and band):
  - `live_pack:<eventId>` — unchanged;
  - **`show_pack:<eventId>`** — new: `{ v: 1, eventId, bandId, savedAt, version, runOfShow, stage, people, venue }`. `version` is a hash of the event's `updated_at`, the `event_stage` row's `updated_at` and the lineup, so "out of date" is a comparison, not a guess;
  - **`offline_device`** — new: this laptop's choice (`{ on: true, since, userId }`) per account.
- **Regia audio DB** (existing, `regiaAudio.ts`) — unchanged.
- **`bw_stage_keys`** — new object store for the CryptoKey of each gig in the window; deleted with the pack.
- Every new key is listed in the surfaces registry (§3.6), so `clearOfflineCache`, `signOutWipe` and the role-change sweep drop it.

### 4.3 When it downloads
On a device marked "Ready for offline shows" (§4.4), when online:
- **at app open, focus, and back online**, at most every 30 minutes: every gig and rehearsal of the band(s) where I'm an admin in the **next 7 days** (the live pack window); audio for gigs in the next **3 days** (the Regia window);
- **on the day of the show, 6 hours before load-in**, a forced refresh (the laptop must be open; the web can't wake up by itself);
- **"Download now"** on the event screen and on the setup card, for a gig further out;
- a pack already on the laptop is refreshed on the same triggers, and dropped by the existing sweeps (24 h after the event, cancelled, declined, out of the lineup, band left).
- The web has no silent push: if the setlist changes while the laptop is closed, the next open catches it. The card says "Updated 3:12 PM" so the stage manager knows.

### 4.4 Turning it on, and what it shows
- **Settings › Offline & live › "Use this device for offline shows"** (admins only), and a card on the next gig: *"Run this show without internet? Keep the setlist, audio, run of show and rider on this laptop."* → **Make it ready**.
- Turning it on: asks the browser to keep the data (`navigator.storage.persist()`), offers **Install** if not installed, then downloads. Not offered on a device where the person isn't an admin.
- One line warns once: *"Only on your own computer. Anyone using this browser profile can open these files while you're signed in."*
- **Status everywhere it matters** (mockup 1):
  - the setup card: each upcoming show with **Ready offline ✓ · updated 3:12 PM**, or what's missing ("2 songs without audio", "Audio for 4 of 12 songs");
  - the event screen's readiness card: the same row;
  - Settings: space used (`navigator.storage.estimate()`), "Kept by the browser: yes/no", Delete all.
- The phones' own packs are unchanged and keep their consent flow (live pack §3.3). The admin's readiness row "Offline: 4 of 5 members ready" is shown on the laptop too.

### 4.5 Storage persistence
- `navigator.storage.persist()` at turn-on. Chrome/Edge grant it without a prompt for an **installed** app (and often for a bookmarked, often used site); otherwise data is "best effort" and may be cleared under disk pressure.
- Settings shows whether it was granted. Not granted → the card says *"Install BandWith so the browser keeps the files"* and the status row turns amber the day of the show.
- A missing file is detected at Stage open (a cheap existence check per song), not at Play time.

## 5. Stage manager mode with no internet, and the members' phones

### 5.1 The laptop screen (mockup 2)
The existing Stage mode, leader side, with the wide layout (`data-bw-wide`, `tablet.css`) and one more column for the stage manager:
- **left**: the setlist by sets, struck-off songs, drag to reorder (as today);
- **centre**: the current song (lyrics and chords, or the chart), the one **Play** (count-in → band → playhead, live v2) and, when the Regia is on, the audio bar (play/pause, hold-to-stop, position, output);
- **right**: **Tonight** — the run of show with "now" marked (e.g. *Set 2 · 10:05–10:50 PM, ends in 18 min*), the next cue, **Phones** (who's following and how: internet, Bluetooth, own), and tabs for **Rider & stage** and **People** (mockup 3).
- A thin status line on top: **Offline · show pack from 3:12 PM** · **4 of 5 phones following (Bluetooth)** · outbox count.
- Keyboard: Space = Play/Stop, ← → = previous/next song, N = next set; a USB/Bluetooth foot pedal that sends keys works too (as on the floor wedge).
- The same screen opens on an iPad and a Duo in Laptop/book posture in the native app; it must fit every Duo posture (layers portal to body, as the rule says).

### 5.2 What works with no internet at all, on the laptop alone
Everything the stage manager does on the laptop: open the app, open the show, the setlist, lyrics and chords, Play, count-in on the laptop, Regia audio into the mixer, struck-off songs, reorder, an off-setlist song from the cached repertoire (queued as a setlist row, §7), the run of show, rider and plot, people and phones. Changes queue in the outbox.

### 5.3 How the members' phones follow when the laptop has no internet

The phones already hold their own **live pack** (native, automatic for 7 days after consent). The question is only **how the "go to song / play / count-in" reaches them.** Three ways, in the order the app tries them:

| | How | Needs | Verdict |
|---|---|---|---|
| **A. Internet on the phones, laptop on a hotspot** | The laptop joins the stage manager's phone hotspot (or any phone's). Realtime works exactly as today. | One phone with data. No new code beyond a help line. | **Recommended first.** Most venues with "no Wi-Fi" still have some cellular signal. The setup card says how, in one line. |
| **B. Bluetooth bridge** (no internet anywhere) | **Web Bluetooth can only be a central** (it connects to devices; it can't advertise). Our phones expect the leader to be a peripheral. So one **admin's phone** running BandWith becomes the **bridge**: it advertises the gig's service as today, and the laptop connects to it and **writes** the leader's signed state into a new writable characteristic; the phone republishes it to the band's phones unchanged. | Chrome/Edge on the laptop; one admin phone with BandWith (new native build: a writable "relay in" characteristic in `StageBlePlugin` iOS/Android); the gig's signing key on the laptop. | **Recommended second (W5).** Members' apps don't change; frames are signed by the laptop, so the bridge can't alter them. |
| **C. Local network** (laptop and phones on the venue's or a travel router's Wi-Fi with no internet) | Browsers can't run a server; peers would need WebRTC with a signalling step (QR codes per phone) or a small box on the network. | A router; per-phone pairing. | **Parked** (§13). Clunky for musicians; the hotspot covers the same need. |

If none is available, the phones still have the whole show on their own and follow the setlist by hand or with their own swipe; the laptop shows **"Phones: on their own"** so nobody is surprised.

### 5.4 The Bluetooth bridge in detail (option B)
- **Pairing** (once per show, in the sound check): on the laptop **Phones › Connect a bridge phone** → the browser's Bluetooth chooser lists only phones advertising this gig's service (filter by the service UUID derived from the gig key, as today) → pick "Leo's iPhone". Chrome needs the user's click for the chooser; reconnecting after a drop is automatic while the page stays open, and asks again after a reload.
- **On the bridge phone**: Stage open on the same gig, **"Bridge for the laptop"** switch (admins only). The phone stays a leader peripheral but takes its state from the laptop instead of its own taps; its own screen shows "Led from the laptop".
- **What travels laptop → bridge**: the **same v4 signed frames** the leader phone sends today (song, order, struck-off) and the live characteristic's click/playhead/count-in events, signed on the laptop with the gig's non-extractable key. The bridge passes them through; members check the signature as today.
- **Clock**: the count-in needs every phone on one clock. The bridge keeps answering clock reads (as the leader does today), and the laptop measures its own offset to the bridge with the same ping/pong (`stageBleSync.ts`) before each count-in, so laptop and phones share the bridge's clock (±20–40 ms target, as today).
- **One leader**: the existing Lamport `seq` and the "one Regia per gig" claim decide; if the bridge phone's owner taps a song on the phone, the laptop asks *"Take the lead back?"*.
- **Fallback**: if the bridge drops, the laptop shows it at once (red line, "Phones on their own") and keeps playing audio; the phones keep the last song.
- **Native work**: a writable characteristic + pass-through in `StageBlePlugin.swift` and the Android plugin, a TestFlight build and an APK; old apps keep working as members (the frame format doesn't change).

### 5.5 A member who never signed in (owner's question, 2026-12-01)

**Who is fine already.** A member who signed in once keeps the session on the phone (`authSession.ts`, `getSessionOfflineSafe`): with no network the app opens on the stored session, never on the sign-in screen, and Stage reads the live pack downloaded before (§2). Only "Sign out" ends it.

**The gap.** Signing in needs the server (email + 6-digit code). A lineup member who **never signed in** on the phone, or **never got tonight's pack**, has nothing at a venue with no network: no setlist, no lyrics or chords, and no gig key, so they can't follow over Bluetooth either. Typical cases: a deputy called at the last minute, a member who installed the app but never signed in, a member who signed in but never opened the date (and said no to automatic downloads). Someone without the app at all can't be helped by any app (installing needs the internet too): the paper fallback (3) is for them.

Today's readiness row hides most of them: `offlineCounts` (`OfflineMembersRow.tsx`) counts only lineup members **with an account**, so a member or deputy with no account isn't in "4 of 5", and **Remind** is a push, which reaches only a phone that is signed in.

Three parts. No native code, but the phone side (sign-in line, tonight first) reaches members with the next TestFlight/APK; the automatic nudges change the existing daily job (one migration redefining that function, SQL shown to the owner before it's applied):

**1. Catch it days before (prevention).** Admins see who won't have the show offline, with the reason, in time to fix it:
- **The readiness row counts the whole lineup** (members and deputies, account or not). Each person not ready gets a reason: *Never signed in* (no account, or a deputy who never claimed the link) · *Signed in, tonight not downloaded* · *Downloaded an older version* · *Ready ✓*. Shown on the event screen, the laptop's setup card (§4.4) and the Tonight column (§5.1).
- **The fix fits the reason**: signed in → **Remind** (one push, as today). Never signed in → **Send the link**: the share sheet (WhatsApp, SMS, email) with the existing invite or deputy link and one line, *"Sign in to BandWith before Saturday so you have the setlist offline at the venue."* (the admin sends it from their own phone; the app sends nothing to people without an account).
- **Automatic nudges** to signed-in members who aren't ready: one push **3 days before** and one **the day before** (by the existing daily job, same dedupe as Remind: at most one per day, never after the start).
- **On the day**, if someone is still not ready, the admin's Home "Needs you first" shows one card: *"2 people won't have the show offline · See who"*.

**2. Sign in at the sound check on a hotspot.** If there's any cellular signal, an admin's phone shares its hotspot and the member signs in on the spot:
- the **sign-in screen with no network** says so instead of a generic error: *"No internet. Join a bandmate's hotspot to sign in, then you can go offline again."*;
- right after sign-in, the app **downloads tonight's show first** (before the other dates in the window) and shows **"Ready for tonight ✓ · you can turn off the hotspot"**;
- the laptop's **Phones** panel shows that person turning ready.
- With no signal at all this doesn't work; then (3).

**3. Paper or PDF for tonight.** The existing setlist PDF (`setlistPdf.ts`: order, key, BPM, duration; drawn on a canvas, works offline) gets an option **"With lyrics and chords"**: one song per page or two columns, from the show pack, so it works on the laptop with no network. **"Print the show"** on the laptop's Tonight column and the event screen (admins). For the member without the app, or a phone that died; never contains fees or client data (the pack has none).

Parked (§13): a guest phone that receives the show over Bluetooth with no sign-in.

## 6. Browsers

| | Chrome / Edge (macOS, Windows, ChromeOS) | Safari (macOS) | Firefox |
|---|---|---|---|
| Install | Yes (address bar + our row) | Sonoma+: File › Add to Dock | No install on desktop |
| Opens offline (service worker) | Yes | Yes | Yes |
| Keeps the data | Persistent when granted (installed: usually yes) | Without "Add to Dock", **may delete everything after 7 days without a visit** (WebKit's tracking prevention rule); in the Dock it's kept | Asks the person |
| Space for audio | Up to a large share of free disk | Large, with a prompt above about 1 GB in older versions | Large |
| **Web Bluetooth (bridge, §5.4)** | **Yes** (Linux behind a flag) | **No** | **No** |
| Regia audio out of the mixer | Yes (system output) | Yes | Yes |
| Verdict | **Supported** | Works for reading and Regia audio, **no Bluetooth**; a banner says so on the setup card | Works for reading, no Bluetooth, not tested by us |

On iPad and phones the native app stays the way (it already does all of this, with Bluetooth as peripheral).

## 7. Sync and conflicts when the network comes back

Reuses what's there; no new conflict engine.
- **Order on reconnect**: (1) refresh the session token; if the refresh is refused (signed out elsewhere, removed from the band), **wipe and sign out** (§8); (2) flush the Stage outbox and the mutation queue, oldest first; (3) refresh the show pack; (4) the leader re-announces its state on Realtime (the Lamport `seq` already makes the newest state win on every phone).
- **Tonight's order and struck-off songs** are leader state, not setlist edits: the laptop's version wins for tonight; saving the order back to the setlist goes through the existing `saveExistingGigSetlist` rule (**never overwrite a newer setlist**; refused → kept and shown with "Not saved: Leo changed the setlist at 6:02 PM", *Use mine* / *Keep theirs*).
- **Off-setlist song added offline**: queued as a setlist row with a client id (no duplicate on retry). If the setlist changed meanwhile, it's appended after the current song of the newer setlist.
- **Run of show, rider, plot**: read-only on the laptop while offline in v1 (edits need a connection and say so). This avoids conflicts on fields other admins edit in the afternoon.
- **Notes** (my notes, notes for the band): existing outbox.
- **What people see** (mockup 4): a "Back online" line, then **"6 changes synced"** or the list of the ones not applied with the reason and a choice where one exists.

## 8. Security and privacy on the laptop

- **What is cached**: only §4.1, for admins, on a device the admin marked. Members using the web app get the app shell only (it opens offline with whatever the existing caches hold, as on a phone today), never the stage manager layer.
- **Never cached**: §4.1's "never" list; nothing at all in the service worker's caches except the public app shell.
- **The signing key**: imported as a **non-extractable** ECDSA key (WebCrypto), kept in IndexedDB only for gigs in the 7-day window, deleted with the pack. A script on the page can use it but can't read it out; members never get it (190 already limits it to admins).
- **Sign-out wipes** the show packs, the audio, the stage keys, the device choice, and unregisters nothing (the shell has no user data). Pending outboxes stay per account, as today (`signOutWipe.ts`).
- **Role change** (no longer admin) or **removed from the band**: the existing sweep drops packs; the show layer and keys go with them, at the next contact.
- **Offline grace**: data is shown offline for up to **14 days** after the last successful contact with the server; after that the laptop shows "Connect once to keep using offline shows" and hides the packs (not deleted, so a reconnect restores them at once if access is still valid).
- **Shared computers**: the turn-on line warns; nothing is kept for a person who never turned it on.
- **Privacy label / policy**: nothing new leaves the device; the App Store label doesn't change. The Privacy Policy owed (memory) should mention on-device storage on the web too.

## 9. Flags, kill switch, migration

- New global app flag **`web_offline`** (`app_flags`, OFF by default, documented in `docs/flags.md`). Off: no service worker registration (and an existing one is **unregistered and its caches deleted** at the next open), no "Use this device for offline shows", no web prefetch ahead. Packs already on the laptop stay readable (same rule as `live_pack`: losing them at a gig is worse).
- **Emergency**: if a broken worker ever ships, a `sw.js` that only unregisters itself and clears its caches is deployed (Workbox "self-destroying" pattern); with `no-cache` on `/sw.js`, browsers pick it up on the next navigation.
- **Migrations** (written at build, applied by the owner's release): one row in `app_flags` for `web_offline` (off); the daily job redefined for the 3-day and 1-day nudges (§5.5); plus a `GRANT` only if a new readable column appears (none planned). No new tables: the laptop's readiness reuses `live_pack_status` (170), with a `web:` prefix on its `device_id`.
- The bridge (W5) sits behind the existing `ble_live` flag plus a new device-side check (native build version).

## 10. Phases, time, risks

Estimates at the pace of the last weeks (plan-to-merged in hours for features of this size), one session, one PR per phase:

| Phase | What | Time |
|---|---|---|
| **W1 · Shell** | Manifest + icons, `vite-plugin-pwa` (injectManifest), `src/sw/`, precache + navigation fallback + deny list, `vercel.json` headers, update prompt with "not during a show", native strip, `web_offline` flag + unregister path, surfaces registry | 1 day |
| **W2 · Ready offline** | "Use this device for offline shows" (admins), web prefetch ahead (live pack 7 d, audio 3 d), `storage.persist` + estimate, setup card + readiness rows, offline boot check (session from storage, no sign-out on network errors), 14-day grace | 1–1.5 days |
| **W3 · Show pack** | Run of show, rider & stage, people, venue in `show_pack:`; the Tonight column, Rider & stage and People tabs read from the pack; privacy test on the builder | 1 day |
| **W4 · Stage on the laptop offline** | Leader with no network, keyboard/pedal keys, Phones panel (internet / own), outbox + reconnect order, conflict lines, hotspot help | 1 day |
| **W4b · Nobody left out** (§5.5) | Readiness for the whole lineup with reasons, Send the link, nudges 3 days / 1 day before (daily job, one migration), the Home card on the day; offline sign-in line + tonight first + "Ready for tonight ✓"; setlist PDF "With lyrics and chords" + Print the show | 1 day |
| **W5 · Bluetooth bridge** | Web Bluetooth central on the laptop, signed frames from the laptop, clock offset via the bridge; native writable characteristic + pass-through (iOS, Android); TestFlight + APK | 1.5 days + builds + a 2-phone session |
| **W6 · Words** | 6 languages, Academy article (`stage-manager-laptop`) in all languages, handbook PDF, release notes | 0.5 day |

**Total about 7–8 days.** W1–W4b (about 5 days) already give a laptop that works offline with phones on a hotspot and nobody missing the show unnoticed; W4b's phone side ships with the next app builds. W5 is the only part that needs new native code and the owner's phones.

**Risks**
1. **A service worker can pin an old version** (the worst web bug there is). Mitigations: `no-cache` on `/sw.js`, prompt-based updates, the kill flag that unregisters, the self-destroying worker ready to deploy, an e2e that deploys v1 → v2 and checks the update.
2. **Safari's 7-day clean-up** deletes the pack on a laptop used once a week: Chrome/Edge are the supported browsers; Safari gets the "Add to Dock" line.
3. **Storage cleared by the browser** under disk pressure when persistence isn't granted: install + persist + the Stage-open file check.
4. **Web Bluetooth UX**: a chooser on every reload, macOS asking Chrome for Bluetooth permission the first time, a laptop's radio range (~10 m). Test in the sound check, not at the downbeat; the setup card says so.
5. **Bridge phone battery and screen lock**: iOS keeps a BLE peripheral advertising in the background (`bluetooth-peripheral` mode is on) but slower; the bridge screen asks to stay plugged in and open.
6. **Count-in timing through a relay**: one extra hop; measured in the 2-phone session against the ±40 ms target.
7. **Shared laptops**: admins only, explicit turn-on, sign-out wipes.
8. **Precache size and Vercel deploy frequency**: many deploys mean many update prompts; prompts are quiet and deferred.
9. **Untested Bluetooth on real phones** (since #93 the 2-phone test is still open): W5 can't be called done without it.

## 11. Tests

Every phase ships failing-first tests; then the emulator gate before any candidate.
- **Unit (vitest)**: manifest fields and icons exist; the service worker's routing table (navigation fallback, the deny list, **Supabase and every other origin never answered**, non-GET never answered); the update deferral (`canUpdateNow` false during Stage, count-in, Regia audio, unsent outbox); the show-pack builder **never contains** fee / client / contract / quote fields (a fixture with all of them set); the surfaces registry wipes every registered store at sign-out and on the kill flag; the 14-day grace; reconnect order; the bridge frame pass-through (laptop-signed frame verifies on a member, a bridge-modified one doesn't); native strip removes `sw.js`; readiness counts the whole lineup with the right reason (no account, deputy not claimed, no pack, old version, ready); nudges at most one a day and never after the start; tonight downloads first after sign-in; the "With lyrics and chords" PDF never contains fee or client fields.
- **Playwright** (production build served by `vite preview`, because a service worker needs it): install-ready (manifest + worker active); **`context.setOffline(true)` → reload → the app opens**, Stage leader opens the show from the pack, Play/next/struck-off work, the outbox count shows; back online → changes synced, conflict line shown for a setlist changed by a second context; v1 → v2 deploy → "Update ready" appears, but not while Stage is open; flag off → worker unregistered. Web Bluetooth is mocked (`navigator.bluetooth` stub) in e2e; the real thing is a device test.
- **Emulator gate** (the rule): iOS sims, iPad, Duo in every posture, Android emulator — the native apps must behave exactly as before (no worker, no new prompts), and the wide Stage screen with the Tonight column must fit iPad and Duo Laptop/book.
- **Device session with the owner**: a Mac with Chrome into a mixer, 2 phones. (1) Wi-Fi off, laptop on a phone hotspot. (2) Airplane mode everywhere, Bluetooth on, bridge phone, count-in side by side. (3) Reconnect and sync.

## 12. Decisions for the owner

**2026-12-01: the owner approved the recommended default of every point 1–10 ("Approvo le scelte consigliate per tutti i punti 1–10") and decided 11; the build stays on hold until the owner says go.**
1. **Turn on the service worker for the whole band web app** (shell only, behind `web_offline`), not only for the stage manager. *Default: yes* — every web user gets "opens offline" for free; the stage manager layer stays admins-only.
2. **Who can make a device "ready for offline shows"**: *admins only.*
3. **Windows**: show pack for gigs and rehearsals in the next **7 days**, audio for gigs in the next **3 days** (same as the phones and the Regia today). *Default: keep.*
4. **Offline grace**: data shown up to **14 days** without contact with the server. *Default: 14.*
5. **How phones follow with no internet**: *A (hotspot) documented now, B (Bluetooth bridge) built in W5*; C (local network) parked.
6. **Bridge phone**: *an admin's phone only* (it answers the clock; a member could be allowed later).
7. **Browsers**: *Chrome and Edge supported; Safari "works without Bluetooth" with a banner; Firefox not tested.*
8. **Name**: IT **"Regia da laptop"**, EN **"Stage manager on a laptop"**, setup card "Use this laptop offline"; es/fr/de/pt follow the existing Regia names.
9. **Rider, plot and run of show read-only offline in v1** (edits need a connection). *Default: yes.*
10. **Release**: *its own release after the current one*, W1–W4b first (W4b's phone side rides the next app builds), W5 with the next TestFlight/APK.
11. **Members who never signed in** (§5.5): *build 1–3* (readiness with reasons + Send the link + nudges 3 days and 1 day before; hotspot sign-in with tonight first; PDF with lyrics and chords). Decided by the owner 2026-12-01; the Bluetooth guest stays parked.

## 13. Later, not planned now

- **Local network** sync (option C): WebRTC with QR pairing, or a small "Regia box" (e.g. a Raspberry Pi) on the band's router.
- Editing the rider, plot and run of show offline (needs field-level merge).
- Offline for **members** on the web beyond the shell (their packs on a laptop).
- **Guest on stage over Bluetooth** (§5.5): a phone with the app but never signed in scans a QR on the laptop or an admin's phone and receives tonight's setlist, lyrics and chords over Bluetooth (no audio, no private data), then follows as a guest. About 2 days + native builds; only if 1–3 prove not enough.
- Background refresh on the web (Periodic Background Sync is Chrome-only and needs engagement; not worth it now).
- The agency web mode reuses §3.6 when its own plan is approved (PR #406, §4.11).

## 14. Sources checked

- Web Bluetooth (central role only, Chrome/Edge desktop; no Safari/Firefox): https://developer.mozilla.org/en-US/docs/Web/API/Web_Bluetooth_API , https://caniuse.com/web-bluetooth , https://github.com/WebBluetoothCG/web-bluetooth/blob/main/implementation-status.md
- Storage persistence and quotas: https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria , https://web.dev/articles/persistent-storage
- WebKit storage policy (7-day cap for script-writable storage, home-screen / Dock web apps exempt): https://webkit.org/blog/14403/updates-to-storage-policy/ , https://webkit.org/tracking-prevention/
- Installable web apps and Safari "Add to Dock": https://web.dev/learn/pwa/installation , https://developer.apple.com/documentation/safari-release-notes/safari-17-release-notes
- vite-plugin-pwa (injectManifest) and Workbox: https://vite-pwa-org.netlify.app/guide/inject-manifest , https://developer.chrome.com/docs/workbox/
- To verify at build: Chrome's current rules for granting `persist()` to installed apps on macOS/Windows; Web Bluetooth `getDevices()` reconnect without a chooser (flag status); measured precache size.
