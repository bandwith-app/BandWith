import type { Article } from './types';

/**
 * The new Live (band flag live_v2), written ahead of its release. Shown only
 * while the docs switch `live-v2` is on (./switches.ts); it joins the music
 * area after its own articles. Link to these articles only from each other:
 * an article that is always shown must not link here.
 */
export const liveV2Articles: Article[] = [
  {
    id: "live-v2-screen",
    title: "The song screen: strip, song and buttons",
    summary: "What is on the song screen: the strip at the top, the song, the buttons at the bottom, and how it changes on wide screens.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["live screen", "strip", "transport", "prev", "next", "rail", "deck", "end of the setlist", "offline"],
    related: ["live-v2-options", "live-v2-lead-a-song", "live-v2-follow-the-leader", "stage-mode"],
    body: [
      {
        type: "p",
        text: "Tap **Live** on a gig (at a rehearsal the button is **Rehearse**) and the screen opens on the song. A strip at the top says where the band is in the setlist, the song fills the middle, and the big buttons sit at the bottom. Everything else is in **Options** (see [[live-v2-options]]).",
      },
      { type: "shot", id: "live-v2-screen", caption: "Before the first song: the song with its chord rows, the count-in's tempo beside the key, and Play." },
      {
        type: "list",
        title: "The strip at the top",
        items: [
          "On top, in small type, who leads: **Leading** for the admin, **Following** and the leader’s name for a member. Below, the song’s place in the setlist and its title, for example 04/12 Superstition. A song skipped tonight is crossed out.",
          "Under the title, the key and the BPM, then **Next** and the title of the next song, or **Last song**. For the admin who leads, the BPM is the count-in's, for example “Count-in · 100 BPM”. Songs skipped tonight are stepped over, and every song keeps its number.",
          "A thin bar with one piece per section of the song. While the band plays, the section being played is lit.",
          "Tap the strip to open the setlist. Following the leader goes on while you read it.",
          "At the right are two round buttons: **Options** and X (**Exit Live**; at a rehearsal, **Exit rehearsal**). On a very narrow screen only **Options** shows, with the way out inside it.",
          "With no internet, a tag says **Offline**, **Offline · band via Bluetooth**, or “Offline · content from …” with the time the songs were saved on the device.",
        ],
      },
      {
        type: "list",
        title: "The buttons at the bottom",
        items: [
          "**Prev** and **Next** go to the previous and the next song. On a narrow screen they are arrows only.",
          "The button in the middle changes with the moment. For the admin who leads it is **Play**. While the song plays it says **Playing**; in a rehearsal it is **Pause**, then **Resume**. On a song with no BPM it says **Leading** (see [[live-v2-lead-a-song]]).",
          "**Stop** has its own place beside it, for the admin who leads, and is off when nothing plays. Hold it to stop the song for everyone; during the count-in a tap is enough.",
          "For a member it is **Following**, **Back now** or **Follow** (see [[live-v2-follow-the-leader]]).",
        ],
      },
      {
        type: "list",
        title: "Over the song",
        items: [
          "**Up next**, near the end of the song (see [[live-v2-up-next]]).",
          "Your own notes on the song, when they are on (see [[my-notes-and-files]]).",
          "When the last song of the setlist has played out, **End of the setlist** and **Exit Live** (**Exit rehearsal** at a rehearsal).",
        ],
      },
      {
        type: "list",
        title: "Quiet while you play",
        items: [
          "While you play, BandWith’s own notifications don’t show and make no sound: they wait in the inbox with its red count, and one line says how many arrived once you close the song screen. While a song, a click or a count plays outside that screen it is the same.",
          "On Android, tap **Allow** beside **Silence calls and notifications while you play**, once, and turn on the access for BandWith. From then on Do Not Disturb turns on when you play and off after: calls and other apps stay silent. On Android 10 to 14, an app you let through Do Not Disturb still rings. On an older phone an incoming call can still show on the screen, and if your own Do Not Disturb is already on, it decides who can ring. Alarms still ring. After three hours with no touch, no new song and nothing playing, calls ring again until the next touch or song.",
          "On iPhone and iPad an app can’t silence calls. Tap **How** beside **Silence calls while you play**: the steps make a Focus just for BandWith, once, and it turns on by itself while BandWith is open. Keep Time Sensitive Notifications off in it: with them on, reminders and deliveries still sound. Your own Do Not Disturb stays as it is.",
          "On a computer, turn on Do Not Disturb yourself: a web page can’t silence other programs.",
          "The row shows before the first song, never over one that has started. Once closed, find it in **Band** › **Notifications**.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Leads. The middle button is **Play** (in a rehearsal, then **Pause**), with **Stop** beside it, and going to another song moves the whole band." },
          { role: "member", text: "Follows. The middle button is **Following**, and going to another song is a look that goes back to the leader's song by itself." },
        ],
      },
      {
        type: "devices",
        rows: [
          { devices: ["phone", "phoneLand", "duoClosed"], text: "The strip, the song and the buttons, as described above." },
          {
            devices: ["tablet", "web", "duoBook"],
            text: "On a wide screen in landscape and on a dual-screen phone open as a book, a column beside the song holds the venue, **Setlist** with every song (the current one highlighted, the next one outlined, with **Up next** and its start cue), the chord to play now and the next one in big type, where the band is (“Verse 1 · Bar 7”) and a map of the sections. Tap a song in the column to go to it. A title row over the song says **Leading**, **Following**, **Looking** or **On your own**. **Options** moves to the end of the bottom row.",
          },
          {
            devices: ["tablet"],
            text: "On a tablet held upright, a deck above the song holds one dot per song of the setlist, the title row, the chord now and the next one in big type, where the band is, the sections by name and the next song's start cue. The lyrics run in two columns when the screen is wide enough.",
          },
          {
            devices: ["duoLaptop"],
            text: "The song is on the upright half. The flat half holds the chord now and the next one, where the band is, the map of the sections, the next song's start cue and the buttons.",
          },
        ],
      },
    ],
  },
  {
    id: "live-v2-options",
    title: "Options on the song screen: views, text size and tools",
    summary: "Everything in the Options sheet of the song screen, row by row.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["options", "big chords", "text size", "transpose", "moving highlight", "next chord", "connection", "full screen", "exit live"],
    related: ["live-v2-screen", "live-v2-chords-on-the-beat", "live-v2-arrangement"],
    body: [
      {
        type: "p",
        text: "Tap **Options** on the strip, or at the end of the bottom row on a wide screen. The sheet holds everything you don't need on every beat. A row shows only when it applies to the song and to you.",
      },
      {
        type: "table",
        head: ["Row", "What it does"],
        rows: [
          ["**Stop the song for everyone**", "Shown while a song or a count-in runs, for who leads: one tap stops it, if holding **Stop** is hard."],
          [
            "**Lyrics**, **Lyrics & chords**, **Chord chart**, **Big chords**",
            "The view of the song. Only the views this song has are offered. **Big chords** shows the chord to play now and the next one in very large type instead of the song. It is offered for a song with chords and a BPM, and the choice is kept on this device.",
          ],
          ["**Text size**", "− and + make the song's text smaller or bigger."],
          ["**My key**", "− and + move the chords down or up a semitone, only for you. Shown when the song has chords."],
          ["**Arrangement**", "Admins only: the order the song's sections are played in (see [[live-v2-arrangement]])."],
          ["**Moving highlight**", "On, the chord to play now lights up while the band plays. Off hides it on this device (see [[live-v2-chords-on-the-beat]])."],
          ["**Show the next chord**", "**Off**, **½ beat** or **1 beat**: how early the next chord is outlined, on this device."],
          ["**Simplified chords**", "On, the passing chords (a beat or shorter) leave the chord chart and the lyrics on this device; the chord before them rings on. Off to start with."],
          ["**Connection**", "**Internet** and **Bluetooth**: a lit dot means that link to the band works now."],
          ["**For rehearsals**", "**Beat light** starts or stops the beat light. **Count-in** opens the count-in options (see [[stage-click]] and [[count-in]])."],
          ["**While the song plays**", "The leader's **Hold** and **Tap tempo**, shown while the band plays the song (see [[live-v2-lead-a-song]])."],
          ["Your notes", "The switch and the buttons for your own notes on this song (see [[my-notes-and-files]])."],
          ["**Playback: run the tracks from here**", "Admins, and the member named to run playback for the event: makes this device the one that plays the songs' audio (see [[stage-manager]]). Once it plays, its controls are on the screen again."],
          ["**Full screen**", "Gives the song the whole screen. The strip and the buttons stay."],
          ["**Exit Live**", "Closes the song screen. At a rehearsal the row says **Exit rehearsal**."],
        ],
      },
    ],
  },
  {
    id: "live-v2-lead-a-song",
    title: "Lead a song: Play, Sync here and tap tempo",
    summary: "As the admin who leads, count the band in with one button, move everyone to a point of the song and set the tempo by tapping.",
    roles: ["admin"],
    kind: "task",
    keywords: ["play", "count-in", "stop", "first chord", "sync here", "long-press", "tap tempo", "hold", "let go", "go on", "backing track", "track + band"],
    related: ["live-v2-screen", "live-v2-chords-on-the-beat", "live-v2-step-songs", "count-in", "song-live-settings"],
    body: [
      {
        type: "p",
        text: "As the admin who leads, you start every song with one button. The band is counted in, then every phone follows the song from bar 1.",
      },
      {
        type: "steps",
        title: "Start a song",
        items: [
          "Go to the song with **Next**, **Prev** or the setlist.",
          "Tap **Play**. Under the song's title you read the tempo of the count-in, for example “Count-in · 100 BPM”.",
          "Watch the count-in: it runs on every phone. On its last beat the screen shows **First chord** with the chord to start on.",
          "Play: the song starts on bar 1 for everyone. To stop it for the whole band, hold **Stop**, beside the middle button: a tap by mistake can't cut the song. During the count-in a tap is enough. In a rehearsal the middle button is **Pause**, then **Resume** from that bar or **From the top** (see [[stage-mode]]).",
        ],
      },
      {
        type: "list",
        items: [
          "**Play** is there on every song with a BPM, also with a backing track or while playback runs the audio. Its file starts lined up with the band's bar 1, and in the middle you read **Track + band** while that track plays.",
          "A song with no BPM can't be counted in: the button says **Leading** and the band still follows you from song to song. To add the BPM see [[song-live-settings]].",
          "How the band counts is set in the count-in options (see [[count-in]]).",
        ],
      },
      {
        type: "steps",
        title: "Move the band to a point of the song",
        items: [
          "While the band plays the song, press and hold a bar, a line or a section.",
          "Check the place: it is marked, and a card asks **Sync the band here?**",
          "Tap **Sync the band here**. Everyone jumps to that point, on the nearest beat. **Cancel** leaves the band where it is.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "A plain tap on the song moves nobody, so a touch by mistake can't move the band. The card goes away by itself after 8 seconds with no answer.",
      },
      {
        type: "steps",
        title: "Set the tempo by tapping",
        items: [
          "While the band plays the song, open **Options**.",
          "Under **While the song plays**, tap **Tap tempo** four times, steadily on the beat. After the first tap the button counts down: **Tap 3 more**.",
          "Read the new BPM on the button after the fourth tap. The band's screens follow it and nobody loses their place in the song.",
        ],
      },
      {
        type: "list",
        title: "Repeat a section or wait",
        items: [
          "**Hold**, beside **Tap tempo**, repeats the section being played (a vamp, a solo) until you tap **Let go**. While it repeats, **Let go** is also over the song.",
          "At a fermata the song waits for you: tap **Go on** over the song.",
          "With a pedal, while the band plays the song, a press moves everyone to the next or the previous section, on the beat.",
        ],
      },
    ],
  },
  {
    id: "live-v2-follow-the-leader",
    title: "Follow the leader, look ahead and come back",
    summary: "As a member, follow the leader's song and position, look at another song for a moment, or stay on your own.",
    roles: ["member"],
    kind: "task",
    keywords: ["follow", "following", "peek", "looking", "back now", "stay here", "on your own", "back to live"],
    related: ["live-v2-screen", "live-v2-step-songs", "live-v2-chords-on-the-beat", "stage-bluetooth-sync"],
    body: [
      {
        type: "p",
        text: "When you open the song screen you follow the leader. Nobody there yet? The middle says **Waiting for the leader** and you move your own screen. Once they are in, the song on your screen changes when the leader moves, and while the band plays the highlight moves with the music. One switch covers both: the middle button, **Following**. When your device loses the signal it says **No signal**, and it follows again by itself when the signal is back.",
      },
      {
        type: "steps",
        title: "Look at another song",
        items: [
          "Tap **Next** or **Prev**, swipe the song sideways, or tap the strip and pick a song from the setlist.",
          "Check the strip: it says **Looking** and a ring counts down. The middle button says **Back now**, with the seconds left under it.",
          "Wait: after 8 seconds your screen goes back to the leader's song, at the point the band is at. Every touch starts the 8 seconds again.",
          "Tap **Back now** to go back at once.",
        ],
      },
      {
        type: "steps",
        title: "Stay on your own",
        items: [
          "Tap **Stay here** on the strip while you look at another song. The strip says **On your own** and nothing moves your screen.",
          "Tap **Follow** to go back to the band.",
        ],
      },
      {
        type: "list",
        items: [
          "Tapping **Following** also puts you on your own, at any time.",
          "Looking at another song changes only your screen. The leader and the rest of the band don't see it.",
          "Under **Following** you read **Track + band** while the song's backing track plays.",
          "With no internet you still follow over Bluetooth when the leader's phone is near (see [[stage-bluetooth-sync]]).",
        ],
      },
    ],
  },
  {
    id: "live-v2-chords-on-the-beat",
    title: "The chord to play now, lit on its beat",
    summary: "While the band plays, the chord to play now lights up on its beat and the next one is outlined a little early.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["chord sync", "highlight", "moving highlight", "next chord", "half a beat", "big chords", "now", "next"],
    related: ["live-v2-options", "live-v2-lead-a-song", "live-v2-follow-the-leader"],
    body: [
      {
        type: "p",
        text: "While the band plays a song, the chord to play now lights up on its beat, in the chord chart and in the chords over the lyrics. The bar it is in keeps a soft highlight. The line being sung is tinted, with a thin bar along its left edge, so you find your place at a glance. Nothing on the screen moves or changes size.",
      },
      { type: "shot", id: "live-v2-chords-lit", caption: "G lit on its beat in the verse's chord row, the row softly lit, and the line being sung tinted, with the bar at its edge." },
      {
        type: "list",
        items: [
          "Chords written as a row at the top of a section, for example ♪ [Am] [F] [C] [G], are that section's progression: they repeat bar by bar under the sung lines, and the row stays softly lit while it plays. Bar lines (|) or a wider gap mark the bars; with neither, each chord is one bar.",
          "A row with nothing sung after it, such as an intro or a solo, plays its bars as many times as its “x2”, “(x3)” or “repeat” says. Words like “to top” or “D.C.” are shown, not played.",
          "A section written with no chords of its own, such as a second verse, plays the row of the last section of the same kind. Its chord shows in **Big chords** and beside the song on wide screens; nothing lights in the other section.",
          "The next chord is outlined a little early, so you see the change coming. A repeat of the chord being played is not outlined.",
          "Choose how early in **Options**, under **Show the next chord**: **Off**, **½ beat** or **1 beat**. It starts on **½ beat**.",
          "**Simplified chords** in **Options** hides the passing chords, a beat or shorter, in the chord chart and the lyrics on this device. The chord before them stays the one to play. It is off to start with.",
          "**Moving highlight** in **Options** hides the highlight on this device. It is on to start with.",
          "Both choices are kept on the device, not on your account.",
          "**Big chords** in **Options** shows only the chord now and the next one, very large.",
          "It needs a song with chords and a BPM that the leader started with **Play** (see [[live-v2-lead-a-song]]).",
        ],
      },
      {
        type: "devices",
        rows: [
          {
            devices: ["tablet", "web", "duoBook", "duoLaptop"],
            text: "The chord now and the next one are also shown in big type beside, above or under the song, with the beats left to the change.",
          },
        ],
      },
    ],
  },
  {
    id: "live-v2-step-songs",
    title: "Go to another song: buttons, swipe, pedals and Undo",
    summary: "Four ways to go to the next or the previous song while you play, and how the leader takes a swipe back.",
    roles: ["admin", "member"],
    kind: "task",
    keywords: ["swipe", "pedal", "page turner", "next song", "previous song", "undo", "arrow keys", "page down"],
    related: ["live-v2-screen", "live-v2-follow-the-leader", "live-v2-lead-a-song"],
    body: [
      {
        type: "p",
        text: "There are four ways to go to another song while you play. Songs skipped tonight are stepped over.",
      },
      {
        type: "list",
        items: [
          "Tap **Next** or **Prev** at the bottom.",
          "Swipe the song sideways: to the left for the next song, to the right for the previous one.",
          "Press a page-turn pedal or a key: → and Page Down go to the next song, ← and Page Up to the previous one, in every view. On a score whose pages stay still they turn its pages first.",
          "Tap the strip and pick a song from the setlist.",
        ],
      },
      {
        type: "roles",
        rows: [
          {
            role: "admin",
            text: "Every step moves the whole band. After a swipe, **Moved the band to … · Undo** shows for 3 seconds: tap it to bring the band back to the song before. While a song is playing, your swipe doesn't change song: use **Prev**, **Next** or the setlist. With nothing playing, or in pause, it does. While the band plays a song, or the song is paused, the pedal steps its sections instead (see [[live-v2-lead-a-song]]).",
          },
          { role: "member", text: "A step is a look at another song: your screen goes back to the leader's song by itself (see [[live-v2-follow-the-leader]])." },
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "A swipe counts only when it is clearly sideways and doesn't start at the screen's edge, so scrolling the lyrics doesn't change the song. On a chart wider than the screen, or on pages made larger, a sideways finger moves them and the song stays.",
      },
    ],
  },
  {
    id: "live-v2-up-next",
    title: "Up next: the next song and who starts it",
    summary: "Near the end of a song, a card shows the next song's key, BPM and start cue, and tells you when you are the one who starts.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["up next", "start cue", "who starts", "you start", "first chord", "next song", "key", "segue"],
    related: ["live-v2-screen", "live-v2-lead-a-song", "live-v2-step-songs"],
    body: [
      {
        type: "p",
        text: "While the band plays a song, in its last section or its last 8 bars, a card over the song says **Up next**. The strip already names the next song; the card adds what you need to start it.",
      },
      {
        type: "list",
        items: [
          "The next song's key and BPM.",
          "Its start cue, when the song has one: who starts, how (count-in, drum fill, a chord, single note, pad, the track or free start), on which chord, for how many bars and beats, and a short note. For example “Sam starts: drum fill · on Em7 · 1 bar”.",
          "When the cue names you, by your account or by the instrument you play, the card is filled with the highlight color and says **You start**.",
          "A gig's setlist can carry its own cue for a song. It wins over the song's cue, detail by detail.",
          "On the count-in's last beat, **First chord** shows the cue's chord, or else the first chord of the song.",
          "Songs skipped tonight don’t count: the card is about the next song the band will play.",
          "The last song has no card. When it has played out, the screen says **End of the setlist**.",
        ],
      },
      {
        type: "devices",
        rows: [
          { devices: ["tablet", "web", "duoBook"], text: "In landscape, the start cue also sits under the next song in the setlist column." },
          { devices: ["tablet", "duoLaptop"], text: "On an upright tablet and on the flat half of a dual-screen phone folded like a laptop, the next song's cue is on the deck all through the song: a filled **You start** card when it is yours, one line otherwise." },
        ],
      },
    ],
  },
  {
    id: "live-v2-arrangement",
    title: "Change the order a song's sections are played in",
    summary: "As admin, set the order of a song's sections for tonight only or for every time, from Options on the song screen.",
    roles: ["admin"],
    kind: "task",
    keywords: ["arrangement", "section order", "short version", "tonight only", "every time", "repeat chorus", "skip verse", "as written"],
    related: ["live-v2-options", "live-v2-lead-a-song", "lyrics-and-chords-format"],
    body: [
      {
        type: "p",
        text: "A song's arrangement is the order the band plays its sections in: repeat the chorus, leave out a verse, play a short version tonight. The highlight, the bars, the lines and the chords follow that order on every phone.",
      },
      {
        type: "steps",
        items: [
          "On the song screen, go to the song and tap **Options**.",
          "Tap **Arrangement**. The row shows the order played now.",
          "Under **Order**, move a section up or down with the arrows, or take it out with ×.",
          "Under **Add a section**, tap a section's name to add it at the end of the order. Tap it again to play it once more.",
          "Under **Save for**, pick **Tonight only** (this gig's setlist) or **Every time** (the song itself).",
          "Tap **Save**.",
        ],
      },
      {
        type: "list",
        items: [
          "**As written** puts the order back to the song as it is written. Tap **Save** to keep it that way.",
          "Tonight's order wins over the song's own, as a whole. The sheet says which one is in use: “Tonight has its own order.” or “The song has its own order.”",
          "The row is there for a song with at least two sections.",
          "A song played with a backing track keeps the recording's order: the row says **As the recording** and the sheet has nothing to change.",
          "At a rehearsal there is no **Tonight only**: the order is saved on the song.",
          "The playback device plays no audio file for a song with its own order.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "When the song's recording is a cut and its sections are marked (see [[live-v2-track-sections]]), the screens follow those sections and the playback device still plays the file. An order of your own, or **As written**, wins over them: then no file plays.",
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Sets the order from **Options**." },
          { role: "member", text: "Follows the order on the screen. There is no **Arrangement** row in **Options**." },
        ],
      },
    ],
  },
  {
    id: "live-v2-tempo-map",
    title: "Find the tempo of a recording, its bar 1 and its changes",
    summary: "As admin, let the app listen to a song's recording: it finds the BPM, where bar 1 is and where the tempo changes, so every screen follows the recording bar by bar.",
    roles: ["admin"],
    kind: "task",
    keywords: ["tempo map", "tempo change", "backing track", "sequence", "click track", "click stem", "midi", "daw", "bar 1", "first downbeat", "ritardando"],
    related: ["live-v2-lead-a-song", "edit-or-delete-a-song", "song-live-settings", "song-fields"],
    body: [
      {
        type: "p",
        text: "With a recording on the song, the app can listen to it and find its BPM, where bar 1 is and every speed-up or slow-down. The highlight, the chords, the beat light and the count-in then follow the recording bar by bar on every phone.",
      },
      {
        type: "steps",
        title: "Find the tempo",
        items: [
          "Open the song's page and tap **Edit song**. In **Details**, open **Tempo & track**.",
          "Tap **Find the tempo**. The app listens on your device, also to a file you just picked: it takes a few seconds, more for a long song.",
          "Tap **Listen**: the recording plays with a click. The clicks don't fall on the beat? Tap **Half** or **Double**, or tap along on **Tap**.",
          "When a recording can be counted in more than one way, or the song has a tempo already, the app shows what to choose from, at most three, each with its button to hear it. **Use** takes one, **Keep** leaves what the song has: nothing changes before that.",
          "Tap **Save** at the top: all of it is saved with the song.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "A YouTube, Spotify or other link can't be listened to. Add the recording as a file in **Details**, or use **Tap**.",
      },
      {
        type: "steps",
        title: "Set bar 1",
        items: [
          "Under **Where the song starts** you see the recording with a 1 on it. That is bar 1: where the count ends and the music is counted from.",
          "Drag the 1, or move it a beat at a time with − and +.",
          "Tap **Hear bar 1** to hear it with the click. While it plays, you can also tap **This is the 1** right on it.",
        ],
      },
      {
        type: "list",
        title: "Tempo changes",
        items: [
          "Under **Tempo changes** each line says from when, and how fast. **Hear the change** plays the first one with the click.",
          "The pencil corrects a line, the bin takes it out, **Add a change** adds one. The app follows the song, but it may not hear one that slows down only in its last few beats: add that change by hand.",
          "Was the recording made with a click? **Click track** reads the click on its own and **MIDI file** a standard MIDI file with the tempo: both are exact. Export them from the same start as the recording.",
        ],
      },
      {
        type: "list",
        title: "Good to know",
        items: [
          "The tempo of the recording, its bar 1 and its changes belong to that file. Change the song's recording and they are not used for the new one: find them again.",
          "Does the song's BPM differ from the recording's? The app says so, and the words follow the recording. Choose which of the two to use.",
          "The count-in uses the tempo of bar 1. If the recording counts in by itself, the app says it under **Count-in**: **Use that count** adds no clicks over it.",
          "A song with no tempo changes plays at one BPM. A section named with a tempo, for example “Bridge = 92”, plays at 92.",
          "The tempo changes are not used for a song with its own order of sections (see [[live-v2-arrangement]]). With the song parts marked on a cut recording they are (see [[live-v2-track-sections]]).",
        ],
      },
      { type: "shot", id: "live-v2-bar1-found", caption: "Tempo & track with the tempo found in the recording: the BPM, bar 1 and where it changes." },
      {
        type: "note",
        tone: "privacy",
        text: "The recording is listened to on your device. The click track and the MIDI file you pick are read there too, and are not uploaded.",
      },
    ],
  },
  {
    id: "live-v2-ready-for-live",
    title: "Ready to play: what a song needs before the gig",
    summary: "On a song and on a setlist, see what the screens need to follow each song with the band and, as admin, how to fix it.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["ready for live", "readiness", "bar 1", "tempo", "chord rows", "track length", "things to fix", "setlist", "medley"],
    related: ["live-v2-chords-on-the-beat", "live-v2-tempo-map", "live-v2-sync-lines", "live-v2-lead-a-song"],
    body: [
      {
        type: "p",
        text: "Before the gig, BandWith checks what the screens need to follow each song with the band. In the song's menu, the **Ready to play** row shows a check, or how many things there are to fix. Tap it to see the list. For an admin, each fix is a button that opens the song's editor at that step.",
      },
      {
        type: "table",
        head: ["Check", "Ready when", "How an admin fixes it"],
        rows: [
          ["**Tempo**", "The song has a BPM. Without one, the screens can’t follow it.", "“Set the tempo: tap it or take it from the recording.” opens the **BPM** in **Details**."],
          ["**Bar 1**", "The song has no track, or bar 1 is set in its track (see [[live-v2-tempo-map]]). Without it, the track and the screens can be off by the count-in.", "“Set where bar 1 is, under Where the song starts.” opens **Where the song starts**. The app can find it in the track."],
          ["**Chords**", "The song has a chord chart, chords over the words or chord rows (see [[live-v2-chords-on-the-beat]]). With words only, only the words show. With nothing written, it's information only: the track and the beat light still play, and the song isn't counted as not ready.", "Nothing to fix. To light chords while you play, write them over the words or in rows, or import a chord chart."],
          ["**Lyrics timing**", "Timed with [[live-v2-sync-lines]], or estimated from the song's length (information only). Editing the words keeps the timing of every line still there (a word fixed keeps it all); a line that is new needs its time tapped again: that is a fix, for example “Line 9 · Tap its time again”.", "“Time the lyrics again, under Lyrics timing.” opens **Lyrics timing**."],
          ["**Track length**", "The track is not much shorter than the lyrics, or the song parts it plays are marked (see [[live-v2-track-sections]]). Otherwise a cut version, such as a medley, would spread the whole lyrics over less time.", "“Mark the song parts this track plays, under Song parts on the recording.” opens **Song parts on the recording**."],
        ],
      },
      { type: "shot", id: "live-v2-ready-song", caption: "Ready to play on a song whose track has no bar 1 yet: each check, and the fix an admin sees." },
      {
        type: "list",
        title: "On a setlist",
        items: [
          "A gig's or a rehearsal's setlist shows a line such as “3 songs aren’t ready to play”. Tap it to see those songs and what each one is missing.",
          "When every song is ready, the line says **All songs are ready to play**.",
        ],
      },
      { type: "shot", id: "live-v2-ready-setlist", caption: "Tonight's setlist: the line under the songs says one song isn't ready to play." },
      {
        type: "note",
        tone: "tip",
        text: "Admins see how to fix each check, and each fix opens the song's editor at that step. Members see the status only, with **Tell the admin** to send the admin what is missing. On a setlist they read “Your admins can fix these before the gig.”",
      },
    ],
  },
  {
    id: "live-v2-sync-lines",
    title: "Lyrics timing: tap where each line starts",
    summary: "As admin, tap along with the song's track, or give the bars each line lasts, so the screens follow the lines where they’re sung.",
    roles: ["admin"],
    kind: "task",
    keywords: ["sync lines", "tap along", "bars per line", "line timing", "lyrics timing", "undo", "back 5 s", "estimated", "words changed"],
    related: ["live-v2-ready-for-live", "live-v2-tempo-map", "live-v2-chords-on-the-beat"],
    body: [
      {
        type: "p",
        text: "The app places the lines from the song's length until you time them. Timing takes one listen: tap when each line starts, and the screens follow the lines where they’re sung. The sections and their chord rows follow the lines too, so a long verse or a short chorus plays the bars it really has.",
      },
      {
        type: "steps",
        title: "Open Lyrics timing",
        items: ["Open the song's page and tap **Edit song**. In **Details**, open **Tempo & track**: the row is at its end.", "Tap **Lyrics timing**. The row shows what is saved: **Estimated from the song’s length.**, **Synced: tapped along with the track**, **Synced: bars per line** or **Synced: times from a .lrc file** (see [[import-chords-and-lyrics]])."],
      },
      {
        type: "steps",
        title: "Tap along with the track",
        items: ["Tap **Play**. On the big button you see the next line to tap. On a dual-screen device folded like a laptop, the lines are on the upper half and the buttons on the lower half, under your hands.", "Tap the button as each line starts. A chord row with nothing sung after it, such as an intro or a solo, is tapped when its chords start; a row with sung lines after it starts with them.", "Tapped too early? **Undo** takes the last tap back. Lost your place? **Back 5 s** moves the track back and drops the lines tapped after that point. **Start over** clears them all.", "When every line is tapped, tap **Done**, then **Save** at the top of the song.", "Need a break? Close it (X, Back or a tap outside): it asks, for example, “Save 12 lines?”. **Save**, under **You finish it later**, keeps your taps on this device, and opening **Lyrics timing** again picks up at the next line. **Keep going** stays, **Discard** drops them."],
      },
      { type: "shot", id: "live-v2-sync-lines", caption: "Lyrics timing while the track plays: three lines tapped, the next one on the big button." },
      {
        type: "steps",
        title: "Move all the lines together",
        items: [
          "The lines light a touch too early or too late, all of them? Open **Lyrics timing** on a song timed on its track: under the buttons there is **Move all lines**.",
          "Tap **Play**, or a line of the list to start just before it. **Lit now** shows the line that would light at that moment.",
          "Tap 0.1 s or 0.5 s under **Earlier** or **Later** until it is right, then tap **Done** and save the song.",
        ],
      },
      {
        type: "steps",
        title: "No track: bars per line",
        items: ["Without a recording, with one this device can’t play, or in **Bars per line**, each line has − and + to say how many bars it lasts, from bar 1. It starts from the app estimate.", "Tap **Done** and save the song. **Use the estimate** removes a saved timing."],
      },
      {
        type: "steps",
        title: "Two voices at once",
        items: [
          "When two singers overlap, in **Bars per line** turn on **Together** between their two lines (it's there when neighboring lines have different voices, marked in the lyrics). Both stay lit until the next line or a solo starts, each with its own chords.",
          "Tap **Done** and save the song. Where the lines start doesn't change.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "The timing counts from bar 1 and follows the tempo changes, so set bar 1 under **Where the song starts** first when the track has a count-in. A tempo change later keeps the timing, and so does editing the words: when you save them the app says “Saved. Timing kept”, or names the new lines to tap again. The step needs the lyrics: without them it says “Write the lyrics first.”",
      },
      {
        type: "note",
        tone: "tip",
        text: "A recording cut to some sections (see [[live-v2-track-sections]]) can't be tapped along: use **Bars per line**. Lines tapped before its song parts were marked need timing again.",
      },
    ],
  },
  {
    id: "live-v2-track-sections",
    title: "Mark the song parts a cut recording plays",
    summary: "As admin, when a song's recording is a short version or a piece of a medley, mark the song parts it plays so the screens follow them and the track still plays.",
    roles: ["admin"],
    kind: "task",
    keywords: ["song parts on the recording", "sections on this track", "cut version", "short version", "medley", "backing track", "track shorter", "as written"],
    related: ["live-v2-ready-for-live", "live-v2-arrangement", "live-v2-tempo-map", "live-v2-sync-lines"],
    body: [
      {
        type: "p",
        text: "A recording that skips sections (a short version, a piece of a medley) doesn't match the song as written. **Ready to play** then says “The track looks much shorter than the lyrics (a cut version?).” Mark the sections the recording plays, in its order: the screens follow them on every phone, and the playback device still plays the file, lined up bar by bar.",
      },
      {
        type: "steps",
        title: "Mark the song parts",
        items: [
          "Open the song's page and tap **Edit song**. In **Details**, open **Tempo & track**: the row is at its end.",
          "Tap **Song parts on the recording** (**Song parts on the track** when you play with a track). The row shows **As written** or the sections marked.",
          "Under **Order**, take out with × the sections the recording skips, and move the others with the arrows into the recording's order.",
          "Under **Add a section**, tap a section's name to add it at the end, for example a chorus the recording plays once more.",
          "Tap **Done**, then **Save** at the top of the song.",
        ],
      },
      { type: "shot", id: "live-v2-track-sections", caption: "Song parts on the recording: the order the recording plays, Add a section, As written and Done." },
      {
        type: "list",
        title: "Good to know",
        items: [
          "The row is there for a song with an uploaded recording and at least two sections.",
          "The sections are marked for one recording. Change the song's recording and they are not used until you mark them again.",
          "**As written** clears them: the recording plays the song as written.",
          "The tempo changes and bar 1 belong to the recording, so they still apply.",
          "An order the band sets on the song screen, or **As written** there, wins over the recording's sections. Then the playback device plays no file (see [[live-v2-arrangement]]).",
          "A recording cut to some sections can't be tapped along in **Lyrics timing**: use **Bars per line**.",
        ],
      },
      {
        type: "roles",
        rows: [
          {
            role: "admin",
            text: "Marks the song parts in the song's editor, under **Tempo & track**.",
          },
          {
            role: "member",
            text: "Follows them while playing. Sees whether the step is done, with **Tell the admin**.",
          },
        ],
      },
    ],
  },
];
