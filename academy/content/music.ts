import type { AreaModule } from './types';

/**
 * Repertoire, setlists & the stage. Derived from:
 * src/app/views/SetlistManagerView.tsx, src/app/components/rehearsal/AddSongModal.tsx,
 * ChordImportSheet.tsx, TempoKeyTools.tsx, ReceivedChartSheet.tsx,
 * src/app/components/songs/**, src/app/components/ui/LyricsViewer.tsx, SongViews.tsx,
 * Transpose.tsx, SongPicker.tsx, src/app/components/event/GigSetlistEditor.tsx,
 * useStageLive.ts, useStageBle.ts, src/app/components/dashboard/StageMode.tsx,
 * StageClick.tsx, src/app/components/duo/modes/FloorWedgeMode.tsx and
 * supabase/migrations 074, 085, 087_stage_keys, 103, 107, 108, 109.
 */
const music: AreaModule = {
  area: {
    id: "music",
    title: "Repertoire, setlists & the stage",
    intro:
      "Keep the band's songs in one library, build setlists for gigs, and read lyrics and chords on stage with everyone on the same song.",
    icon: "music",
  },

  articles: [
    // ───────────────────────────── Repertoire ─────────────────────────────
    {
      id: "repertoire-overview",
      title: "The Repertoire screen",
      summary: "Where the band's songs and setlists live, and what each part of the screen does.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["songs", "library", "catalogue", "repertoire", "song list", "readiness"],
      related: ["add-a-song", "song-menu-actions", "build-a-setlist", "music-what-members-can-do"],
      body: [
        {
          type: "p",
          text: "The Repertoire is the band's song library. Every song in it belongs to the band, and every active member of the band can read every song. Setlists are built from these songs.",
        },
        {
          type: "steps",
          title: "Open the Repertoire",
          items: [
            "On the **Band** page, tap **Repertoire**.",
            "At the top, pick whose songs you see: a band's, **My songs**, yours alone (see [[my-songs]]), or **All**, where a song you play in two bands is one row.",
          ],
        },
        {
          type: "list",
          title: "What is on the screen",
          items: [
            "**Songs** and **Setlists** at the top switch between the two lists. Each shows how many there are.",
            "The search looks in the band's songs and in yours, and says where each one is. On **Setlists** it matches setlist names.",
            "The large card shows a song the band is learning, to pick up where you left it.",
            "Each row has three lines: the title, the artist, then the key and the BPM. **Suggested** or **Learning** comes after them when the song isn't ready yet. The length is on the right. In **All**, the third line is each band that plays it, with its key.",
            "On a phone, **Play** at the left of a row plays the song's recording or opens its link.",
            "Tap anywhere else on a song row to open the song's page (see [[song-menu-actions]]).",
            "Above the songs, admins see **Suggestions from members** when something waits for review; members always see **My suggestions** (see [[review-song-suggestions]] and [[suggest-a-change-to-a-song]]). A **To practice** row shows there too when songs have open rehearsal notes for you or the band: it opens the **To practice** page.",
          ],
        },
        {
          type: "table",
          head: ["Status", "Meaning"],
          rows: [
            ["**Ready**", "The band plays it."],
            ["**Learning**", "The band is working on it. New songs, approved suggestions and an imported song list start here, unless **Ready** is picked."],
            ["**Suggested**", "A member suggested it. It waits for an admin to approve or reject it."],
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Sees **Add song** at the bottom of the Songs list and **New setlist** at the bottom of the Setlists list. **Options** (•••) at the top has **Import song list**. Can edit, change the status of and delete every song." },
            { role: "member", text: "Reads every song and setlist. The button at the bottom of the Songs list is **Suggest**; there is no button on the Setlists list." },
            { role: "deputy", text: "A sub is not a band member and has no Repertoire. Subs see only the gigs they were asked to play and, once booked, their rehearsals (see [[deputy-gigs]])." },
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["tablet"], text: "In landscape, a column on the left holds the search, **Songs** and **Setlists**, the filters by status and **Add song**; a song or a setlist is always open beside the list, the one you are learning first. In portrait, the songs are a table with **Key**, **Tempo**, **Status** and **Length**, and the open song slides over it." },
            { devices: ["duoBook", "duoLand"], text: "The Repertoire is the left page: the header, the search with **Add song** beside it, the tabs, the filters and the list. The right page has a song or a setlist open from the start, the one you are learning first; tap a row to change it." },
            { devices: ["duoLaptop"], text: "The **Band repertoire** card moves to the top half (the Display), and the lists stay on the bottom half." },
          ],
        },
        { type: "shot", id: "music-repertoire", caption: "The Repertoire on the Songs list." },
      ],
    },
    {
      id: "add-a-song",
      title: "Add a song to the repertoire",
      summary: "Add a song on the editor's own page; only the title is required. The rest can wait: the song has its own page.",
      roles: ["admin"],
      kind: "task",
      keywords: ["new song", "create song", "add track", "add song", "quick add", "write it", "from ireal pro", "from a file"],
      related: ["song-fields", "suggest-a-song", "import-a-song-list", "import-chords-and-lyrics"],
      body: [
        {
          type: "steps",
          items: [
            "In the Repertoire, on **Songs**, tap **Add song**. An empty page opens, with **New, for the band** at the top. From anywhere else: **+**, then **New song**, or **New song** under **Band tools** on Home. The same page opens over where you are, and saving or closing leaves you there.",
            "Type the **Title**. As you type, songs from our list show under the field: tap one to fill in the artist, the genre and the length.",
            "Add what you already have: the key, the BPM, the length, the lyrics, the chords, the files. [[song-fields]] explains each one.",
            "Tap **Save** at the top. The song joins the repertoire as **Learning**, unless you picked **Ready** under **Status & genre**, and its page opens. With words and no backing track, the page then says **To make the words follow, add a backing track.**",
          ],
        },
        {
          type: "steps",
          title: "Add songs from iReal Pro",
          items: [
            "On the same page, tap **Several songs from iReal Pro** and type the title in **Search the forum**.",
            "Tap **Search the iReal Pro forum**: the forum opens on that search. Tap a song or a playlist, or paste an irealb:// link into **iReal Pro link** (see [[import-from-ireal-pro]]).",
            "Its whole list shows, and the songs named like your search come ticked. Tick any others you want, then tap the button at the bottom, which counts them.",
            "They come in together as **Learning**, with their chords, key and tempo. A song you already have is left out, and the app says how many.",
          ],
        },
        { type: "note", tone: "tip", text: "If the band already has the song, the page says so under the fields, with **Open it**. If you really want two copies, save it anyway." },
        {
          type: "list",
          title: "Good to know",
          items: [
            "Closing before you save loses nothing you typed: it stays on this device, and **Add song** brings it back, with **Start over** to empty the page. A file you picked is not kept, so the app asks first.",
            "With no signal the song is added on this device and sent later. Its files need a connection: add them when the signal is back. A backing track picked before the signal went isn’t dropped in silence: **Save** asks, **Wait** or **Save without the track**.",
            "Everyone else in the band gets one push. Songs that arrive together are one notice, not one each.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Adds songs straight into the band's repertoire." },
            { role: "member", text: "Sees **Suggest a song** for the band: the song waits for an admin (see [[suggest-a-song]]). In **My songs** a member has this same page, just for themselves (see [[my-songs]])." },
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["tablet", "duoBook", "duoLand"], text: "The page opens beside the Repertoire's list, and **Status & genre** shows without opening **More tools**." },
          ],
        },
      ],
    },
    {
      id: "song-fields",
      title: "Every field of a song",
      summary: "What each field of a song does and where it is in the editor.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["song details", "bpm", "key", "duration", "genre", "recording", "chart", "youtube", "notes", "lyrics"],
      related: ["add-a-song", "transpose-and-tempo", "lyrics-and-chords-format", "play-a-song-recording"],
      body: [
        { type: "p", text: "On the song's page, open **Options** (•••) and tap **Edit song**. The editor has three tabs: **Details**, **Lyrics & chords** and **Chart**. One **Save** saves them all. On a phone, the less common tools wait under **More tools**, at the end of **Details**. **Edit song** opens on the tab you used last on this device, and on **Details** the first time. A button for one thing, such as **Add lyrics**, opens where that thing is." },
        {
          type: "table",
          head: ["Field", "Where", "What it does"],
          rows: [
            ["**Title**", "**Details**", "The song's name. Required."],
            ["**Artist**", "**Details**", "Shown under the title everywhere and used to spot duplicates."],
            ["**Key**", "**Details**", "Picked from the major and minor keys. To move the chords with it, use **Transpose**: see [[transpose-and-tempo]]."],
            ["**BPM**", "**Details**", "The tempo. **Tap** in time with the song to find it; the two buttons beside it halve or double it."],
            ["**Length**", "**Details**", "Minutes and seconds, typed as 3:30 or 330. Used for setlist totals. Left empty, it takes the length of the recording you add."],
            ["The lyrics", "**Details**, **Lyrics & chords**", "**Find lyrics** opens a web search, **Paste lyrics** brings in what you copied. Typed or corrected in **Lyrics & chords**: see [[lyrics-and-chords-format]]."],
            ["The chords", "**Details**, **Lyrics & chords**, **Chart**", "**Import chords** reads a file or what you copied (see [[import-chords-and-lyrics]]). By hand they go on the words or in the bars: see [[chord-editor]]."],
            ["**Recording**", "**Details** › **Files**", "The file **Play** uses: see [[play-a-song-recording]]. On a phone, a link instead of a file is in **More tools**."],
            ["**YouTube video**, **Spotify**", "**Details** › **Files**", "Links the band opens from the song's **Options**."],
            ["**Score**", "**Details** › **Files**", "PDFs or photos, up to 20 MB each. Their pages can follow the song: see [[score-pages]]."],
            ["**Band note**", "**Details**", "Arrangement ideas, key changes. Everyone in the band reads it above the music. In **My songs** it is **Song note**, and only you read it."],
            ["**Track**", "**Details**", "The file to play over, its tempo, sections and lyrics, and the count-in: see [[song-live-settings]]."],
            ["**Status & genre**", "**Details** › **More tools**", "**Learning** or **Ready**, and the genres the library can be filtered by when you build a setlist."],
          ],
        },
        { type: "note", tone: "privacy", text: "Uploaded recordings and scores are stored privately for your band: only band members can open them. Files in **My songs** are only yours." },
      ],
    },
    {
      id: "song-menu-actions",
      title: "The song page: every action",
      summary: "What a song's page shows, where Play and the menu are, and what is in Options.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["song page", "song actions", "song options", "options", "practise", "practice", "ultimate guitar", "mark as ready"],
      related: ["read-a-song", "edit-or-delete-a-song", "play-a-song-recording", "chord-editor"],
      body: [
        { type: "p", text: "Tap a song in the Repertoire: its page opens on the music. The title, the key and the BPM are on top, then the words, the chart or the score. The screen stays on while the page is open." },
        {
          type: "steps",
          title: "Open the menu",
          items: [
            "Tap the page, or the arrow at the bottom right (**Show the menu**). The menu shows at the top and at the bottom, over the words. Tap the page again to hide it.",
            "At the top: **Back**, **My pencil**, **My setup** and **Options** (•••).",
            "At the bottom: **My key**, **Size** and **Count-in**, then **Lyrics**, **Chart** and **Score** (only the ones the song has), **Chords** to show or hide the chords over the words, and **Play**.",
            "Tap **Play**: a count-in, then the song follows its recording or its BPM (see [[play-a-song-recording]]). The menu goes while it plays; the button at the bottom right is **Pause**.",
          ],
        },
        {
          type: "list",
          title: "On the page",
          items: [
            "The band's note shows above the music, whole, and so do your own notes on the whole song. What was noted at rehearsals is there too.",
            "**Who sings what** is under the last line (see [[who-sings-what]]).",
            "Hold a line or a bar to play from there; hold a line to write a note on it.",
            "Nothing to read yet? The page says **No lyrics or chart yet**. The button at the bottom is the next step: **Add lyrics** for admins, **Suggest the lyrics** for members. If the song has something to play, **Play** is at the bottom and that button is on the page. Admins also have **Add a file**.",
          ],
        },
        {
          type: "table",
          head: ["In Options", "What it does", "Who"],
          rows: [
            ["The status, with **Change**", "Pick **Learning** or **Ready**. On a suggested song, picking one approves it for the band.", "Admins"],
            ["**My pencil**", "Writes on the song, as the pencil at the top does: see [[my-pencil]].", "Everyone"],
            ["**Edit song**", "Opens the editor, for the whole band: see [[edit-or-delete-a-song]].", "Admins"],
            ["**Suggest a change**", "Sends the admins a correction, a new key, tempo or length, or a note: see [[suggest-a-change-to-a-song]].", "Members"],
            ["**Make my version**", "Your own version, only you see it. Once you have it, the row reads **Open my version** (see [[my-songs]]).", "Everyone"],
            ["**Notes**", "The band's note (**Everyone in the band**) and yours (**Only you**), each with its button to write it. Only admins change the band's note.", "Everyone"],
            ["**Files**", "The recording, the score, the YouTube video, Spotify and the chords link, each with its button. **Save on this device** keeps the recording for when there is no internet. Admins also have **Add a file**.", "Everyone when there are files, admins always"],
            ["**More**", "**Play from a point**, **Ready to play**, **Open in Ultimate Guitar** and, for admins, **Add to a setlist**, **Copy to my bands** and **Delete** (you can undo for 10 seconds). When something is missing for the stage, **Ready to play** is one of the first rows instead.", "Everyone"],
          ],
        },
        { type: "p", text: "**Copy to my bands** lists the other bands where you are an admin. Lyrics, chords, structure, files, the band's notes and who sings what are copied; your own notes stay on the original song. A band that already has the song says so and can't be picked." },
        {
          type: "devices",
          rows: [
            { devices: ["phone", "duoClosed"], text: "The page fills the screen, and the menu comes with a tap." },
            { devices: ["tablet", "web"], text: "On a wide screen in landscape the page opens beside the list, with its menu always there and a check on the song's row. **Play**, or a tap on the song, gives it the whole window; **Back to the list** brings the list back. In portrait it slides over the list from the right." },
            { devices: ["duoBook", "duoLand"], text: "The page opens on the right page, beside the list, with its menu always there. **Back** is the arrow in the rail." },
          ],
        },
      ],
    },
    {
      id: "edit-or-delete-a-song",
      title: "Edit, approve or delete a song",
      summary: "Change a song's details or status, or remove it from the library.",
      roles: ["admin"],
      kind: "task",
      keywords: ["change song", "update song", "remove song", "song status", "approve song", "editor", "easy", "expert", "song editor"],
      related: ["song-fields", "song-menu-actions", "music-notifications"],
      body: [
        {
          type: "steps",
          title: "Edit a song",
          items: [
            "On the song's page, open the menu, then **Options** (•••), and tap **Edit song**. At the top it says **Editing for the band**, or **Only you** in **My songs**.",
            "Pick a tab: **Details** has the title, the key, the BPM and the files; **Lyrics & chords** has the words with their chords; **Chart** has the song by bars. [[song-fields]] lists every field.",
            "Change what you need. Moving between tabs loses nothing, and in **Lyrics & chords** and **Chart** the arrow at the top undoes the last step.",
            "Tap **Save**, always at the top. You are back on the song, with “Saved for the band”.",
          ],
        },
        {
          type: "p",
          text: "Only the fields you changed are saved, so a bandmate's change to another field at the same time is kept. The rest of the band gets one push, for example “Song updated · Paper Boats” with “Leo M. changed: key, tempo.”",
        },
        {
          type: "list",
          title: "Good to know",
          items: [
            "Close the editor without saving and nothing is lost: your changes stay on this device, and the next time you open it they are back, with **Discard** to drop them. If you picked a file that isn't uploaded yet, the app asks first.",
            "With no signal, **Save** still works: the changes are sent later. A file needs a connection. If the save is refused, the editor stays open with your changes and says “Not saved. Nothing is lost.” With a file picked and no signal, **Save** asks whether to wait or to save without it.",
            "If another admin saved the same song while you were editing, their changes are kept. If you both changed the same thing, the editor asks, for example “Marta changed these notes”: it shows **Yours** and **Marta’s**, then **Keep both** (for band notes: hers, then yours), **Use mine** or **Use Marta’s**. Nothing is lost.",
            "What the screens need is in **Details**: the **Time**, and under **Track** the file, its tempo and the count-in: see [[song-live-settings]].",
          ],
        },
        {
          type: "steps",
          title: "Change a song's status",
          items: [
            "Tap the song, then tap **Options** (•••).",
            "At the top of the list, beside the song's status, tap **Change** and pick **Learning** or **Ready**. On a suggested song, picking one approves it for the band.",
          ],
        },
        {
          type: "steps",
          title: "Delete a song",
          items: [
            "Tap the song, tap **Options** (•••), then **Delete**.",
            "The song leaves the list and **Deleted “…”** shows at the bottom with **Undo** and a 10-second countdown.",
            "Tap **Undo** to bring it back. Once the 10 seconds are up, or you leave the screen, it is deleted.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Deleting a song removes it from every setlist that has it, and its uploaded recording and chart are deleted for good once the 10 seconds are up. If the delete can't go through (no signal), the song comes back and the app says so. A song an upcoming gig plays asks first instead, naming the setlists and gigs that lose it, and that delete can't be undone.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Edits, changes the status of and deletes every band song." },
            { role: "member", text: "Cannot edit or delete band songs: **Suggest a change** sends the correction to the admins (see [[suggest-a-change-to-a-song]]). A copy in **My songs** can be edited freely (see [[my-songs]])." },
          ],
        },
      ],
    },
    {
      id: "my-songs",
      title: "My songs: your own repertoire",
      summary: "Songs and setlists only you see, that follow you in every band, and how to suggest one to a band.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["my songs", "private songs", "own repertoire", "bring songs", "propose a song", "suggest a song", "my version"],
      related: ["repertoire-overview", "edit-or-delete-a-song", "suggest-a-change-to-a-song", "build-a-setlist"],
      body: [
        { type: "p", text: "**My songs** is yours, not a band's. Nobody else sees it, admins included, and it stays the same when you switch band. There you do everything an admin does: add, edit, play, write notes, add files and build setlists." },
        {
          type: "steps",
          title: "Open it and fill it",
          items: [
            "In the Repertoire, tap **My songs** beside the band's name at the top. On a tablet on its side and on a computer, tap the name at the top first, then **My songs**. It is also under **You & settings** on the **Band** page.",
            "Tap **Add song** to write a new one: see [[add-a-song]].",
            "To take songs from a band, tap **Bring from a band** (later it is in **Options**). Pick the band, tick the songs or choose a whole setlist, then bring them in. A song you already have says so and stays as yours.",
            "From a band's song, tap **Options**, then **Make my version**.",
          ],
        },
        {
          type: "steps",
          title: "Give a song to a band",
          items: [
            "Open your song. The line under the title says where it stands, for example **Only you see this song**. Tap it.",
            "Pick the band, add a message if it helps, and suggest it. The band's admins find it under **Suggestions from members**. In a band where you are an admin there is nobody to ask: you add it yourself.",
            "You can keep changing yours while they decide, or tap **Withdraw suggestion**.",
          ],
        },
        {
          type: "table",
          head: ["What the line says", "Meaning"],
          rows: [
            ["**Only you see this song**", "No band has it from you."],
            ["“Changed by you”, with the band's name", "Yours differs from the band's. Suggest your changes, or keep them for you."],
            ["“Waiting for”, with the band's name", "You suggested it; the admins haven't answered yet."],
            ["“Has your version”, with the band's name", "An admin accepted it: the whole band now plays it your way."],
            ["“Changed it”, with the band's name", "The band's song changed after you took it. Tap the line to see what, then take their changes or keep yours, part by part where you both changed it."],
          ],
        },
        {
          type: "list",
          title: "One song, its versions",
          items: [
            "**All** shows every song once, yours and the bands' together: title, artist, then where it is with its key. From there your version opens, if you have one. From a band's name, a setlist or a gig, it is always the band's.",
            "A song with more than one version says which one you are reading, under its title. Tap it to see the others and what differs.",
            "Your version is in another key? The number after it says how many semitones it is from the band's: **D +2**.",
            "Saving your version never changes a band's song. When yours is different, you are asked if the band should have it too: an admin updates it, a member suggests it to the admins. **Only my version** stops the question for that song; **Versions** still has the button.",
            "With no signal the question comes too. Your answer stays on your device and goes when you're back online. If the band's song changed meanwhile, nothing is sent, and you're told.",
            "When you and the band both changed the same part, **Versions** says so. Tap that line to pick one of the two.",
          ],
        },
        {
          type: "list",
          title: "What stays yours",
          items: [
            "A band's recordings and scores aren't copied: they play in **My songs** while you're in that band.",
            "If you leave a band, the songs you took from it stay with you, with their words, chords and notes. Only the band's recordings and scores stop, and you can add your own.",
            "**My songs** is for everyone, with as many songs as you want. The files you add there count in your own storage, not in a band's.",
          ],
        },
        {
          type: "list",
          title: "Good to know",
          items: [
            "The search looks in the band's songs and in yours, and shows them in two groups, so you always know whose song it is. In **All** each song is one row.",
            "In more than one band? Tap a band's name at the top to see its songs, or **All** for every song once, yours and theirs. The rest of the app stays on your current band.",
            "When you take the band's changes, its signs come with its words; when you suggest your version, your own signs stay in your song.",
          ],
        },
        { type: "note", tone: "privacy", text: "A band never sees what is in **My songs**. It sees a song only when you suggest it or add it." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Has the same **My songs** as everyone. Adds a song to their own band without asking." },
            { role: "member", text: "Edits freely in **My songs**, and suggests a song to the band's admins." },
          ],
        },
      ],
    },
    {
      id: "lyrics-and-chords-format",
      title: "How lyrics and chords are written",
      summary: "The band's song format: sections, inline chords, and what the app tidies when you save.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["chordpro", "markdown", "sections", "verse", "chorus", "inline chords", "format", "json"],
      related: ["read-a-song", "chord-editor", "import-chords-and-lyrics", "voice-parts"],
      body: [
        { type: "p", text: "Lyrics are plain text with a few simple marks. The same text holds the words and the chords, so one song serves the singer and the players." },
        {
          type: "list",
          title: "The marks",
          items: [
            "A section starts with a heading line: `# Verse 1` or `[Chorus]`. Coming back to the chorus? `[Chorus]` alone, with no lines under it, is enough: the song’s page shows “Again:” and its first words.",
            "A blank line separates stanzas.",
            "A chord goes in brackets right before the word it falls on: `[Am]word`. On the song's page it shows above that word.",
            "A line of chords only (an intro, a solo) shows as one compact row of chords: `[A] [D] | [E]  x2`. A `|` draws a thin bar line, two spaces leave a wider gap between bars, and `x2` stays as a small note.",
            "`**bold**` and `*italic*` work inside a line.",
            "Voice parts are marks around the words: `{v2}…{/v2}` second voice, `{bv}…{/bv}` backing, `{all}…{/all}` all, `{sp}…{/sp}` spoken. See [[voice-parts]].",
            "JSON also works, for example a list of lines or a list of sections with a name and lines.",
          ],
        },
        {
          type: "list",
          title: "What the app tidies when the song is saved",
          items: [
            "Section names are put in one form: “Rit.” becomes Chorus, “[Strofa 2]” becomes Verse 2. Names in Italian, Spanish, French, German and Portuguese are understood.",
            "Verses without numbers are numbered when there are several.",
            "A line of chords above a line of words (chords-over-lyrics sheets) is merged into inline chords.",
            "A chord standing before a space is attached to the next word.",
          ],
        },
        {
          type: "p",
          text: "Section names are written in English in the text, but each person sees them in their own app language.",
        },
        {
          type: "note",
          tone: "tip",
          text: "If the lyrics can't be drawn, the page says “These lyrics can’t be shown. Check their format in Edit song.”",
        },
      ],
    },
    {
      id: "read-a-song",
      title: "Read lyrics and chords",
      summary: "Read on the song's page: words, chart or score, the size, and your own key.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["lyrics", "chords", "lyrics and chords", "chord chart", "structure", "reader", "text size", "song view", "chart"],
      related: ["lyrics-and-chords-format", "transpose-and-tempo", "my-pencil", "score-pages", "my-notes-and-files", "stage-mode"],
      body: [
        {
          type: "steps",
          items: [
            "In the Repertoire, tap the song: its page opens on the words, the chart or the score.",
            "Tap the page for the menu, then **Lyrics**, **Chart** or **Score** to change view, and **Chords** to show or hide the chords over the words.",
            "**Size** changes the size of the text. **Fit** makes a short song as big as the screen allows; a long one scrolls at your size. Tap a chord, over the words or in the chart, to see its shape on the guitar.",
            "**My key** moves the chords for you only, on this device. The band's song stays in its key.",
          ],
        },
        {
          type: "table",
          head: ["View", "What it shows"],
          rows: [
            ["**Lyrics**", "The words, with their chords above them when **Chords** is on."],
            ["**Chart**", "The chords bar by bar, or each section's chords in boxes."],
            ["**Score**", "The uploaded photo or PDF. If your device can't show a PDF in the page, tap **Open the score**."],
          ],
        },
        {
          type: "list",
          title: "My setup",
          items: [
            "In the menu, tap **My setup**: how you read and listen, only for you. It has **Fit the screen**, **Text size**, **My key**, **Chords**, **Guitar chords**, **Band marks**, **Phrases and rhythm**, **Repeat signs** on a chart, and **Songs open on**. A score in a PDF or photos has **Page size** and **Dark pages**, white on black for the stage. You see only what the song has.",
            "**Songs open on** starts from what you play: the lyrics if you sing, the chart for drums and percussion, else the lyrics. Pick the same other view on a few songs and the page starts there: “Songs now open on Chart”, with **Undo**.",
            "Under it, what you hear and see while the song plays: **Moving highlight**, **Count-in**, **Count-in sound** and **Count-in vibration**. Then your notes: **Add note** and **Add file** (see [[my-notes-and-files]]).",
          ],
        },
        { type: "p", text: "From **To practice**, the song's page opens at once. With no internet it shows the copy kept on this device; if the song isn't kept there, it says so, with **Try again**." },
        {
          type: "devices",
          rows: [
            { devices: ["duoLaptop"], text: "The song fills the top half (the Display) and the menu stays on the bottom half (the Deck)." },
            { devices: ["tablet", "web"], text: "On a wide screen in landscape the page opens beside the Repertoire. **Play**, or a tap on the song, gives it the whole window; **Back to the list** brings the list back." },
            { devices: ["duoBook", "duoLand"], text: "The page opens in the second pane, beside the Repertoire." },
          ],
        },
        { type: "shot", id: "music-reader", caption: "A song's page on the words, with its chords above them." },
      ],
    },
    {
      id: "chart-symbols",
      title: "Chart symbols",
      summary: "What each sign in a chord chart asks you to play, with the order of the bars: repeats, endings, segno, coda and the rest.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["symbols", "signs", "legend", "repeat", "repeat bars", "segno", "coda", "d.c.", "d.s.", "da capo", "dal segno", "fine", "ending", "volta", "fermata", "n.c.", "slash", "time signature", "ritornello"],
      related: ["read-a-song", "import-from-ireal-pro", "chord-editor", "stage-mode"],
      body: [
        {
          type: "p",
          text: "Every chart uses the same signs: on the song's page, in the editor and on the song screen. Under a sign that changes the order, the numbered bars show what you play. To get here from a song, open its chart, then **Options**, **More**, **Chart symbols**.",
        },
        {
          type: "symbols",
          title: "Repeats",
          rows: [
            { symbol: "repeat-start", what: "Repeat start", text: "The part to repeat begins here." },
            { symbol: "repeat-end", what: "Repeat end", text: "Go back to the repeat start and play again; with no start sign, back to the beginning." },
            { symbol: "repeat-times", n: 3, what: "3 times", text: "Play the repeated part 3 times in all." },
            { symbol: "ending", n: 1, what: "1st ending", text: "Play it the first time only." },
            { symbol: "ending", n: 2, what: "2nd ending", text: "The second time, skip the 1st ending and play this one." },
            { symbol: "repeat-bar", what: "Repeat the previous bar", text: "Play the bar before once more." },
            { symbol: "repeat-two-bars", what: "Repeat the previous two bars", text: "Play the two bars before once more." },
          ],
        },
        {
          type: "symbols",
          title: "Jumps in the form",
          rows: [
            { symbol: "segno", what: "Segno", text: "D.S. sends you back to this bar." },
            { symbol: "coda", what: "Coda", text: "After a D.C. or D.S. al Coda, jump from the first coda sign to the second." },
            { symbol: "to-coda", what: "To Coda", text: "After the D.C. or D.S., jump from here to the coda." },
            { symbol: "dc", what: "Da capo", text: "Go back to the start and play to the end." },
            { symbol: "dc-al-coda", what: "Da capo al coda", text: "Go back to the start, then jump at the coda sign." },
            { symbol: "dc-al-fine", what: "Da capo al fine", text: "Go back to the start and stop at Fine." },
            { symbol: "dc-al-ending", n: 2, what: "Da capo to the 2nd ending", text: "Go back to the start and finish with the 2nd ending." },
            { symbol: "ds", what: "Dal segno", text: "Go back to the segno and play to the end." },
            { symbol: "ds-al-coda", what: "Dal segno al coda", text: "Go back to the segno, then jump at the coda sign." },
            { symbol: "ds-al-fine", what: "Dal segno al fine", text: "Go back to the segno and stop at Fine." },
            { symbol: "ds-al-ending", n: 2, what: "Dal segno to the 2nd ending", text: "Go back to the segno and finish with the 2nd ending." },
            { symbol: "fine", what: "Fine", text: "After a D.C. or D.S. al Fine, the song ends here." },
          ],
        },
        {
          type: "symbols",
          title: "In the bar",
          rows: [
            { symbol: "fermata", what: "Fermata", text: "Hold the chord longer than written, then go on with the band." },
            { symbol: "no-chord", what: "No chord", text: "Play no chord here." },
            { symbol: "slash", what: "Same chord, next beat", text: "Play the same chord again on the next beat." },
            { symbol: "break", what: "Break", text: "The band stops here for a moment." },
            { symbol: "on-cue", what: "On cue", text: "Wait for someone in the band to give the sign, then go on." },
          ],
        },
        {
          type: "symbols",
          title: "Parts and bar lines",
          rows: [
            { symbol: "section", name: "A", what: "Section", text: "A new part starts here; Intro and Verse are written as words." },
            { symbol: "time-signature", name: "3/4", what: "Time signature", text: "From this bar on, count this many beats: here, three quarter notes." },
            { symbol: "double-bar", what: "Double bar line", text: "A part ends here." },
            { symbol: "final-bar", what: "Final bar line", text: "The chart ends here." },
            { symbol: "end", what: "End", text: "The song stops here." },
          ],
        },
        {
          type: "list",
          title: "Good to know",
          items: [
            "Screen readers say each sign's name in your language (for example “Repeat the previous bar”).",
            "Words written on a bar that are not a sign (“Solo on AABA”) stay as written.",
            "Charts imported before this update show the signs too. A fermata, slash or two-bar repeat they missed comes back when you import the chart again.",
          ],
        },
      ],
    },
    {
      id: "transpose-and-tempo",
      title: "Transpose a song and find its tempo",
      summary: "Change the key for the whole band or only on your screen, and find the BPM by tapping.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["transpose", "key change", "semitone", "bpm", "tap tempo", "tempo detection"],
      related: ["song-fields", "read-a-song", "stage-click"],
      body: [
        {
          type: "table",
          head: ["Where", "What it changes", "Who"],
          rows: [
            ["**Transpose**, in the song's editor", "The key, the chart and the chords on the words, for everyone, once you save.", "Admins"],
            ["**My key**, on the song's page", "Only what your screen shows, kept on this device. The song stays in its key for the band.", "Everyone"],
            ["**Key in this setlist**", "The key the band plays it in on that setlist only: see [[setlist-key]].", "Admins"],
          ],
        },
        {
          type: "steps",
          title: "Transpose for the whole band",
          items: [
            "On the song's page, open **Options** (•••) and tap **Edit song**. On a phone, open **More tools** at the end of **Details**.",
            "Under **Transpose**, go down or up one semitone at a time. The key and the chords move together.",
            "Tap **Save**. The band is told that the key and the chords changed.",
          ],
        },
        {
          type: "steps",
          title: "Find the BPM",
          items: [
            "In the editor's **Details**, tap **Tap** in time with the song. After two taps the BPM fills in.",
            "If the number is half or double the real tempo, tap **Half** or **Double**.",
          ],
        },
        { type: "p", text: "A recording and no BPM yet? **Find the tempo**, in **Details**, takes it from the recording. For the bars and every speed-up and slow-down, open **Make the words follow**: see [[song-live-settings]]." },
      ],
    },
    {
      id: "chord-editor",
      title: "Edit a song's chords",
      summary: "Put chords on the words with a tap, copy them between sections, and edit the chart bar by bar.",
      roles: ["admin"],
      kind: "task",
      keywords: ["chord editor", "edit chords", "add chord", "move chord", "copy chords", "ireal"],
      related: ["lyrics-and-chords-format", "suggest-a-change-to-a-song", "import-from-ireal-pro", "mark-voice-parts"],
      body: [
        {
          type: "steps",
          title: "On the words",
          items: [
            "On the song's page, open **Options** (•••) and tap **Edit song**, then **Lyrics & chords**.",
            "Tap a word, then **Chord**. Pick one of the song's chords or type a new one. Tap another word to go on, and **Done** to go back to the words.",
            "To change or remove a chord, tap it. To move it, drag it onto another word.",
            "Same chords in the next verse? If a section has none yet, **Copy chords** takes them from another one.",
          ],
        },
        {
          type: "steps",
          title: "Signs for the band",
          items: [
            "In **Lyrics & chords**, tap a word, or a section’s name, then **Signs**, beside **Chord**.",
            "On a word, pick **Stop**, **Hold**, **Build** or **Soft**; on a section, **Drums out**, **Bass only**, **Build** or **Soft**. Or write your own words, such as “drums only”.",
            "A song with a chart has its signs on the bars: tap a bar, then **Signs**. If a part comes back, choose whether the sign is for every time or only the 1st, the 2nd and so on.",
            "The band reads them over the words, on the chart and on the chord boxes, not on a score. Each person can turn them off in **My setup**, with **Band marks**.",
          ],
        },
        {
          type: "steps",
          title: "Chord shapes for guitar",
          items: [
            "Tap **Shapes**, over the words. On a phone you can also tap a chord in **Lyrics & chords**, or its bar in **Chart**, then **Draw its shape**. There is one card for each chord of the song. The arrows go through the shapes the app knows; **Draw** makes your own.",
            "Turn on **Show them in the song** and the whole band sees them with the chords. Off, anyone can still tap a chord, over the words or in the chart, to see its shape.",
            "**Draw** is on every card: tap where the fingers go, and over a string for open or not played. **From fret** moves up the neck. **Use this** keeps your shape.",
          ],
        },
        {
          type: "steps",
          title: "Bar by bar",
          items: [
            "Tap **Chart**. With no chart yet, start **From the chords on the words**, **Write it by hand** or **Import a chart**.",
            "Tap a bar to change its chords, its repeats and what comes after it, to put a sign on it, or to write a rhythm or a short phrase over it. Tap a section's name to rename it, move it, copy it or delete it.",
            "**With repeats** shows the chart short, with its signs; **Every bar** shows it in the order you play it.",
          ],
        },
        {
          type: "steps",
          title: "A rhythm or a phrase",
          items: [
            "In **Chart**, tap a bar, then **Rhythm**: pick one of the **Common rhythms**, or build one with the figures.",
            "For a riff or a short line of notes, tap **Phrase**: say who plays it and how many bars it lasts, then write the notes. A phone has a small piano; on a bigger screen you write on the staff.",
            "The band reads them over the bars. Each person can turn them off in **My setup**, with **Phrases and rhythm**.",
          ],
        },
        {
          type: "list",
          title: "Checks the editor makes",
          items: [
            "**Tidy the format** shows when section names or chords can be tidied up; saving does it too.",
            "The editor says when the chords sound in another key than the song's, with a button to transpose them, and which chords are on the words but not in the chart. If the song has no key and the chords are clear, it asks, for example “Sounds like G. Use it as the key?”: **Use it** sets it, **Not now** leaves it empty.",
          ],
        },
        { type: "p", text: "**Preview** shows how the song will read while you write: in the editor’s place, or beside it on a wide screen. Tap **Save** when you are done: the band gets a push that the chords changed. The arrow at the top undoes the last step." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Edits the band's chords for everyone." },
            { role: "member", text: "Suggests a chord correction with **Suggest a change** (see [[suggest-a-change-to-a-song]]), or edits a copy in **My songs** (see [[my-songs]])." },
          ],
        },
      ],
    },
    // ───────────────────────────── Voice parts ─────────────────────────────
    {
      id: "voice-parts",
      title: "Voice parts in the lyrics",
      summary: "Lead, second voice, backing vocals, all together and spoken lines each have their own look, so every singer finds their part.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["voices", "harmony", "backing vocals", "second voice", "choir", "spoken", "lead vocal", "parts", "bv", "v2"],
      related: ["mark-voice-parts", "who-sings-what", "highlight-my-part", "lyrics-and-chords-format", "stage-mode"],
      body: [
        {
          type: "p",
          text: "When a song has more than one voice, its lyrics can show who sings which words. Each part has its own look, made of a shape and a color, so it reads on a dark stage, in sunlight and for color-blind players.",
        },
        {
          type: "table",
          head: ["Part", "How it looks"],
          rows: [
            ["**Lead**", "Plain text. Lines with no part are the lead."],
            ["**2nd voice**", "A solid colored line under the words."],
            ["**Backing**", "A dashed colored line under the words."],
            ["**All**", "Bold, with a colored line: everyone sings."],
            ["**Spoken**", "A dotted colored line under the words."],
          ],
        },
        {
          type: "list",
          title: "Where you see them",
          items: [
            "On the song's page, on the song screen and on the floor wedge of a dual-screen device.",
            "The parts the song uses are named with who sings each one, for example “Backing · Sam, Alex”: under the last line on the song's page, at the top of the song screen. They show only when the song has parts.",
            "Without signal too: the parts travel with the setlist on your phone ([[live-mode-offline]]).",
            "A rehearsal note on a line names the part, for example “Backing · line 3”.",
          ],
        },
        {
          type: "list",
          title: "How they are written",
          items: [
            "You don't need to type anything: admins mark the parts in the chord editor ([[mark-voice-parts]]).",
            "In the lyrics text, a part is a short mark around the words: `{v2}…{/v2}` second voice, `{bv}…{/bv}` backing, `{all}…{/all}` all, `{sp}…{/sp}` spoken. The lead has no mark.",
            "For example `{bv}(ooh, [Am]yeah){/bv}` is a backing line with a chord on “yeah”.",
            "A part covers a whole line or a few words of it, never more than one line. The app tidies the marks when the song is saved.",
            "Your notes and rehearsal notes stay on their line when parts are added.",
          ],
        },
        { type: "shot", id: "voice-parts-stage", caption: "A song with voice parts on the song screen: the legend at the top, the second voice on a solid line and the backing on a dashed one." },
      ],
    },
    {
      id: "mark-voice-parts",
      title: "Mark who sings which line",
      summary: "In the song's editor, select a line or a few words and pick Lead, 2nd voice, Backing, All or Spoken.",
      roles: ["admin"],
      kind: "task",
      keywords: ["voice picker", "mark backing vocals", "harmony", "second voice", "edit parts", "voice"],
      related: ["voice-parts", "chord-editor", "who-sings-what"],
      body: [
        {
          type: "steps",
          items: [
            "On the song's page, open **Options** (•••) and tap **Edit song**, then **Lyrics & chords**.",
            "Select the words of one voice. For a whole line on a phone, tap in it and then **Mark**, over the keys; from a section's name, **Mark** takes the whole section.",
            "Tap the voice. The words take its look at once. **Lead** takes a mark away.",
            "Tap **Save**.",
          ],
        },
        { type: "p", text: "In the lyrics, a line all in brackets, like “(ooh, yeah)”, looks like backing vocals, and one that starts with “All:” looks like everyone together. The editor says how many it found: **Mark the voice parts** marks them, **Not now** leaves the lyrics as they are." },
        {
          type: "list",
          title: "Names and colors",
          items: [
            "**Name the styles** gives **2nd voice**, **Backing**, **All** and **Spoken** the names you want for this song, for example “Theo and Sam”. Everyone sees them.",
            "Give a color to the words you select, to one chord or to all the chords, and, in **Name the styles**, to each style.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Marks the parts for the whole band." },
            { role: "member", text: "Sees the parts. To ask for a change, uses **Suggest a change** (see [[suggest-a-change-to-a-song]])." },
          ],
        },
        { type: "shot", id: "voice-picker", caption: "Marking who sings: the words selected, then the five voices." },
      ],
    },
    {
      id: "who-sings-what",
      title: "Say who sings what",
      summary: "Give each singer a color, their part and the lines they sing, for every gig or only for one setlist.",
      roles: ["admin"],
      kind: "task",
      keywords: ["assign singers", "vocal parts", "harmony singers", "sub singer", "who sings", "singers", "singer colors", "add a voice", "harmony above"],
      related: ["voice-parts", "highlight-my-part", "mark-voice-parts"],
      body: [
        {
          type: "steps",
          items: [
            "Open the song's page and tap **Who sings what**, under the last line of the lyrics. On the song screen it is at the top, once the song has voice parts or singers.",
            "Each singer has a row in their own color, for example “Lena P. · Lead” or “Sam O. · Backing”.",
            "To add a singer, tap **Add a voice**, tap a member, type their part in **Their part**, for example “Harmony above”, and tap **Add**. A song can have as many voices as it needs.",
            "Tap a name, then tap the parts they sing under it and the lyric lines they sing: each line you tap takes that singer's color. Tap a line again to take it back.",
            "In a song opened from a gig's setlist, or on the song screen, **This gig only** is already picked: **Save** changes only this gig, for example when a sub sings. Pick **Every gig** to change who usually sings the song.",
            "Tap **Save**.",
          ],
        },
        {
          type: "list",
          items: [
            "The first time, the singers are filled in from each member's instrument: “Backing vocals” goes to Backing, “Lead vocals” to Lead. Change what you need and save.",
            "A line you don't give to anyone goes to the singers of its part. Lines everyone sings show Everyone.",
            "To take a singer off, tap the cross beside their name.",
            "To go back to the song's own parts on a gig, open **This gig only** and tap **Use the song’s parts**.",
            "A song that has its own singers for the gig says **Singers for this gig** over the words, when you open it from that gig's setlist.",
            "In the lyrics, each line shows its singer's name in their color, and each singer can keep only their own lines bright ([[highlight-my-part]]).",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Says who sings what, for the song or for one gig." },
            { role: "member", text: "Sees the names on the song's page and next to each line. Can't change them." },
          ],
        },
        { type: "shot", id: "who-sings-what", caption: "Who sings what on a gig: Every gig or This gig only, each singer in their own color, and Add a voice." },
      ],
    },
    {
      id: "highlight-my-part",
      title: "See only your part",
      summary: "Choose Everyone to see every line alike, or My part to keep your lines bright and dim the others a little, on your own device.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["my part", "everyone", "dim", "highlight", "singer", "backing singer", "dimmed lines"],
      related: ["voice-parts", "who-sings-what"],
      body: [
        {
          type: "steps",
          items: [
            "Open a song with voice parts, on its page or on the song screen.",
            "**My part**, over the words, is on: your lines stay bright and the others are dimmed a little.",
            "The first time, a hint says “Lines you don’t sing are dimmed. Tap Everyone to see them all.” Tap **Close**.",
            "To see every line the same, tap **Everyone**. Tap **My part** to dim the others again.",
          ],
        },
        {
          type: "list",
          items: [
            "Your part comes from **Who sings what**. If nothing is set there, it comes from your instrument in the band: with “Backing vocals” you see Backing highlighted.",
            "Once the song says who sings what, each line starts with its singer's name in their color, with **Everyone** and with **My part**.",
            "Lines everyone sings (**All**) always stay bright.",
            "**Everyone** and **My part** show only when you sing in the song. Your choice is kept on this device and applies to every song.",
          ],
        },
      ],
    },
    {
      id: "import-chords-and-lyrics",
      title: "Import chords and lyrics into a song",
      summary: "Paste the lyrics, or import a file or an iReal Pro link: the editor shows what is inside and you take what you want.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["import lyrics", "paste lyrics", "chordpro", "musicxml", "lrc", "timed lyrics", "chord chart", "file import"],
      related: ["import-from-ireal-pro", "open-a-chart-from-another-app", "lyrics-and-chords-format"],
      body: [
        {
          type: "steps",
          title: "Find and paste the lyrics",
          items: [
            "In the editor's **Details**, tap **Find lyrics**: a web search opens with the title and the artist already in it. It needs signal.",
            "Copy the words, come back and tap **Paste lyrics**. The app reads the clipboard only on that tap.",
            "Check the preview, then tap **Use these lyrics**. If the song already has lyrics, the preview says these replace them.",
          ],
        },
        { type: "p", text: "**Lyrics & chords** has the same two buttons, **Find** and **Paste**, for lyrics with their chords." },
        {
          type: "steps",
          title: "Import a file or a link",
          items: [
            "In **Lyrics & chords**, tap **Import**. In **Details** the button is **Import chords**, and in **Chart**, with no chart yet, **Import a chart**.",
            "**Choose a file**: MusicXML, ChordPro, text, a PDF or a photo. Or paste chords over the words, or an iReal Pro link, and tap **Read**.",
            "**What’s inside** lists what was found, each with its switch: the lyrics and chords, the chart, the score, the recording. Each one says if it replaces what the song has or keeps it.",
            "Tap **Add**, then **Save**.",
          ],
        },
        {
          type: "list",
          title: "Good to know",
          items: [
            "When pasting, empty lines separate sections; chords above the words or in [brackets] stay with them. Words with no section names are split into verses, pre-choruses and choruses.",
            "What the page left around the words (credits, links, buttons) is taken out, and the preview says what.",
            "A .lrc file also has a time for each line, for one recording: import it from **Lyrics & chords**. The lines then light up by themselves. The times need the song's BPM: if it's missing, the app asks for it.",
            "From iReal Pro on your device: Share › Export › MusicXML, save it to Files, then **Choose a file**.",
          ],
        },
        { type: "note", tone: "privacy", text: "Only your band sees the lyrics and charts you import. Import only what you have the right to use." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Imports into any song of the band." },
            { role: "member", text: "Imports into the songs of **My songs**. For a band's song, uses **Suggest a change** (see [[suggest-a-change-to-a-song]])." },
          ],
        },
      ],
    },
    {
      id: "import-from-ireal-pro",
      title: "Import a chord chart from iReal Pro",
      summary: "Search the iReal Pro forum for your song and bring a song's or a playlist's chords, form, key and tempo into BandWith.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["ireal", "ireal pro", "irealb", "chord chart", "playlist", "forum", "search the forum"],
      related: ["import-chords-and-lyrics", "read-a-song", "chord-editor"],
      body: [
        {
          type: "steps",
          title: "Into one song",
          items: [
            "In the song's editor, open **Import chords** in **Details**, then **Look for it in the iReal Pro forum**.",
            "Check the title and tap **Search the iReal Pro forum**. The forum opens on that search: tap a song, and its chords come straight back.",
            "Check **What’s inside**, tap **Add**, then **Save**.",
          ],
        },
        {
          type: "steps",
          title: "Several songs at once",
          items: [
            "In **Add song**, tap **Several songs from iReal Pro** and search the forum.",
            "A playlist opens as its whole list. The songs named like your search come ticked: tick others, or type in **Find a song** to narrow a long list.",
            "Tap the button at the bottom: it says how many songs come in.",
          ],
        },
        { type: "p", text: "You can also paste an irealb:// link into **iReal Pro link**, in both places." },
        { type: "p", text: "What comes in: the chords and the form (sections, bars, repeats), with the key, the style, the tempo and the time signature. No melody and no lyrics." },
        { type: "note", tone: "tip", text: "If your browser blocks the forum window, allow pop-ups for BandWith and try again." },
        {
          type: "devices",
          rows: [
            { devices: ["web"], text: "The forum opens in a window beside the app. Drag a song's link from it onto the box, or copy the link and tap **Paste link**." },
          ],
        },
      ],
    },
    {
      id: "open-a-chart-from-another-app",
      title: "Open a MusicXML chart from another app",
      summary: "Send a MusicXML file to BandWith and attach its chord chart to a song.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["open in", "share sheet", "musicxml", "received file", "attach chart"],
      related: ["import-chords-and-lyrics", "suggest-a-change-to-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "In another app (for example iReal Pro or Files), share or open a MusicXML file with BandWith.",
            "BandWith opens a **Received file** sheet. Admins see **Attach the chord chart**; members see **Suggest the chord chart**.",
            "Pick the song it belongs to. Use **Find a song** to search. A song that already has a chart says it will be replaced.",
            "Tap **Open chords** to check it, or **Done**.",
          ],
        },
        {
          type: "list",
          items: [
            "For a new song, add the song first. Then, in its editor, tap **Import chords** in **Details**: the file is there, with its name and **Opened with BandWith**. Tap it, check **What’s inside**, tap **Add**, then **Save**.",
            "Tap **Discard the file** if you don't want it.",
            "A score with lyrics but no chord symbols gives no chart; to use its lyrics, import the file in **Lyrics & chords** (see [[import-chords-and-lyrics]]).",
            "If your songs can't load, the sheet says “Couldn’t load your songs” with **Try again**. It never tells you the repertoire is empty when it just couldn't read it.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "The chart is attached to the band song at once." },
            { role: "member", text: "The chart goes to the admin as a suggestion. The band's song stays the same until they accept it." },
          ],
        },
        { type: "devices", rows: [{ devices: ["web"], text: "Not available: receiving files from other apps works in the phone and tablet apps." }] },
      ],
    },
    {
      id: "import-a-song-list",
      title: "Import a song list",
      summary: "Add many songs at once from a CSV or text file, or pick songs from our list as you type.",
      roles: ["admin"],
      kind: "task",
      keywords: ["csv", "excel", "spreadsheet", "bulk import", "txt", "numbers", "google sheets", "suggestions", "delete songs", "bulk delete", "undo import"],
      related: ["add-a-song", "repertoire-overview"],
      body: [
        {
          type: "steps",
          items: [
            "In the Repertoire, on **Songs**, tap **Options** (•••) at the top, then **Import song list**. With an empty library you can also tap **Import list (CSV/TXT)**.",
            "Pick a .csv, .tsv or .txt file, up to 2 MB.",
            "A preview lists the songs found, all ticked. Above it: how many lines were left out (single letters, headings like “Set 1”; blank lines are not counted) and how many songs are already in your library. Untick the ones you don't want, then tap **Add** (it shows how many songs are ticked). **Cancel** adds nothing. If adding them fails, the preview stays with your ticks, says it couldn't import, and offers **Try again**. **Try again** never adds the same songs twice.",
            "Changed your mind? Tap **Undo** on the line that confirms the import: it removes the songs you just added.",
          ],
        },
        {
          type: "list",
          title: "What the file can look like",
          items: [
            "A spreadsheet saved as CSV (Excel, Numbers, Google Sheets) with a header row. Columns that are read: title (or song, name, track), artist (or band, performer), key, bpm (or tempo), duration (or length, time; m:ss or seconds) and genre.",
            "A plain list typed in Notes: one song per line, as “Title - Artist”, “Title – Artist”, “Title, Artist” or just “Title”. Numbered lines, bullets and blank lines are fine. A line is never split into words.",
            "Up to 2000 songs per file.",
          ],
        },
        {
          type: "p",
          text: "A song already in the library is left out: same title and artist, or same title when the line has no artist. If almost every line is a single word, the preview warns you that the text may be broken across lines. Imported songs are added as **Learning**, so the band can check them; switch on **Ready to play** in the preview to add them as **Ready**.",
        },
        {
          type: "steps",
          title: "Pick from our song list",
          items: [
            "In **Add song**, type a few letters of the title or the artist: songs from our list show up under the field.",
            "Tap one to fill in the title, artist, genre and duration. Nothing goes into your library until you add the song.",
          ],
        },
        {
          type: "steps",
          title: "Delete many songs at once",
          items: [
            "In the Repertoire, on **Songs**, tap **Options** (•••), then **Delete songs**.",
            "Tick the songs, or tap **Select all**. Then tap **Delete** (it shows how many songs are ticked) and confirm. Their recordings and files go too, and this can't be undone.",
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Importing a song list is admin-only: it goes straight into the band's library. Members suggest songs one at a time, and an admin reviews each one.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Sees **Import song list** and **Delete songs**." },
            { role: "member", text: "Sees them only in **My songs**, for a list of their own." },
          ],
        },
      ],
    },
    {
      id: "play-a-song-recording",
      title: "Play a recording, open a score or a link",
      summary: "Play a song on its page, with a count-in and a moving highlight, and open its files.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["play", "audio", "mini player", "recording", "spotify", "youtube", "pdf chart"],
      related: ["song-menu-actions", "song-fields", "read-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "Open the song and tap the page: **Play** is at the bottom. On a phone, the round button on a song's row plays it from the list.",
            "The count-in shows how it is counted, then the song starts: the line and the chord being played light up, and the page scrolls with them. **Moving highlight** in **My setup** turns that off.",
            "To start from somewhere else, hold a line or a bar, or tap **Options**, **More**, **Play from a point**.",
            "**Pause** is at the bottom right of the words. A tap on the page only shows or hides the menu: **Stop** is there, and goes back to the start.",
          ],
        },
        {
          type: "list",
          title: "What you hear",
          items: [
            "With more than one source, **Listen** in the menu switches between them: **Recording**, **Backing track**, **YouTube**, **Spotify** or **No sound**.",
            "**No sound** follows the BPM, with the count-in. The YouTube video and Spotify play in their own player; the highlight doesn't follow them.",
            "A Dropbox share link plays like an uploaded file, and so does a Google Drive one in the phone and tablet apps, not in a browser. A OneDrive link may not play, and the app says how to share it.",
            "To play the recording with no internet, tap **Save on this device** under **Options**, **Files**, or **Download audio** on a setlist for all its songs.",
          ],
        },
        { type: "p", text: "Under **Options**, **Files**, a YouTube, Spotify or chords link opens inside the app on a phone or tablet, and in a new tab on a computer. The music stays with its page: go elsewhere in the app and it stops, with **Resume** offered for a few seconds. It keeps playing with the phone locked or another app in front." },
        { type: "note", tone: "tip", text: "If nothing opens, the app says “Could not open this song. Check its recording or links.” If a link fails in the player, **Open the link** opens it elsewhere." },
      ],
    },
    {
      id: "my-notes-and-files",
      title: "My notes and files on a song",
      summary: "Add private notes on a song, a line, a word or a chord, and keep your own files, seen by nobody else.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["personal notes", "private notes", "my notes", "annotations", "my files", "own recording"],
      related: ["read-a-song", "stage-mode", "suggest-a-change-to-a-song"],
      body: [
        {
          type: "note",
          tone: "privacy",
          text: "Your notes and files are yours only: nobody else in the band sees them, admins included. The band's song doesn't change for the others.",
        },
        {
          type: "steps",
          title: "Add a note",
          items: [
            "Open the song's page or the song screen. Hold a line, or a bar of the chart, for half a second, then tap **Note for me**.",
            "Or tap **Add note**: in **My setup**, in the song's menu (on the song screen the button is **Note**). **My notes** turn on by themselves; the first time a sheet explains what they are: tap **Continue**.",
            "A bar at the bottom of the screen says **Tap the line for your note**: tap the line you want, or **Whole song** for a note on the whole song. **Cancel** stops.",
            "While you lead a song, holding a line asks to move the band instead: tap **Options**, then **Note**.",
            "The same menu copies the words: **Copy line** or **Copy all lyrics** (with My notes on, holding a line opens this menu instead of selecting the text).",
            "For a line, choose what the note is on: **Whole line**, one of its words, or one of its chords.",
            "Type in **My note** and tap **Save note**.",
            "**Note saved on “…”** tells you where it went.",
          ],
        },
        {
          type: "list",
          items: [
            "Your notes show under their line, highlighted. Notes on the whole song show above the lyrics.",
            "Tap a note to change it or tap **Delete note**: it leaves at once, with **Note deleted** and **Undo** for 10 seconds. Closing a note with changed words asks “Save your changes?” first.",
            "While you pick the line for a new note, Back (or Esc) stops the picking only: the lyrics stay open.",
            "A note stays on its line even when an admin edits the chords or moves sections. If its line is no longer in the song, it moves to the top so it isn't lost.",
            "Turn **My notes** off to hide them, for example on stage. The switch is kept on this device.",
          ],
        },
        {
          type: "steps",
          title: "Add your own file",
          items: [
            "With **My notes** on, tap **Add file** and pick a recording or a score.",
            "It shows as a chip under the bar. Tap it to open it; tap its X and confirm to remove it.",
          ],
        },
        {
          type: "p",
          text: "To share a note with the band, tap **Suggest to the band** in the note sheet. It goes to the admin as a suggestion, with the line it was on.",
        },
        {
          type: "devices",
          rows: [{ devices: ["phone", "phoneLand", "duoClosed"], text: "On the song screen the bar shows **Note** and an icon for **Add file**, so it stays on one row above the lyrics." }],
        },
      ],
    },
    {
      id: "my-pencil",
      title: "Write on a song with my pencil",
      summary: "Mark a breath, a hold, a word to remember, or draw by hand on the words or the chart: for yourself, or, if you are an admin, for the whole band.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["pencil", "write on the song", "highlight", "marker", "breath mark", "draw", "annotations", "my marks", "eraser", "band marks", "for the band"],
      related: ["read-a-song", "my-notes-and-files", "chord-editor"],
      body: [
        { type: "note", tone: "privacy", text: "What you write for yourself is only yours: nobody else in the band sees it, admins included. An admin can also write **For the band**: everyone in it sees those marks, in blue, and only admins change them." },
        {
          type: "steps",
          items: [
            "On the song's page, tap **My pencil** at the top. If the song is playing, it stops.",
            "Pick a tool at the bottom of the screen, then tap a word or a bar. With **Marker**, **Circle**, **Louder** and **Softer** you can also pull over several.",
            "**Text** writes a word or two where you tap; pull them to move them. **Draw** draws with one finger, and two fingers move the page.",
            "**Eraser** rubs out: tap a mark, or pull over several. **Undo** takes back the last step.",
            "Admins: choose **For the band** (blue) or **Only me** (pink) under the line of help. It opens on **For the band**. **Eraser** and **Undo** touch only the chosen ones.",
            "Tap **Done** to put the pencil away.",
          ],
        },
        {
          type: "list",
          title: "Good to know",
          items: [
            "The marker is **Yellow**, **Blue** or **Violet**. **Breath** is there if you sing; everyone else has **Stop** in its place.",
            "When an admin corrects the words, your marks stay on theirs. If a word or a bar is gone, the pencil says how many marks were on it, with **Rub out**.",
            "Your marks are in your account: you find them on your other devices, and with no signal. While you play you read them; turning **My notes** off hides them.",
            "What the band wrote shows in blue, with a blue line under its highlighter. You write your own over it, and can't move or erase it. **Band marks** in **My setup** hides it.",
            "More to say? A longer text goes on in a note: see [[my-notes-and-files]].",
            "The pages of a PDF or photos take the pencil too: tap **Score** first. A mark stays on its page, also when an admin changes the order. If the page is taken away, the pencil says how many marks were on it.",
          ],
        },
      ],
    },
    {
      id: "score-pages",
      title: "A score's pages, and pages that follow the song",
      summary: "Add a PDF or photos and put the pages in order. When the song also has its words or chart in BandWith, the pages can move with it.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["pdf", "score", "sheet music", "pages", "photos", "page order", "follow play", "turn pages", "rotate"],
      related: ["read-a-song", "edit-or-delete-a-song", "play-a-song-recording"],
      body: [
        {
          type: "steps",
          title: "Add the pages",
          items: [
            "On the song's page, open **Options** (•••) and tap **Edit song**, then **Details**. Under **Files**, tap **Score** and pick a PDF or photos, up to 20 MB each.",
            "**Add pages**, at the end of the row, adds more: up to 40 in a song.",
            "Tap a page for **Turn right**, **Move before**, **Move after** or **Remove page**. A photo also has **Whiter paper**, which takes the shadows away; **Photo as taken** goes back.",
            "To change the order, hold a page and drag it to its new place.",
            "Tap **Save**.",
          ],
        },
        {
          type: "steps",
          title: "Make them follow the song",
          items: [
            "Check that the song has its words or chart in BandWith, with its sections: they are what moves the pages. With only a PDF or photos, **Follow Play** isn't there: the pages stay still and you scroll them. **Add lyrics & chords**, under the pages, is the way to add them.",
            "Under the pages, tap **Follow Play**: **Where each part starts** opens.",
            "Tap the page where the part it names begins. It then asks for the next one.",
            "A part that comes back is read in the same place. Tap the page only if it's written again.",
            "Tap **Done**, then **Save**.",
          ],
        },
        {
          type: "list",
          title: "While you read",
          items: [
            "When you tap **Play** on the song's page, the part being played lights up and the page moves to it.",
            "Two fingers make the pages larger.",
            "“These pages stay still while it plays.” means nobody has shown where the parts start: admins have **Show where each part starts** beside it.",
            "Pages that stay still are scrolled with a finger. A pedal or a keyboard (arrow keys, Page Up, Page Down) turns them too; past the last one, the screen goes to the next song. While the song plays, whoever leads keeps the pedal down to change song.",
            "For a PDF, **Open PDF** opens the file outside the page.",
          ],
        },
        { type: "p", text: "Admins do this for the band. On your own song in [[my-songs]], you do it for yourself." },
      ],
    },

    // ───────────────────────────── Suggestions ─────────────────────────────
    {
      id: "suggest-a-song",
      title: "Suggest a new song",
      summary: "Suggest a song for the repertoire; an admin approves or rejects it.",
      roles: ["member"],
      kind: "task",
      keywords: ["propose song", "suggest song", "song request", "new song idea"],
      related: ["add-a-song", "my-song-suggestions", "review-song-suggestions"],
      body: [
        {
          type: "steps",
          items: [
            "In the Repertoire, on **Songs**, tap **Suggest**.",
            "Type the **Song title \\*** (the only required field) and the **Original artist**. To let the band hear it, paste one link in **Link (YouTube, Spotify or a recording)**.",
            "Tap **Suggest**. The sheet closes and the song's page opens.",
          ],
        },
        {
          type: "list",
          title: "What happens next",
          items: [
            "The song appears in the Repertoire with a **Suggested** tag, for everyone in the band.",
            "The band's admins get a push: “Song suggested · …”. Several songs suggested within a minute send one push.",
            "When an admin approves it, it moves to **Learning** and you get a push. If it's rejected, the song and its files are deleted, and you get a push with the admin's reason if they gave one.",
          ],
        },
        {
          type: "p",
          text: "The sheet says it: “The admins see your suggestion and add it to the band’s songs.” For a song already in the library, send lyrics, chords or a new key with [[suggest-a-change-to-a-song]].",
        },
      ],
    },
    {
      id: "suggest-a-change-to-a-song",
      title: "Suggest a change to a song",
      summary: "Send the admin a correction to the lyrics or chords, a new key, tempo or length, or a note for the whole band.",
      roles: ["member"],
      kind: "task",
      keywords: ["correction", "fix lyrics", "fix chords", "note for band", "propose change"],
      related: ["my-song-suggestions", "review-song-suggestions", "my-notes-and-files"],
      body: [
        {
          type: "steps",
          items: [
            "In the Repertoire, tap the song, open the menu, then **Options** and **Suggest a change**. The song opens in the editor as it is now, with **Your suggestion** under its title.",
            "In **Lyrics & chords**, tap a word, then **Chord**, and pick the chord. The words and the sections change there too, as in [[chord-editor]].",
            "In **Chart**, change the bars. A suggestion can change the band’s chart, not take it away.",
            "In **Details**, set a new **Key**, **BPM** or **Length**. There is also a **Note for the whole band** and, if it helps, a **Message for the admins (optional)**.",
            "Tap **Send to the admins** (**Send** on a phone). The app says “Sent. The band’s song changes when the admins accept it.”",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "The band's song stays the same for everyone until the admin accepts your suggestion.",
        },
        {
          type: "p",
          text: "Who sings each line is only shown here: “To change who sings a line, write it in the message for the admins.” Recordings, score pages and colors can’t go in a suggestion either.",
        },
        {
          type: "p",
          text: "Leave without sending and the app keeps a draft on this device: “Draft kept. Not sent yet.” It is back the next time you suggest a change to that song, with **Discard** to throw it away. Discarded by mistake? **Bring back** is there until you leave the editor. If the band changed the song since, the app says so: sent like this, your version takes the place of the new one.",
        },
        {
          type: "p",
          text: "You can also start from one of your notes: open it and tap **Suggest to the band**. The note is sent with the line it was on.",
        },
        {
          type: "p",
          text: "The words and the chart arrive as one suggestion; a new key, tempo and length as another; the note as its own. The admins get a push named after the kind: “Lyrics correction · …”, “Chords correction · …” or “Note for the band · …”.",
        },
      ],
    },
    {
      id: "my-song-suggestions",
      title: "Follow or withdraw your suggestions",
      summary: "See which of your suggestions wait, which were accepted, and take one back.",
      roles: ["member"],
      kind: "task",
      keywords: ["my suggestions", "withdraw", "suggestion status", "pending"],
      related: ["suggest-a-song", "suggest-a-change-to-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "In the Repertoire, on **Songs**, tap **My suggestions**. Its line says how many wait for the admin. The song’s page shows it too, with **Your suggestion is waiting**: tap it to open the suggestion.",
            "**Waiting** lists the ones still open; **Reviewed** lists the rest with their outcome.",
            "Tap one to see it. **Changes**, **Before** and **After** show the difference; a reviewed one shows the admin's reason if they gave one.",
            "To take a waiting suggestion back, tap **Withdraw suggestion**, then **Withdraw suggestion** again to confirm, or **Keep it**. You are back where you were, and it stays under **Reviewed** as **Withdrawn**.",
          ],
        },
        {
          type: "table",
          head: ["Tag", "Meaning"],
          rows: [
            ["**Waiting**", "Not reviewed yet."],
            ["**Accepted**", "Applied as you sent it."],
            ["**Accepted with changes**", "The admin applied it with their own edits."],
            ["**Not accepted**", "Rejected."],
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Withdrawing a suggested new song deletes the song and the files you attached. The admins no longer see it.",
        },
      ],
    },
    {
      id: "review-song-suggestions",
      title: "Review members' suggestions",
      summary: "Accept, accept with changes or reject what members suggest, with an optional reason.",
      roles: ["admin"],
      kind: "task",
      keywords: ["review", "approve", "reject", "suggestions from members", "moderate"],
      related: ["suggest-a-change-to-a-song", "suggest-a-song", "edit-or-delete-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "In the Repertoire, on **Songs**, tap **Suggestions from members** (it shows “… to review”). You can also tap the push you received.",
            "On **Waiting**, tap a suggestion. It says who suggested it and when, with their message.",
            "Look at **Changes**: the song as it reads, with what is new marked and what goes struck through, and the bars that change on the chart. **Before** and **After** show each version whole. For a new song, a list shows what it has, to check before you decide: **Lyrics**, **Chord chart** and **Chart** each open with **Open**, and **Recording** plays with **Play 2:58** (its length).",
            "Optionally write a **Reason (optional, … will see it)**.",
            "Tap **Accept**, **Accept with changes** or **Reject**. The app says what happened (“Accepted. The whole band has it now.”) and takes you back where you were.",
          ],
        },
        {
          type: "table",
          head: ["Button", "What happens"],
          rows: [
            ["**Accept**", "The change is applied to the band song. A new song moves to Learning."],
            ["**Accept with changes**", "The suggestion opens in the song’s editor: correct the words, the chords or the chart, then tap **Accept with these changes** (**Accept** on a phone); going **Back** with edits asks **Keep your edits?**, with **Keep** and **Discard**. A note opens as text. For a new song, the **Song info** sheet opens: change what you need and tap **Save**, and the song is accepted as you edited it."],
            ["**Reject**", "Nothing changes. A suggested new song is deleted, with its files."],
          ],
        },
        {
          type: "list",
          items: [
            "The member gets a push with the outcome and your reason.",
            "If the song changed after the suggestion, the screen warns that you are comparing with its current version. If someone saved the song after you opened the suggestion, accepting a change to the lyrics or chords accepts nothing: **The song changed meanwhile** shows both versions. Tap **Keep it** (the suggestion stays waiting) or **Use the suggestion** (**Use your version** when you were accepting with changes). If the band changed the chart after the suggestion was sent, **Accept** opens **The band’s chart changed** first, with the same choice: using the suggestion replaces the whole chart.",
            "A note for the band is added to the song's notes. A new key, tempo or length shows its values, and **Accept** sets them on the song. For a new tempo on a song with a tempo map or a recording, the button is **Apply in Song info** and the line above it says why: it opens **Song info** with the new values, to check them, and saving there accepts it.",
            "Timed lines keep their times when you accept new words; if some need a new tap, the app names them, to do in **Track**. Who sings each line stays as the band has it. With a member’s own version of a song a changed line can lose its singer: the screen says so before you accept.",
            "A suggestion that includes a chord chart also replaces the song's chart.",
            "Reviewed suggestions stay on **Reviewed**. A long list shows the newest first: tap **Load older suggestions** at the bottom for the rest.",
            "While the list loads, it says so. If it can't load, it says “Couldn’t load the suggestions” with **Try again**, never that there is nothing to review.",
            "A song a member suggests the band practices opens **Ask to practice**, already filled in: **Send**, or **Not now**. See [[stage-mode]].",
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["tablet", "duoBook", "duoLand"], text: "Suggestions open in the second pane, beside the Repertoire." }],
        },
        { type: "shot", id: "music-suggestions", caption: "A lyrics correction with Changes, Before and After, and the review buttons." },
      ],
    },

    // ───────────────────────────── Setlists ─────────────────────────────
    {
      id: "build-a-setlist",
      title: "Build a setlist",
      summary: "Create a setlist in the Repertoire, add songs to each set, put them in order and save.",
      roles: ["admin"],
      kind: "task",
      keywords: ["new setlist", "create setlist", "set list", "running order", "playlist"],
      related: ["setlists-and-sets", "setlist-key", "attach-a-setlist-to-a-gig", "edit-a-gig-setlist", "music-notifications"],
      body: [
        {
          type: "steps",
          items: [
            "In the Repertoire, tap **Setlists**, then **New setlist**.",
            "Type a **Setlist name \\***, for example Jazz night 1st set, and tap **Create setlist**.",
            "The new setlist opens, with the song picker on top.",
            "Search, or tap a genre chip to filter, tick the songs, then tap **Add**. To add more later, open the setlist, tap **Edit**, then **Add songs**. For one song, the short way is on its page: **Options**, **More**, **Add to a setlist**. It goes at the end of the last set.",
            "For a second set, tap **New set**: Set 2 is made and **Add songs** opens for it. Each set then has its own **Add songs to Set …** under its songs.",
            "To move a song, long-press it and drag it within its set. To move it to another set, tap :move: on its row and pick the set. Tap X on a row to remove it.",
            "Change the **Setlist name** at the top if you want.",
            "Tap **Save**: it is off until something changes. The setlist then opens on its own page, with **Play**.",
          ],
        },
        {
          type: "list",
          title: "What the editor shows",
          items: [
            "**Setlist order (… songs)** with the **Total** running time.",
            "With more than one set, each set is a block: **Set 1**, **Set 2**… with its songs and time, and its own **Add songs to Set …**.",
            "A set's ••• button (**Set … options**) has **Move set up**, **Move set down** and **Remove set**. Removing a set takes its songs out of the setlist; they stay in the library.",
            "How many songs have no duration: add one with Edit for an exact total.",
          ],
        },
        {
          type: "p",
          text: "After you save, the band's active members get one push with what changed, for example “Setlist updated · Rooftop set” and “Leo M.: 2 songs moved, 1 added.” A rename is mentioned only when no song changed.",
        },
        { type: "p", text: "To run through it, open the setlist and tap **Play setlist**: each song's page opens in turn, and the next song starts by itself. In the setlist's **Options**, **Next song starts by itself** turns that off, for that setlist only. A song with a backing track has its own choice too: the arrow beside its key says the next song starts by itself, the pause that it waits for you. Or tap one song: its page opens with the song before and the one after at the bottom, and a swipe changes song. Everyone in the band can do it (see [[read-a-song]])." },
        { type: "p", text: "You can also start on bandwith.fun, with the free setlist maker: tap **Bring it to BandWith** there. With a new account, its songs are in your repertoire and the setlist is ready once the band is created. With an account you already have, the app shows **Your setlist is here**: add it to your band there (you need to be its admin), or **Not now** and find it later in Songs & setlists." },
        {
          type: "note",
          tone: "tip",
          text: "Leaving the editor with changes not saved asks “Save the setlist changes?” with **Save**, **Discard** and **Keep editing**.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Creates, edits, renames and deletes setlists." },
            { role: "member", text: "Opens setlists read-only: the order, sets, keys and running time, **Play setlist**, and **Export setlist as PDF** under **Options**. No Edit, no Save." },
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["tablet", "duoBook", "duoLand"], text: "The setlist opens in the second pane, beside the list of setlists." }],
        },
        { type: "shot", id: "music-setlist-editor", caption: "The setlist editor, set by set, each with its own Add songs." },
      ],
    },
    {
      id: "setlist-key",
      title: "Play a song in another key in one setlist",
      summary: "A setlist can have its own key for a song. The song, and the other setlists, stay as they are.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["setlist key", "other key", "key only here", "transpose one setlist"],
      related: ["build-a-setlist", "transpose-and-tempo", "setlists-and-sets"],
      body: [
        {
          type: "steps",
          items: [
            "Open the setlist, in the Repertoire or from its gig. Each song's key is at the end of its row.",
            "Tap the key. **Key in this setlist** opens: − and + move it a semitone at a time.",
            "Tap **Done**. The new key is saved for the whole band, in this setlist only. When you change it from a gig, the sheet says how many other gigs or rehearsals still to come use this setlist: they get the key too.",
          ],
        },
        {
          type: "list",
          items: [
            "The row shows the new key and, right after it, how many semitones it is from the song's own: **D +2**. So do the song's page, the song screen, rehearsals and the setlist's PDF. Opened from this setlist, at a gig or a rehearsal, the song shows its chords in that key.",
            "To go back to the song's own key, open the sheet again: a button under the key does it in one tap.",
            "Your own key (**My key**) counts from the key the setlist plays it in, and is still only yours.",
            "A recording and a score in PDF or photos can’t change key. A backing track of up to 7 minutes changes key with the song once you have said which key the file is in (**Track**, **Sound**, **This file is in**); until then it stays too. The sheet says what stays.",
          ],
        },
        { type: "note", tone: "warning", text: "**Members need BandWith 2.0 or later to see this key.** An older app still shows the song's own key." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Changes the key of any song in the band's setlists." },
            { role: "member", text: "Sees the key each song is played in. Can't change it." },
          ],
        },
      ],
    },
    {
      id: "setlists-and-sets",
      title: "Setlists, sets and saved setlists",
      summary: "How setlists, the sets inside them and saved setlists relate to gigs.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["sets", "set 1", "set 2", "template", "saved setlist", "gig setlist", "spares", "set name", "encore"],
      related: ["build-a-setlist", "attach-a-setlist-to-a-gig", "edit-a-gig-setlist"],
      body: [
        { type: "p", text: "A setlist is an ordered list of band songs, split into sets (Set 1, Set 2…), for example before and after a break. A song is in a setlist once." },
        {
          type: "list",
          items: [
            "Sets work the same in the Repertoire, the gig form and the gig overview: each set is a block with its own **Add songs to Set …**, and **New set** under the last one makes the next set.",
            "To move a song to another set, tap :move: on its row and pick the set, or **New set** to give it a set of its own at the end. Adding it from another set's **Add songs to Set …** moves it too: songs in another set show **In Set …**, and once ticked **Moves from Set …**.",
            "A set's ••• button moves it up or down or removes it. Sets are numbered in order; a set with no songs is not saved.",
            "The same ••• button has **Name this set**: the whole band reads the name.",
            "**Add spares**, next to **New set**, makes **Spares**: songs kept for when there is time. They are marked **+**, are not in the song count or in the total, and Play setlist and Live stop before them. Tap one to play it; **Next** takes you back to where the setlist was.",
            "Every setlist in the Repertoire is a saved setlist. A gig offers them under **Start from a saved setlist** (**Replace with a saved setlist** once the gig has songs): first the ones made in the Repertoire, then **From other gigs**.",
            "When you load a saved setlist into a gig, the gig gets its own copy, named after the gig (for example “Rooftop Session setlist”). Changing the gig's setlist later doesn't change the one you loaded from.",
            "Every gig setlist also appears in the Repertoire under **Setlists**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Writes setlists everywhere: in the Repertoire, the gig form, the gig overview and the song screen." },
            { role: "member", text: "Reads every setlist of the band. Setlists are admin-only to edit." },
          ],
        },
      ],
    },
    {
      id: "attach-a-setlist-to-a-gig",
      title: "Attach a setlist to a gig",
      summary: "Add songs or a saved setlist while creating or editing a gig.",
      roles: ["admin"],
      kind: "task",
      keywords: ["assign setlist", "gig songs", "saved setlist", "new set", "event setlist", "template"],
      related: ["edit-a-gig-setlist", "setlists-and-sets", "create-a-gig"],
      body: [
        {
          type: "steps",
          items: [
            "Create a gig (see [[create-a-gig]]). For a gig you already have, open it and use its **SETLIST** section instead, which works the same way.",
            "In a new gig, tap **Setlist** under **Add only if you need it**.",
            "To start from a saved setlist, tap **Start from a saved setlist** and pick one. Once there are songs, the same button reads **Replace with a saved setlist**.",
            "To add songs, tap **Add songs**, tick them, then tap **Add**. A song that isn't in the library yet: type its title and tap **Add “…” as a new song**.",
            "For another set, tap **New set**: **Add songs** opens for it. Each set has its own **Add songs to Set …**; its ••• button moves or removes it.",
            "Save the gig.",
          ],
        },
        {
          type: "p",
          text: "The gig gets its own setlist, named after the gig. When you edit a gig, the setlist it has is updated and the lineup gets one push with what changed. **Remove setlist**, under **Edit**, takes it off the gig; it stays in **Setlists**, with its songs. It needs a connection.",
        },
        {
          type: "note",
          tone: "tip",
          text: "If the gig has no setlist, its overview says **NO SETLIST ASSIGNED**; admins can add songs right there (see [[edit-a-gig-setlist]]).",
        },
      ],
    },
    {
      id: "edit-a-gig-setlist",
      title: "Edit a gig's setlist",
      summary: "Reorder, add and remove songs from the gig's overview, without opening the edit form.",
      roles: ["admin"],
      kind: "task",
      keywords: ["reorder songs", "gig overview", "new set", "move song to another set", "drag songs"],
      related: ["attach-a-setlist-to-a-gig", "music-notifications", "gig-workspace"],
      body: [
        {
          type: "steps",
          items: [
            "Open an upcoming gig. The **SETLIST** section of the overview previews it: the song count by the title and the first songs (with sets, each set's name, its count and its first songs).",
            "Tap **EDIT** next to **SETLIST**. The setlist opens in a sheet.",
            "To move a song within its set, long-press it and drag it. With a keyboard, focus its grip and use the up and down arrows. To move it to another set, tap :move: on its row and pick the set.",
            "To remove a song, tap its X (**Remove song**).",
            "To add songs, tap **Add songs** under the set (**Add songs to Set …** when there are several). Tick the songs, then tap **Add**. Songs already in that set show **In set**; songs in another set show **In Set …** and move here when ticked.",
            "For another set, tap **New set** under the last one. A set's ••• button has **Move set up**, **Move set down** and **Remove set**.",
            "Tap **Save** in the **Unsaved changes** bar, or **Cancel** to drop the changes.",
          ],
        },
        {
          type: "list",
          items: [
            "Nothing is written until you tap **Save**. Then the gig's lineup (everyone not declined) gets one push, for example “Setlist updated · Rooftop Session” and “Leo M.: 1 song moved, 1 added.”",
            "A gig with no setlist yet gets one when you save, named after the gig.",
            "Leaving the gig with changes not saved asks “Save the setlist changes?”.",
            "**+ … more songs** under the preview, or **See songs** when they are all there, opens the whole setlist to read, like in **Setlists**, with **Play setlist** and **Edit** at the bottom. **Options** (•••) at the top has **New rehearsal**, with the same songs, and **Export setlist as PDF**. With nothing changed, **Done** goes back from **Edit** to reading.",
            "The overview never edits the setlist itself: no grips and no X there. A quote's page has no setlist section; a rehearsal’s songs open with **EDIT** next to their title, like **SONGS FOR TOMORROW**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Edits the setlist of band gigs with **EDIT** next to **SETLIST**." },
            { role: "member", text: "Sees the first songs in the overview and the whole setlist with **+ … more songs** or **See songs**. There they have **Play setlist** and, under **Options**, **Export setlist as PDF**, but no Edit. With no setlist, the sheet says “The band admin has not attached a setlist yet.”" },
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["tablet", "web"], text: "On a wide screen the gig page has its own **SETLIST** tab next to **OVERVIEW**, **RIDER & STAGE** and **MONEY**. It opens to read, with **Play setlist** and, for admins, **Edit** next to the title. **Edit** opens the editor right there: drag, remove and add songs, then **Save**. With nothing changed, **Done** goes back." }],
        },
      ],
    },
    {
      id: "export-a-setlist-pdf",
      title: "Export a setlist as PDF",
      summary: "Make a PDF of a setlist to print or send.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["pdf", "print setlist", "share setlist", "download"],
      related: ["build-a-setlist"],
      body: [
        {
          type: "steps",
          items: [
            "In the Repertoire, tap **Setlists** and open a setlist. Or open it from a gig: **+ … more songs** or **See songs** under its preview or, on a wide screen, the **SETLIST** tab.",
            "Tap **Options** (•••) at the top right, then **Export setlist as PDF**.",
            "On a phone, pick where to send it in the share sheet. On the web, the PDF downloads.",
          ],
        },
        { type: "p", text: "The PDF has the band name, the setlist name and each song with artist, key, BPM, duration and set. From a gig, the gig and its date are under the setlist's name." },
        { type: "p", text: "In the Repertoire, **Export setlist as PDF** is grayed out while the setlist is empty." },
      ],
    },
    {
      id: "delete-a-setlist",
      title: "Delete a setlist",
      summary: "Remove a setlist; the songs stay in the library.",
      roles: ["admin"],
      kind: "task",
      keywords: ["remove setlist", "delete set list"],
      related: ["build-a-setlist"],
      body: [
        {
          type: "steps",
          items: [
            "In the Repertoire, tap **Setlists** and open the setlist.",
            "Tap **Options** (•••) at the top right, then **Delete setlist**.",
            "The setlist leaves the list and **Undo** shows at the bottom for 10 seconds.",
            "Tap **Undo** to bring it back; after that it is deleted.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Gigs that use the setlist lose it once it is deleted. The songs stay in your library. A setlist attached to an upcoming gig asks first instead, naming the gigs, and that delete can't be undone.",
        },
      ],
    },
    {
      id: "music-notifications",
      title: "Notifications about songs and setlists",
      summary: "Who is told what when songs, setlists and suggestions change.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["push", "notification", "setlist updated", "song updated", "alert"],
      related: ["build-a-setlist", "edit-a-gig-setlist", "review-song-suggestions", "notifications-inbox"],
      body: [
        {
          type: "table",
          head: ["Change", "Who hears", "How"],
          rows: [
            ["A gig's setlist saved (overview or gig form)", "The gig's lineup, except who saved", "One push: “Setlist updated · <gig>” with “2 songs moved, 1 added”"],
            ["A setlist saved in the Repertoire", "The band's active members, except who saved", "One push: “Setlist updated · <setlist>”, or that it was renamed"],
            ["A song edited (form or chord editor)", "The band's active members, except who saved", "One push: “Song updated · <song>” with the fields changed"],
            ["New songs in the band, added, imported or suggested and accepted", "The band's active members, except who added or suggested them", "One push for all that arrive together, a couple of minutes after the last one"],
            ["A song suggested or a change suggested", "The band's active admins", "Push"],
            ["A suggestion reviewed", "The member who suggested it", "Push, with the reason"],
            ["Setlist reordered while playing", "The gig's lineup, except who moved the songs", "One push: “Setlist updated · <gig>”, as for a save in the overview"],
          ],
        },
        { type: "p", text: "Texts are written in each person's own app language." },
        {
          type: "p",
          text: "An open gig reloads its setlist as soon as an admin changes it, so members see the new order without refreshing.",
        },
      ],
    },
    {
      id: "music-what-members-can-do",
      title: "What admins, members and subs can do with songs and setlists",
      summary: "One table of who can read and who can change repertoire, setlists and the song screen.",
      roles: ["admin", "member", "deputy"],
      kind: "reference",
      keywords: ["permissions", "member rights", "admin only", "read only", "privacy"],
      related: ["repertoire-overview", "suggest-a-change-to-a-song", "stage-mode", "who-sees-what"],
      body: [
        {
          type: "table",
          head: ["Action", "Admin", "Member"],
          rows: [
            ["Read every song, lyrics, chords and files", "Yes", "Yes"],
            ["Add a song to the library", "Yes, as Learning or Ready", "Suggests it, as Suggested"],
            ["Edit, transpose for the band, edit chords, delete a song", "Yes", "No: suggests a change"],
            ["Import a song list", "Yes", "No"],
            ["Review suggestions", "Yes, all of the band's", "Sees only their own"],
            ["My notes and my files", "Own only", "Own only"],
            ["Read setlists and export them as PDF", "Yes", "Yes"],
            ["Create, edit, reorder, delete setlists", "Yes", "No"],
            ["Tap Live on a gig, or Rehearse on a rehearsal", "Yes, as leader", "Yes, as follower"],
            ["Move the band's current song, reorder on stage, start the band's beat light", "Yes", "No: steps and runs the beat light on their own phone only"],
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Admins don't see members' notes or files. Members see only their own suggestions; admins see all of them.",
        },
        {
          type: "roles",
          rows: [
            { role: "deputy", text: "A sub is not a band member: no Repertoire and no song screen. Their sub gigs show the date, times, venue, role and fee offered and, once booked, the gig’s setlist and the songs of its rehearsals. Beside each key they read how many semitones it is from the song’s own, where the band plays it in another." },
          ],
        },
      ],
    },

    // ───────────────────────────── Stage ─────────────────────────────
    {
      id: "stage-mode",
      title: "The song screen",
      summary: "A black, glanceable screen for playing: the current song's lyrics or chords, the setlist and, on gig day, the run of show. It works at gigs and at rehearsals.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["stage", "gig day", "live", "run of show", "go live", "performance mode", "rehearsal", "Live", "rehearsal live", "big chords", "lyrics only", "full screen", "options", "ask to practice", "homework"],
      related: ["live-lock", "lead-stage-mode", "follow-in-stage-mode", "stage-manager", "stage-click", "stage-bluetooth-sync", "live-mode-offline", "voice-parts", "stage-mode-on-devices"],
      body: [
        {
          type: "steps",
          title: "Open the song screen",
          items: [
            "On the day of the gig, open it and tap the big **Live** button at the bottom, or **Live** at the top right when the button at the bottom says something else. Before that day the button at the top says **Practice**: tap **Options** (•••), then **Live**.",
            "Or, on Home on the day of the gig, tap **Live** on the **Next up** card.",
            "At a rehearsal the button is **Rehearse**, from half an hour before it or once somebody starts it, and it opens the same screen. Before that the button says **Practice**: for **Rehearse**, tap **Options** (•••).",
            "To leave, tap X (**Exit Live**) at the top right, or **Exit Live** in **Options**. At a rehearsal it says **Exit rehearsal**.",
          ],
        },
        {
          type: "list",
          title: "What is on the screen",
          items: [
            "The screen opens on the current song. A strip at the top shows who leads, the song’s place in the setlist and its title, the key and the BPM, then **Next** with the next song’s title, or **Last song**.",
            "The song fills the middle, in the view you picked. It follows the band as the song changes.",
            "At the bottom are **Prev**, **Next** and, between them, a button that changes with your role. The admin who leads sees **Play** (in a rehearsal, then **Pause**), or **Leading** on a song with no BPM, with **Stop** always beside it. A member sees **Following**, **Back now** or **Follow**.",
            "Two round buttons are on the strip: **Options**, with everything you don't need on every beat, and X (**Exit Live**, or **Exit rehearsal**).",
            "Swiping the song sideways also goes to the next or the previous song; arrow keys and Page Up/Down do too, for page-turner pedals. While the song plays or is paused, the leader’s pedal moves the whole band by section instead. To go to another song with a pedal while this one plays, keep it down: a single press never does.",
          ],
        },
        {
          type: "list",
          title: "The setlist and the run of show",
          items: [
            "Tap the strip to open the setlist. It shows **Live · …** with the date, the gig title, venue and city (at a rehearsal, **Rehearsal · …**).",
            "The run of show: Load-in, Soundcheck, Show and End with their times, on the clock of your language (in English, “9 PM”). The next one is highlighted as **Next · …**; past ones fade.",
            "The **Setlist**: each song has its number and title, under it the artist and the key with its semitones, and the length at the right. The current song is highlighted, the next one says **Up next**. Songs skipped tonight are crossed out. Only the playback device has a **Play** on each row (see [[stage-manager]]).",
            "The buttons at the bottom are the song's own, in the same place. **Beat light** and **Count-in** are in **Options**.",
            "To go back to the song, tap the **Song** tab, beside **Setlist**.",
            "On a screen at least 1000 px wide on its side, and on a dual-screen device open like a book, the setlist stays in a column beside the song instead. Tap a song there to go to it. A phone on its side has the strip only.",
          ],
        },
        {
          type: "list",
          title: "In Options",
          items: [
            "The song's view: **Lyrics**, **Lyrics & chords**, **Chord chart**, **Score** or **Big chords**. Only the views the song has are offered. The song's page has **Lyrics**, **Chart** and **Score** instead, with a **Chords** switch for the chords over the words. **Big chords** shows only the chord to play now and the next one, very large, on a song with chords and a BPM.",
            "**Text size**: − and + make the song's text smaller or bigger.",
            "**My key**: − and + move the chords a semitone, only for you.",
            "**Moving highlight**: while the band plays, the chord to play now and the line being sung light up. It is on to start with; turn it off to hide it on this device (see [[follow-the-tempo]]).",
            "**Beat light** and **Count-in**, under **For rehearsals** (see [[stage-click]] and [[count-in]]).",
            "**Stop the song for everyone**, shown while a song or a count-in runs, for who leads: one tap stops it, if holding **Stop** is hard.",
            "**My notes** shows your private notes over the band's version.",
            "**Full screen** gives the song the whole screen: the phone's status bar goes and, in a browser, the browser's own bars where it allows it. The strip and the buttons stay.",
            "**Exit Live** (at a rehearsal, **Exit rehearsal**) closes the song screen.",
          ],
        },
        {
          type: "list",
          title: "At a rehearsal",
          items: [
            "The same screen, with the rehearsal's title and date in the setlist.",
            "The setlist is the rehearsal’s songs, in their order. With none picked it says “No songs picked for this rehearsal yet.”",
            "Lyrics, chords, **My key**, text size, the beat light and **My notes** work as on a gig.",
            "The admin leads and members follow, over the internet and over Bluetooth, as on a gig. Everyone on the rehearsal can open it.",
            "No run of show (no load-in, soundcheck, show or end times) and no **Skip a song**.",
          ],
        },
        { type: "shot", id: "music-song-only", caption: "The song screen on a song: the strip at the top, the song with its chords, and Prev, the middle button and Next at the bottom." },
        { type: "shot", id: "music-rehearsal-live", caption: "The song screen at a rehearsal: the rehearsal’s songs and the current song's chords, with no run of show." },
        {
          type: "list",
          title: "The rehearsal timer",
          items: [
            "The admin taps **Start rehearsal** on the song screen. The clock runs for the whole band: members see it but don't control it.",
            "**Pause timer** stops the clock (a break doesn't count) and **Resume timer** goes on; the song has its own **Pause**. **End** asks first: **Keep going** or **End now**.",
            "At the end everyone sees the **Rehearsal summary**: the time rehearsed without breaks, and the songs played (each song on screen while the clock ran counts once). The admin can still **Resume rehearsal**.",
            "The session is saved: closing the screen or restarting the app keeps it, and the rehearsal's page shows it under **REHEARSAL SESSION**. A recurring rehearsal has one session per date.",
            "Without internet the admin's clock keeps going and is saved when back online. On a dual-screen phone folded like a laptop, the floor screen shows the clock and the admin's **Pause timer** / **Resume timer** and **End rehearsal** (it asks: **End rehearsal?**, **Keep going** or **End now**). A card over the buttons says the next song. Once the rehearsal ended, **Summary** brings the summary back, and it always comes up over the song screen.",
          ],
        },
        {
          type: "list",
          title: "Rehearsal notes",
          items: [
            "While you play, tap **Mark** when something needs work: it keeps the song playing and the minute, and you go on playing.",
            "At the pause (or in the summary) tap **To write** and **Write** each mark: pick what to work on (**Tempo**, **Key**, **Ending**, **Solo**, **Review**, **Nailed it**, or **Repeat a section** when the song has a structure), add a few words, and say **Who it’s for**.",
            "Any note on a song can say **Where in the song**: a section and, if you want, one of its lines (**Line (optional)**).",
            "On the song screen you can also hold a line of the lyrics and tap **Note for the band**: the note opens already on that song, section and line. While you lead a song, holding a line asks to move the band instead: tap **Notes**, then **New note**.",
            "Admins write for the whole band or for any member; members write for the band or for themselves. The whole band reads every note.",
            "Whoever a note is for taps **Mark practiced** after working on it; an admin taps **Done** when the band has it (the author can too, on a note to members).",
            "**Edit** opens the note; **Delete** removes it for the band with **Note deleted** and **Undo** for 10 seconds. Closing it with changes asks “Save your changes?” first.",
            "The rehearsal's page lists the notes under **REHEARSAL NOTES**, by song. Notes reach the other phones that are playing at once; without internet they wait on the phone and go when back online. On a dual-screen phone folded like a laptop, the floor screen has a notes pad: **Mark**, a preset in one tap, or **Write…**.",
          ],
        },
        {
          type: "list",
          title: "Ask to practice a song",
          items: [
            "On a song's page, an admin opens **Options** and taps **Ask to practice**: **The whole band** or only some people, and a few words if you want. **Send**, and each of them gets a notification that opens the song.",
            "A member finds **Ask to practice** there too, and picks who it is for. **Only me** puts the song in their own **To practice**, and nobody else sees it. **The band** sends the idea to the admins.",
            "Admins find the idea in the Repertoire, in **Suggestions from members**; no phone rings for it. A tap opens the ask already filled in, with the whole band and the member's words: **Send**, or **Not now**. The ask then says whose idea it was.",
            "The song waits in their **To practice**, on Home and in the Repertoire. On its page, one line in the menu says who asks and what for: a tap on the song hides it with the rest of the menu, another tap brings it back.",
            "**Mark practiced** takes it off the list. Open **Ask to practice** again to see who practiced it and who has **Not yet**; asking again starts over for the people you pick.",
            "It needs no rehearsal and no setlist. Without internet it waits on your device and goes when you're back online.",
          ],
        },
        {
          type: "list",
          title: "To practice, and the next rehearsal",
          items: [
            "On Home, the Your turn list has each song with open notes for you or the band (**To practice**), newest rehearsal first; its button opens the song's page. **To practice** · **See all** under the list opens the **To practice** page (also from the Repertoire and the song's page), where you tap **Mark practiced** on a note for you. On a dual-screen phone folded like a laptop, the songs are in **Your turn** on the desk.",
            "On the **To practice** page, tap the crossed-out eye on a song to **Hide from Home**. It waits under **Hidden**; **Show on Home** brings it back. Only you see this, on all your devices, and a new note on the song shows it on Home again.",
            "The song's page shows **From rehearsals** above the song, under the band's note. A **Tempo** or **Key** note that names the value (for example “Tempo: 96” or “Key: Bb”) gets a button: admins **Set on the song: …** (it says **Saved: …** and the song shows the new value at once), members **Suggest to the band**.",
            "On the next rehearsal's page, the open notes from earlier rehearsals are right under their song. Admins tap **Done** when the band has it, and the note closes for everyone. On the song screen, a badge on the song opens the same notes, under **From last time**.",
            "When an admin creates a rehearsal, **From open rehearsal notes** offers the songs with open notes, one tap each to add them. A new rehearsal poll picks them in advance; remove the ones you don't need.",
            "When a rehearsal ends, everyone with songs to practice gets one push with them (“To practice: …”), in their own language; whoever ended it sees the summary instead. **Push notifications**, under **Band** › **You & settings** › **Notifications**, turns it off.",
          ],
        },
        {
          type: "list",
          title: "Good to know",
          items: [
            "The song screen opens for upcoming band gigs (**Live**) and upcoming band rehearsals (**Rehearse**); not for quotes, past events or personal gigs.",
            "The screen stays awake while the song screen is open.",
            "A setlist with no lyrics and no chord charts has no song to open on: the screen shows the run of show and the setlist, with **Full screen** and X (**Exit Live**, or **Exit rehearsal**) at the top right. **Exit full screen** or Back leaves the full screen.",
            "With no setlist, it says “No setlist attached to this gig.”",
            "In the phone and tablet apps, the setlists of your next 7 days stay on the device, so you can play without signal. See [[live-mode-offline]].",
            "On the web nothing is downloaded by itself, but a gig you opened while online is kept: it opens from that copy with no signal. A score over 5 MB waits until you tap **Download for offline** on the gig’s page.",
            "Without internet and no copy on the device, it says “Offline: the setlist couldn’t be loaded.” with **Try again**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Leads: starts each song with **Play**, moves the band’s current song, reorders the setlist by holding and dragging a song, skips a song tonight and starts the band’s beat light. See [[lead-stage-mode]]." },
            { role: "member", text: "Follows the leader, looks at another song for a moment, or stays on their own. See [[follow-in-stage-mode]]." },
            { role: "deputy", text: "No song screen for subs: once booked, they only read the setlist of that gig and the songs of its rehearsals." },
          ],
        },
        { type: "shot", id: "music-stage", caption: "The setlist in Live on gig day, with each song's key and Prev / Next." },
      ],
    },
    {
      "id": "live-lock",
      "title": "The lock in Live",
      "summary": "After a minute without a touch Live locks: the music stays open, money, chats and the rest of the app ask for the device’s own unlock.",
      "roles": [
        "admin",
        "member"
      ],
      "kind": "reference",
      "keywords": [
        "lock",
        "locked",
        "unlock",
        "BandWith is locked",
        "Guided Access",
        "music stand",
        "privacy",
        "All songs"
      ],
      "related": [
        "stage-mode",
        "live-mode-offline"
      ],
      "body": [
        {
          "type": "p",
          "text": "Live keeps the screen on, so a phone or tablet on a music stand stays open. That is why BandWith locks everything beyond Live by itself."
        },
        {
          "type": "list",
          "title": "What locks, and when",
          "items": [
            "While Live or a rehearsal is on screen, one minute without a touch locks it. **Locked** shows on the screen. The music never stops, and the song and your place don’t change.",
            "Money, chats, gigs, settings and every other page ask for the unlock. So do notifications, links, adding or removing files and **Suggest to the band**.",
            "On phones and tablets with a code, a fingerprint or a face set. A device with nothing to unlock with, a computer and the web version don’t lock."
          ]
        },
        {
          "type": "list",
          "title": "What stays open",
          "items": [
            "Live: Play and Stop, the previous and next song, the setlist, skipping and reordering, the text size. Your notes on the song can be read; writing or changing one asks for the unlock. When the band counts in, plays or moves to another song, Live comes back by itself.",
            "**All songs**, at the foot of the setlist: the band’s repertoire, to read and play. There is no editing there, and your notes, files and **My songs** are not shown.",
            "What the leader sends to everybody keeps arriving."
          ]
        },
        {
          "type": "steps",
          "title": "Unlock",
          "items": [
            "Ask for anything beyond Live, for example tap **Exit Live**. **BandWith is locked** comes up.",
            "Tap **Unlock** and use Face ID, Touch ID, your fingerprint or the device’s code. What you asked for opens.",
            "Or tap **Back to Live**. With no touch for 30 seconds it goes back by itself."
          ]
        },
        {
          "type": "p",
          "text": "Closing the app or restarting the device does not remove the lock. Live comes back by itself while that night is still on. Once the gig or rehearsal is over, was deleted or canceled, or nobody touched it for six hours, **BandWith is locked** offers **Unlock** only, and then Home."
        },
        {
          "type": "list",
          "title": "Keep the rest of the device locked",
          "items": [
            "iPhone and iPad, Guided Access: Open Settings, then Accessibility, then Guided Access. Turn it on. Tap Passcode Settings and set a code. You can add Face ID. Open BandWith, click the side button three times and tap Start. With a Home button, use that one; on a tablet, the top button. To leave, click it three times again and use that code.",
            "Android, app pinning: Open Settings, search for App pinning and turn it on. If it offers to ask for the PIN before unpinning, turn that on too. Open BandWith, then the recent apps. Tap the BandWith icon, then Pin. To leave, swipe up and hold, or hold Back and Recents together. Then enter your code. The names change a little from one device to another."
          ]
        },
        {
          "type": "note",
          "tone": "warning",
          "text": "BandWith can lock its own pages only. It can’t block the Home gesture, the other apps or the notification panel, and it can’t turn on the system’s own lock on an app or see whether it is on. Without that lock, whoever holds the device can leave BandWith."
        }
      ]
    },
    {
      id: "lead-stage-mode",
      title: "Lead the band",
      summary: "As admin, start each song with Play, move the band to another song, change the order and skip a song tonight.",
      roles: ["admin"],
      kind: "task",
      keywords: ["leader", "play", "next song", "reorder live", "drag", "strike", "skip a song", "remove a song tonight", "band follows", "live sync", "sync here", "undo"],
      related: ["stage-mode", "follow-in-stage-mode", "count-in", "follow-the-tempo", "stage-click", "stage-bluetooth-sync"],
      body: [
        {
          type: "steps",
          items: [
            "Open **Live** on the gig (at a rehearsal, **Rehearse**). It opens on the first song, or on the song where you were if you closed the screen tonight: **Start from the top** takes the band back to the first one. Your middle button at the bottom says **Play**.",
            "Tap **Next** or **Prev**, or swipe the song sideways, to move the band to the next or the previous song. After a swipe, **Moved the band to … · Undo** shows for 3 seconds. While a song is playing, a swipe doesn't move the band. While a song is playing, hold the button for half a second to change song: a tap only says **Hold to change song**.",
            "Tap **Play** to start the song: every phone counts in, then follows the song from bar 1. To stop it for everyone, hold **Stop**, beside the middle button; during the count-in a tap is enough (see [[count-in]] and [[follow-the-tempo]]).",
            "In a rehearsal the middle button becomes **Pause** while the song plays. It stops the song for everyone, the playback audio too, and keeps the line lit: members read **Paused**. **Resume** counts the band in and goes on from the start of that bar, written under the button (“Chorus · Bar 2”); **From the top** starts again from bar 1. To resume from another place, hold that line and tap **Yes, from here**. A section on **Hold** goes on repeating after **Resume**. Another song, or closing the screen, forgets the pause. A gig has **Stop** only.",
            "To jump to any song, tap the strip at the top to open the setlist and tap the song (**Go to …**).",
            "To change the order, hold a song in the setlist until it lifts, drag it to its new place and let go. A quick swipe still scrolls the list, and a tap still makes the song current.",
            "To skip a song tonight, tap **Skip a song** above the setlist, then **Skip** next to the song. The title is crossed out and **Prev** / **Next** jump over it. **Bring back** next to it puts it back. After either one, **Undo** stays on the screen for 8 seconds.",
          ],
        },
        {
          type: "table",
          head: ["Status in the setlist", "Meaning"],
          rows: [
            ["**Live**", "You are leading: over the internet or, with no internet, over Bluetooth (phone and tablet apps)."],
            ["**Offline**", "No internet and no Bluetooth: nothing reaches the band right now."],
            ["**Saving…**, **Saved**, **Not saved**", "After a drag: the new order is saved shortly after your last move. **Saved** shows for a moment, then the status returns."],
          ],
        },
        {
          type: "list",
          items: [
            "A song with no BPM can't be counted in: the button says **Leading** and the band still follows you from song to song.",
            "With no internet, a line on the song screen says who is linked to you over Bluetooth: **1 phone connected to you**, **3 phones connected to you**, or **No phones connected yet: ask the band to join**. While the internet works this line doesn't show.",
            "Members who open the song screen later catch up on the current song.",
            "A new order applies to everyone, also members who are on their own, and is saved to the gig's setlist. The gig behind the song screen shows it at once.",
            "Closing the screen saves a move still waiting for its save.",
            "Closing the screen also ends a count-in, the beat light and a song you started with **Play**, on every phone, over the internet and over Bluetooth.",
            "If several admins lead at once, the newest move wins.",
            "Skipping a song is for tonight only: the gig’s setlist keeps it. Members following you see it crossed out and skip it too, over the internet or Bluetooth. Your phone remembers it for that gig if you close the screen and open it again.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Keep your phone unlocked: the song screen stays awake, and a locked leader's phone stops the band's sync.",
        },
      ],
    },
    {
      id: "follow-in-stage-mode",
      title: "Follow the leader",
      summary: "As a member, let the admin's phone turn your songs, look at another song for a moment, or stay on your own.",
      roles: ["member"],
      kind: "task",
      keywords: ["follow", "following", "back now", "stay here", "looking", "on your own", "sync", "same song"],
      related: ["stage-mode", "lead-stage-mode", "stage-bluetooth-sync"],
      body: [
        {
          type: "steps",
          items: [
            "Open **Live** on the gig (at a rehearsal, **Rehearse**). You follow the leader: the middle button at the bottom says **Following**. Until the leader is there it says **Waiting for the leader**.",
            "Your current song, lyrics and chords change when the admin moves on. While the band plays, the highlight moves with the music.",
            "To look at another song, tap **Prev** or **Next**, swipe the song sideways, or tap the strip and pick a song. The strip says **Looking** and the button says **Back now**, with the seconds left under it.",
            "After 8 seconds your screen goes back to the leader's song by itself. Every touch starts the 8 seconds again. Tap **Back now** to go back at once.",
            "To stay on your own, tap **Stay here** on the strip while you look, or tap **Following** at any time. The strip says **On your own** and nothing moves your screen. Tap **Follow** to go back to the band.",
          ],
        },
        {
          type: "list",
          items: [
            "Looking at another song changes only your screen. Members cannot move anyone else's song or change the order.",
            "In the setlist (tap the strip), the button beside **Setlist** says **Waiting for the leader** until the admin's phone is seen, then **Following leader**. On your own it says **Follow leader**: tap it to follow again.",
            "With no internet, a line on the song screen says how you are linked to the leader: **Connected to the leader's phone** means you follow it over Bluetooth, **Not connected: ask the leader to join** means your phone hasn't found it yet. While the internet works this line doesn't show.",
            "**Offline** means nothing can reach your phone right now.",
            "If a line says **The leader's app is out of date: ask them to update**, you are still following: the leader just needs the latest version of BandWith.",
            "If a line says **The band changed who can lead: connect to the internet once to follow the leader.**, go online once (Wi-Fi or mobile data) with the song screen open: your phone picks up the change and follows the leader again.",
            "If a line says **Leader not verified yet: connect to the internet once to check it.**, you are following, but your phone can't yet check that the leader is a band admin: go online once (Wi-Fi or mobile data) with the song screen open. Until then the count-in doesn't reach you without internet.",
            "If a line says **Leader not verified yet: ask the leader to connect to the internet once.**, you are following, but the leader's phone hasn't been online since the last security update: the leader goes online once with the song screen open. Until then the count-in doesn't reach you without internet.",
            "If you lead and a line says **Phones on the latest app can't check you yet: connect to the internet once with this screen open.**, only phones on older versions of BandWith can follow you offline: go online once (Wi-Fi or mobile data) with the song screen open, and the band's phones can check it's you.",
            "If you lead and a line says **You're no longer an admin for this band: another admin needs to lead.**, your role in the band changed: phones on the latest version of BandWith don't follow you. Ask an admin to open the song screen and lead.",
            "Older app versions: after an admin's role changes (made a member, or removed from the band), a gig whose leaders were already checked waits until an admin on the latest version opens it online once. Until then, phones on the latest version show **The band changed who can lead: connect to the internet once to follow the leader.** for that gig and don't follow anyone offline. Gigs no one led on the latest version yet are not affected.",
          ],
        },
      ],
    },
    {
      id: "stage-click",
      title: "Use the beat light",
      summary: "A visual metronome around the screen edge, in time across the band's phones.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["metronome", "beat light", "click", "count-in", "tempo", "bpm", "beat"],
      related: ["stage-mode", "transpose-and-tempo"],
      body: [
        {
          type: "steps",
          items: [
            "On the song screen, tap **Options**. Under **For rehearsals**, tap **Beat light** (**Start the beat light**). A member also has it in the bar at the bottom, on a song with a tempo: the button with the tempo on it.",
            "A glow flashes around the screen edge on every beat, brighter on the first beat of the bar.",
            "Tap **Beat light** again (**Stop the beat light**) to stop. In the setlist (tap the strip) it is in **Options** too, with the song's BPM.",
          ],
        },
        {
          type: "table",
          head: ["Who starts it", "What happens"],
          rows: [
            ["Admin", "The beat light runs on every phone on the song screen, in time with the leader's phone."],
            ["Member", "The beat light runs on your phone only."],
            ["Member, while the leader's beat light runs", "The button hides or shows it on your phone (**Hide the beat light on this device**, **Show the beat light**)."],
          ],
        },
        {
          type: "list",
          items: [
            "The beat light is visual only: there is no sound. It doesn't block taps on the screen.",
            "The beats in a bar come from the song's **Time signature**, else from its chord chart, else 4/4. In 6/8 and 12/8 it flashes on the dotted beats. To count the band in, see [[count-in]].",
            "A song without BPM can't start the beat light (**No BPM for this song**). Add the BPM in the song's editor, in **Details**.",
            "Moving to another song hides the beat light for the song before.",
            "When the leader closes the song screen, the band's beat light stops on every phone, over the internet and over Bluetooth.",
            "Phones keep in time to about 20–40 ms: right for a count-in and a tempo reference, not for an in-ear click.",
            "With no internet, the leader's beat light still reaches the phones linked to the leader's over Bluetooth, in the phone and tablet apps. A line on the song screen then says **Connected to the leader's phone**. If the leader stays out of reach for more than 10 seconds, the beat light stops on your phone. It comes back on the beat when they are in reach again. On the web the band's beat light needs the internet. See [[stage-bluetooth-sync]].",
          ],
        },
      ],
    },
    {
      id: "song-live-settings",
      title: "Set a song up for the count-in",
      summary: "Give a song its time signature and tempo, the file the band plays over, how long the count-in lasts and the beats before bar 1.",
      roles: ["admin"],
      kind: "task",
      keywords: ["time signature", "meter", "6/8", "7/8", "count-in", "pickup", "upbeat", "backing track", "sequence"],
      related: ["count-in", "follow-the-tempo", "song-fields", "transpose-and-tempo"],
      body: [
        {
          type: "steps",
          items: [
            "On the song's page, open **Options** (•••) and tap **Edit song**. In **Details**, set the **BPM** (**Tap** takes it from you) and the **Time**: 4/4, 3/4, 6/8, or one of the others: 2/4, 5/4, 9/8, 12/8, 5/8 and 7/8.",
            "Playing over a file on stage? Under **Track**, tap **Add a backing track**: it sits beside the song's recording, which stays for practice. With **Play over it** on, **Play** starts the track. Or tap **Play over the recording**.",
            "Tap **Make the words follow**: **Track** opens, where you check the tempo and bar 1, the sections and where each line comes in. A song with no file gets its bars at its tempo.",
            "Under **Count-in**, pick **1 bar** or **2 bars**, or **Already in the track** when the backing track counts in by itself. Two bars suit slow songs: the first bar counts in half time.",
            "Tap **Save** at the top: everything here is saved with the song.",
          ],
        },
        {
          type: "list",
          title: "Good to know",
          items: [
            "With no time signature picked, the song uses its chord chart's (the editor says **From the chord chart.**), else 4/4.",
            "The beat light and the count-in follow the time signature: 6/8, 9/8 and 12/8 are counted in dotted beats, as musicians count them.",
            "The **BPM** is the beat you count: quarter notes in 4/4, 3/4, 5/8 or 7/8, the dotted beats in 6/8, 9/8 and 12/8. In /8 time the editor says which under the time signature. A song that takes 6/8 from its chord chart, with none picked here, keeps its BPM on every eighth note.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Sets the track, the time signature and the count-in for the band." },
            { role: "member", text: "Sees the result while playing. Can't change it." },
          ],
        },
        { type: "shot", id: "song-live-fields", caption: "The song’s editor, Details: Track with the backing track, Make the words follow and the count-in." },
      ],
    },
    {
      id: "count-in",
      title: "Count the band in",
      summary: "The leader taps Play and every phone counts 1 2 3 4 in the song's tempo. The band comes in after 4.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["count-in", "countdown", "count off", "1 2 3 4", "start together", "downbeat", "who counts in", "drummer", "vibration", "metronome"],
      related: ["song-live-settings", "follow-the-tempo", "stage-click", "lead-stage-mode"],
      body: [
        {
          type: "steps",
          title: "Lead the count-in",
          items: [
            "On the song screen, go to the song.",
            "Tap **Play**, the middle button at the bottom. Under the song's title you read the tempo of the count-in, for example “Count-in · 100 BPM”.",
            "After 1.5 seconds, every phone on the song screen counts in the song's tempo, in the bar at the bottom: the number takes the middle button's place. Nothing covers the song, and its first line is already lit.",
            "The band comes in after the last number: on the one there is nothing left to read. On the last beat the screen shows **First chord** with the chord to start on. Every screen then follows the song from bar 1.",
            "To stop it before the end, tap **Stop**, beside the middle button: during the count-in a tap is enough. It stops on every phone.",
          ],
        },
        {
          type: "table",
          head: ["Time signature", "What you see"],
          rows: [
            ["4/4", "1 2 3 4"],
            ["3/4", "1 2 3"],
            ["2/4", "1 2"],
            ["5/4", "1 2 3 4 5"],
            ["6/8, 12/8", "The dotted beats: 1 2 in 6/8, 1 2 3 4 in 12/8."],
            ["5/8, 7/8", "The beats grouped as in the chart. In 7/8 as 2+2+3: 1 2 3, the last one longer."],
          ],
        },
        {
          type: "list",
          title: "How it counts",
          items: [
            "With **2 bars** set on the song, the first bar counts in half time and the second in time.",
            "If somebody in the band counts out loud, the leader opens the count-in options and picks **Someone in the band** under **Who counts in**. Then press **Play** on the one: the song starts right away on every phone, with no numbers. **The app** goes back to 1 2 3 4. **Press on the one** is written over the bar as a reminder.",
            "As the count ends, the song starts from bar 1 on every phone (after **Resume**, from the bar where it was paused) and the highlight moves with the band (see [[follow-the-tempo]]). If the beat light is running, it goes on in time. The count-in never starts the beat light by itself.",
          ],
        },
        {
          type: "list",
          title: "On your own phone (optional)",
          items: [
            "On the song screen, tap **Options**, then **Count-in** under **For rehearsals**, to open the options. In the setlist (tap the strip), **Count-in** is in **Options** too. The options are kept on this device.",
            "**Show the count**: turn it off to listen to the count, or to watch the drummer.",
            "**Vibrate on every beat**: stronger on the first beat of the bar, for whoever can't look at the screen.",
            "**Sound in headphones**: **Off** or **Click**. The click plays in headphones or in-ear monitors only. To hear it out loud, turn on **Also through the phone’s speaker**; in a browser it needs that switch to be heard at all.",
          ],
        },
        {
          type: "list",
          title: "Backing tracks and songs with no BPM",
          items: [
            "A song played over a backing track is counted in like any other: **Play** is there, and the track starts lined up with the band's bar 1. With **Already in the track**, the app adds no clicks of its own.",
            "While playback runs the songs' audio, **Play** is still there: its file starts with the band, after the count.",
            "A song without a BPM can't be counted in: the leader's button says **Leading**. Add the BPM in the song's editor, in **Details**.",
          ],
        },
        {
          type: "list",
          title: "With no internet",
          items: [
            "In the phone and tablet apps the count-in also goes over Bluetooth: every phone linked to the leader's shows the same number on the same beat. **Stop** ends it on every phone.",
            "Every phone needs Bluetooth on and the gig opened once with internet beforehand: see [[stage-bluetooth-sync]]. In a browser the count-in needs the internet.",
            "A phone that links in the middle of a count joins on the right beat, never from the top. If it links too late, it shows nothing.",
            "If the leader goes out of reach during the count, it runs on to the end by itself and the song starts. A count still on screen after 10 seconds out of reach goes away.",
            "Every phone needs the latest version of BandWith. A phone on an older version keeps following the songs and the beat light over Bluetooth, but shows no count without internet; with the leader on an older version, no phone does.",
            "If the leader loses the internet in the middle of a count, **Stop** doesn't reach a member who is still online: that phone counts to the end.",
          ],
        },
        {
          type: "list",
          title: "Good to know",
          items: [
            "A phone that gets the message late joins the count on the right beat.",
            "Moving to another song, or closing the screen, ends a count still running, on every phone.",
            "Phones keep in time to about 20–40 ms.",
            "A member who doesn't want the numbers turns off **Show the count** in the count-in options.",
            "A phone that shows the setlist when the count starts goes to the song by itself, if there are lyrics or a chart to read. A member on their own stays where they are, and the playback device keeps the setlist.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Starts and stops the count-in for the whole band, and picks who counts in: the app or someone in the band." },
            { role: "member", text: "Sees it on their phone, can turn the numbers off there, and chooses vibration or a click in headphones for their own device." },
          ],
        },
        { type: "shot", id: "stage-count-in", caption: "The count-in on every phone: the song with its first line lit, the number in the bar at the bottom, and the leader's **Stop** beside it." },
      ],
    },
    {
      id: "follow-the-tempo",
      title: "Follow the tempo",
      summary: "While the band plays, the chord chart or the lyrics move with the song on every phone, in time with the leader's.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["follow tempo", "moving highlight", "auto scroll", "playhead", "current bar", "next section", "scroll lyrics", "hold", "vamp", "fermata", "sync here"],
      related: ["count-in", "song-live-settings", "stage-click", "stage-mode"],
      body: [
        {
          type: "steps",
          title: "How it starts",
          items: [
            "The leader taps **Play** on the song screen. The band is counted in and the song starts from bar 1 on every phone (see [[count-in]]).",
            "Your screen moves with the band by itself: **Moving highlight** is on to start with.",
            "To hide it on this device, tap **Options** and turn **Moving highlight** off. The choice is kept on this device.",
          ],
        },
        {
          type: "table",
          head: ["View", "What moves"],
          rows: [
            ["**Chord chart**", "The chord to play now lights up on its beat and its bar keeps a soft highlight; the chart scrolls to keep it in view. A song with no bar-by-bar chart lights the current section."],
            ["**Lyrics & chords**, **Lyrics**", "The line being sung is tinted and the text scrolls to keep it in view. Until an admin syncs the lines, they are spread over the song's length, so a line can light up a little early or late."],
            ["**Big chords**", "Only the chord to play now and the next one, very large."],
            ["Wide screens", "Beside or above the song: the chord now and the next one in big type, and where the band is, for example “Verse 1 · Bar 7”."],
          ],
        },
        {
          type: "steps",
          title: "Lead it",
          items: [
            "Tap **Play**: after the count-in, bar 1 starts on every phone at the same moment.",
            "If the band plays a part longer or shorter, press and hold the bar, line or section where you are, then tap **Sync the band here**: everyone jumps there, on the nearest beat. A plain tap moves nobody, so a touch by mistake can't move the band.",
            "To repeat the current section (a vamp, a solo), tap **Options**, then **Hold** under **While the song plays**. Tap **Let go** to move on.",
            "At a fermata the song waits and the line says **Waiting for the leader**: tap **Go on**.",
            "Hold **Stop** to end it: a tap by mistake can't cut the song. In a rehearsal, **Pause** stops it and keeps the place. Moving to another song stops it too, and so does closing the screen.",
          ],
        },
        {
          type: "list",
          title: "Good to know",
          items: [
            "Only the leader moves the band's place. Members show or hide the highlight on their own phone.",
            "A song needs a BPM, and a chord chart or lyrics, to follow. Without a BPM there is no **Play**: the leader's button says **Leading**.",
            "The thin bar on the strip has one piece per section of the song; the section being played is lit. Near the end of the song, a card says **Up next** with the next song's key and BPM.",
            "Repeats, endings, D.C., D.S., segno and coda in the chart are played out in order.",
            "After you scroll by hand, the song stays where you put it for a few seconds, then follows again.",
            "With no internet, the leader's place still reaches phones linked over Bluetooth, in the phone and tablet apps.",
          ],
        },
        { type: "shot", id: "stage-follow-tempo", caption: "The moving highlight on the chord chart: the current bar lit while the band plays." },
      ],
    },
    {
      id: "stage-manager",
      title: "Playback: run the songs' audio from one device",
      summary: "An admin's laptop or tablet, cabled to the mixer, plays each song's recording, and the band's screens move to the song that's playing.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["stage manager", "backing track", "audio", "mixer", "playback", "cable", "usb-c", "headphone jack", "adapter", "pa", "offline", "no internet", "download"],
      related: ["stage-mode", "lead-stage-mode", "follow-in-stage-mode", "play-a-song-recording"],
      body: [
        {
          type: "p",
          text: "One admin's laptop or tablet, plugged into the mixer, runs playback: it is the only device that plays the songs' audio. When it plays a song, every song screen moves to that song, even out of the setlist order. Members' phones never play any sound.",
        },
        {
          type: "p",
          text: "An admin can let a member run playback for one gig or rehearsal: open the event, tap **Playback** under the setlist (on a tablet it is on the first tab too), then the member's name: they get a notification on their phone. That member turns playback on from the song screen like an admin, for that event only, and leaves its full screen with **Back to Live** (at a rehearsal, **Back to rehearsal**). They play the audio and move everyone's screen; playing a song that isn't in the setlist and saving a new order stay with the admins. **Admins only** takes it back, and so does that member leaving the band. Changing it needs internet.",
        },
        {
          type: "steps",
          title: "Get ready before the gig",
          items: [
            "Give each song a **Recording** (an audio file) in its editor, in **Details** › **Files**. Songs without one still move the band, but nothing plays.",
            "Plug the device into the mixer (see the cable tips below) and silence it: tap **Allow** or **How** on the row over the player, or turn on Do Not Disturb on a computer. An alarm still rings: turn yours off for the night. Then have someone call the device twice, before the band starts.",
            "Days before, with internet, open the gig or the rehearsal: under the setlist, **Audio on this device** counts the songs already on this device (for example 3/11). Tap **Download audio** to get the rest. In the phone app it starts by itself when you open the app with internet in the 3 days before a confirmed gig or a rehearsal. With **Wi-Fi only** on, it waits for Wi-Fi. The files stay on the device and aren't in the phone's backup.",
            "Open the gig while online, open the song screen and tap **Options** › **Playback: run the tracks from here** (the first row). The device downloads tonight's audio: a line shows how far it is, and in the setlist each song that isn't there yet says so, the ring around its **Play** filling as it arrives.",
            "Wait until **Audio ready** counts every song (for example 11/11): from then on it plays with no internet. If a song can't be downloaded, the Playback card says so (see below).",
          ],
        },
        {
          type: "steps",
          title: "On stage",
          items: [
            "Each song in the setlist with audio has its own **Play**, the round button at the end of its row: tap it and that song starts for everyone. If someone else leads the band, it asks **Take the lead?** first. At the bottom, where the song screen has **Play**, **Play in sync** does the same for the song on your screen. Every screen moves to the song and shows **Now playing** with the time.",
            "The playback screen is the song screen with the same setlist, bar and **Options**: the song that's on is filled in lime, the next one says **Up next**. On a tablet or a computer the setlist stays beside the words, and **Lyrics**, **Lyrics & chords**, **Chord chart** and **Big chords** are tabs over them. On a phone, tap the song's name for the setlist; the views are in **Options**. **Back to Live** (**Back to rehearsal**) keeps the audio playing, and asks first only while something plays. On the song screen the setlist has the same **Play** on each row, and **Playback, full screen** on the card brings the screen back.",
            "To prepare a song without starting it, tap its name in the setlist, swipe the song or use **Prev** and **Next**: only your screen moves. Its row says **Cued**, and over the bar you read which song the band is playing, or still sees. **Play in sync** then sends everyone to yours. When a song ends, the next one comes up cued.",
            "**My notes** and **Arrangement** are in **Options** too, as on the song screen. If someone else leads the band, you have the same switch there: **Following**, or **Follow** to go back to the band.",
            "**Play in sync** works like **Play** on the song screen: the band is counted in, then the audio and every screen start together on bar 1, the chords and the line being sung lit on the beat. The **Play** on a row starts the same way. A song with no BPM can't be counted in: its audio plays on its own. To start a recording at once, tap **Options** › **Play without the count-in**.",
            "**Stop** is always beside the big button, and is off when nothing plays. While a song plays, hold **Stop**: a tap by mistake can't cut the music. During the count-in a tap is enough. If holding is hard, **Options** has **Stop the song for everyone**, with one tap. When someone else leads the band, your **Stop** ends only the recording. At a gig the big button says **Playing** meanwhile; in a rehearsal it says **Pause**, then **Resume** and **From the top**, as on the song screen.",
            "A song with **No audio** has no **Play** on its row: the band plays it live, and **Play in sync** still counts everyone in. A song that can't play here has a warning in that place: tap it to read why.",
            "To play a song that isn't in the setlist, tap **Play a song not in the setlist** (under the setlist, and in **Options**) and pick it from the repertoire. It goes in the setlist right after the current song, for everyone.",
            "To hand over, the other admin taps **Playback: run the tracks from here** on their device, then **Take over**: your audio stops. **Turn off** ends it on your device. While a song plays, **Turn off** must be held (**Hold to turn off**), like **Stop**. Leaving the screen while the audio plays (**Exit Live** or **Exit rehearsal**, Back, or another tab) asks **Stop the band’s audio?** first: **Stay** keeps it playing, **Stop and exit** stops it.",
            "**Click on the right**, beside **Play** when the click is on one side, goes back to stereo in one tap. A song that is playing is never cut: this, like a new key in the setlist, starts at its next **Play**.",
          ],
        },
        { type: "shot", id: "stage-manager", caption: "The playback screen: the setlist on the left with a Play on each song, Paper Boats cued on the right, and Play in sync." },
        {
          type: "table",
          head: ["Who", "What they see"],
          rows: [
            ["Whoever runs playback (an admin, or the member named for the event)", "The setlist with a **Play** on each song, the song and **Play in sync**, where the sound goes and how many songs are ready."],
            ["Other admins and members", "The song that's playing, with **Now playing** or **Paused** and the time. If you're on another song, **Go** takes you to it."],
            ["Everyone, when playback is turned off", "The strip goes away. The song screen works as before."],
          ],
        },
        {
          type: "p",
          text: "When a song can't be downloaded, tap **1 not downloaded** under **Audio ready**: a page lists the songs and why. Fix it, then tap **Try again**.",
        },
        {
          type: "table",
          head: ["It says", "What to do"],
          rows: [
            ["The link doesn't give an audio file", "The song's recording is a link that opens a page, not the file. On Google Drive, share the file as “Anyone with the link”, or upload the file to the song."],
            ["No internet", "Connect: the song downloads by itself once you're back online."],
            ["This device can't play this file", "Use an MP3, M4A or WAV file."],
            ["The download stopped", "Tap **Try again**."],
          ],
        },
        {
          type: "list",
          title: "The cable to the mixer",
          items: [
            "Laptops, tablets and phones with a headphone jack: a minijack (3.5 mm) cable into the mixer's input, for example 3.5 mm to two 6.3 mm jacks or to two RCA plugs.",
            "Tablets and phones without a jack (USB-C or Lightning): a USB-C (or Lightning) to 3.5 mm adapter, then the same cable. To charge at the same time, use an adapter with a USB-C charging port (PD).",
            "Mixers with a USB input (many digital mixers): one USB-C cable takes the sound straight in. The same goes for a class-compliant USB audio interface.",
            "Never Bluetooth: it arrives late and can drop out. The app warns you when the sound goes over Bluetooth or out of the device's speaker.",
            "Turn the device's volume nearly to the top and set the level on the mixer.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "If the cable comes out, the sound can stop or move to the device's speaker. The app shows a warning at once: plug the cable back in. After a call, a loose cable or a weak signal the song goes on for the band: if the track doesn't come back by itself, tap **Back in sync** and it plays from where the band is now.",
        },
        {
          type: "devices",
          rows: [{ devices: ["web"], text: "On a laptop in the browser, the browser keeps the audio: use the same browser and don't clear its data before the gig. Google Drive links download too, when the file is shared as “Anyone with the link”." }],
        },
      ],
    },
    {
      id: "stage-bluetooth-sync",
      title: "Playing without internet (Bluetooth)",
      summary: "How the band stays on the same song over Bluetooth when the venue has no signal.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["bluetooth", "offline", "no signal", "no wifi", "ble", "stage key"],
      related: ["stage-mode", "lead-stage-mode", "follow-in-stage-mode", "live-mode-offline"],
      body: [
        {
          type: "p",
          text: "In the phone and tablet apps, the admin's phone also sends the current song, the order, the beat light, the count-in and the place in the song over Bluetooth. Members' phones nearby pick it up with no pairing and no internet.",
        },
        {
          type: "steps",
          title: "Get ready before the gig",
          items: [
            "Everyone gets the setlist on their phone: say yes to the download (see [[live-mode-offline]]) or open the gig once while online. The gig's Bluetooth key comes with it.",
            "For the count-in, every phone also opens the gig once with internet, the leader's first: that is how a phone can check that a count comes from a band admin.",
            "Turn Bluetooth on and allow BandWith to use it.",
            "On stage, everyone opens Live. With no internet, a line on the song screen says how the link is: the leader sees for example **3 phones connected to you**, members see **Connected to the leader's phone**. While the internet works the line doesn't show.",
          ],
        },
        {
          type: "list",
          title: "When it doesn't connect",
          items: [
            "**Allow Bluetooth to stay with the band when the internet drops.** (the leader sees **Allow Bluetooth so the band can follow you when the internet drops.**): BandWith isn't allowed to use Bluetooth. Tap the button beside it: **Open Settings** on iPhone and iPad, **Allow** on Android. This line shows while the internet works too.",
            "**Bluetooth is off: turn it on in Control Center to stay in sync without internet.** on iPhone and iPad. On Android it says **Bluetooth is off: turn it on to stay in sync without internet.**, with a **Turn on** button.",
            "**Not connected: ask the leader to join**: your phone hasn't found the leader's yet. The leader sees **No phones connected yet: ask the band to join**.",
            "**This device and the leader have different setlists: connect to the internet once to follow the leader.** This shows when songs were added or removed after the phone last loaded the setlist. A new order alone is fine. Until then this device doesn't follow the leader's songs. The leader's beat light, count-in and place in the song still reach it over Bluetooth for as long as the leader's phone is in reach. Go to the leader's song by hand: the beat light and the moving highlight show on that song.",
            "**This device's time and the leader's are far apart: set both to automatic date and time.** The leader's messages carry its time; one far ahead of this device's isn't followed, since a phone could fake it.",
            "**This device can't follow the leader without internet.** (the leader sees **This device can't lead the band without internet.**): this device's Bluetooth can't do it.",
            "After someone leaves the band, every gig coming up gets a new Bluetooth key. Phones on an older version of BandWith keep the old key and can't find the others without internet: after updating BandWith, open the gig once while online.",
            "For a line that says the leader isn't verified yet, or that the band changed who can lead, see [[follow-in-stage-mode]].",
          ],
        },
        {
          type: "p",
          text: "The count-in goes over Bluetooth only between phones on the latest version of BandWith: a phone on an older version keeps following the songs and the beat light, and shows no count without internet. See [[count-in]].",
        },
        {
          type: "note",
          tone: "privacy",
          text: "Each gig has its own secret key, given only to the band's active members. Only phones with the key find the leader and accept its messages.",
        },
        {
          type: "devices",
          rows: [{ devices: ["web"], text: "No Bluetooth sync, and admins don't see a browser as ready. Nothing is downloaded by itself, but a gig you opened while online is kept: it opens from that copy with no signal. A score over 5 MB waits until you tap **Download for offline** on the gig’s page." }],
        },
      ],
    },
    // ─────────────────────────── Without signal ───────────────────────────
    {
      id: "live-mode-offline",
      title: "Play without signal",
      summary: "Your phone keeps the setlists of your next 7 days, with lyrics, chords and your notes, so you can play with no signal.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["offline", "no signal", "no internet", "download", "setlist offline", "airplane mode", "basement", "7 days", "keep it automatic"],
      related: ["offline-and-live-settings", "offline-members-ready", "changes-without-signal", "stage-mode", "stage-bluetooth-sync"],
      body: [
        {
          type: "p",
          text: "Many venues have no signal. In the phone and tablet apps, BandWith keeps the setlists of your next 7 days on your device, so the songs open and work with no internet.",
        },
        {
          type: "list",
          title: "What is kept on your device",
          items: [
            "Every gig and rehearsal of the next 7 days that you take part in and that has a setlist. Gigs you declined are left out.",
            "For each song: title, artist, key, BPM, the lyrics with chords and voice parts, the chord chart, and who sings what.",
            "Your own notes and files on those songs. Nobody else's notes.",
            "The score PDF the band uploaded to each song, so **Open the score** works with no signal.",
            "This download never holds fees, contracts or quotes.",
          ],
        },
        {
          type: "steps",
          title: "The first time, say yes once",
          items: [
            "About a week before the gig, you get a push, for example “Saturday's setlist, ready without signal · Download lyrics, chords and structures for The Loft, Brooklyn (11 songs). Tap to see what's included.”",
            "Tap it. The gig opens with a sheet: **Have the setlist with you, even without signal.** It says what is kept, where, and about how much space it takes.",
            "Tap **Download**, under **From now on it downloads by itself**. This setlist and the next ones come down by themselves, with no more questions.",
            "Or tap **Only this gig** (at a rehearsal, **Only this rehearsal**) to keep just this one.",
            "Or tap **Not now**. You are asked once more, the day before.",
          ],
        },
        {
          type: "list",
          title: "On the gig's page",
          items: [
            "Under the setlist, **Offline ready · updated …** means the setlist is on this device and up to date.",
            "**Not on this device yet** means it isn't kept yet. Tap **Download for offline** while you have signal. The first time, the same sheet asks how you want it.",
            "If the download fails, it says “Couldn’t download it. Try again with internet.”",
          ],
        },
        {
          type: "list",
          title: "On stage with no signal",
          items: [
            "Open the gig as usual and tap **Live** on its page, or on Home on the day (at a rehearsal the button is **Rehearse**). It opens from the copy on your device.",
            "A tag at the top says **Offline · …**, with the time the copy was saved.",
            "In the phone and tablet apps, a gig you never opened works too: Live builds it from the band’s songs kept on your device, with lyrics and chords. Your own notes and files aren’t in that copy.",
            "The leader's song changes still reach you over Bluetooth: see [[stage-bluetooth-sync]].",
            "Notes and changes you make wait on your device and go out when the signal is back: see [[changes-without-signal]].",
          ],
        },
        {
          type: "list",
          title: "It stays up to date by itself",
          items: [
            "When an admin changes the setlist or one of its songs, your copy updates when you open the app, when you come back to it, and in the background when the phone allows it.",
            "The copy is removed the day after the gig, when you leave the band or your role changes, and when you sign out, with its files.",
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "The copy is only on your device and only for you. Admins see whether your phone is ready, never what is in it.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Gets the same question the first time, and also sees who in the band is ready: see [[offline-members-ready]]." },
            { role: "member", text: "Says yes once; after that the setlists come down by themselves." },
            { role: "deputy", text: "Nothing is downloaded ahead for subs: a booked sub reads the gig’s setlist with a connection, and can read a sub gig already opened again with no signal." },
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["web"], text: "On the web the app also opens without signal, on a computer where you have already used it. Nothing is downloaded by itself, but a gig you opened while online is kept, and it opens from that copy. A score over 5 MB waits until you tap **Download for offline** on the gig’s page. Your files, Bluetooth sync and the automatic download are only in the phone and tablet apps: use those on stage." }],
        },
        { type: "shot", id: "live-pack-consent", caption: "The question the first time: Download, Only this gig or Not now." },
        { type: "shot", id: "live-offline-ready", caption: "Under the setlist: Offline ready, and for admins how many members are ready." },
      ],
    },
    {
      id: "offline-and-live-settings",
      title: "Change your offline choice",
      summary: "Turn automatic downloads on or off, wait for Wi-Fi, see the space used and delete what is kept.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["settings", "offline", "wifi only", "delete offline", "storage", "space", "automatic download", "mobile data", "hotspot", "metered"],
      related: ["live-mode-offline", "settings-overview"],
      body: [
        {
          type: "steps",
          items: [
            "Open **Band** › **You & settings**, tap **App settings**, then **Offline & sync**.",
            "Turn **Automatic download** on to get every setlist of your next 7 days, with its files, by itself. Turn it off to be asked for each gig.",
            "Turn **Wi-Fi only** on if what comes down by itself should wait for Wi-Fi: setlists with their files, recordings, songs, and the files and recordings that opening a gig brings down. Mobile data, a personal hotspot and a Wi-Fi the device marks as metered don’t count as Wi-Fi. Opening a gig on mobile data still saves its words, chords and notes (a few KB). What you ask for by hand always comes. In a browser no files are downloaded ahead of time; when it can’t tell you are on Wi-Fi, **Download what’s missing** asks first.",
            "To free the space, tap **Delete all**, then **Delete all** again to confirm. The setlists come back when you open the gig with signal. **Recordings** shows the songs' audio saved on this device; **Delete recordings** takes it off this device only.",
            "**Your next 7 days** lists the gigs and rehearsals coming up, each with what is on this device: for example **Ready with no signal**, **Songs not downloaded yet** or **No setlist yet**. Tap **Download what’s missing** to get the rest: the approximate size is under the button. With **Wi-Fi only** on and no sure Wi-Fi, it asks first: **Download now** or **Wait**.",
          ],
        },
        {
          type: "list",
          items: [
            "**Automatic download** follows your account on every device. **Wi-Fi only** and what is kept are for this device only.",
            "The text of a setlist is small. Your own files on the songs take most of the space.",
            "The Repertoire opens with no signal too. The phone and tablet apps keep the songs, lyrics and setlists of your bands up to date by themselves, even with **Automatic download** off; on the web you get what it last loaded on this device.",
            "Admins can change a song or a setlist with no signal: it is kept on the device and goes to the band when the signal is back.",
          ],
        },
        { type: "shot", id: "settings-offline-live", caption: "Band › You & settings › App settings › Offline & sync: Automatic download, Wi-Fi only and Space used." },
      ],
    },
    {
      id: "offline-members-ready",
      title: "See who has the setlist for no signal",
      summary: "On a gig or rehearsal, see how many members have the setlist on their phone, and remind the others.",
      roles: ["admin"],
      kind: "task",
      keywords: ["ready", "offline ready", "remind", "members ready", "download", "4 of 5"],
      related: ["live-mode-offline", "lead-stage-mode"],
      body: [
        {
          type: "steps",
          items: [
            "Open the gig or rehearsal. Under the setlist, find **Offline: … of … members ready**.",
            "If everyone is ready, it says “Everyone has the setlist on their phone.” Nothing else to do.",
            "Otherwise, tap the row. It lists who is not ready yet.",
            "Tap **Remind** next to a name. They get one push asking them to download it, and the row says when, for example **Reminded at 3:10 PM**.",
          ],
        },
        {
          type: "list",
          items: [
            "A member is ready when their phone or tablet app holds the latest version of this setlist. After you change the setlist, they count again once their phone has updated.",
            "Each member gets at most one reminder every 6 hours for the same gig. Reminders work from 7 days before the gig: earlier, the row says from which day, for example **Remind from Jan 8**.",
            "Members who only use the web app can't be ready: the copy for no signal is in the phone and tablet apps.",
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "You see only whether a phone is ready, never what is on it or anyone's notes.",
        },
      ],
    },
    {
      id: "changes-without-signal",
      title: "Changes made without signal",
      summary: "What you change with no signal waits on your device and is sent by itself when the signal is back.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["offline changes", "waiting for signal", "send now", "sync", "queue", "pending", "outbox"],
      related: ["live-mode-offline", "my-notes-and-files", "lead-stage-mode", "stage-mode"],
      body: [
        {
          type: "p",
          text: "With no signal you can keep working, while you play and in the rest of the app. What you write is saved on your device at once and sent as soon as the signal is back.",
        },
        {
          type: "list",
          title: "What waits on your device",
          items: [
            "Your own notes on a song ([[my-notes-and-files]]).",
            "A **Note for the band** and suggested changes to a song.",
            "Rehearsal notes and marks.",
            "The leader's new setlist order while you play.",
            "New songs and setlists made in Repertoire, and setlist edits: each shows **Waiting to send** in the list until it reaches the band. Files need a connection: **Add song**, under **Without the file**, adds the song now and the file later. Without signal the app can’t check whether a song is already in your library, and it says so.",
            "Changes to a song (its editor, its chords) and setlist changes made from a gig’s page.",
            "Votes on rehearsal dates, a new gig expense, canceling or deleting a gig, and changes to the stage plot and inputs: see [[offline-mode]].",
          ],
        },
        {
          type: "list",
          title: "What you see",
          items: [
            "A bar at the top counts everything that waits on this device, for example **You’re offline · 2 changes waiting for signal** (with one, **You’re offline · 1 change waiting for signal**). With nothing waiting it says when the app last updated, for example “Offline · updated 7:05 PM”, or **You’re offline · showing saved info** when it can't tell. While you play it never appears and nothing ever moves: it is over the song screen only if it was there when the screen opened. If the signal drops mid-song, the screen says so with its own tag.",
            "The bar counts these changes together with gigs and rehearsals created or edited with no signal (see [[offline-mode]]). Chat messages are not in the count: each message says **Waiting for connection** or **Not sent** in its chat.",
            "A tag counts only what was done on the song screen, for example **2 changes waiting for signal**: with a gig edit also waiting, the bar's number is higher. On the song screen the tag is in the setlist (tap the strip), under the title; the strip itself says “Offline · …” with the time the songs were saved on the device. On the gig's or rehearsal's page it is under the setlist, in the offline row.",
            "After the leader drags a song with no signal, the status says **Saved on this device**, then **Saved** once it reaches the band's setlist.",
            "When the signal is back, the bar says **Back online · sending 2 changes**, with nothing to tap, then **Back online · up to date**, and the tag goes away. A few seconds later the bar goes too, by itself; on the song screen it doesn’t show at all with the signal back. While the server hasn't answered yet, the tag says **2 changes waiting to send**.",
            "If something doesn’t go, the bar says **Not sent yet: 1 change**. Tap **Send now** to try again at once (it sends both kinds), or the words to see the list. If you were online all along, the bar comes after half a minute. When someone else changed the same thing meanwhile, you choose: **Delete anyway** or **Cancel it anyway** for a gig, **Use mine** or **Keep theirs** for an expense.",
            "A note, a suggestion or a new order that the server refuses stays on the phone: the tag says **1 change wasn’t saved**. Tap it to see it, with **Copy** (it says **Copied**), **Try again** and **Remove** (it says **Removed** with **Undo**).",
            "A new song order made while someone else changed the setlist (also when you tap Exit right after a move) says “Your new song order wasn’t saved. Someone changed the setlist.”: **Use my order** saves yours, keeping any song they added after yours; **Keep theirs** lets yours go.",
            "A new song or setlist the server refuses shows **Not saved** in Repertoire: tap it to see what it was, with **Copy**, **Try again** and **Remove**. With a weak signal, a song or setlist with no answer within 4 seconds is kept on the phone, and the Add song sheet can always be closed.",
          ],
        },
        {
          type: "list",
          title: "When it is sent",
          items: [
            "As soon as the signal is back, when you open the app again, and every 30 seconds while something is waiting.",
            "Closing the app keeps what is waiting. It goes the next time you open the app with signal.",
            "If you sign out while something is still waiting, the app asks first: **Send now** sends it. See [[sign-out]].",
            "A rehearsal note the server refuses is not thrown away. The song screen says **A note wasn't saved**, and the note's words are listed in the rehearsal's notes and in Band › You & settings › App settings › Offline & sync, with **Copy** and **Remove**.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Members nearby see the leader's new order at once over Bluetooth, before it is saved.",
        },
        { type: "shot", id: "stage-offline-banner", caption: "The song screen with no signal: the changes waiting for signal at the top, and the tag that says when the content was saved." },
      ],
    },
    {
      id: "stage-mode-on-devices",
      title: "The song screen on phones, tablets and dual-screen devices",
      summary: "How the song screen lays out on each device and posture.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["landscape", "ipad", "surface duo", "floor wedge", "laptop pose", "full screen", "sidebar", "page turner", "deck", "rail"],
      related: ["stage-mode", "device-differences"],
      body: [
        {
          type: "devices",
          rows: [
            { devices: ["phone", "phoneLand", "duoClosed"], text: "One column: the strip at the top, the song, and **Prev**, the middle button and **Next** at the bottom. On a narrow screen **Prev** and **Next** are arrows only. Tap the strip for the setlist and the run of show." },
            { devices: ["tablet", "web", "duoBook"], text: "On a wide screen in landscape and on a dual-screen device open like a book, the song takes the whole screen. A column beside the song holds the venue, **Setlist** with every song (the current one highlighted, the next one with **Up next**), the chord to play now and the next one in big type, where the band is and a map of the song's sections. Tap a song in the column to go to it. **Options** moves to the end of the bottom row." },
            { devices: ["tablet"], text: "Held upright, a deck above the song holds one dot per song of the setlist, the chord now and the next one in big type, where the band is, the sections by name and the next song's start cue. The lyrics run in two columns when the screen is wide enough." },
            { devices: ["duoClosed"], text: "**Open Live** is in the rail; on the gig day it is **Live**, the big button at the bottom. The song screen itself hides the rail." },
            { devices: ["duoLaptop"], text: "Floor wedge: stand the device on the stage floor like a monitor. The song is on the upright half. The flat half holds the chord now and the next one, where the band is, the map of the sections, the next song's start cue and the buttons. Arrow keys and Page Up/Down also step, so Bluetooth page-turner pedals work." },
            { devices: ["web"], text: "Sync over the internet and the beat light work. No Bluetooth sync, and nothing is downloaded by itself: a gig you opened while online still opens from its copy. A score over 5 MB waits until you tap **Download for offline** on the gig’s page. **Full screen** also hides the browser's own bars where the browser allows it." },
          ],
        },
        { type: "p", text: "A setlist with no lyrics and no chord charts keeps a simpler layout on every device: the run of show and the setlist, with **Full screen** and **Exit full screen**. Android Back and Escape close the song screen first, not the gig underneath." },
      ],
    },
  ],

  faq: [
    {
      q: "Can members edit songs or setlists?",
      a: "No. Members read every song and setlist. They suggest new songs and changes to lyrics, chords or notes, and an admin reviews them. Setlists are admin-only to edit.",
      roles: ["member"],
    },
    {
      q: "Who sees my notes on a song?",
      a: "Only you. Not the band, not the admins. To share one, open it and tap Suggest to the band.",
    },
    {
      q: "I transposed a song on my screen. Did it change for everyone?",
      a: "No. My key, on the song's page or on the song screen, changes only your screen. To change the key for the band, an admin uses Key and chords in the song's editor.",
    },
    {
      q: "Why can't I import a song list?",
      a: "Importing a list goes straight into the band's library, so it is admin-only. Members suggest songs one at a time.",
      roles: ["member"],
    },
    {
      q: "Does changing a gig's setlist change the saved setlist I loaded it from?",
      a: "No. A gig gets its own copy, named after the gig. The setlist you loaded from stays as it was.",
      roles: ["admin"],
    },
    {
      q: "Does the band get a notification for every song I move?",
      a: "No. Nothing is sent until you save. Then each person gets one push summing up what changed.",
      roles: ["admin"],
    },
    {
      q: "Does Live work without internet?",
      a: "Yes. The phone and tablet apps keep your band’s songs and setlists, so they are there even with no signal; say yes once to the download to also keep your notes and files for the next 7 days. The leader’s phone keeps the band on the same song over Bluetooth, with the beat light and the count-in. On the web nothing is downloaded by itself and there is no Bluetooth sync, but what you opened while online still opens. A score over 5 MB waits until you tap **Download for offline** on the gig’s page.",
    },
    {
      q: "Does my phone download the setlists without asking?",
      a: "No. The first time, a sheet asks. Choose Download and the next setlists come down by themselves. You can change it anytime in Band › You & settings › App settings › Offline & sync.",
    },
    {
      q: "Do the setlists on my phone include fees or contracts?",
      a: "No. Only lyrics, chords, structures, voice parts, the band's chart PDFs and your own notes and files. Fees, contracts, quotes and other members' notes never go on your phone.",
    },
    {
      q: "Why are some lines of the lyrics dimmed?",
      a: "My part is on: the lines you don't sing are dimmed a little. Tap Everyone over the words to see them all.",
    },
    {
      q: "Can I hear the beat light?",
      a: "No. The beat light is visual only: a glow around the screen edge on each beat.",
    },
    {
      q: "Why does my phone stop following the leader?",
      a: "A look at another song (Prev, Next, a swipe or the setlist) lasts 8 seconds: then your screen goes back to the leader's song by itself, or tap Back now. If you tapped Stay here or Following, you are on your own until you tap Follow.",
      roles: ["member"],
    },
    {
      q: "What happens to a suggested song that the admin rejects?",
      a: "It is deleted with the files you attached, and you get a push with the admin's reason if they gave one.",
      roles: ["member"],
    },
    {
      q: "Why don't I see the iReal Pro forum inside the app on the web?",
      a: "The forum can't be shown inside a web page, so it opens in its own window. Copy a link there and tap Paste link, or drag the link onto the box.",
    },
    {
      q: "Why is there no Play button on the song screen?",
      a: "Play is the leader's button: members see Following instead. For the leader, a song with no BPM can't be counted in, so the button says Leading: add the BPM in the song's editor, in Details. Songs played with a backing track are counted in like the others.",
    },
  ],

  glossary: [
    { term: "Repertoire", definition: "The band's song library. Every active member reads every song.", see: "repertoire-overview" },
    { term: "Ready / Learning / Suggested", definition: "A song's status: played by the band, being learned, or suggested by a member and waiting for an admin.", see: "song-menu-actions" },
    { term: "Setlist", definition: "An ordered list of band songs for a gig or an occasion, written by admins.", see: "build-a-setlist" },
    { term: "Set", definition: "A part of a setlist, for example before and after a break (Set 1, Set 2).", see: "setlists-and-sets" },
    { term: "Saved setlist", definition: "A setlist in the Repertoire you start a gig from; the gig gets its own copy.", see: "setlists-and-sets" },
    { term: "Inline chords", definition: "Chords written in brackets right before the word they fall on, like [Am]word.", see: "lyrics-and-chords-format" },
    { term: "ChordPro", definition: "A text format for lyrics with chords in brackets. BandWith imports .cho, .chordpro and .pro files.", see: "import-chords-and-lyrics" },
    { term: "LRC", definition: "A lyrics file with a time for each line. BandWith imports .lrc files, so the lines light up without timing them by hand.", see: "import-chords-and-lyrics" },
    { term: "MusicXML", definition: "A file format for scores. BandWith reads its chord symbols and lyrics.", see: "import-chords-and-lyrics" },
    { term: "iReal Pro chart", definition: "A bar-by-bar chord chart with form, key, style and tempo, imported from an iReal Pro link.", see: "import-from-ireal-pro" },
    { term: "Song view", definition: "How a song is shown. On its page: Lyrics, Chart or Score, with Chords on or off. On the song screen: Lyrics, Lyrics & chords, Chord chart, Score or Big chords. Remembered per device.", see: "read-a-song" },
    { term: "Chord chart", definition: "The chords only: the song's sections with their chords in boxes, or the iReal chart bar by bar.", see: "read-a-song" },
    { term: "Big chords", definition: "A view on the song screen: only the chord to play now and the next one, very large.", see: "stage-mode" },
    { term: "Transpose for the band", definition: "Moving a song's key, chart and chords for everyone, from the song's editor, under Key and chords.", see: "transpose-and-tempo" },
    { term: "My notes", definition: "Private notes and files on a band song, visible only to you.", see: "my-notes-and-files" },
    { term: "Suggestion", definition: "What a member suggests: a new song, a lyrics or chords correction, or a note for the band.", see: "review-song-suggestions" },
    { term: "Live", definition: "At a gig, the black screen for playing: the current song, the setlist and, on the day, the run of show. At a rehearsal the button says **Rehearse** and opens the same screen.", see: "stage-mode" },
    { term: "Leader", definition: "While you play, the band admin whose song changes and order reach every member.", see: "lead-stage-mode" },
    { term: "Following", definition: "A member's state while playing: the screen stays on the leader's song and place. After a look at another song, Back now or Follow brings it back.", see: "follow-in-stage-mode" },
    { term: "Beat light", definition: "The visual metronome: a glow on each beat, in time across phones.", see: "stage-click" },
    { term: "Run of show", definition: "Load-in, Soundcheck, Show and End times, above the setlist on the song screen.", see: "stage-mode" },
    { term: "Floor wedge", definition: "The song screen on a dual-screen device folded like a laptop: the song on the upright half; the chords, the sections and the buttons on the flat half.", see: "stage-mode-on-devices" },
    { term: "Offline setlist", definition: "The copy of a gig's or rehearsal's setlist kept on your phone for when there is no signal: lyrics, chords, voice parts and your own notes.", see: "live-mode-offline" },
    { term: "Voice part", definition: "Who sings a line or a few words: Lead, 2nd voice, Backing, All or Spoken, each with its own look.", see: "voice-parts" },
    { term: "My part", definition: "The choice over a song's words that keeps the lines you sing bright and dims the others a little. Everyone shows every line alike. Kept on each device.", see: "highlight-my-part" },
    { term: "Count-in", definition: "The numbers on every phone, in the song's tempo and time signature, before the band comes in: 1 2 3 4 in 4/4.", see: "count-in" },
    { term: "Moving highlight", definition: "While you play, the chord to play now and the line being sung light up in time with the leader. On to start with; each device can hide it in Options.", see: "follow-the-tempo" },
  ],

  shots: [
    {
      id: "music-repertoire",
      how: "Open the web demo. On Home, tap Repertoire under Band tools. Stay on Songs, with the first songs showing.",
      role: "admin",
      viewport: "phone",
    },
    {
      id: "music-reader",
      how: "Home › Band tools › Repertoire. Tap the Harbor Lights row, then tap Practice. Switch to the Lyrics & chords tab.",
      role: "admin",
      viewport: "phone",
    },
    {
      id: "music-suggestions",
      how: "Home › Band tools › Repertoire. Tap Suggestions from members, then tap the Paper Boats lyrics correction. Leave Changes selected.",
      role: "admin",
      viewport: "phone",
    },
    {
      id: "music-setlist-editor",
      how: "Home › Band tools › Repertoire. Tap Setlists, open Rooftop set, tap Edit and scroll to Add songs to Set 1, so Set 1 ends and Set 2 starts with its own Add songs.",
      role: "admin",
      viewport: "tablet",
    },
    {
      id: "music-stage",
      how: "On Home, tap Live on the Next up card (Rooftop Session, today). Tap the strip at the top to open the setlist, with the run of show visible.",
      role: "admin",
      viewport: "phone",
    },
    {
      id: "music-rehearsal-live",
      how: "Give Weekly rehearsal its songs (Paper Boats, Harbor Lights, Superstition, I Wish), open it from the Calendar, tap Live: it opens on the first song. Pick Lyrics & chords in Options.",
      role: "admin",
      viewport: "phone",
    },
    {
      id: "stage-manager",
      how: "In the new Live, with Ferry Lights and Paper Boats opening tonight's set, give every song an audio file (a silent WAV), open Rooftop Session in Live, tap Options › Playback: run the tracks from here, wait for Audio ready 11/11, then tap Paper Boats in the list to cue it.",
      role: "admin",
      viewport: "phone",
    },
    {
      id: "live-v2-screen",
      how: "In the new Live, with Ferry Lights and Paper Boats opening tonight's set, open Rooftop Session in Live from Home.",
      role: "admin",
      viewport: "phone",
    },
    {
      id: "live-v2-chords-lit",
      how: "As for live-v2-screen, tap Play and capture while the verse's second line is sung (bar 3, G lit in the chord row).",
      role: "admin",
      viewport: "phone",
    },
    {
      id: "live-v2-ready-song",
      how: "In the new Live, give Paper Boats a track with no bar 1, open it from the Repertoire and tap Ready to play.",
      role: "admin",
      viewport: "phone",
    },
    {
      id: "live-v2-ready-setlist",
      how: "As for live-v2-ready-song, with Ferry Lights and Paper Boats opening tonight's set: open Rooftop Session from the Calendar and bring the setlist's Ready to play line to the middle (Setlist tab on wide screens).",
      role: "admin",
      viewport: "phone",
    },
    {
      id: "live-v2-sync-lines",
      how: "Repertoire › Ferry Lights › Edit song › Make the words follow, then Lyrics.",
      role: "admin",
      viewport: "phone",
    },
    {
      id: "live-v2-track-sections",
      how: "Repertoire › Ferry Lights › Edit song › Make the words follow, then Sections.",
      role: "admin",
      viewport: "phone",
    },
    {
      id: "live-v2-bar1-found",
      how: "Take Ferry Lights' BPM, bar 1 and tempo changes away, then Repertoire › Ferry Lights › Edit song › Make the words follow, and wait for what it finds.",
      role: "admin",
      viewport: "phone",
    },
    {
      id: "home-to-practise",
      how: "Seed open rehearsal notes from Weekly rehearsal two days back (Paper Boats: Ending; Harbor Lights: Tempo 96, for you), then scroll Home to To practice.",
      role: "admin",
      viewport: "phone",
    },
    {
      id: "music-song-only",
      how: "Open Rooftop Session in Live on Paper Boats, Lyrics & chords view: the strip, the song and Prev / Play / Next.",
      role: "admin",
      viewport: "phone",
    },
    // The live release. Captured by academy/scripts/capture.mjs, whose seeds put Paper Boats and Harbor Lights
    // first in Rooftop set and the gig at The Loft, Brooklyn.
    {
      id: "live-pack-consent",
      how: "As a member who was never asked, tap the “setlist ready without signal” push of Rooftop Session: the gig opens with the sheet Have the setlist with you, even without signal.",
      role: "member",
      viewport: "phone",
    },
    {
      id: "live-offline-ready",
      how: "As admin, with 4 of the 5 members' phones holding the setlist (not Lena P.), open Rooftop Session, tap Offline: 4 of 5 members ready to list who is not ready, and center the two Offline rows.",
      role: "admin",
      viewport: "phone",
    },
    {
      id: "settings-offline-live",
      how: "As a member, open Rooftop Session and Weekly rehearsal (with its songs) so two setlists are kept, then Band › You & settings › App settings › Offline & sync, and turn Automatic download on.",
      role: "member",
      viewport: "phone",
    },
    {
      id: "stage-offline-banner",
      how: "As a member, open Rooftop Session with signal, turn the network off, tap Live, then Options › Add note: one on the whole song (Paper Boats) and a second one sent with Suggest to the band, so the line at the top says 2 changes waiting for signal and the tag Offline · ….",
      role: "member",
      viewport: "phone",
    },
    {
      id: "voice-parts-stage",
      how: "Give Paper Boats voice parts ({bv} on the answer lines, {v2} on one verse line, {all} on the first chorus line) and Who sings what (Lead: Lena P., 2nd voice: Marta C., Backing: Sam O. and you). As a member, open Rooftop Session in Live, Lyrics & chords tab, My part on (Everyone off), and close the first-time hint with Got it.",
      role: "member",
      viewport: "phone",
    },
    {
      id: "voice-picker",
      how: "With the same Paper Boats, as admin: Repertoire › Paper Boats › Editor › Expert › Voices. Tap the first word of the backing line in verse 1, so the bar shows Voice with Whole line selected and Backing pressed.",
      role: "admin",
      viewport: "phone",
    },
    {
      id: "who-sings-what",
      how: "As for voice-parts-stage but as admin, then tap Who sings what in the legend and pick This gig only.",
      role: "admin",
      viewport: "phone",
    },
    {
      id: "song-live-fields",
      how: "As admin, Repertoire › Ferry Lights › Edit song. Under Track, pick a 2 bars count-in, then scroll so BPM is at the top.",
      role: "admin",
      viewport: "phone",
    },
    {
      id: "stage-count-in",
      how: "As admin, open Rooftop Session in Live on Paper Boats (96 BPM, 4/4) and tap Play; capture on beat 3, with the number in the bar at the bottom.",
      role: "admin",
      viewport: "phone",
    },
    {
      id: "stage-follow-tempo",
      how: "Two devices. The leader opens Rooftop Session in Live and goes to Harbor Lights; a member opens Live, Chord chart view; the leader taps Play. Capture the member's screen on bar 3 of the Verse, with the chord lit.",
      role: "member",
      viewport: "phone",
    },
  ],
};

export default music;
