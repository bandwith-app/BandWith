# Kill switches (app flags)

A feature that breaks for users can be switched off from the server in
seconds, with no new build. Table `public.app_flags` (migration
`173_app_flags.sql`), client `src/lib/appFlags.ts`.

## Turn a feature off: the one SQL line

Supabase → SQL editor (prod project), as the service role:

```sql
UPDATE public.app_flags SET enabled = false, note = 'why, who, when', updated_at = now() WHERE key = 'voice_parts';
```

Back on:

```sql
UPDATE public.app_flags SET enabled = true, note = null, updated_at = now() WHERE key = 'voice_parts';
```

See where things stand:

```sql
SELECT key, enabled, min_app_version, note, updated_at FROM public.app_flags ORDER BY key;
```

**How fast it lands**
- Apps in front: within 10 minutes.
- Apps in the background: the moment they come back to the front.
- Apps with no signal: as soon as they have signal again.
- To force it on your own phone: send the app to the background and open it again.

## The keys

All are **ON** by default (built into the app). The table can only turn things off.

**`follow_tempo` and `count_in` work from the build with #311** (count-in over Bluetooth). Builds before it (Android 1.0.14, TestFlight 202611222310) don't read these two switches: there, no switch stops the features, `ble_live` only takes them off Bluetooth. A leader on a build that reads them stops the band's phones when the switch goes off (it sends a normal Stop), older builds included. `scripts/flags-doc.test.ts` fails when this table and the code disagree.

