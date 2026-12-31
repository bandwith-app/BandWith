import type { ChannelPage } from './types';

export const page: ChannelPage = {
  slug: 'songs',
  title: 'Songs & setlists',
  seoTitle: 'Setlist App for Bands: Songs, Keys & Set Times | BandWith',
  description: 'A setlist app for bands: songs with their keys and lyrics, the length of each set, your own version of any song, and setlists that open with no signal.',
  ogTitle: 'Songs & setlists · Ready to play.',
  hero: {
    heading: { lines: ['The band’s setlists.', 'Ready to play.'], em: 'play.' },
    lead: 'A setlist app for the whole band: keys, tempos, lyrics with chords and sheet music, in one Repertoire every member can read. Keep your own version of any song in My songs, in the key you need.',
    chips: [
      { icon: 'music', label: 'Lyrics, charts, scores' },
      { icon: 'users', label: 'The band’s and yours' },
      { icon: 'sliders', label: 'Your key, your screen' },
      { icon: 'list-music', label: 'Setlists & sets' },
    ],
  },
  flow: {
    heading: { lines: ['From the first chord', 'to the last encore.'] },
    steps: [
      { title: 'Fill the Repertoire', body: 'Add a song with just its title; the key, the BPM, the words and the chords can wait. Or import a CSV or text list of up to 2000 songs. New ones start as Learning, until an admin marks them Ready.', shot: 'music-repertoire', region: [0.3, 0.73], badge: '17 ready' },
      { title: 'Read it your way', body: 'A song opens on the words, the chart or the score, whichever you play from. Show or hide the chords, set the size, tap a chord to see its shape. My key moves the chords on your screen only. Press Play and the words or the chart follow the song.', shot: 'music-reader', region: [0.05, 0.47], badge: 'My key' },
      { title: 'Make it your own', body: 'Make my version copies a band’s song into My songs, where only you see it. Change the key, the words or the chords. D +2 says how far yours is from the band’s. Better than theirs? An admin updates the band’s song, a member suggests it.', shot: 'music-suggestions', region: [0.3, 0.7], badge: 'D +2' },
      { title: 'Build the set, then play it', body: 'Tap Add songs, filter by genre, drag them into order and tap Save. An admin can give a song another key in this setlist only. Play setlist runs through it: when a song ends, the next one starts by itself.', shot: 'music-setlist-editor', region: [0.28, 0.72], badge: '11 songs' },
    ],
  },
  demo: {
    kind: 'songs',
    heading: { lines: ['Your key.', 'Same song.'] },
    lead: 'A made-up song in the band’s format. Switch between Lyrics and Chart, turn Chords on or off, move My key up or down, and tap the key to go back. The band’s copy never moves.',
  },
  roles: {
    heading: { lines: ['Admins edit.', 'Everyone reads.'] },
    lead: 'Every active member reads and plays every song and setlist. Changes to the band’s songs go through the admins. A sub who said yes to a gig reads that gig’s setlist, not the Repertoire.',
    rows: [
      { what: 'Reads every song, lyrics, chords and files', admin: true, member: true, deputy: false },
      { what: 'Adds songs, imports a song list', admin: true, member: 'Suggests one at a time', deputy: false },
      { what: 'Edits a song, its chords, its key for the band', admin: true, member: 'Suggests a change', deputy: false },
      { what: 'Transposes on their own screen', admin: true, member: true, deputy: false },
      { what: 'Keeps a private version, notes and marks', admin: 'Their own', member: 'Their own', deputy: false },
      { what: 'Marks the voice parts, says who sings what', admin: true, member: 'Sees their part', deputy: false },
      { what: 'Builds setlists, sets a song’s key in one', admin: true, member: false, deputy: false },
      { what: 'Reads setlists, plays them, exports a PDF', admin: true, member: true, deputy: 'Reads their gig’s' },
    ],
  },
  details: {
    heading: { lines: ['Written for', 'the players.'] },
    lead: 'Three things to know first. The other ten are sorted by where a song goes next.',
    featured: [
      {
        title: 'Write on it with My pencil',
        tag: 'For you, or for the band',
        body: 'Mark a breath, circle a bar, draw with a finger, on the words, the chart or the score’s pages. Only you see it. An admin can also write for the whole band.',
        ui: { shot: 'music-reader', region: [0.3, 0.62], alt: 'A song in the reader: Harbor Lights, verse 1, with the chords G, D, Em and C above the words' },
      },
      {
        title: 'Setlists that travel',
        tag: 'Sets, PDF, live edits',
        body: 'Split a setlist into sets, give them a name and keep a few spares, out of the total time. Export a PDF. On a gig, the lineup gets one push with what changed.',
        ui: { shot: 'music-setlist-editor', region: [0.3, 0.66], alt: 'The setlist editor: the songs of set 2 in order, each with its length' },
      },
      {
        title: 'A chord editor',
        tag: 'Admins, and you in My songs',
        body: 'Tap a word to put a chord on it, drag a chord to move it. The Voice row marks a line as Lead, 2nd voice, Backing, All or Spoken.',
        ui: { shot: 'voice-picker', region: [0.62, 0.95], alt: 'The song editor: the words and chords of Paper Boats, with a line under each part that isn’t the lead’s' },
      },
    ],
    groups: [
      {
        label: 'Getting songs in',
        items: [
          { title: 'From iReal Pro', line: 'Tap a song or a playlist on the forum: chords, form, key, style and tempo come in. ChordPro and MusicXML too.' },
          { title: 'Find the tempo', line: 'From the recording, with bar 1 and every tempo change. Or tap it. Set the time signature and a count-in of 1 or 2 bars.' },
        ],
      },
      {
        label: 'Yours and the band’s',
        items: [
          { title: 'My songs', line: 'Songs and setlists nobody else sees, admins included. As many as you want, and yours even if you leave a band.' },
          { title: 'Which version is this?', line: 'A song with more than one version says whose you’re reading. Tap the line to see what differs.' },
        ],
      },
      {
        label: 'Notes on the song',
        items: [
          { title: 'Hold a line', line: 'Hold a lyric line and Note for me opens on it. At a rehearsal, Note for the band opens a band note.' },
          { title: 'From rehearsals', line: 'The band’s open notes from rehearsals sit above your own. On a Tempo or Key note, admins tap Set on the song.' },
          { title: 'Ask to practice', line: 'An admin asks the band, or some of it, and sees who has practiced. A member keeps the song or suggests it.' },
          { title: 'Notes for the whole band', line: 'What an admin writes for the band is in blue. Everyone reads it, and only admins change it.' },
        ],
      },
      {
        label: 'On the chart',
        items: [
          { title: 'Signs for the band', line: 'Stop, Hold, Build, Soft or your own words, on a word or a bar. The whole band reads them.' },
          { title: 'Signs, not shorthand', line: 'Repeats, endings, segno, coda and fermatas. The Academy explains each one, with the order of the bars.' },
        ],
      },
    ],
  },
  learn: [
    { id: 'read-a-song', title: 'Read a song', line: 'Words, chart or score, the size and your own key.' },
    { id: 'my-songs', title: 'My songs', line: 'Your own songs and versions, and how to share one.' },
    { id: 'my-pencil', title: 'My pencil', line: 'Mark a breath, circle a bar, draw: for you or, if you’re an admin, for the band.' },
    { id: 'score-pages', title: 'A score’s pages', line: 'Put a PDF or photos in order, and let them follow the song’s words or chart.' },
    { id: 'build-a-setlist', title: 'Build a setlist', line: 'Add songs from the library, order them, save.' },
    { id: 'setlist-key', title: 'A key for one setlist', line: 'Play a song higher or lower on that setlist only.' },
    { id: 'transpose-and-tempo', title: 'Transpose and tempo', line: 'For the whole band, or only on your screen.' },
    { id: 'import-from-ireal-pro', title: 'Import from iReal Pro', line: 'Chords, form, key and tempo from the forum.' },
    { id: 'chart-symbols', title: 'Chart symbols', line: 'What each sign in a chord chart means.' },
    { id: 'who-sings-what', title: 'Who sings what', line: 'Name the singers of each part, for a song or for one gig.' },
  ],
};
