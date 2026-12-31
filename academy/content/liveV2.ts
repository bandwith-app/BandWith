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
        text: "On the day, tap **Live** on a gig (at a rehearsal the button is **Rehearse**) and the screen opens on the song. A strip at the top says where the band is in the setlist, the song fills the middle, and the big buttons sit at the bottom. Everything else is in **Options** (see [[live-v2-options]]).",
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
          "With no internet, a tag says **Offline**, **Offline · Bluetooth**, or “Offline · …” with the time the songs were saved on the device.",
        ],
      },
      {
        type: "list",
        title: "The buttons at the bottom",
        items: [
          "**Prev** and **Next** go to the previous and the next song. On a narrow screen they are arrows only. While a song is playing, hold the button for half a second to change song: a tap only says **Hold to change song**.",
          "The button in the middle changes with the moment. For the admin who leads it is **Play**. While the song plays it says **Playing**; in a rehearsal it is **Pause**, then **Resume**. On a song with no BPM it says **Leading** (see [[live-v2-lead-a-song]]).",
          "**Stop** has its own place beside it, for the admin who leads, and is off when nothing plays. Hold it to stop the song for everyone; during the count-in a tap is enough.",
          "When a song has played out, the bar says **End of the song** and stays there. The leader’s middle button becomes **From the top**, to play it again; **Next** goes on with a tap.",
          "For a member it is **Following**, **Back now** or **Follow** (see [[live-v2-follow-the-leader]]). On a song with a tempo, the member also has the beat light beside it: the tempo with **Light** under it (**Beat light** on a wide screen), tap to start or stop (see [[stage-click]]).",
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
          "While you play, BandWith’s own notifications don’t show and make no sound: they wait in the inbox with its red count, and one line says how many arrived once you close the song screen. While a song, a click or a count plays outside that screen it is the same. The phone’s reminder to leave is held back too: if its time passes while you play, it isn’t shown afterwards.",
          "On Android, tap **Allow** beside **Silence calls and notifications while you play**, once, and turn on the access for BandWith. From then on Do Not Disturb turns on when you play and off after: calls and other apps stay silent. On Android 10 to 14, an app you let through Do Not Disturb still rings. On an older phone an incoming call can still show on the screen, and if your own Do Not Disturb is already on, it decides who can ring. Alarms still ring. After three hours with no touch, no new song and nothing playing, calls ring again until the next touch or song.",
          "On iPhone and iPad an app can’t silence calls. Tap **How** beside **Silence calls while you play**: the steps make a Focus just for BandWith, once, and it turns on by itself while BandWith is open. Keep Time Sensitive Notifications off in it: with them on, reminders and deliveries still sound. Your own Do Not Disturb stays as it is.",
          "On a computer, turn on Do Not Disturb yourself: a web page can’t silence other programs.",
          "The row shows before the first song, never over one that has started. Once closed, find it in **Band** › **You & settings** › **Notifications**.",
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
          "Who counts the band in, the app or someone in the band, is set in the count-in options (see [[count-in]]).",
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
          "With a pedal, while the band plays the song, a press moves everyone to the next or the previous section, on the beat. In the first and the last section, keep it down to go to the song before or after.",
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
          "Tap **Next** or **Prev** at the bottom. While a song plays, hold it for half a second.",
          "Swipe the song sideways: to the left for the next song, to the right for the previous one.",
          "Press a page-turn pedal or a key: → and Page Down go to the next song, ← and Page Up to the previous one, in every view. On a score whose pages stay still they turn its pages first. While a song plays, whoever leads keeps it down: a single press never changes the song.",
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
    summary: "As admin, let the app listen to a song's file: in Track it finds the BPM, bar 1 and the tempo changes, so every screen follows it bar by bar.",
    roles: ["admin"],
    kind: "task",
    keywords: ["tempo map", "tempo change", "backing track", "sequence", "click track", "click stem", "midi", "daw", "bar 1", "first downbeat", "ritardando"],
    related: ["live-v2-lead-a-song", "edit-or-delete-a-song", "song-live-settings", "song-fields"],
    body: [
      {
        type: "p",
        text: "With a file on the song (its recording, or a backing track), the app can listen to it and find its BPM, where bar 1 is and every speed-up or slow-down. The highlight, the chords, the beat light and the count-in then follow it bar by bar on every phone.",
      },
      {
        type: "steps",
        title: "Find the tempo",
        items: [
          "Open the song's page and open **Options** (•••) and tap **Edit song**. In **Details**, under **Track**, tap **Make the words follow**. The first time, the app listens to the file on your device: it takes a few seconds, more for a long song.",
          "**Track** opens on **Tempo**, with the song drawn on its bars. Tap **Play** with **Click** on. The app can get it wrong: does the high click fall on the first beat of each bar? Then tap **In time**. If not, **Not in time** takes you to the 1.",
          "Is the tempo itself wrong, too fast or too slow? Open the tempo's row and tap **Half** or **Double**, or tap along on **Tap**. **Find it again** listens to the file once more.",
          "When the file can be counted in more than one way, you choose: **Use** takes one, **Keep** leaves what there is, and each has its button to hear it. When the song says another BPM than the file, the app asks which one is right: **Track tempo** or **Song tempo**.",
          "With a file in stereo the app may then offer a click on one side: **Add click** or **Keep stereo**. Tap **Save** at the top of the song: all of it is saved with it.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "A YouTube, Spotify or other link can't be listened to. Add the file in **Details** with **Add a backing track**, or tap **Play over the recording** when the song has one. With no file, **Track** still opens, with **Count the song in bars**: the bars go at the song's tempo.",
      },
      {
        type: "steps",
        title: "Set bar 1",
        items: [
          "On **Tempo**, the 1 on the drawing of the song is bar 1: where the count ends and the music is counted from. Drag it to the first beat.",
          "Under the answer, **Move the 1** moves it a beat at a time with − and +, **By a touch** a little, and the line says where bar 1 starts. **Hear bar 1** plays it with the click.",
        ],
      },
      {
        type: "list",
        title: "Tempo changes",
        items: [
          "To add one, play or tap the song's drawing at the place, then tap the button that adds a tempo change at that bar. Each change has its row, with the bar it starts at and how fast. **Hear the change** plays it with the click, **Remove** takes it out.",
          "The app follows the file, but it may not hear one that slows down only in its last few beats: add that change by hand.",
          "Was the file made with a click? Under **Exact tempo from your DAW**, **Click track** reads the click on its own and **MIDI file** a standard MIDI file with the tempo: both are exact. Export them from the same project as the file.",
        ],
      },
      {
        type: "list",
        title: "Good to know",
        items: [
          "The bars, bar 1 and the tempo changes belong to that file. Put another file on the song and the **Make the words follow** row asks you to check the tempo again.",
          "The count-in uses the tempo of bar 1. If the backing track counts in by itself, the app says it under **Count-in**: **Use that count** adds no clicks over it. If the recording’s own drums play before bar 1, turn on **Drums before bar 1** there: the count shows its numbers and our click stays silent once the recording is heard, when the phone that plays it has it ready. Update the app on every phone.",
          "A song with no tempo changes plays at one BPM.",
          "The tempo changes are not used while the band plays its own order of sections (see [[live-v2-arrangement]]).",
          "With Pro, the app can also play the click apart, on one side, in time with the track. The track as it is stays free.",
          "The track changes key with the song once you say its own: on **Sound**, **This file is in**. A track longer than 7 minutes can't change key.",
        ],
      },
      {
        type: "shot",
        id: "live-v2-bar1-found",
        caption: "Track, on Tempo: the tempo found in the file, bar 1 and the buttons to hear it.",
      },
      {
        type: "note",
        tone: "privacy",
        text: "The file is listened to on your device. The click track and the MIDI file you pick are read there too, and are not uploaded.",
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
          ["**Bar 1**", "The song has no file to play over, or bar 1 is set in **Track** (see [[live-v2-tempo-map]]). Without it, the track and the screens can be off by the count-in.", "“Set the tempo and bar 1, in Track.” leads to **Details**, under **Track**: tap **Make the words follow**."],
          ["**Chords**", "The song has a chord chart, chords over the words or chord rows (see [[live-v2-chords-on-the-beat]]). With words only, only the words show. With nothing written, it's information only: the track and the beat light still play, and the song isn't counted as not ready.", "Nothing to fix. To light chords while you play, write them over the words or in rows, or import a chord chart."],
          ["**Lyrics timing**", "Checked in **Track** (see [[live-v2-sync-lines]]), or estimated from the song's length (information only). A new or changed line may need its place checked again: that is a fix, for example “Line 9 · Tap its time again”.", "“Check where the lyrics come in, in Track.” leads to **Make the words follow**, then **Lyrics**."],
          ["**Track length**", "The track is not much shorter than the lyrics, or its sections in **Track** say what it plays (see [[live-v2-track-sections]]). Otherwise a cut version, such as a medley, would spread the whole lyrics over less time.", "“Check the sections, in Track.” leads to **Make the words follow**, then **Sections**."],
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
    title: "Lyrics timing: check where each line comes in",
    summary: "As admin, see where each line of the lyrics lands on the bars of the song, and correct it by hand or by ear, so the screens follow the words where they're sung.",
    roles: ["admin"],
    kind: "task",
    keywords: ["sync lines", "tap along", "bars per line", "line timing", "lyrics timing", "undo", "back 5 s", "estimated", "words changed"],
    related: ["live-v2-ready-for-live", "live-v2-tempo-map", "live-v2-chords-on-the-beat"],
    body: [
      {
        type: "p",
        text: "**Track** places every line on the bars, from the chords and the sections. Listen once and correct what comes in early or late: the screens then follow the lines where they're sung.",
      },
      {
        type: "steps",
        title: "Open the lyrics",
        items: [
          "Open the song's page and open **Options** (•••) and tap **Edit song**. In **Details**, under **Track**, tap **Make the words follow**.",
          "Tap **Lyrics**. The heading asks **Do the lyrics follow?** A dot on a tab means there is still something to check there.",
        ],
      },
      {
        type: "steps",
        title: "Listen and move a line",
        items: [
          "Tap **Play**: each line lights up on its bar.",
          "A line comes early or late? Tap it, then move it with − and +, a beat or a bar at a time. **Hear it** plays from just before it.",
          "When the lines come in where they're sung, tap **They follow**, then **Save** at the top of the song.",
        ],
      },
      {
        type: "shot",
        id: "live-v2-sync-lines",
        caption: "Track, on Lyrics: the lines on their bars, with the buttons to move one and to hear it.",
      },
      {
        type: "steps",
        title: "Do one section again by ear",
        items: [
          "Tap **By ear** on a section: it plays, and you see the next line to tap.",
          "Tap the big **Tap** button as each line starts. **One back** takes the last tap back.",
          "After the section's last line the marking ends, and the section plays again so you can listen.",
        ],
      },
      {
        type: "steps",
        title: "All of them early or late",
        items: [
          "Do all the lines come in a touch early or late? Then bar 1 is off: on **Tempo**, drag the 1, or move it with **By a touch** under **Move the 1** (see [[live-v2-tempo-map]]).",
          "The lines move with the bars.",
        ],
      },
      {
        type: "steps",
        title: "Two voices at once",
        items: [
          "When two singers overlap, turn on **Together** between their two lines (it's there when neighboring lines have different voices, marked in the lyrics). Both stay lit until the next line starts.",
          "Tap **Save** at the top of the song.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Change the words later and the **Make the words follow** row says **The lyrics changed: check them**. A song with no words shows **Add the lyrics to the song and they land on the bars here.**",
      },
      {
        type: "note",
        tone: "tip",
        text: "Does the file skip part of the song? Take that section out on **Sections** (see [[live-v2-track-sections]]): its lines are left out, and **Put back** brings them back.",
      },
    ],
  },
  {
    id: "live-v2-track-sections",
    title: "Sections: match them to the file, also a cut version",
    summary: "As admin, check that the sections match the song's file bar by bar, and take out what a short version or a piece of a medley skips.",
    roles: ["admin"],
    kind: "task",
    keywords: ["song parts on the recording", "sections on this track", "cut version", "short version", "medley", "backing track", "track shorter", "as written"],
    related: ["live-v2-ready-for-live", "live-v2-arrangement", "live-v2-tempo-map", "live-v2-sync-lines"],
    body: [
      {
        type: "p",
        text: "A file that skips sections (a short version, a piece of a medley) doesn't match the song as written. **Ready to play** then says “The track looks much shorter than the lyrics (a cut version?).” In **Track**, on **Sections**, say what the file plays: the screens follow it on every phone, bar by bar.",
      },
      {
        type: "steps",
        title: "Match the sections",
        items: [
          "Open the song's page and open **Options** (•••) and tap **Edit song**. In **Details**, under **Track**, tap **Make the words follow**, then **Sections**.",
          "Each section has its bars: − and + make it shorter or longer. Tap a section to rename it, or to take it out with the bin when the file skips it.",
          "To cut one in two, play or tap the song's drawing at that bar, then tap the button that starts a section there.",
          "Or tap **Tap them while it plays**: the file plays, and you tap **Tap** as each section starts. **One back** takes a tap back, **Done** keeps what you marked.",
          "Tap **They match**, then **Save** at the top of the song.",
        ],
      },
      {
        type: "shot",
        id: "live-v2-track-sections",
        caption: "Track, on Sections: the sections one after the other, each in bars.",
      },
      {
        type: "list",
        title: "Good to know",
        items: [
          "Under the heading the app says whether the bars add up to the file.",
          "The lines of a section you take out are left out: **Lyrics** says how many, with **Put back**.",
          "**Undo**, at the top of **Track**, takes the last change back.",
          "The sections belong to one file. Put another file on the song and check them again.",
          "An order the band sets on the song screen, or **As written** there, wins over the file's sections. Then the playback device plays no file (see [[live-v2-arrangement]]).",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Matches the sections in the song's editor, in **Track**." },
          { role: "member", text: "Follows them while playing. Sees whether the step is done, with **Tell the admin**." },
        ],
      },
    ],
  },
];
