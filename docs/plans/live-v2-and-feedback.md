# Live mode v2 and test feedback (28 Nov)

Status: **APPROVED by the owner 2026-11-28 (revision 3: + song preparation from the SongSheet review).** Build started 28 Nov.
Planned on top of `main` ea9dd09e6 (release of 26 Nov). Code references are relative to the repo root at that commit.

Source: a few days of real use by the owner and the partner. The partner's notes and the owner's six points are quoted in §1; every item has an owner below.

Contents

1. What was asked
2. What the code does today (audit)
3. Principles for the live screen
4. Part Q: quick fixes outside live mode
5. Part L: live engine
6. Part D: live screen redesign (design first); 6b tempo map; 6c Practice; 6d app fixes; 6e What's new + tour; 6f song preparation
7. Ideas that go further (proposals)
8. Things left open from earlier days
9. Order, sessions and time
10. Tests and release
11. Decisions needed

---

## 1. What was asked

Partner:

- P1. Gestures in live mode: swipe left/right for next/previous song.
- P2. Warning of the next song in full screen.
- P3. Android phone: the RSVP is too long, you must scroll to answer.
- P4. Follow leader must not switch off when you touch something else: let the member use the other view for a few seconds, then hook back to live, unless they switch it off by hand.
- P5. The 700-song catalogue import must go: it makes your own repertoire unusable. Use it only for autocomplete.
- P6. Event chat avatar: desaturate it for past events.

Owner:

- O1. When the stage manager starts the count-in and everyone is in sync, lyrics and chords follow the song; a member who stops following and rejoins must land exactly on the current point, in time.
- O2. Rehearsal notes shown on Home: hide them when not wanted, find them again later through a secondary entry.
- O3. Chord sync sometimes isn't quantized well and highlights the whole structural row instead of the chord to play now. Make it as close to perfect as possible.
- O4. The live UX/UI is a bit messy: it is not always clear where and what to press. **Show designs before building.**
- O5. When the stage manager presses play (band-only song or a song with sequence/backing track), everyone always gets the count-in first, in the song's BPM, then the band plays. Clear, punctual, fast: players should touch the device as little as possible.
- O6. In full screen, a very fast way to know what I'm playing, the previous and next song, the whole setlist in a light way, and for each member who starts the next song and with which note/chord/pause/rhythm.

## 2. What the code does today (audit)

Read on ea9dd09e6. Summary of what matters for this plan:

| Item | Today | Gap |
|---|---|---|
| P1 swipe | No touch handlers. Songs change with Prev/Next, setlist rows, pedal keys (Song only and floor wedge only). | Add swipe; respect vertical scroll, iOS edge-back, wide chord charts. |
| P2, O6 next song | Only the Duo Laptop floor wedge shows "Next: title · key". Song only shows "03/12 Title". | No next/previous context, no heads-up near the end of a song, no setlist without leaving full screen. |
| P4 follow | A member's Prev/Next/row tap/pedal sets `following = false` (`useStageLive.ts:1290`) until they tap the pill again. No message. | One boolean mixes "peeking" and "off". Needs three states. |
| O1 re-sync | Position is computed on every phone from the leader's `PlayheadState` and a shared clock (±20–40 ms), so rejoining lands on the current bar at once. | "Follow the tempo" is a second switch, off by default: a member with it off rejoins the song but sees no position. Tempo is the stored BPM, fixed; leader re-align snaps to bar starts. |
| O3 chords | The highlight is the whole bar cell, the whole lyric line, or the whole section. `beat` and `phase` are computed but dropped (`followTempo.ts:83`). Inline `[Am]` chords carry no timing. | Chord-level highlight, beat-quantized, with a little anticipation. |
| O5 play | Four separate start controls: Click, Count in, Follow "Start", Regia ▶. Count-in is hidden for songs with a backing track or Regia audio, by design (plan §6.2). Regia play starts no count-in and no playhead; its position is not on the shared clock. | One Play that always counts in, then starts the playhead and the audio on the downbeat. |
| O4 UI | Up to seven rows above the lyrics on a phone; two "follow" switches with similar names; a five-label pill that looks like a button; invisible tap-to-realign that shares the surface with scrolling; 36 px targets; icon-only "Show everything". | Redesign (Part D). |
| P3 RSVP | `EventRSVPSheet.tsx`: answers and Send are the last items inside the scroller. `EventDetail.tsx`: Accept/Decline below a tall hero. `RehearsalPollVoteSheet.tsx` already has a fixed footer. | Fixed answer footer. |
| O2 notes | Home "To practise" shows up to 4 song cards; only assignees can tick "Practised"; band-wide notes can't be removed from Home; no list of all notes. | Hide + a full list. |
| P5 catalogue | "Load 700+ songs" (`SetlistManagerView.tsx:1090`) inserts 716 rows into `songs` as "ready"; no marker column. No autocomplete anywhere. | Remove the bulk insert, add typeahead, clean the rows already inserted. |
| P6 chat | The chat list never gets the event type or date: every event chat shows as a gig (lime), rehearsals included. `--accent-past` exists. | Load type/date; grey past events. Fixes the rehearsal colour bug too. |

