# Live-ready songs: chords that light while you sing, and knowing what's missing before the gig

Status: **plan, nothing built.** Waiting for the owner's go. Planned on top of `main` 5712174.

Contents

1. Why
2. What we found (Dec 2 study)
3. Part 1: a chord row is the section's progression
4. Part 2: "Ready for live" on every song and setlist
5. Part 3: Sync lines (tap along with the track)
6. Part 4: suggestions when a track is attached
7. Data, migrations, privacy
8. Phases, time, testing
9. Decisions for the owner
10. Later, not planned now

---

## 1. Why

A real band (Dec 2) tried live mode with its imported songs. The lyrics and the lit chord did not follow the music. The cause was not that band's data alone. Live mode times a lyrics-only song in a way that breaks on the most common way bands write chords. Every band that pastes or imports its songs this way, from Google Drive, PDFs or by hand, will see the same thing.

The goal:
- the chord to play lights on time while the band sings, for songs without a chord chart;
- each band knows before the gig what a song is missing to be followed live.

## 2. What we found (Dec 2 study)

We simulated 87 imported songs with the app's own functions (`buildTimeline`, `followContext`, `buildChordSync` on origin/main, live v2 on):

| Cause | What happens on stage | How common |
|---|---|---|
| **Chords written as a row at the top of the section** (`♪ [Bbm] [Ebm] [Gb] [Fm]`, then the sung lines without chords). This is the format the app's own editor proposes. | `buildTimeline` (src/lib/playhead.ts:127-145) gives every non-blank line 2 bars, the chord row included. The row plays *before* the words, about 1 bar for a 4-bar progression: the chords flash by, then **nothing is lit while the band sings**. | 2005 chord rows in 87 songs. A chord was lit only **18%** of the song (median) and **2%** while singing. |
| **No BPM** | `songCanFollow` refuses the song: no follow, no lit chord. | 23 of 87 |
| **Bar 1 isn't at 0:00 of the track** (count-in clicks, an intro) | The track and the screen are off by those seconds for the whole song. | about 1 in 3 tracks |
| **The track is a shorter version than the lyrics** (medleys cut to ~1 min a song) | The whole text is spread over the shorter track: lines run far ahead. | every medley on a cut track |
| **No line timing**, so lines are guessed at 2 bars each and scaled to the duration | Lines drift through intros and solos. | all songs (no tool to make one yet) |
| **"x2", "repeat", "to top" written next to a chord row** | These are read as words. The loop is not repeated. | common |

For that band we patched the data only: bar 1 on 25 tracks, 2 BPMs, and generated chord charts on 54 songs. In the same simulation the median lit chord went from **18% to 100%**. This plan fixes it in the app for everyone. Once Part 1 ships, the generated charts can go (decision D3).

## 3. Part 1: a chord row is the section's progression

**Rule (pure, in `playhead.ts` + `chordSync.ts`).** In a lyrics-only song, a chord-only row (`chordRow()` in src/lib/lyrics.ts) **belongs to the sung lines that follow it**, up to the next chord row or the end of the section:

- **Row, then sung lines** (the progression above a verse): the row takes **no time of its own**. Its chords repeat as a loop under those lines, bar by bar, for as long as they last.
- **Row above each line** (classic "chords over words"): the same rule gives each row exactly its line's span. Today it gets its own slot first.
- **Row with no sung lines after it** (Intro, Solo, Outro, Instrumental): the row *is* the section. Its length is the row's bars (bar marks `|` or the wide gap, else one bar a chord) times its repeat. It no longer gets a flat 2 bars.
- **Loop length** is the row's bars. A section's bars are rounded up to a whole number of loops, so the progression ends on the section's last bar.
- **Repeats written on the row:** `x2`, `2x`, `repeat`, `(x3)` play the row that many times. Unknown words stay words. `to top`, `D.C.` and the like are **not** interpreted in v1: they are shown, not played (decision D2).

**What does not change:**
- the drawn lyrics, `liveLines()`, and the `line_timing` hash (src/lib/lineTiming.ts), so stored timings stay valid;
- songs with a chord chart, which keep `unrollChart`;
- the duration fit, the tempo map and bar 1.

**Highlight.**
- The row stays softly lit while its loop plays.
- The chord to play lights in the row (`section:line:chord`), with the next one outlined, as today.
- The Structure view box lights as today.
- Big chords and NOW / NEXT read the same events (`bodyChordSource()`).

**Expected result** (to be measured on the fixtures in §8): a chord lit about 95–100% of the time while singing, against 2% today.

## 4. Part 2: "Ready for live" on every song and setlist

A pure function `liveReadiness(song)` in `src/lib/liveReadiness.ts` returns a list of checks, each with a status and a one-line fix:

| Check | OK when | Fix offered |
|---|---|---|
| Tempo | `bpm` set | "Tap the tempo" (TempoKeyTools tap) |
| Bar 1 | no track, or `first_downbeat_ms` set, or the track starts on its first hit | "Set where bar 1 is" (Tempo map sheet) |
| Chords placed | chart, or inline chords, or chord rows (Part 1) | none needed after Part 1. Before it: "Chords sit in a row at the top: live lights them only there" |
| Lines | `line_timing` valid, or "estimated" (info, not a warning) | "Sync lines" (Part 3) |
| Track length | the lyrics' estimated length is within ×1.5 of the track's duration | "The track looks shorter than the lyrics: mark the sections you play" (Part 4) or edit the arrangement |

