import type { ChannelPage } from './types';

export const page: ChannelPage = {
  slug: 'stage',
  title: 'Live',
  seoTitle: 'Lyrics & Chords App for Bands on Stage | BandWith',
  description: 'Lyrics and chords on every phone in the band. The leader taps Play, everyone is counted in and every screen follows, with or without signal.',
  ogTitle: 'Live · One song. Every phone.',
  hero: {
    heading: { lines: ['Lyrics and chords.', 'Every phone.'], em: 'phone.' },
    lead: 'Lyrics and chords, live, on every phone in the band. On gig day you all open the same black, glanceable screen, straight on the song. The leader moves to the next one and every phone follows.',
    chips: [
      { icon: 'play', label: 'Lead' },
      { icon: 'refresh', label: 'Follow' },
      { icon: 'timer', label: 'Count-in' },
      { icon: 'wifi-off', label: 'Works without Wi‑Fi' },
    ],
  },
  flow: {
    heading: { lines: ['Four moments', 'on stage.'] },
    steps: [
      { title: 'Go live', body: 'On gig day, open the gig and tap Live, under The band follows your screen, or tap Live on the gig’s card on Home. Live opens on the song: a strip on top says where the band is in the setlist and what comes next. Tap the strip for the whole setlist.', shot: 'live-v2-screen', region: [0, 0.4], badge: 'Live' },
      { title: 'The band follows you', body: 'As admin you lead: tap Next, Prev or a song in the setlist and every phone moves with you, on the lyrics, the chords or the chord chart. While a song plays you hold Next or Prev, so no tap moves the band by mistake. A member can look at another song: after 8 seconds the screen goes back to the band by itself, or they tap Back now.', shot: 'live-v2-screen', region: [0.6, 1], badge: 'Following' },
      { title: 'Count it in', body: 'As leader, tap Play: every phone shows the count-in on the same beat, then the song starts on bar 1 for everyone and the chord to play now lights up on its beat. Hold Stop to end it for the whole band; in a rehearsal, Pause keeps the place. On a good connection each phone stays within about 20–40 ms of the leader’s.', shot: 'live-v2-chords-lit', region: [0, 0.4], badge: 'Count-in · 100 BPM' },
      { title: 'No signal? Still in sync.', body: 'Say yes once and the phone apps download the setlists of your next 7 days: lyrics, chords, your notes and the gig’s Bluetooth key. In a basement with no signal, the leader’s phone keeps the band on the same song, the same count-in and the same beat light over Bluetooth. No pairing.', shot: 'live-offline-ready', region: [0.04, 0.44], badge: 'Bluetooth' },
    ],
  },
  demo: {
    kind: 'stage',
    heading: { lines: ['You lead.', 'They follow.'] },
    lead: 'This is Leo’s phone, and the band’s. Tap Play, move the song, look ahead on a member’s phone. Then pull the venue Wi‑Fi and watch who keeps up.',
  },
  roles: {
    heading: { lines: ['Admins lead.', 'Members play.'] },
    lead: 'The band follows at its own gigs and rehearsals. A sub who said yes reads the gig’s setlist on their own page, but doesn’t follow the band there.',
    rows: [
      { what: 'Follows the band at a gig or a rehearsal', admin: 'As leader', member: 'As follower', deputy: false },
      { what: 'Moves the current song for everyone', admin: true, member: 'On Playback', deputy: false },
      { what: 'Reorders the set live, skips a song tonight', admin: true, member: false, deputy: false },
      { what: 'Taps Play: counts the band in and starts the song', admin: 'On every phone', member: 'On Playback', deputy: false },
      { what: 'Starts the beat light', admin: 'On every phone', member: 'On their own phone', deputy: false },
      { what: 'Repeats a section, taps a new tempo', admin: true, member: 'Follows', deputy: false },
      { what: 'Looks at another song, then is back with the band', admin: { dash: 'Leads' }, member: true, deputy: false },
      { what: 'Transposes for their own screen', admin: true, member: true, deputy: false },
      { what: 'Plays the songs’ audio from Playback', admin: 'One device', member: 'When an admin names them', deputy: false },
      { what: 'Sees who has the setlist for no signal, reminds the rest', admin: true, member: false, deputy: false },
    ],
  },
  details: {
    heading: { lines: ['Made for', 'a dark stage.'] },
    lead: 'Three things to know first. The other fourteen are sorted by when you reach for them.',
    featured: [
      {
        title: 'The chord to play now',
        tag: 'Leader taps Play',
        body: 'While the band plays, the chord lights up on its beat and the line being sung is tinted. Up next names the next song.',
        ui: { fragment: 'stage-tempo' },
      },
      {
        title: 'Ready before the gig',
        tag: 'Each member, once',
        body: 'Say yes once and the phone apps keep every setlist of the next 7 days. Admins see who is ready and remind the rest.',
        ui: { fragment: 'stage-offline' },
      },
      {
        title: 'Playback plays the songs',
        tag: 'Admin or named member',
        body: 'One device on the mixer has Play on each song and moves every screen. With no internet only the phone and tablet apps follow. Phones never play the recording.',
        ui: { fragment: 'stage-manager' },
      },
    ],
    groups: [
      {
        label: 'Keeping time',
        items: [
          { title: 'Count-in, your way', line: 'One or two bars in the song’s own meter, or your drummer counts. Add Vibrate on every beat or Sound in headphones.' },
          { title: 'A beat you see', line: 'In Options, for rehearsals: the beat light, a glow on the screen’s edge, never a sound. Members have it in the bar too.' },
        ],
      },
      {
        label: 'On your own screen',
        items: [
          { title: 'Your lines, lit', line: '2nd voice, Backing, All and Spoken each look their own way. My part dims the rest; Everyone shows it all.' },
          { title: 'Your key, your screen', line: 'Move My key in Options, up or down. Nobody else’s chart changes.' },
          { title: 'Sheet music on stage', line: 'A PDF or your photos, dark if you like, with what you wrote. They move with the song’s words or chart.' },
          { title: 'Chords from across the stage', line: 'Big chords shows the chord to play now and the next one, in very large type, instead of the song.' },
          { title: 'Full screen, same screen', line: 'Full screen gives the song the whole display. The strip and the big buttons stay.' },
          { title: 'Hands on the instrument', line: 'Prev, Play or Following, Next: big buttons. The leader also has Stop, held to end the song. Or use a page-turner pedal.' },
        ],
      },
      {
        label: 'Running the set',
        items: [
          { title: 'Skip a song tonight', line: 'Tap Skip a song in the setlist, then the song. Every phone jumps over it; the gig’s setlist keeps it.' },
          { title: 'Awake, and quiet', line: 'While you play, the screen stays awake and BandWith’s notifications wait. Android silences calls once you allow it.' },
          { title: 'Locked on the music stand', line: 'After a minute with no touch, only the music stays open. The rest asks for your phone’s or tablet’s own unlock.' },
          { title: 'The end is the end', line: 'When a song is over, every screen says End of the song. From the top plays it again, Next goes on with a tap.' },
          { title: 'A secret key per gig', line: 'Only the band’s active members get it, and only their phones find the leader over Bluetooth.' },
          { title: 'Rehearsals too', line: 'At a rehearsal you have the rehearsal’s songs, chords and the beat light, plus the timer and notes.' },
        ],
      },
    ],
  },
  learn: [
    { id: 'live-v2-screen', title: 'The song screen: strip, song and buttons', line: 'The strip, the song and the big buttons.' },
    { id: 'live-v2-lead-a-song', title: 'Lead a song', line: 'Play, Sync the band here and tap tempo.' },
    { id: 'live-v2-follow-the-leader', title: 'Follow the leader', line: 'Look at another song, and come back.' },
    { id: 'live-v2-options', title: 'Options on the song screen', line: 'Views, text size, transpose and the tools.' },
    { id: 'stage-click', title: 'Use the beat light', line: 'A visual metronome in time across the band.' },
    { id: 'count-in', title: 'Count the band in', line: '1 2 3 4 on every phone before the song.' },
    { id: 'live-mode-offline', title: 'Without signal', line: 'Say yes once: your next gigs stay on the phone.' },
    { id: 'offline-members-ready', title: 'Who is ready', line: 'See who has the setlist offline, and remind the rest.' },
    { id: 'stage-bluetooth-sync', title: 'Without internet', line: 'Bluetooth sync, and what to do before the gig.' },
    { id: 'stage-manager', title: 'Playback', line: 'Play each song’s recording from the mixer.' },
  ],
};