Also found: `docs/plans/live-offline-and-tempo.md` still says "Nothing is built"; parts A–D are built. Update its status line.

## 3. Principles for the live screen

From the owner's rule of 21 Nov ("si capiscano, chiare, usabili e intelligenti") and today's notes:

1. **The song owns the screen.** On a phone, at most one thin status line above the music while playing.
2. **One button starts the song.** Play = count-in → band starts → lyrics/chords move. Nothing else to press.
3. **One "Follow".** Following the leader means following the song *and* the position. No second switch.
4. **Touching is safe.** Looking at something else never loses the band: the screen comes back by itself.
5. **Nothing invisible.** No hidden taps that move the whole band; every state has words ("Following", "Back in 6 s", "On your own").
6. **Readable on stage.** Targets ≥ 56 px for live controls, big type for now/next, high contrast, works with gloves and foot pedals.
7. **Ahead of time.** Show what comes next before it comes: next chord, next section, next song, who starts it.

## 4. Part Q: quick fixes outside live mode

Small, independent PRs; each ships with a failing-first test.

**Q1. RSVP fits on a phone (P3).**
- `EventRSVPSheet`: move answers, error and Send into a fixed footer outside the scroller (same structure as `RehearsalPollVoteSheet`, safe-area padding). Answers as two pills side by side; the note field stays in the body. Collapse "Line-up so far" and "No schedule conflicts" to one line each.
- `EventDetail`: a sticky answer bar at the bottom while an answer is pending.
- Check: Android emulator small phone + large font scale, iPhone SE size, Duo closed.