**Where it shows:**
- **Song page:** a compact "Ready for live" row with a check or a count ("2 things to fix"), opening the list.
- **Setlist (gig and rehearsal):** a line on top, e.g. "3 songs won't follow live", opening the songs.
- **Live strip:** nothing new. It is too late on stage.
- **Admins only** see the fixes; members see the status.

**Copy:** American English, all 5 app languages through `src/lib/i18n`, plus an Academy article and handbook lines (§8).

## 5. Part 3: Sync lines (tap along with the track)

This is the planned Level 2 of `live-offline-and-tempo.md` §4.3, never built. It is the only precise answer for tracks without a vocal, which is almost all backing tracks.

- **Song form, "Sync lines"** (admins, live v2): plays the song's track. Each tap marks the start of the next line, with Undo and Back 5 s. When saved, the result is stored as `line_timing` `{v:1, hash, at[], mode:'tap'}`, in ticks from bar 1, so it survives tempo changes (src/lib/lineTiming.ts, column from 171).
- **Without a track:** "bars per line", pre-filled from Part 1's estimate (mode `bars`).
- **The lines tapped also fix the sections' lengths,** so the chord loops from Part 1 land on the right bars.
- If the lyrics change, the hash no longer matches. The song shows "Lines need a new sync" in the readiness list.

## 6. Part 4: suggestions when a track is attached

On the device, nothing uploaded. When an admin attaches or changes a song's track:

- **Bar 1:** detect a count-in (2–5 even clicks before the music) and propose bar 1 at the band's entry. The admin hears it with the preview click and confirms in the Tempo map sheet, which already moves bar 1 (T4). This is the same method the Dec 2 study used; it found a confident bar 1 on 25 of 66 tracks.
- **BPM:** propose `detectBpm` (src/lib/tempo.ts) when the song has none, marked "estimated".
- **Shorter track:** if the readiness check says the track is much shorter than the lyrics, offer "Mark the sections on this track". This is an arrangement *for the track*. Today an arranged song plays no file (`resolveArrangement` with `backingTrack`, live v2 S3), so this needs the arrangement and the track to work together (decision D4).

## 7. Data, migrations, privacy

- **Parts 1–2:** no migration, no new data. Pure functions plus UI.
- **Part 3:** writes `songs.line_timing` (171 granted UPDATE to `authenticated`; RLS limits it to band members, and the song form to admins). No migration.
- **Part 4:** bar 1 and BPM already exist (`first_downbeat_ms` 201, `bpm`). "Sections on this track" may need a column (`songs.track_arrangement`) with its own GRANT migration. It would be decided before Part 4 is built.
- **Audio analysis runs on the device.** No track leaves it, as with T1/T2.

## 8. Phases, time, testing

Time is real elapsed time at the current pace.

| Phase | What | Time |
|---|---|---|
| 1 | Part 1 rule + Part 2 readiness (song + setlist) | about 1 day with tests, emulator gate and Duo postures |
| 2 | Part 3 Sync lines | 1–2 days |
| 3 | Part 4 suggestions (bar 1, BPM; track sections after D4) | 1–2 days |

**Tests, failing first** (RULE no regressions):
- **Fixtures** with invented songs (NY-area band, invented words), one per pattern:
  - row then 4 sung lines;
  - row above each line;
  - instrumental intro row with `x2`;
  - row with `|` bars and one with wide gaps;
  - a chord-over-words song with no rows;
  - a chart song (unchanged).
- **Unit** (`playhead.test.ts`, `chordSync.test.ts`): bars per section, loop rounding, the row taking no time, the chord lit while singing, stored `line_timing` still valid.
- **Simulation guard:** a vitest computing the lit-chord share on the fixtures, asserting ≥ 90% while singing.
- **Readiness:** every check, both states.
- **e2e:** the readiness row and the setlist line on the 10 device profiles.
- **Emulator gate** plus every Duo posture (closed, book, laptop, landscape) before release.

**Docs:**
- Academy: Live mode (how chords light), Ready for live (new), Sync lines (Phase 2).
- The Italian handbook PDF.
- Demo data: at least one demo song in the row format, with a track and bar 1, so screenshots show the lit chord.

**Release:** each phase is its own candidate. The owner triggers the release (RULE release is manual).

## 9. Decisions for the owner

- **D1:** Part 1's rule as written: a row belongs to the lines after it, and takes no time when lines follow. *Proposed: yes.*
- **D2:** `to top`, `D.C.` and `D.S.` next to a row are shown, not played, in v1. *Proposed: yes.* Playing them means guessing the road map of a lyrics-only song.
- **D3:** after Part 1 ships, remove the generated charts patched on Dec 2. They show an iReal-style grid in the Structure view. *Proposed: yes, after a check on the band's phones; the undo script is ready.*
- **D4:** Part 4's "sections on this track" (needs the arrangement and the track to work together, maybe a column). *Proposed: decide after Phase 2.*
- **D5:** readiness visible to members as status only, fixes for admins. *Proposed: yes.*

## 10. Later, not planned now

- Lines from the audio when the track has a vocal (word timestamps). The Dec 2 study found vocals on only 2 of 66 tracks, so this is not worth building now.
- Chords from the audio (chroma). The Dec 2 pilot was barely above chance and does not hold up.
- Reading `to top` / D.C. road maps in lyrics-only songs.