| key | Switched off, this goes | This stays | Wrapped |
| --- | --- | --- | --- |
| `live_pack` | Downloads ahead of time (a download already running stops before the next event), any new download, every push of the live pack (invites, Remind, the silent refresh: the server reads the flag before each one), the consent sheet, "Download for offline" / "Offline ready" row, "N of M members ready" row and "Remind", the "keep it offline" prompts (`live_pack_ready`: inbox, unread count, banner while the app is open), Automatic in Settings › Offline & live (Space used, Delete all and Wi-Fi only stay: Wi-Fi only still decides when kept packs are brought up to date) | The setlist you last opened stays on the phone and opens with no signal (the behaviour from before the live pack, #93). That copy is saved as a *partial* pack: for an event not on the phone yet, songs only (no notes, files, band notes or Bluetooth key); for a pack already here, what it holds is kept current (edited notes updated, deleted ones gone) but nothing is added. A partial pack never shows as Offline ready and never counts in "N of M members ready": its status row stays, marked `partial` (198), so the server can still reach it while off; with the flag on, a partial holder is invited and can be reminded like someone with no pack. While off, an event not held yet asks the server for no notes or files at all. The next prefetch completes it once the flag is back on, and the pack stops being partial only when every part loaded (notes and files, a rehearsal's band notes). Old copies moved in from before the live pack are partial only while the flag is off (on: as before). **Packs already on the phone are still kept current** (partial, no files) on app open / resume when older than 30 minutes, the event's date included (the server's silent refresh sends nothing while off; a refresh queued meanwhile goes out once it is back on): that is how a note deleted on another device goes or an emptied setlist drops the pack. "Wi-Fi only" holds for this too. With the flag on, a pack is partial until every part loaded and every one of my files is on the phone (no download yes yet, or a download that failed: never "Offline ready" without the file), and an event opened before its pack loads, or after its setlist changed, keeps its songs as partial. A recurring rehearsal is swept on the date its pack holds, never the series' first date. An older status write never overwrites a newer one (198). "Changes waiting for signal" stays in view. **The tidy-up always runs**: old copies moved into packs once, packs removed 24 h after the event and for bands you left (files and the Bluetooth key with them). **Packs already on the phone stay readable offline** (songs, my notes and files, rehearsal notes): it is data the person already has, and losing it at a gig with no signal is worse than the feature. Off or on, a pack goes at once when its event is cancelled or deleted or no longer readable, I decline it, or (gigs and rehearsals) I am out of its lineup (`bw_live_pack_keep`, 198; app open / resume, when online), not 24 h after, with my notes, files and the Bluetooth key: a privacy sweep the switch never stops. An event it removed is not downloaded again while it stays that way. | yes (#267 #269) |
| `voice_parts` | Part colours and styles, the legend and the Everyone / My part chips, Who sings what with the singers' colors and names on their lines (nothing fetched), the Voice row and "Mark the voice parts" in the chord editor | Lyrics read as plain lead lines; the `{bv}…{/bv}` markers stay saved in the song and are never shown | yes (#264 #266) |
| `follow_tempo` | Follow the tempo on Stage and on the floor wedge: the "Follow the tempo" switch, the strip above the song ("Next: Chorus in 3 bars"), the lit bar / line / section, the wedge's big countdown, the leader's Start / Hold / Let go / Go on / Stop and its tap-to-move. No playhead is sent or taken, on the Realtime channel or over Bluetooth. **Switched off mid-song**: the leader's phone sends a normal Stop on both paths (phones that have not read the switch yet stop following too), then every phone forgets the playhead | The song stays on screen as it is; the click and the count-in go on (the count-in just doesn't start Follow the tempo at bar 1). Each device's own "Follow the tempo" choice is kept for when it is back on | yes (#311) |
| `count_in` | The count-in before a song: the leader's Count in button (Stage and floor wedge), the Count-in options button and its sheet (so "Count in anyway" and this phone's vibration / sound choices too), and the countdown itself. No count-in is sent or taken, on the Realtime channel or over Bluetooth. **Switched off mid-count**: it ends like "Stop the count-in": the leader's phone sends a normal Stop on both paths (phones that have not read the switch yet stop too), then every phone forgets the count | The click and Follow the tempo; the band's count direction and each phone's count-in choices stay saved | yes (#311) |
| `ble_live` | Leader: the clock and live characteristics over Bluetooth (read when Stage starts). Members: the clock reads over Bluetooth, a read in flight brings no clock back | The song and order over Bluetooth (#93); the click uses the Realtime clock. **Turned off mid-show the leader's Bluetooth is not restarted** (that would drop every member's link): it stops recalibrating, members stop reading the clock. Turned on mid-show: from the next time the leader opens Stage. A restarted leader serves the last song again at once. **The click and playhead over Bluetooth follow the switch as it is now**: turned off mid-show, the leader sends one last frame saying they stopped and then serves no more, and a member reads none. A phone with no internet stops; a phone online keeps the beat (the leader sends what runs again on the Realtime channel). Back on mid-show, what runs is served again | clock: yes (#265 #268). click / playhead on the live characteristic: yes (#274, `release-fix/ble-live-flag`) |
| `song_page_v2` | The song page that opens on the music, the one editor, Add song on that screen and a setlist on the song page: the pages from before come back (the section below) | What a person chose on the new page stays on their device and account and does nothing; setlist keys are still read by Live | yes (2.0) |
| `my_songs` | My songs: its place in the Repertoire, on Home with no band and on the Band page, and bringing or proposing songs | What was saved stays on the server and comes back with the switch | yes (2.0) |
| `song_pages` | Adding photos and PDFs to a song's score, ordering its pages, showing where each part starts | The pages saved are still read and still follow Play; the score's first file is added and replaced as before | **no**: it needs 336, whose row turns it on |

## How it works

- Read at app start, on every resume, back online, and every 10 minutes while in front.
  Five rows, a few hundred bytes.
- Kept on the device (`localStorage` key `bandwith.app_flags.v1`). This survives sign-out, so a gig with no signal uses the last answer.
- It **fails open**. The app uses its built-in default (ON), so it behaves exactly as without flags, when:
  - nothing is cached and the table is missing (migration not applied), there is no signal or the answer is bad,
  - an answer comes back without the row.
- An error, "no table" included (PGRST205, 42P01: a cached "off" survives a rollback of the table), keeps the cached value. Only an answer replaces it.
- Signed-in users can read `key, enabled, min_app_version, updated_at`. `note` is for admins only. Only the service role writes. anon has nothing.
- This is separate from `src/lib/flags.ts` (130: `platform_switches` / `band_features`).
  - That system rolls a feature out per band (paid tiers).
  - This one is the release safety net: global, no band needed, version-aware.

### `min_app_version`: only for newer builds

Use it when a fix ships in a new build: the feature stays off on older installs and is on from that build up.

```sql
-- Same value on every platform (rarely right: the formats differ)
UPDATE public.app_flags SET min_app_version = '1.0.14' WHERE key = 'ble_live';
-- Per platform (a platform not listed has no minimum)
UPDATE public.app_flags SET min_app_version = 'ios=202611250900;android=1.0.14;web=202611250900' WHERE key = 'ble_live';
```

What each platform compares:
- **iOS**: the build number (CFBundleVersion, e.g. `202611211045`).
- **Android**: the version name (e.g. `1.0.14`).
- **Web**: the bundle's build stamp (`yyyymmddhhmm`, UTC).

An install whose version can't be read is not held back.

## Wrapping a feature (for the live sessions)

```ts
import { useFlag, isFlagOn } from '@/lib/appFlags';

const on = useFlag('count_in');      // in a component or hook: re-renders when it flips
if (!isFlagOn('count_in')) return;    // outside React (a send, a timer, a push handler)
```

Rules:
0. **A switch hides and stops, it never skips the housekeeping.** Off hides the feature's entry points and stops its *new* behaviour. Clean-up, privacy sweeps (packs of bands left), data migrations (old copies moved in) and replaying the last state (a restarted Bluetooth leader) always run.
1. **Hide the entry point.** The button, row, sheet or menu entry renders nothing while off. The pattern used for the live pack:
   ```tsx
   export const X: React.FC<P> = (props) => (useFlag('live_pack') ? <XInner {...props} /> : null);
   ```
2. **Stop the behaviour, with no half state.** It can flip while the feature is running, e.g. mid-song on Stage. Use `useFlag` in effect deps, so flipping off stops timers and sends and clears state. Don't leave a pill that waits for something that never comes.
3. **Never touch saved data.** Off means "not shown, not run". Markers, packs and settings stay, so turning it back on restores everything.
4. **Off = like the build before the feature.** Fall back to the old path, not to an error.
5. **A failing-first test** with the flag off. In tests:
   ```ts
   import { __setAppFlagsForTest, __resetAppFlagsForTest } from '@/lib/appFlags';
   beforeEach(() => { localStorage.clear(); __resetAppFlagsForTest(null); });
   act(() => __setAppFlagsForTest({ count_in: false }));
   ```
   See `src/app/components/event/__tests__/livePack.flag.test.tsx`, `useStageBle.flag.test.tsx` and `src/app/components/songs/__tests__/VoiceParts.flag.test.tsx`.

Where each one is wrapped:
- **`follow_tempo`** (#311):
  - `useFollowTempo` (`StageFollow.tsx`): off, there is nothing to follow (`available` false), so the switch, the strip, the leader's buttons, the lit bar / line and the wedge's countdown render nothing, on Stage and on the floor wedge;
  - `useStageLive`: `setPlayhead` sends and keeps nothing, a received playhead (channel or Bluetooth) is ignored;
  - off mid-song: the leader's phone sends `stopPlayhead` on both paths, every phone clears its playhead.
- **`count_in`** (#311):
  - `useCountInUi`, `CountInSheetButton`, `CountInSheet`, `StageCountInOverlay` (`StageCountIn.tsx`): no button, no options, no countdown;
  - `useStageLive`: `setCountIn` sends and keeps nothing, a received count-in (channel or Bluetooth) is ignored;
  - off mid-count: the leader's phone sends `stopCountIn` on both paths, every phone clears its count.
  - The click is not touched.
- **`ble_live`** (B3), done in `useStageBle` / `useStageLive`:
  - the click, playhead and count-in are published and read on `b7d50003` only while on, checked at every frame.
  - Off mid-show: the leader's last frame says they stopped (`farewell('off')`), and it sends what runs again on the Realtime channel with a newer seq, so phones online keep the beat.
  - The leader leaves the characteristic out when off at start.
  - The member's clock reads stop.
- **Server side**: the `live_pack_ready` prompts are written by 170 (the daily sweep, the sweep when a first setlist is attached, and an admin's Remind) and drawn by the phone's system while the app is in the background, so the app alone can't hide that banner. 198 (applied with 170 in one transaction: 170 is on main and stays as it is, and alone it would push with the flag off) makes them read `app_flags.live_pack` (`bw_live_pack_on()`): while it is off nothing is pushed: no invites, no Remind, no silent refresh. The flag is read before every push, also while a job is running (switched off mid-run, the rest of the queue is kept and goes out once it is back on). No table or no row means on, so 173 and 198 work in either order; an unreadable row also means on, with a warning in the database log. Back on, a kept refresh goes out only for events still in the window (apply 173 first anyway, see docs/release-checklist.md). `min_app_version` is not checked there: the server can't tell which version a person runs.
- **A new feature** adds:
  - its key to `APP_FLAG_DEFAULTS` (`src/lib/appFlags.ts`),
  - a row here,
  - a seed row in a new migration (`INSERT … ON CONFLICT (key) DO NOTHING`).

  The app works without the row, so the seed row is only there to make the SQL line ready to use.

## Opt-in switches: the store banner (OFF by default)

Two more rows of `app_flags` work the other way round: `store_banner_ios` and `store_banner_android` (migration 229) turn the "Get the app" smart banner **on** for iPhone / iPad and Android browsers. No row or no answer means no banner. The app doesn't read them through `useFlag`; anyone reads them through the public RPC `bw_store_banner()`, because the site and the signed-out web app have no session. How to flip them, and when: `docs/plans/apk-to-play.md`, "Smart banner".

## Rollout flag: `live_v2` (ON by default since 2.0)

Live mode v2 (plan `docs/plans/live-v2-and-feedback.md`, part L) ships piece by piece behind **one band flag**, `live_v2`, in the *other* flag system (`src/lib/flags.ts`, migration 130: `platform_switches` / `band_features`), because it started **off**, band by band. It is on for everyone now (`platform_switches`), and the code's default is on too, so a phone with no answer from the server, the demo and the browser tests show the same Live as everybody. It is read by `useLiveV2(bandId)` (`src/lib/liveV2.ts`). Off, the live screen behaves exactly as before.

What it turns on so far:

- **L1, follow with peek**: a member's Prev / Next, setlist tap or pedal opens that song as a *peek*: the follow pill reads "Back to live in 8 s" with a ring (every touch restarts it) and the screen returns to the leader's song and position by itself. "Stay here" makes it *On your own* until Follow is tapped. Off: the step stops following until the pill is tapped (as before). The leader is never affected.
- **L3, chord-level sync**: while the band plays, the chord to play *now* lights (chart token, inline lyric chord, Structure box) on its beat, and the next one is outlined half a beat early (per device, `localStorage bw-chord-anticipation` = `off` / `one`; default half a beat). The bar and the line keep a soft highlight. Off: the whole bar / line / section lights, as before.
- **L2, one Follow + Sync here + tap tempo**: following the leader is following the song *and* its position: no "Follow the tempo" switch, the highlight is on by default and "Moving highlight" (per device, `bw-hide-highlight`) only hides it. The leader's plain tap on the song moves nobody any more; a **long-press** on a bar, line or section marks it and asks **"Sync the band here?"** (Cancel / Sync the band here, gone after 8 s unanswered); on the go the band lands on the running beat nearest to the confirm. **Tap tempo** (leader, while playing): four steady taps on the beat set the band's BPM, the playhead keeps its place. Off: "Follow the tempo" switch and the tap-to-move, as before.
- **L4, one Play**: the leader's Count in becomes **Play** and is there on every song with a BPM, also with a backing track or while the stage manager plays: the band is always counted in, the playhead starts on bar 1 and Follow's own Start is gone. The stage manager's file starts from the shared playhead (`useRegiaCue` → `useStageRegia({ cue })`), lined up so the file's first downbeat (`firstDownbeatMs`, data in L5) plays on bar 1, re-seeking if it drifts by more than 80 ms; the band's "Now playing" time reads off the same clock. Off: no count-in with a track or the stage manager, Follow's Start, as before.
- **L5, setlist awareness**: a thin line over the song, "4/12 Superstition · Next: Valerie" (struck songs skipped; a tap opens the setlist, following goes on), and in the last section or the last 8 bars an **Up next** card: the next song's title, key, BPM and **start cue** (who starts, how, on what, for how long; "You start" in the accent colour when it names this phone's person, by account or instrument). Data: migration 201 (`songs.first_downbeat_ms`, `songs.start_cue`, `setlist_songs.start_cue`, the gig's override per field); the live pack also carries `songs.notes` and `setlist_songs.notes`. Off: nothing of this shows.
- **L6, swipe and pedals**: a clearly horizontal swipe on the song (≤ 25° off horizontal, 64 px or a quick flick, never from the screen's edge, never inside a sideways chord chart until it is at its end) is Next / Previous, stepping over struck songs. A member's is a peek (L1); the leader's moves the band and shows "Undo: back to …" for 3 s, as Previous, Next, a pedal and every setlist do; Undo brings the music back too when its place is certain (`src/lib/undoPlace.ts`), otherwise the song, and it is said. Pedals (← →, Page Up / Page Down) step the song in every live view (Song only keeps its own). Off: no swipe; pedals only in Song only and the floor wedge, as before.
- **Live screen, phones and the closed Duo (plan part D, direction A)**: Stage opens on the song. One strip on top (`StageV2Strip`: 01/12 · title · Next · section bar · Options; a tap opens the setlist; while a member peeks it says "Looking" with the 6 s ring and Stay here, on their own "On your own") replaces the old header, tabs and L5's line. A labelled transport at the bottom (`StageV2Transport`, from `transportState()` in `src/lib/liveTransport.ts`): Prev · Play / Stop (leader) or one Following / Back now / Follow switch (member) · Next, all ≥ 56 px. Everything else is in **Options** (`StageV2Options`, a BwSheet): views incl. **Big chords** (per device), text size, transpose, moving highlight, next chord ½ / 1 beat, My notes' switch and buttons, the stage manager's "Play audio here" (on screen again once this device plays), connection, rehearsal Click / Count-in, Full screen, Exit live. Over the song only what it needs: Follow's status with Hold / Tap tempo while it runs, My notes' content, Up next. Hold and Tap tempo are in Options too (only "Repeating … / Let go" and "Go on" stay over the song when they need a hand); GO fades within one beat; Full screen keeps the live screen (no Song only layer under v2).
- **Live screen, wide (part D, B's column on big screens)**: `liveLayout()` (`src/lib/liveLayout.ts`, the one rule) on the live screen's own box, not the window (on a tablet it can sit in the detail pane): **rail** when landscape and ≥ 1000 px or the Duo as a book / full screen across both panes (`StageV2Rail`: place, "Setlist · N songs", the songs with the current one lime and the next ringed with its start cue under it, tap = peek or move the band; NOW / NEXT chord, "Verse 1 · Bar 7 · Next: …", section map; `StageV2TitleRow` over the music with the Leading / Following chip); **top deck** on any portrait tablet-sized box (`StageV2TopDeck`: setlist dots, title row, big NOW / NEXT, where we are, the labelled section map, the next song's cue: lime "You start" card when mine, one mono line otherwise); else A's strip. The transport gets Options on wide layouts. Lyrics in two columns on the top deck from 1000 px and beside the rail when the music column is ≥ 720 px (`lyricColumns()`); `data-live-layout` / `data-lyric-cols` on the stage say which. NOW is the chord lit in the song (`bodyChordSource()`: the chart's bars or the lyrics' chords, as drawn) and the outline is NEXT (the next change, `anticipateChange`); keys and chords show ♭/♯ in their own case. When the last song has played out, **"End of the setlist"** (`StageSetEnd`: songs played, Exit live) sits on top of the song. The count-in's last beat shows **"First chord"** big (the start cue's, else the song's). Offline shows as a pill on the strip / title row ("Offline", "Offline · band via Bluetooth", "Offline · content from …"); while this song's backing track plays the transport says **"Track + band"**. Duo Laptop keeps the strip for now (its deck is the next piece). Off: the old Stage mode.
- **S3, arrangements**: the order the band plays a song's sections in (`songs.arrangement`) and, for one gig, "short version tonight" (`setlist_songs.arrangement`, wins as a whole; `full` = as written). The shared playhead, the lit bar, the lines and the chords follow it on every phone (`src/lib/arrangement.ts`, `buildTimeline`); a song with a backing track keeps the recording's order, and the Regia plays no file for an arranged song. An admin changes it from Options › Arrangement (tonight only / every time). The leader's pedal while the band plays the song steps its sections, on the beat; otherwise it steps the song (L6). Data: migration 202. Off: no arrangement is used.
- **T1, T2, T4, tempo map**: a backing track or sequence whose tempo changes. The song's map (`songs.tempo_map`: segments `{at ms, bpm}` in the file, made for one file and dropped when the track changes) gives each bar of the timeline its own tempo, so the playhead, the lit bar, the lines, the chords, the Regia's file, the shared click and the count-in (bar 1's tempo) follow the track; the shared state is unchanged (`src/lib/tempoMap.ts`, `buildTimeline`). Songs with no map: a section named "Bridge = 92" plays at 92. An admin makes the map in the song form › Tempo map from a click stem (T1, `clickBeats`) or a MIDI tempo track (T2, `parseMidiTempo`), checks it on the waveform with a preview click and sets where bar 1 is (T4). The files read stay on the device. The shared click ticks on the playhead's bars once bar 1 starts (`clickBeatAt`; the count-in, and a click running into it, at bar 1's tempo). Not used for an arranged song. Data: migration 203 (only the live pack, Stage and this screen read the column; song lists name their columns and leave it out). Off: one BPM, as before; "= 92" stays words in the name.

Turn it on for one band (test bands first: GB Admin Band, Velvet Static, Gli Sprucidi), as the service role:

```sql
INSERT INTO public.band_features (band_id, key, enabled) VALUES ('<band uuid>', 'live_v2', true)
ON CONFLICT (band_id, key) DO UPDATE SET enabled = excluded.enabled, updated_at = now();
```

For everyone (only once the new builds reach everyone), and the kill switch that wins over every band:

```sql
INSERT INTO public.platform_switches (key, enabled, note) VALUES ('live_v2', true, 'why, who, when')
ON CONFLICT (key) DO UPDATE SET enabled = excluded.enabled, note = excluded.note, updated_at = now();
-- off for every band, whatever band_features says:
UPDATE public.platform_switches SET enabled = false, note = 'why, who, when', updated_at = now() WHERE key = 'live_v2';
```

The phones read it with the band's other flags (memory, then the device, refreshed every 10 minutes). Mixing phones with and without it in one band is safe: the peek only changes what *this* phone shows.

**Test devices** (emulator gate, two-phone checks) can force it whatever the band says: in the web inspector, `localStorage.setItem('bw-live-v2', 'on')` (or `'off'`; remove the key to follow the switch again), then reopen Stage.

## Rollout flag: `digital_scores` (per band, OFF by default)

Digital scores with a part per player (migration 320), in the same flag system as `live_v2`: switched on for one band or for everyone, and off for good, with the same three statements and the key `digital_scores`. Apply 320 first.

On:

- **Song page**: an admin adds a MusicXML file (`.musicxml`, `.mxl`; the page says which apps export it, and what to do with only a PDF or paper), checks who plays what and shares the parts. Each player opens the song on their own part; any other part and the full score are one tap away. Members given a part get one notice, in their language, which opens the song.
- **Live, Practice and the floor wedge**: the Score view is the player's part, the bar being played lights, a long press moves the band, and whoever leads has "Take everyone to…" (a letter or a bar number). A song with no chart and no lyrics follows the bars of its score, on every phone of the band. A score whose bars are not the song's chart stays still.
- **Offline**: the parts come down with the live pack; the pack is partial until they are all there.

Off: nothing is asked, nothing shows, and a song that had only its score has nothing to follow (as before 320). What was saved stays, and comes back with the flag. Mixing phones with and without the feature in one band is safe: the shared playhead does not change, and an app without it shows the song as before.

To see it in a development build: the demo with `?demo-fixture=scores`.

## `song_page_v2`: on for everybody (kill switch)

The song page that opens on the music, plays there, and goes through a setlist (Repertoire 2.0, blocks 1, 2, 5, 6 and 7), on for every band, and for people with no band, from the first opening and offline. It is a kill switch (`app_flags`, the table at the top, key `song_page_v2`; 332 adds its row): `UPDATE public.app_flags SET enabled = false, updated_at = now() WHERE key = 'song_page_v2';`. Three migrations, all additive: 330 (a setlist's own keys) and 331 (how a person reads, on every device), in any order with the app; 333 (what a band writes on its songs) before it. An app from before 2.0 reads the song's own key while the band plays the setlist's.

On:

- **The page** (`src/app/components/songs/reading/`): the title, the band's note and my notes, then the song. The button at the top right, or a tap anywhere on the page, opens the menus: Play, Edit, the views, and the rest. The button says so in words the first two times. Another tap or scrolling puts the menus away; Tab, or a screen reader on the button, keeps them there. On two columns and in the Duo's Laptop pose the menus stay.
- **Playing** (`useSongPlay.tsx`): Play counts in and plays in the page, with the line, the chord, or the bar lit; nothing on this page opens Practice. The sound is the recording, the backing track, YouTube, Spotify, or none (then it goes at the song's BPM, 120 when it has none). Hold a line or a bar for "Play from here" and "Note for me"; without holding, Options > More > Play from a point. The mini player isn't over the page of the song it plays, and its book opens that page.
- **Views**: Lyrics (Chords shows or hides the chords over the words), Chart, Score. The first one is the person's own part of a digital score, then the one they chose or picked on three songs, then the one for their instrument (`src/lib/songPage/opening.ts`). Live and the reader start on the same one.
- **A setlist** (`src/lib/practiceSession.ts`, `reading/SetlistParts.tsx`, `reading/useSetlistStart.ts`): a tap on a song of a setlist, Play setlist, Home, To practice and a gig's setlist open this page, with "3 of 11" and the setlist's name. Next and Previous are in the menu, at the end of the page, a swipe (never from the edge of the screen, never while it plays) and the arrow keys. When a song ends the next one starts by itself after three seconds with a Stop, then its count. From a gig or a rehearsal the first song waits: "Only for you" and Play, so nobody takes it for the start of the show; the setlist's Options > Next song starts by itself (also in My setup on its songs) switches that off for that setlist (`bw-setlists-go-on`, this device; a setlist with no choice of its own follows the older `bw-setlist-goes-on`). A song with a backing track has its own switch beside its key, never the last one (`bw-set-songs-go-on`, this device; the setlist's switch, chosen again, clears its songs').
- **A key only for one setlist** (`setlist_songs.key`, 330): admins, from the key at the end of a song's row or Options > Key in this setlist. The page, Live, the wedge, the PDF, copies of the setlist, offline copies and the subs' page show and read that one; the song and the other setlists stay as they are. Live reads it whatever the flag says.
- **Kept with the account** (`song_page_prefs`, 331; `src/lib/songPage/prefs.ts`), with a copy on the device: `bw-song-opens`, `bw-song-chords`, `bw-song-habit`, `bw-song-menus`, and the views Live opens on. The last choice wins. Without 331, or offline, the device's own.
- **Kept on the device**: `bw-song-fit`, the text size, and a song's own key (`bw-transpose:<song>`).
- **Options**: edit (admins) or suggest a change (members), notes, files, and More (Ready for Live, Play from a point, Ultimate Guitar, copy, delete). The status is changed from its chip at the top.
- **The song's own band** (`src/lib/songBand.tsx`) says who plays in it and who runs it, whichever band is open.

- **The editor** (`src/app/components/songs/editor/`, blocks 3 and 4): one instead of Easy and Expert, from Options → Edit song. Details, Lyrics & chords, Chart; one draft and one Save, with the same offline queue, field merge and "two people changed it" choice as today (`useSongEdit`). Closing with changes keeps them on the device and says so; the next opening brings them back, with Discard. On a phone the rarer tools are under More tools; on a tablet or a computer they are all there.
- **Add song** (admins, from Repertoire): the same screen. A title is enough; a song the band already has is said while the title is typed (`src/lib/songPage/twin.ts`), with Open it. Waiting songs, members' suggestions and the setlist's song picker keep today's sheet.
- **Whose song**: `SongEditorPage` and `SongAddPage` take `mine` (a private song: "Only you", no sentence names a band) and work with the song's own band (`src/lib/songBand.tsx`), never the one open in the app.
- **Lyrics & chords** (`useWordsBox.tsx`, `src/lib/songPage/words.ts`): one text box with the chords and the voices drawn over it. Each edit is matched word by word, so a chord goes with its word; a line nobody touched is saved byte for byte. A tap on a chord changes it, a drag moves it, Chord puts one on the word at the caret. A section's chords are copied from its own menu.
- **Chart** (`useBars.tsx`, `EditorChart.tsx`; `src/lib/songPage/build.ts` and `play.ts`): a tap on a bar opens its chords and its repeats at the foot of the page, a tap on a section's name the whole section. Bars that move keep the chord and the meter they had, even when they say "same as before"; a chart only opened is saved byte for byte. "Use repeats" is offered only when the repeats play exactly the same bars. With repeats, Every bar shows them written out. No chart: one bar for each chord on the words, by hand, imported, or from the audio.
- **What the band writes on a song** (`songs.band_marks`, 333; `src/lib/songPage/bandMarks.ts`, `hooks.ts`, `SignPad.tsx`, `StylesSheet.tsx`, `ui/SongOver.tsx`): Stop, Hold, Build, Soft or its own words on a word, a bar or a section, for every time or for one, and its own name for each of the four styles. With a chart the signs live on its bars; adding or removing a chart moves them. A sign is saved with its line and its word: when the words change somewhere else it is found again, and when it can't be, the editor says so (Put back, Remove) and nobody sees it on another word. An app from before 333 never names the column, so what it saves leaves the signs where they are. My setup > Band marks hides them on this person's pages.
- **Colors and chord shapes** (the same `band_marks`; `src/lib/songPage/inks.ts`, `shapes.ts`, `editor/Swatches.tsx`, `editor/ShapesBox.tsx`, `ui/ChordShapes.tsx`, `reading/SongShapes.tsx`): seven colors for a word, a chord, all the chords or the line of a style, chosen on a big screen and read on every one; the band's own shapes for its chords, drawn on every screen (on a phone from the chord itself, "Draw its shape"), shown at the end of the words (beside them on two columns) when an admin turns on "Show them in the song". One person can have the shapes on every song (My setup > Guitar chords, `bw-song-guitar`), and a tap on a chord shows its shape. Live reads the colors, not the shapes.
- **A big screen** (`editor/Preview.tsx`, `src/styles/song-editing.css`): the editor has the whole window up to the app's menu, and on two columns "How it reads" is beside it: the draft as the singer, the guitar or the drums will read it, following the line being written, without anything the person at the screen set for themselves (`AsTheBand` in `src/lib/songPage/prefs.ts`). On a tablet held upright the Preview button puts it in the editor's place, and Edit gives the editor back. Turning the tablet or narrowing the window keeps the draft, the caret and the part that is open.

Off: today's page and today's editor, unchanged. What a band wrote stays saved and isn't shown. What a person chose with the flag on stays on their device and does nothing.

**Test devices** can force it whatever the switch says: in the web inspector, `localStorage.setItem('bw-song-page-v2', 'on')` (or `'off'`; remove the key to follow the switch again), then open the song again.

## `my_songs`: on for everybody (kill switch)

My songs (Repertoire 2.0): each musician's own songs and setlists beside the band's, in the same Repertoire. On for everybody, with a band or without; switched off like `song_page_v2`, key `my_songs`. It needs the migrations from 325 on: apply them before the 2.0 builds go out, or switch it off first.

On: the Repertoire has two places, the band's and My songs; a search looks in both; songs and setlists can be brought from a band and proposed back; admins review a member's version part by part. Off: the Repertoire as before; what was saved stays.

**Test devices**: `localStorage.setItem('bw-my-songs', 'on')`. In a development build: the demo with `?demo-fixture=my-songs` (or `my-songs-empty`).
