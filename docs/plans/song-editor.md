# Song editor: one place to write a song, no syntax to learn

Status: **plan, nothing built.** Waiting for the owner's go. Planned on top of `main` 9c5bc72. Mockups (local only, never committed): `mockups-song-editor/index.html`.

Contents

1. Why
2. What exists today
3. The editor: one draft, four tabs, a preview
4. Words
5. Chords
6. Structure
7. Voices
8. Live preview and Ready for live
9. Text mode
10. Data: what each tab writes, no migration
11. Words and structure stay matched
12. Line timing is not touched
13. Saving and conflicts
14. Members and admins
15. Offline
16. Every screen size and Duo posture
17. Paste, type, and quantize
18. Phases, time, tests
19. Decisions for the owner
20. Later, not planned now

---

## 1. Why

Entering a song is powerful today, but only an expert can do it.

- **Three places for one thing.** Words go in Edit song. Chords on words go in Edit chords. The bar grid (`songs.chord_chart`) only comes from an import: nobody can write or fix it by hand.
- **Invisible syntax.** `# Verse 1`, `[Am]word`, `♪ [A] [E/A] | [D] x2`, `[N.C.]`, `{bv}…{/bv}`. A chord alone on a line, `[Am]`, is read as a section name. Nothing on screen says so.
- **No way to add a section from the chord editor,** and no way to copy a structure from another song.
- **Voices are typed as codes.** Who sings them is set in a different sheet.

What already works well stays: paste and import, "Tidy the format", tap a word to add a chord or drag it, transpose, voice suggestions, "Who sings what".

The goal: a member of any band can write a complete song, with sections, chords, bars and voices, without typing one symbol. The text format stays underneath, unchanged, for people who paste and for power users.

## 2. What exists today