**Q2. Catalogue becomes autocomplete (P5).**
- Remove "Load 700+ songs" and `seedRepertoireSongs`.
- Title/artist typeahead in `AddSongModal` and onboarding `AddSongs` from the built-in list (lazy-loaded); picking prefills artist, genre, duration. A song is saved only when the user saves it.
- Add `songs.source` ('manual' | 'import' | 'catalog') so bulk rows are traceable from now on (small migration, needs the owner's OK).
- Clean-up of rows already inserted: first a read-only count per band of untouched catalogue rows (same title+artist as the list, same burst, no lyrics/chart/notes/files, not in any setlist or note). Then **archive** them (reversible) only for the bands the owner names. Mirage Music is excluded unless the owner says otherwise.

**Q3. Event chat colours (P6).**
- Load event type and date for event chats in the chat list; rehearsal chats get their own colour (bug today).
- Past events: same hue, desaturated (keeps gig vs rehearsal recognisable), in the list and the chat header. "Today" is never greyed. Recurring rehearsals use the next occurrence.

**Q4. Rehearsal notes: hide and find again (O2).**
- Home: the "To practise" section becomes compact: one line per song ("Superstition · 3 notes") plus "See all".
- Each song row has "Hide from Home". Hidden notes stay in a new **To practise** page (reachable from Home "See all", from Repertoire and from the song page), with a "Hidden" filter and "Show on Home" to bring them back.
- State per user in the database (new table `rehearsal_note_hidden`, own-row RLS, written through the existing notes outbox so it works offline), so hiding on the phone also hides on the iPad. Migration needs the owner's OK.
- Hidden is not "Practised": practised still notifies the band.

## 5. Part L: live engine

Pure logic first (unit tests, no UI), then wired into the new screen of Part D. Existing behaviour stays until Part D ships, behind the `live_v2` flag.

**L1. Follow with "peek" (P4).** Three states:
- *Following*: song and position follow the leader.
- *Peeking*: any Prev/Next, swipe, setlist tap or pedal by a member opens that song as a peek; a ring counts down (default 8 s, restarts while the member keeps touching) and the screen returns to the live song and position. "Stay here" turns it into *On your own*.
- *On your own*: manual, sticky, until "Follow" is tapped.
- Rewrite of `select()` in `useStageLive.ts`; updates `StageMode.follow.test.tsx` and `e2e/specs/live-follow.spec.ts`.

**L2. One Follow, exact rejoin (O1).**
- Merge "Follow leader" and "Follow the tempo": following means song + position. A per-device "Hide moving highlight" stays for those who just want static lyrics.
- Rejoin keeps using the computed position (already exact to the bar); add beat-level phase so the highlight lands on the right chord, not just the bar.
- Leader re-align becomes an explicit **Sync here** action (button or long-press on a bar/line), quantized to the nearest beat, not the bar start. The invisible tap goes away (accidental taps moved the band).
- Optional **tap tempo** for the leader: four taps on the beat nudge the BPM for everyone when the band drifts from the stored tempo.

**L3. Chord-level sync (O3).**
- Give every chord a beat position: from the chart (`UnrolledBar.chords`; when a bar has several chords without explicit beats, split the bar evenly by meter: 2 chords in 4/4 = beats 1 and 3), and from inline lyric chords (beat estimated from its position in the line inside the line's time span; exact when "Sync lines" was done).
- Highlight **the chord to play now**, quantized to the beat, and preview **the next chord** half a beat early (anticipation, adjustable per device: off / ½ beat / 1 beat).
- Lyric lines keep a soft line highlight; the current chord token inside the line gets the strong one.
- A **Now / Next chord** readout (big current chord, smaller next chord with beats left) for players who only want chords.
- Make inline chords addressable in `LyricsViewer` and chord boxes in `LyricsStructure` (data attributes), keep `follow.css` fades short (≤ 60 ms).

**L4. One Play, always counted in (O5).**
- One leader control: **Play**. Sequence: count-in on every device (song BPM, meter, bars, pickup, as today) → on GO the playhead starts at bar 1 → if the song has a backing track/sequence or Regia audio, the audio starts exactly on GO.
- This reverses the 21 Nov choice "no count-in for songs with a track": the owner now wants it always. The track must start on the downbeat after the count-in, so each tracked song needs **"first downbeat at"** (ms into the audio file), set once in the song editor with a tap-along helper. Migration needs the owner's OK.
- Regia state moves to the shared clock (start time on the leader clock, like the playhead), so lyrics/chords follow the audio exactly and late phones join in time.
- Stop / Hold / Go on stay as today under one transport; the separate Click and Count in buttons move into a small "More" menu for rehearsal use.

**L5. Setlist awareness (P2, O6).**
- A thin **Now / Next line** always visible in full screen: "4/12 Superstition · Next: Valerie". Tap or swipe down opens a **setlist peek** (previous, current, next, whole list, struck songs) that never breaks follow and closes by itself.
- **Up next card** in the last section (or last 8 bars) of a song: next title, key, BPM, and the start cue.
- New per-song **start cue** fields, overridable per setlist: who starts (member or instrument), how (count-in / drum fill / chord / single note / pad / track / free), first chord or note (prefilled from the chart), bars or beats before the band joins, a short free note. Members see their own cue highlighted ("You start: drum fill, 1 bar").
- Load `songs.notes` and `setlist_songs.notes` into the live pack so existing notes show in the peek.
- Migration needs the owner's OK.

**L6. Gestures (P1).**
- Horizontal swipe on the song body = next/previous song. Only when the gesture is clearly horizontal (angle and distance thresholds), not starting at the screen edge, and not inside a horizontally scrolling chord chart.
- Member: swipe = peek (L1). Leader: swipe = moves the band, with a 3 s "Undo" chip.
- Pedal keys (← →, PageUp/PageDown) work in every live view, not only Song only and the floor wedge.

## 6. Part D: live screen redesign (design first)

The owner asked to see designs before building. Two directions, rendered as real screens, shown together; nothing is built until one is chosen.

- **Direction A, "Stage strip"**: the song full bleed; one bottom transport (Prev · Play/Stop · Next) and a one-line top status with Now/Next; everything else (views, size, transpose, notes, Bluetooth) in a single "Options" sheet.
- **Direction B, "Cue rail"**: the song full bleed; a narrow side rail (phone landscape, iPad, Duo) or top rail (phone portrait) with the setlist as numbered dots, now/next chord and the start cue; transport as a floating pill.

Screens for both: member phone portrait, leader phone portrait, iPad landscape, Duo (book, laptop, closed). States: before start, count-in, playing, peeking (with ring), on your own, up next, track playing, offline, end of setlist.

Made as HTML/Figma mockups with real demo data (NY area, English), no photos, BandWith palette. After the choice, the build replaces the current chrome step by step behind `live_v2`.

## 6b. Part T: tempo map for backing tracks and sequences

Owner, 28 Nov: a backing track or sequence can have a variable BPM (several changes, at different points). A single BPM is not enough.

- **Tempo map** per audio file: the time of every beat and bar (constant tempo = one entry; changes, ritardando, fermatas = many). The playhead, the chord highlight, the sections and the count-in read the map instead of one BPM.
- Built **once, when the admin uploads the track**, not on every download: every phone gets the same map in the live pack, no battery cost at the gig, and the admin can check it before the show.
- Sources, in order of precision:
  1. **Click stem**: if the sequence has a separate click, detect each click (near-exact).
  2. **MIDI / tempo track** exported from the DAW (Ableton, Logic, Cubase): exact tempo changes.
  3. **Automatic analysis** of the audio (beat tracking + downbeat): good on steady tempo, weaker on rubato. Shipped after 1, 2 and 4, tested on the band's real tracks.
  4. **Review screen**: waveform with the detected beats and changes; move a change, or tap along a passage to fix it. Also sets "first downbeat at" (L4).
- Songs without a track: tempo changes per section in the chord chart ("Bridge = 92"), read by the same playhead.
- Data: one JSON map per audio file in storage + a row reference (migration, owner's OK in principle given 28 Nov).

## 6c. Part P: Practice, step 1 (PR #325, approved for build 28 Nov)

As written in `docs/plans/practice-mode.md` (PR #325, Q2 decided: a personal one-member band for accounts without a band). Built on the new live screen (Part D) so it isn't designed twice.

- Entry points: **Practice this set** (gig/setlist), **Practice the focus songs** (rehearsal), **Practice** (one song), a **Practice** card on Home for accounts without a band.
- Private Stage: no leader, no Bluetooth, no Realtime, no change to the band's order; the member controls Play/count-in/follow for themself.
- **My tempo**: slower or faster for me only (uses the tempo map for tracks); private notes = the song's existing "My notes".
- PRs, flags, tests and device checklist as in §10–11 of that plan. Merge PR #325 first (plan doc).

## 6d. Part A: app fixes from the open list (approved 28 Nov)

- A1. Song wizard steps stick when Next is tapped twice fast (`AddSongModal`).
- A2. Confirmation code screen + keyboard in Duo Laptop pose.
- A3. Demo data in English, NY area, miles and dollars (rule of 21 Nov).
- A4. Record where a sign-up comes from (`src`: site, Facebook, invite, partner link…).
- A5. Accounts without a band: Chat tab, "private rehearsals" wording, tour row.
- A6. Duo cosmetics P7–P10 (release checklist).
- A7. The two flaky tests: `useBandNotes` setState after unmount, `live-pack-consent` on Android.

## 6e. Part N: What's new + guided tour (approved 28 Nov)

- **What's new** for people already using the app, three levels: a few cards the first time they open the new version (skippable), an Academy page with the full list, and a small "New" badge on the changed places that disappears once seen.
- **Guided tour** for new accounts: started on 22 Nov (`GuidedTour.tsx` + tests, uncommitted in the worktree `onboarding-tour`, on a base of 22 Nov). Rebase it on current `main`, finish, cover phone / iPad / Duo, and show it to the owner before merge.
- Both written in the 5 app languages; the release's What's new lists this batch.

## 6f. Part S: song preparation (from the SongSheet Pro review, approved 28 Nov)

SongSheet Pro (iPad/iPhone, single musician, file-copy sharing, stanza-level highlight) is weaker than BandWith live but more comfortable when preparing one song. We take the ideas, not their code or design.

- **S1. ChordPro import and export** (+ OnSong / plain text with chords above lyrics): title, artist, key, capo, tempo, time, duration, sections (verse/chorus/bridge/tab), comments, inline `[chords]`. A "Switching from SongSheet or OnSong" page in the Academy and on the site. Main purpose: bring a musician's whole library in, in a minute.
- **S2. Chord editor**: a chord bar above the keyboard (the song's chords + common ones), drag a chord with the finger to move it, "change all" for one chord name.
- **S3. Arrangements**: the order of sections (V1 Ch V2 Ch Solo Ch) on the song, with a per-setlist override ("short version tonight"). The playhead and `unrollChart` follow the arrangement; the pedal steps to the next section. Lives with the engine (Part L).
- **S4. Tap the section when it starts**: play the track (or the click), tap each section as it begins; the times become section markers of the tempo map (Part T) and fix "Sync lines". Part of the T4 review screen.
- **S5. Duration-based scroll** for songs with no BPM and no chart: hold at the start, even scroll, stop before the end. Used by Practice and by members with lyrics only.

Later (not in this release): own phone as remote for own iPad, capo per member (shapes vs concert key), lyrics projection to an external display (worship market).

## 7. Ideas that go further (proposals)

- **Your cue first**: when the start cue names you, your phone shows a bigger, coloured "You start" card and a short vibration before the count-in.
- **Count-in shows the first chord** big in the last beat, so everyone sees what to play on 1.
- **Section map**: a thin bar of the song's sections (Intro · V · C · V · C · Bridge · C) with a moving marker; tap = peek at that section.
- **Foot-pedal map**: one page in Settings to choose what pedal left/right do (song, section, scroll).
- **Rehearsal "Loop this section"**: the leader loops a section; everyone's highlight loops with it.
- **Later, not in this plan**: tempo tracking from the microphone (follow the real band tempo), auto-detecting the downbeat in audio files.

## 8. Things left open from earlier days

Collected from the notes of 21–26 Nov (the "drafts" the owner remembered):

Live-related (fold into Parts L/D):
- Song only bar truncates Prev/Next at 390 pt since Count in was added.
- Offline bar text cut on narrow screens; 124 pt tall in Duo Laptop; some full-screen layers hide it.
- Bluetooth stale-key / clock-off statuses hit the 10 s "leader gone" timer.
- Real 2-phone Bluetooth count-in test.
- Update the status line of `live-offline-and-tempo.md`.

App fixes, What's new and the tour moved into Parts A and N (approved 28 Nov). Practice moved into Part P.
Academy: Duo screenshots need a simulator recapture; Academy + handbook PDF updated at the end of this batch.

**Not in this release** (owner, 28 Nov): community "Find musicians", the refactor, paid plans / Stripe, print kit, partner outreach, Band Life 16:9, the Terms/Privacy updates and the Search Console recheck.

## 9. Order, sessions and time

Sessions in their own worktrees, reporting to the main session, at most 3 heavy at once (machine load):

1. **Fixes** (Q1 → Q3 → Q2 → Q4, then A1–A7): about 1.5 days.
2. **Live engine** (L1 → L3 → L2 → L4 → L5 data → L6, then T1/T2/T4): about 4 days, logic + tests first, behind `live_v2`.
3. **Design** (Part D, two directions, ~1 day) → owner's choice → build of the new screen (~3 days) → **Practice** step 1 on top of it (~1.5 days).
4. When session 1 is done: **What's new + tour** (Part N, ~1.5 days), shown to the owner before merge; then **song preparation** S1, S2, S5 (~2 days). S3 and S4 go with the engine.
5. After the engine: automatic tempo analysis (T3), tested on the band's tracks.

Integration pass, emulator gate and real-device test: about 1 day. Candidate: about 9–10 working days after approval, released by the owner as usual.

## 10. Tests and release

- Every fix ships a failing-first test (unit for engine logic: peek state machine, chord beat positions, play sequence, swipe thresholds; e2e for RSVP footer, catalogue typeahead, notes hide).
- Emulator gate on the release commit + Duo in every posture.
- Two real phones + iPad in the same room for L1–L6 (owner + partner), Bluetooth and internet both.
- `live_v2` stays OFF until the new builds reach everyone; old phones keep working with the current live screen.
- Academy articles and the handbook updated at the end.

## 11. Decisions needed

1. Approve the plan (revision 2, 28 Nov: + tempo map, Practice, app fixes, What's new and tour).
2. Q2: catalogue clean-up. Default unless the owner says otherwise: a read-only count per band is shown first, then untouched catalogue rows are **archived** (reversible), Mirage Music excluded.
3. Migrations, each still shown before it is applied: `songs.source`, `rehearsal_note_hidden`, track "first downbeat at" + tempo map reference, start-cue fields, Practice data (personal band).
