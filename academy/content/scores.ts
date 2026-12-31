import type { Article } from './types';

/**
 * Digital scores (MusicXML, a part for every player), written ahead of their
 * switch-on. Shown only while the docs switch `scores` is on (./switches.ts);
 * they join the music area after its own articles. Link to these articles only
 * from each other: an article that is always shown must not link here.
 */
export const scoresArticles: Article[] = [
  {
    id: "read-a-digital-score",
    title: "Read your part of a digital score",
    summary: "Open a song with a digital score and see your own part; while you play, the bar being played lights up.",
    roles: ["admin","member","deputy"],
    kind: "task",
    keywords: ["score","sheet music","notes","parts","MusicXML","my part","read music"],
    related: ["read-a-song","follow-the-tempo","offline-mode"],
    body: [
      { type: "steps", items: [
        "Open a song that has a digital score. If you have a part, you can read it under **Score**.",
        "If the app asks **Which part do you play?**, pick yours.",
        "Tap the part’s name to open another part or, when there is more than one, the **Full score**.",
      ] },
      { type: "list", title: "Follow the band", items: [
        "On the song's page too, your part moves with the song when you tap **Play**.",
        "On your part, **My pencil** writes on a note or on the whole bar. A mark on a note stays on that part; one on a bar shows on the chart and on every part. See [[my-pencil]].",
        "A tab in another key moves too: its frets are chosen again for one hand, and a note the strings can’t play shows “?”.",
        "While you play, when the song is followed (see [[follow-the-tempo]]), the bar being played lights up on your part. In a long rest, you see the bars counted.",
        "If the score’s bars aren’t the ones the song follows, the score stays still.",
        "With no signal: with **Automatic download** on, the phone and tablet apps keep the scores of your band’s setlists. Get the gig ready while you have internet, and your part opens at the venue. With **Wi-Fi only** on, they wait for Wi-Fi. On the web, open the score once with a connection.",
        "**Band** › **You & settings** › **App settings** › **Offline & sync** shows the space the scores take on this device.",
      ] },
    ],
  },
  {
    id: "add-a-digital-score",
    title: "Add a digital score to a song",
    summary: "Choose a MusicXML file, check who plays what and share the parts.",
    roles: ["admin"],
    kind: "task",
    keywords: ["add score","import score","MusicXML","mxl","MuseScore","Sibelius","Finale","Dorico","parts","arranger"],
    related: ["read-a-digital-score","song-menu-actions","edit-or-delete-a-song"],
    body: [
      { type: "steps", items: [
        "Open the song and, under **Files**, tap **Add a digital score**.",
        "Tap **Choose a file** and pick a MusicXML file (.musicxml or .mxl). MuseScore, Sibelius, Finale and Dorico can all export one. Their own files (.mscz, .sib) don’t work.",
        "Check who plays what. The app fills it in from each member’s instrument, and you can change it. More than one person can share a part.",
        "Tap **Share the parts**. Each person who gets a part receives a notification.",
      ] },
      { type: "list", title: "Later", items: [
        "Under **Files**, **Parts** changes who plays what.",
        "**Replace the file** puts in a corrected version. People keep the part that is still in it.",
        "**Remove the score** takes it away from the whole band. The song stays.",
        "Only a PDF? Add it with **Add a file**. It isn’t split into parts, but its pages can follow the song when it has its words or chart too: see [[score-pages]].",
        "A file can be up to 20 MB. Adding one needs a connection.",
      ] },
    ],
  },
  {
    id: "lead-with-a-digital-score",
    title: "Take everyone to a bar in a score",
    summary: "Whoever leads the band can move every part to a letter or a bar number.",
    roles: ["admin","member"],
    kind: "task",
    keywords: ["jump","bar number","rehearsal letter","take everyone","lead","score"],
    related: ["read-a-digital-score","follow-the-tempo"],
    body: [
      { type: "steps", items: [
        "On the song screen, open your part of the score.",
        "Tap **Take everyone to…**.",
        "Pick a letter, or type a **Bar number**, then tap the button to go: everyone’s part goes there.",
      ] },
      { type: "list", title: "Good to know", items: [
        "Only whoever leads the band sees **Take everyone to…**.",
        "It works when the score follows the song.",
      ] },
    ],
  },
];