| Piece | Where | What it does |
|---|---|---|
| Edit song | `src/app/components/rehearsal/AddSongModal.tsx` | Title, key, BPM, files, the lyrics text box (voice markers hidden by `useVoiceSafeText`), paste / import, Transpose for the band, Tempo map. |
| Edit chords | `src/app/components/songs/ChordEditor.tsx` | Word by word: tap a word, pick a chord, drag it. Copy a section's chords, take them from the chart, Tidy, key check, the Voice row. |
| Who sings what | `src/app/components/songs/WhoSingsWhat.tsx` | Members per voice part (`songs.vocal_parts`, per-setlist override). |
| Suggest a change | `src/app/components/songs/SuggestSongChangeSheet.tsx` | A member's text box for a correction (108). |
| Format | `src/lib/lyrics.ts`, `songFormat.ts`, `voiceParts.ts` | `parseLyrics`, `chordRow` / `chordRowText`, `parseLine` / `serializeLine`, `normalizeLyrics`, `parseSectionName` (aliases in the app's languages, "stacco" included), `setLineVoice`, `keepVoiceParts`, `suggestVoiceParts`. |
| Chart | `src/lib/ireal.ts`, `src/app/components/ui/ChordChart.tsx` | `SongChart` (sections of bars, repeats, endings, fermata), drawn four bars a row. Written only by the iReal and MusicXML imports. |
| Timing | `src/lib/playhead.ts`, `lineTiming.ts` | `buildTimeline`, `matchLyricsToChart` (private), `lyricsHash`, `validLineTiming`. |

Everything the new editor needs to read and write a song is already a pure function, except the pieces listed in §10.

## 3. The editor: one draft, four tabs, a preview

One full-screen layer, **Song editor**, opened from the song page, from "Edit chords" and from the lyrics field of Edit song. Edit song keeps the song's other fields (title, key, BPM, files, Tempo map, Transpose); its lyrics box becomes a summary with an "Open the song editor" button.

- **One draft** in memory: `{ lyrics, chart, vocalParts }`. The four tabs are four views of that draft. Switching tabs loses nothing and saves nothing.
- **One Save** (lime, top right) and one Undo history for all tabs.
- **Tabs:** Words · Chords · Structure · Voices. A dot on a tab means it has something to fix (§8).
- **Preview:** an eye button on a phone; a side pane that stays open on wide screens; the other page on an open Duo.
- **Header:** the song title, big and uppercase; key, BPM and meter as chips (they open Edit song's fields); a "Ready for live" chip.
- Behind a flag, `song_editor`, as `voice_parts` is (`src/lib/appFlags.ts`). The old editors stay until the flag is on for everyone.

The four tabs are more than the three first sketched: Voices gets its own tab because the highlighter needs the whole screen, and it takes the Voice row out of the chord editor, which is crowded today.

## 4. Words

Mockup screens 1 and 2.

**Section blocks.** Each section is a card: a name chip (Verse 1 ▾), its chord row if it has one, then its lines as plain words. Chords and voice codes are not shown as text here. A backing line still looks like a backing line (italic with its bar), because that is how it will look on stage.

- Typing in a block is a normal text box. Its chords and voices are kept by the rule `keepVoiceParts` already uses: an unchanged line gets its stored line back; a changed line keeps what still fits. For chords this needs one new pure function (`keepLineChords`, §10).
- The name chip renames the section from a list (no typing "Rit." or "Strofa": the canonical name is written, the screen shows the viewer's language, as today).
- The grip reorders sections. The "…" menu duplicates or removes one.

**Insert toolbar,** always above the keyboard, acting where the cursor is:

| Button | What it writes underneath |
|---|---|
| **+ Section ▾** | `# Verse 3`, `# Chorus`… split at the cursor. The picker groups sections *with words* (Verse with the next number, Pre-chorus, Chorus, Bridge) and *chords only* (Intro, Solo, Instrumental, Interlude, Outro, or your own name). For a section that already exists once, "Copy the first Chorus: words and chords" is on by default. |
| **Chord row** | a `♪` row above the cursor's line, opened with the song's chord palette. |
| **Rest · N.C.** | `[N.C.]` on the word at the cursor, or a `♪ [N.C.]` row on an empty line. |
| **Solo** | a `# Solo` section with a chord row copied from the section before it. |
| **Repeat ×2** | in a chord row: `x2` on the row. Elsewhere: `x2` on the section name (`# Chorus x2`). A stepper changes the count. |

**Paste or import** and **Tidy the format** stay, as buttons on top. Pasting into a block runs the same tidy as today (`normalizeLyrics`), so pasted headings become blocks at once.

## 5. Chords

Mockup screen 3. The chord editor as it is today, inside the tab: tap a word, pick from the song's chords, type a new one, drag a chord to another word, "Copy from…", "From the structure" (today "from the chart").

Changes:
- **"Section here"** between two sections opens the same picker as Words.
- **The Voice row moves** to the Voices tab. The words still show their voice shape.
- Chord rows are edited here as today, and from Structure too (§6).

## 6. Structure

Mockup screens 4 and 5.

**What you see.** The song as a list of section blocks, each with a four-bars-a-row grid, the same drawing as the stage's Structure view. Each block shows its bar count and a link badge: "4 lines" or "no words".

**What you can do.**
- **A bar:** tap it, pick its chord. *Split bar* for two chords. *N.C.* *Hold* (fermata). *+ Bar*, *Remove bar*.
- **A repeat:** *Repeat bars* wraps the selected bars in repeat signs with a count; *Play section ×N* repeats the whole section.
- **Sections:** drag to reorder, rename from the list, duplicate, remove, *+ Section*.
- **Copy from another song:** pick a band song, tick the sections to take, "Move the chords to this song's key" (on by default, uses the existing transpose), then *Replace* or *Add at the end*. Words never come over.

**Where it is stored.** One grid on screen, two storages, chosen by the app and never by the user:

- **A song with no chart** (most songs): the grid is the song's sections and their chord rows. Editing a bar rewrites the row in `lyrics` (`chordRowText`). Adding an Intro adds `# Intro` and its row. Nothing is written to `chord_chart`. This is the same reading as live-ready Part 1: *a chord row is the section's progression*. One truth, and it works with that plan whether or not its generated charts are removed (its D3).
- **A song with a chart** (imported, or made here): the grid edits `chord_chart`. Everything the chart type already has is available: exact bars per section, two-bar repeats, endings, Hold, a meter change.
- **Moving up.** Some things a chord row cannot say: Hold, endings, a sung section whose length is not a whole number of loops. The first time the admin asks for one, the editor says "This needs a full chart for this song" and builds it from the rows (`chartFromLyrics`, §10), with `source: 'manual'`. From then on the grid edits the chart. Decision D1.

This is why the mockup shows the full grid: it is the chart case. In the simple case the same grid appears, with Hold and endings behind that one confirmation.

**What the grid does not do in v1:** segno, coda, D.C. / D.S. (shown when an imported chart has them, not editable), per-beat placement inside a bar beyond splitting it. Same line as live-ready D2.

## 7. Voices

Mockup screen 6.

- **A highlighter.** Five parts on top: Lead, 2nd voice, Backing, All, Spoken. Each is drawn the way its lines look (underline, italic with a bar, bold, small caps), with a color swatch on the line's edge. Shape first, never color alone, as the reader does today.
- **Pick a part, swipe down the lines.** Each line under the finger takes the part (`setLineVoice`). Swiping with Lead clears it. *Words* switches to marking a few words inside a line (the same call with a range).
- **Suggestions** stay: "2 lines in parentheses look like backing vocals: Mark them" (`suggestVoiceParts`).
- **Who sings it, in the same place.** Each part shows its singers. Tapping a part opens the band's members below; tap to assign. This writes `songs.vocal_parts`, as "Who sings what" does. The per-gig override stays in the setlist, and a line says so.

Voice codes are written into `lyrics` by the existing functions. Nobody types `{bv}` again, and Text mode still shows it.

## 8. Live preview and Ready for live

Mockup screen 7.

- **Preview** draws the draft with the stage's own components (`LyricsViewer`, `SongViews`, `ChordChartView`), in the three stage views: Lyrics, Chords, Structure.
- **Seen as** a member: their part stands out, the others step back, as "highlight my part" does on stage.
- **Run through** plays the draft's timeline (`buildTimeline` on the draft) with the click: the line and the chord light as they would live, with NOW / NEXT and a strip of the sections. No audio file is needed. With a track it uses the track's bar 1 and tempo map, as Live does.
- It is a preview of the *draft*. Nothing is broadcast and nothing is saved.

**Ready for live** (the chip in the header) lists the checks of `liveReadiness(song)` from the live-ready plan, run on the draft, plus two the editor owns:

| Check | OK when | Fix offered |
|---|---|---|
| Words and structure match | every lyric section has its chart section (§11) | "Add Verse 3 to the structure" / "Remove the empty link" |
| The text reads as written | no line Text mode would flag (§9) | the one-tap fix |

If the live-ready plan ships first, the editor imports its function. If the editor ships first, it ships these two checks and the others arrive with that plan. Either order works.

## 9. Text mode

Mockup screen 8. *Blocks | Text* on the Words tab.

- The whole song as one text box, exactly as stored: headings, `[Am]word`, `♪` rows, `{bv}…{/bv}`. What the tabs write is what this shows. Nothing is hidden and nothing is lost going back and forth, because both sides read the same string.
- **A gutter** names each line: section, row, backing, 2nd, all, spoken. It is the fastest way to see how the app reads a pasted text.
- **Flags with a one-tap fix** (`lintLyrics`, §10):
  - a chord alone on a line reads as a section name → "Make it a chord row";
  - a voice code left open or closed twice → "Close it";
  - bare chords over a line of words → "Put them on the words" (today's Tidy, for one line);
  - a section name the app does not know → "Keep as written" or pick a known one.
- **Insert chips** above the keyboard type the syntax for you: `# Section`, `[Am]word`, `♪ chord row`, `[N.C.]`, `x2`, `{bv}…{/bv}`.

## 10. Data: what each tab writes, no migration

| Tab | Column | How |
|---|---|---|
| Words | `songs.lyrics` | headings, lines, chord rows, repeats. |
| Chords | `songs.lyrics` | `[Am]word`, chord rows. |
| Structure, no chart | `songs.lyrics` | headings (order, names, `x2`) and chord rows. |
| Structure, with a chart | `songs.chord_chart` (+ `songs.lyrics` when a linked section moves, §11) | `SongChart`, `source: 'manual'` when made here. |
| Voices | `songs.lyrics` (codes) and `songs.vocal_parts` (who) | `setLineVoice`; `saveSongVocalParts`. |
| Text | `songs.lyrics` | as typed, tidied on save as today. |

**No migration.**
- `chord_chart` is jsonb with only an "object, at most 256 KB" check (091). A hand-made chart is the same shape.
- `'manual'` is a new value of `SongChart.source` in TypeScript only. `chartSource()` gets a third line ("Written in BandWith").
- 189's RPC already takes `chord_chart` with the lyrics. 108's suggestions already carry `lyrics` and `chord_chart`.
- No new column, so no new GRANT.

**New pure functions** (all in `src/lib`, no React, no network, tests first):

| Function | What |
|---|---|
| `songDoc.ts`: `parseSongDoc(lyrics)` / `serializeSongDoc(doc)` | The text as blocks (heading, chord row, sung lines) and back. **Round trip is exact:** `serialize(parse(x)) === x` for any tidy text, so opening and saving a song changes nothing. |
| `insertSection`, `moveSection`, `removeSection`, `renameSection`, `duplicateSection`, `setSectionRepeat` | Block operations on the text. Verse numbers are renumbered only when the user asks. |
| `keepLineChords(original, edited)` | A line retyped in Words keeps its chords on the words that are still there; a removed word's chord moves to the next word. |
| `rowLoop(line)` (exists on the live-ready branch, `src/lib/chordRows.ts`) / `barsToRow(bars, times)` (new) | A chord row as bars and back (bar marks, wide gaps, else one bar a chord; `x2`, `repeat`). The reading is live-ready Part 1's own function, reused; only the way back is new. |
| `understandPaste`, `quantizeToBars`, `snapTicks` | Paste summary, chords to bars, taps to the grid (§17). |
| `chartFromLyrics(lyrics, song)` | A chart from the text: one chart section per lyric section, bars from its rows or inline chords. The Dec 2 data patch did this by script; this is the tested version. |
| `chartOps.ts`: `setBarChords`, `splitBar`, `insertBar`, `removeBar`, `setRepeat`, `setHold`, `moveChartSection`… | Bar and section edits on a `SongChart`, always returning a valid chart. |
| `copyStructure(from, to, { sections, transposeBy, mode })` | Sections of another song into this one, for both storages. |
| `lyricsChartLinks(names, chartSections)` | Exported from `playhead.ts`: which chart section each lyric section lands on, or none. `matchLyricsToChart` is rewritten to call it, so the editor and the timeline cannot disagree (§11). |
| `syncChartToLyrics(lyrics, chart, change)` | The repair for one change (§11). |
| `lintLyrics(lyrics)` | Text mode's flags and their fixes (§9). |
| `keepsLineTiming(before, after)` | True when an edit leaves the stored line sync valid (§12). |

## 11. Words and structure stay matched

Only songs with a chart have two things to keep matched. `matchLyricsToChart` walks the lyric sections in order; each needs a chart section of the same kind at or after the one before it ("Chorus x2" takes the next two). If one is missing, the whole song falls back to spreading lines by count, and the lines drift.

So the rule the editor keeps: **every lyric section has its chart section, in order.** Chart sections with no words (Intro, Solo) are always fine.

| Change | What the editor does |
|---|---|
| Words: add a section | Adds a chart section in the same place, with the bars of the last section of that kind (Verse 3 gets Verse 2's bars). A line says so. |
| Words: rename a section's kind | Renames its chart section. |
| Words: remove a section | Asks: remove its bars too, or keep them as an instrumental. |
| Words or Structure: reorder | The linked pair moves together, in both. |
| Structure: add a section | Nothing else to do. The picker offers "add it to the words too" for sung kinds. |
| Structure: remove a section that has words | Asks: remove the words too, or keep them (the link badge turns amber and the tab gets its dot). |
| Paste or Text mode breaks a link | Not blocked. The readiness check shows it with a one-tap repair. |

The link is computed, never stored: `lyricsChartLinks` on the draft, the same function the timeline uses. An imported chart with letters (A, B, C) links as it does today.

## 12. Line timing is not touched

The hash rules of `src/lib/lineTiming.ts` do not change. The editor only has to be honest about them.

A stored line sync stays valid when the words of every line, and the number of lines, are the same. So:

- **Safe:** chords on words, the chords and bars inside an existing chord row, voices, section names, everything in a chart.
- **Resets the sync:** adding, removing or rewording a sung line; adding or removing a chord row (a row counts as a line); changing a row's `x2` (it is part of the row's text); reordering sections.

When the song has a valid sync and an edit would reset it, the editor says so once, before Save: "These changes reset the line sync. You can sync the lines again after saving." (`keepsLineTiming`). Nothing is blocked. The readiness chip then shows "Lines need a new sync", as the live-ready plan already says.

## 13. Saving and conflicts

**One save, one transaction.** `saveSongLyricsIfUnchanged(id, lyrics, storedLyrics, { chord_chart })`: the lyrics and the chart land together or not at all, through 189. A draft whose lyrics did not change is still sent with its stored lyrics, so the guard runs.

**When a bandmate saved first** (189 answers `saved: false`): the screen ChordEditor has today, for the whole draft. "Someone changed this song while you were editing. Your changes are still here." Then *See theirs* (loads the latest, the draft is kept as an undo step) or *Save mine instead*.

**The gap.** 189 compares the lyrics only. Two admins who both change *only the chart* would not be caught: the last save wins. Without a migration:
- a structure-only save is a direct update that matches the row's `updated_at` as loaded (`update_songs_updated_at` moves it on every save). No row written means someone saved meanwhile: the same conflict screen. This is the fallback `songs.ts` already uses for databases before 189;
- a save with lyrics and chart reads the stored chart just before saving and stops if it is not the one loaded.

That closes the gap in practice. A real server check for the chart would be a small additive migration (`p_expected_chart` on the RPC). Decision D5.

**Who sings what** saves on its own, as today (last write wins, it is a small list).

**After a save:** `notifySongUpdated(id, ['lyrics' | 'chords' | 'structure'])` and the `bw:song-saved` event, as today, so lists and readers refresh.

## 14. Members and admins

- **Admins** edit and save.
- **Members** open the same editor on the same tabs. Their button reads **Send suggestion**, and a strip on top says "You are suggesting changes. An admin reviews them." It sends a `song_suggestions` row (108): kind `lyrics` or `chords`, with the proposed `lyrics` and, when the structure changed, the proposed `chord_chart`. The band's song does not change until an admin accepts.
- **Admins review** in the suggestions view as today. The before / after gets a Structure diff next to the text diff (sections added, removed, bars changed).
- **Who sings what** is admin only (`vocal_parts` is not part of a suggestion). Members see it and cannot change it. Marking a line's voice is part of the lyrics, so a member can suggest it.
- The members' text-box sheet stays for "a note for the band".

## 15. Offline

- **Editing works offline.** Every edit is a pure function on the draft. The song comes from the cache, or from the live pack on a gig.
- **The draft is kept on the device,** per song, with the stored lyrics it was started from. Closing the app, a call, or a dead battery loses nothing. Reopening the editor offers "Continue your draft".
- **Admins save when back online.** Offline, Save reads "No signal: kept on this phone", and the editor's entry on the song page shows "Draft not saved". The save then goes through the same guard (§13), so a bandmate's change made meanwhile is never erased. No silent background save: the admin presses Save. Decision D6.
- **Members' suggestions queue** and send when back online, as the suggestion sheet does today.
- **Copy from another song** works offline for the songs the phone already has.
- **Preview and Run through** need nothing from the network (the click is generated; a track plays if it is on the device).

## 16. Every screen size and Duo posture

RULE: every screen fits every Duo posture. Mockups cover seven layouts for each of the eleven screens.

| Layout | How the editor sits |
|---|---|
| **iPhone portrait** (390×844) | One column. Tabs under the header, tools docked at the bottom (above the keyboard when it is up), Preview on the eye button, pickers as bottom sheets. |
| **Duo closed** (466×678) | As the iPhone. The header clears the clock block top right; Save drops to the chips row. |
| **Duo closed, landscape** (678×466) | One column, header on one line (title and Save), tools in one scrolling row. The grid stays four bars a row. |
| **Duo book** (951×669) | Editor on the leading page, **preview on the trailing page**, live. A picker (Add a section, Copy structure) takes the trailing page, so the song stays visible on the left. Nothing sits on the fold or under the system column. |
| **Duo laptop pose** (669×951) | **Display** (top): the song being edited. **Deck** (bottom): the tools, the keyboard, pickers; when no keyboard is up, a small preview under the tools. For Preview: the stage on the Display, the Structure view and the Run through bar on the Deck. |
| **Duo open flat** (669×951) | As iPad portrait, one column. |
| **iPad portrait** (834×1210) | One column, wider grid, a labeled Preview button. |
| **iPad landscape** (1210×834), **laptop browser** (1440×900) | Editor on the left, preview pane on the right, always on. Pickers open as a panel over the editor, not over the preview. |

All layers (pickers, the conflict sheet) portal to the body, as the rule for layers inside hubs says. Touch targets are 44 pt. Swiping lines in Voices does not scroll the page while a part is armed: a two-finger drag or the edge scrolls; this must be tried on the simulators before it is called done.

## 17. Paste, type, and quantize

The owner's question: can lyrics, chords, or both be pasted or typed directly, and then quantized, in simple and in expert mode? Yes. Three parts. Mockup screens 9, 10 and 11.

### 17.1 "Here's what I understood"

**Simple mode (Words tab).** After a paste, a sheet comes up *before* anything lands in the song:

- **A summary:** "6 sections · 42 lines · 18 chords · 2 backing lines", and the format it was read as ("chords over words").
- **Each section and its kind,** with its counts. One tap on the name changes it: "this is a Bridge, not a Chorus". A name the app did not know ("Special") is shown with its guess and the original word.
- **Unsure lines are asked, never guessed.** Each is a card with two buttons:
  - a chord alone on its line (`[Am]`, or a bare `Am`): *a chord row* or *a section name*;
  - a short line that could be a heading ("Hold on", "Finale"): *a sung line* or *a section name*;
  - one capital letter alone ("A"): *a chord* or *a word*;
  - a line whose words all read as chords ("A D E"): *a chord row* or *words*.
- **Add to the song** is enabled once every question has an answer. **Cancel** leaves the song exactly as it was.

**What it recognizes, and with which code.** Everything is already read by the app; the sheet shows the result instead of applying it silently.

| Pasted format | Read today by |
|---|---|
| Chords on a line above the words (Ultimate Guitar style) | `textToLyrics` in `src/lib/songImport.ts` (`isChordLine`, then `mergeChords` by column), and `normalizeLyrics` in `src/lib/songFormat.ts` (`isBareChordLine`, `mergeChordLine`: each chord on the word under it) |
| Inline `[Am]word` | `splitChords` / `isChordToken` (`src/lib/lyrics.ts`), `attachChords` (`songFormat.ts`) |
| Chord-only rows with `\|` and `x2` | `chordRow` (`lyrics.ts`; `x2`, `2x`, `×4`, `(x4)`), written as `♪` rows by `chordOnly` in `songImport.ts`; played by `rowLoop` (live-ready, `src/lib/chordRows.ts`) |
| ChordPro: `{title}`, `{key}`, `{tempo}`, `{soc}` / `{sov}` / `{sob}` and their long names, `{chorus}`, `{c:}` / `{comment}`, tabs skipped | `parseChordPro` in `songImport.ts`, chosen by `looksLikeChordPro` |
| Headings in the app's languages: "Strofa 2", "Rit.", "Ritornello", "Ponte", "Stacco", "Estribillo", "Refrain", `[Chorus]`, "Chorus:" | `HEADER_RE` in `songImport.ts`, then `parseSectionName` and `canonicalSectionName` in `songFormat.ts` |
| Backing lines in parentheses, "All:" / "Tutti:" | `suggestVoiceParts` in `src/lib/voiceParts.ts` |

The entry point stays `pastedLyrics(text, names)` (`songImport.ts`), followed by `normalizeLyrics`.

**New pure function:** `understandPaste(text, names)` → `{ lyrics, format, sections: [{ name, kind, lines, chords }], totals, voiceHints, questions }`. It calls the functions above, then counts with `textSections`, `songChords` and `suggestVoiceParts`. The questions come from `lintLyrics` (§9) run on the pasted text *before* tidying, because tidying is where a guess would be made today.

**Two gaps found while reading the code,** both fixed with a failing test first:
- `looksLikeChordPro` looks for `{title}`, `{soc}`, `{sov}`, `{artist}` or `{key}`. A paste whose only directive is `{c: Chorus}` is read as plain text and the directive stays as a line. The detector gets `{c:}`, `{comment}`, `{sob}` and `{chorus}`.
- A lone `[Am]` is turned into a section name by `parseLyrics` with no warning. It becomes a question.
- A heading with no brackets, colon or `#` is only seen when it starts with one of the words in `HEADER_RE` ("Strofa", "Ritornello", "Ponte"…). "Rit." or "Stacco" alone on a line is kept as a sung line today. `parseSectionName` knows both, so such a line becomes a question ("a sung line or a section name"), not a silent guess either way.

**Typing instead of pasting.** Nothing to confirm: the blocks show what was understood as it is typed. The summary line sits under the tabs ("6 sections · 42 lines · 18 chords") and turns amber with "2 to check" when a typed line is unsure.

**Expert mode (Text).** No sheet in the way. The same summary is a strip above the text, live as you type or paste; "2 to check" jumps to the flagged lines in the gutter, with the same two-button answers. A paste here lands at once, as today, and Undo takes it back.

**Chords only, or words only.** Both work. Words only gives sections and lines, no chords. Chords only (rows under headings) gives sections with rows and "no words", which is a complete song for an instrumental, and the input for §17.2.

### 17.2 Quantize to the grid: "Build the structure from these chords"

A button on the Structure tab, and at the end of the paste sheet when chords were found. It turns the chords already written into bars, at the song's meter.

**Rules** (pure: `quantizeToBars(section, meter)` → `{ bars, source, estimated }`, one section at a time):

1. **A chord row with bar marks** (`|` or the wide gap): the bars as written, times its `x2`. *Not an estimate.* Reading: `rowLoop`.
2. **A chord row without bar marks:** one chord a bar, times its `x2`. *Estimated.*
3. **Chords on the words** (inline or pasted above the words), line by line:
   - each chord change starts a new bar;
   - two chords on the same word or on neighboring words share one bar (a split bar);
   - a line's bars are rounded up to an even number by holding its last chord, and a line has at least 2 bars (the same 2 bars a line that Live assumes today, `DEFAULT_BARS_PER_LINE`);
   - a line with no chord holds the chord before it for 2 bars.
   *Always estimated.*
4. **A section with words and no chords of its own** borrows the progression of the last section of the same kind (as `borrowedRows` does for Live), for 2 bars a line. *Estimated.*
5. **The meter** is the song's (`time_signature`, else the chart's, else 4/4). It sets how a split bar is divided and the time shown ("about 3:10 at 96 BPM"). It does not change the count of bars.

**The preview.** One card per section: where the bars came from ("chord row · as written" or "from the words · estimated"), the bars drawn four a row, and **− / + bar** to shorten or lengthen the section (it removes or repeats the last bar). The total and the time update. Nothing is written until **Apply**.

**What Apply writes** follows D1:
- sections that are chord rows stay rows: nothing new is stored, the grid just shows them. Confirming rule 2 writes the `|` into the row, which is how it stops being an estimate. Adding `|` does not touch the line sync (§12);
- as soon as one section comes from chords on the words (rule 3 or 4), the song needs exact lengths, so Apply builds a full chart (`chartFromLyrics`, using these rules) with `source: 'manual'`. Each estimated section carries `estimated: true` in the chart json. That is a new optional field in TypeScript only: no migration.

**"Estimated" until confirmed.** An estimated section shows an amber "Estimated" badge in the Structure tab and counts in Ready for live ("Structure: 3 sections estimated"). The mark goes when the admin taps **Confirm** on the section, edits any of its bars, or saves a line sync for the song (§17.3), which fixes the lengths from the track.

**The honest limit.** Text has no rhythm in it. One chord a bar is right for most pop and rock rows and wrong for a turnaround with two chords a bar. Chords above words say where a chord falls in the *sentence*, not in the *bar*. The estimate is a good first draft that saves most of the typing, and the screen says "estimated" for as long as nobody has checked it. It is never shown as fact.

### 17.3 Quantize to the track: snap in Sync lines

Sync lines is built (live-ready Phase 2, PR #453: `src/app/components/songs/SyncLinesSheet.tsx`, `src/lib/syncLines.ts`). The admin plays the track and taps when each line starts. Today each tap is stored where the thumb landed, to a hundredth of a tick.

**New: Snap to Bar / Beat / Off,** a toggle in the sheet.
- **Bar:** each tap moves to the nearest bar line.
- **Beat:** to the nearest beat of the meter (in 6/8, the dotted quarter).
- **Off:** as tapped, today's behavior.

A small ruler shows the bars, a grey dot where each tap fell and a lime line where it landed, so the move is visible. Each line shows "bar 17", "bar 19".

**New pure function:** `snapTicks(tick, meter, mode)` in `src/lib/syncLines.ts`, applied inside `timingFromTaps` after `ticksOfMs`. Details:
- it rounds in ticks, after the tempo map and bar 1 have been applied, so it is right on a track whose tempo moves;
- a pickup stays a pickup: a line tapped just before bar 1 snaps to bar 1 in Bar mode and to its own beat (negative ticks) in Beat mode, never below `MIN_LINE_TICK`;
- lines stay in order; two short lines may share a bar;
- the sheet keeps the taps in milliseconds while it is open (`TapState`), so changing the toggle re-snaps what was tapped. Nobody taps twice.

**What changes in `line_timing`:** nothing in its shape. It is still `{ v: 1, hash, at[], mode: 'tap' }`, ticks from bar 1. Snapping only rounds the numbers in `at`: whole bars (multiples of the meter's ticks) or whole beats. No migration, no change to the hash rules, and a sync made before this stays valid. The toggle's last position is remembered on the device, not in the song.

**Why it matters for §17.2.** A saved sync gives each section its real length. That is the "synced" that clears "estimated".

**The honest limit.** Bar is wrong for a line that really starts in the middle of a bar; it will light half a bar early or late. That is what Beat and Off are for, and why the choice is the admin's (D11).

## 18. Phases, time, tests

Time is real elapsed time at the current pace. Each phase is its own candidate behind the `song_editor` flag. The owner triggers each release.

| Phase | What | Time |
|---|---|---|
| 0 | The pure model: `songDoc`, section operations, `keepLineChords`, `lintLyrics`, `keepsLineTiming`, with their tests | about half a day |
| 1 | Editor shell (one draft, tabs, Save, conflict, local draft), **Words** with the toolbar and the section picker, **Text** mode, **Chords** moved in, **Preview**, and the paste summary "Here's what I understood" (§17.1) | 1–2 days |
| 2 | **Voices** highlighter and who sings | half a day to 1 day |
| 3 | **Structure** on chord rows (songs without a chart) **Copy from another song**, and "Build the structure from these chords" for chord rows (§17.2) | about 1 day |
| 4 | **Structure** on the chart: `chartOps`, `chartFromLyrics`, links and repairs (§11), the chart-only save guard, members' structure suggestions and the review diff, the two readiness checks, and "Build the structure" from chords over words, with the "estimated" mark (§17.2) | 1–2 days |
| S | **Snap** in Sync lines: Bar / Beat / Off (§17.3). A small PR of its own on top of live-ready Phase 2 (PR #453), not tied to the editor's flag | 2–3 hours |
| 5 | Flag on for everyone, old entry points removed, Academy, handbook, demo data | about half a day |

Phases 1 and 2 already remove the syntax for most bands. Phase 3 reads rows with `rowLoop` from live-ready Part 1 (`src/lib/chordRows.ts`, PR #453), so it comes after that PR is merged.

**Tests, failing first** (RULE no regressions):

- **Round trip.** `serializeSongDoc(parseSongDoc(x)) === x` on the existing lyrics fixtures and on new invented ones (a NY-area band, invented words): rows on top, rows above each line, `x2`, `[N.C.]`, voices across words, JSON lyrics, unknown section names, Italian aliases.
- **Section operations.** Insert at a cursor in the middle of a stanza; move, duplicate, remove; "Chorus x2"; numbering.
- **`keepLineChords`.** A typo fixed, a word added, a word removed, a line split in two, a line with voices.
- **Rows and bars.** `barsToRow(rowLoop(x))` gives back the same row, for `|`, wide gaps and neither.
- **Chart operations.** Each one returns a chart `unrollChart` accepts; repeats and endings stay balanced after removing a bar.
- **Links.** `lyricsChartLinks` gives the same spans as today's `matchLyricsToChart` on the existing playhead tests (the refactor changes nothing). Then one test per row of the table in §11: after the repair, every lyric section is linked and `buildTimeline` no longer falls back to line count.
- **Line timing.** For each kind of edit, `keepsLineTiming` equals what `validLineTiming` says on the result. Fails first on "add a chord row".
- **Lint.** Each flag, and its fix removes it.
- **Paste summary.** One invented fixture per format of §17.1 (chords over words, inline, rows with `|` and `x2`, ChordPro with `{soc}` and `{c:}`, Italian headings, plain words). For each: the counts, the kinds, and the questions asked. Fails first on a paste whose only ChordPro mark is `{c: Chorus}` (not detected today) and on a lone `[Am]` (read as a heading today, with no question).
- **Nothing lands before "Add".** Cancel leaves the draft byte for byte as it was. Changing a kind in the sheet changes the heading written.
- **Quantize.** `quantizeToBars`: one test per rule of §17.2, in 4/4, 3/4 and 6/8; + / − a bar; a row with `|` is never marked estimated; confirming a row writes its `|` and keeps `lyricsHash` the same.
- **Snap.** `snapTicks` to bar and to beat in 4/4 and 6/8, with a pickup (negative ticks) and a tempo map; Off returns today's values exactly; two lines in one bar stay in order; switching the toggle re-snaps the same taps; the result passes `validLineTiming`.
- **Save.** Lyrics and chart in one call; a lyrics conflict keeps the draft; a chart-only conflict is caught by `updated_at`; a retry after a lost answer is not a conflict.
- **Members.** Send suggestion carries the chart; an admin's accept applies both.
- **Components.** Each toolbar button writes the text in the table of §4; swiping three lines marks three lines; the old ChordEditor tests run against the Chords tab.
- **e2e, 10 device profiles.** Open the editor, add a Chorus from the picker, put a chord, mark a backing line, add two bars, save; page health (nothing wider than the screen) on every tab.
- **Emulator gate** before each candidate: iOS simulators, the Duo in closed, closed landscape, book, laptop and open flat, the Android emulator. Sim screenshots of each tab before a PR is queued.

**Docs, every phase:** Academy ("Write a song" replaces "Add chords" and "Mark voice parts", with new screenshots per device), the Italian handbook PDF, i18n in the 5 app languages, and one demo song written with the editor so screenshots show it.

## 19. Decisions for the owner

- **D1: Structure's storage.** A song without a chart keeps its bars as chord rows in the words; it gets a full chart only when you ask for something a row cannot say (Hold, endings, an exact length), after one confirmation. *Proposed: yes.* The other way, always writing a chart, is simpler to build but gives every song two things to keep matched, and goes against removing the generated charts (live-ready D3).
- **D2: Four tabs, with Voices as its own tab,** and the Voice row leaving the chord editor. *Proposed: yes.*
- **D3: Words shows no chords.** Plain words in blocks; chords live on the Chords tab and in the preview. *Proposed: yes.* It is what makes Words safe for someone who has never seen `[Am]`. Text mode shows everything.
- **D4: Edit song keeps the song's fields; its lyrics box becomes a button to the editor.** "Edit chords" opens the editor on Chords. *Proposed: yes, when the flag is on for everyone (Phase 5).*
- **D5: The chart-only conflict** is guarded in the app, with no migration (§13). *Proposed: yes for now.* A server-side check is a small additive migration we can add later if two admins ever lose a structure edit.
- **D6: Offline, an admin's draft is kept and saved by hand when back online.** No automatic save in the background. *Proposed: yes.* An automatic save could land hours later, over a bandmate's work, with nobody looking.
- **D7: Members suggest structure changes too,** with the same editor and a Structure diff for the admin. *Proposed: yes, in Phase 4.* Until then members suggest words, chords and voices.
- **D8: Not editable in v1:** segno, coda, D.C. / D.S., beats inside a bar beyond a split. Imported charts keep and show them. *Proposed: yes.*
- **D10: Paste, type, quantize (§17).** A summary sheet before a paste lands, with one tap to change a section's kind and questions for the unsure lines; "Build the structure from these chords" for rows and for chords over words, marked "estimated" until confirmed or synced; the same in Text mode as a strip. *Proposed: yes.*
- **D11: Snap in Sync lines defaults to Bar** (Bar / Beat / Off, remembered per device). *Proposed: yes.* Most lines start on or just before a bar line, and Bar forgives a late thumb. Beat is the better choice for a song whose lines often start mid-bar; Off keeps today's behavior.
- **D9: Order with the live-ready plan.** *Proposed: live-ready Phase 1 first* (it fixes what bands see on stage now, and adds `rowLoop`), *then this plan's Phases 0–2.* They do not block each other.

## 20. Later, not planned now

- Two people editing the same song at the same time, live.
- Per-beat chord placement and rhythm slashes in a bar.
- Writing road maps (D.C. al Coda) by hand.
- Voice parts per singer beyond the five parts (three-part harmony lines).
- Dictating the words.
