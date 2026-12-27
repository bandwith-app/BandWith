import type { ChannelPage } from './types';

export const page: ChannelPage = {
  slug: 'rehearsals-polls',
  title: 'Rehearsals & polls',
  seoTitle: 'Band Rehearsal Scheduling App | BandWith',
  description: 'Schedule band rehearsals without the group-chat back-and-forth: offer three dates, everyone votes, and the rehearsal lands in the calendar. Try the poll here.',
  ogTitle: 'Rehearsals & polls · Find the date in one round.',
  hero: {
    heading: { lines: ['Find the right day', 'for band rehearsal.'], em: 'rehearsal.' },
    lead: 'Rehearsal scheduling without the group chat: offer three dates and see when everyone can make it. An admin locks in the winner, and the rehearsal lands in the calendar with the room, the cost and the songs to work on.',
    chips: [
      { icon: 'calendar', label: 'A poll or a date' },
      { icon: 'users', label: 'Who votes' },
      { icon: 'clock', label: 'Vote by' },
      { icon: 'list-music', label: 'Songs to work on' },
    ],
  },
  flow: {
    heading: { lines: ['From a question', 'to a date.'] },
    steps: [
      { title: 'Schedule it, or ask first', body: 'Tap Create, then New rehearsal. If you know the date, it’s one page: the day, the times, the room and who comes. If you don’t, tap Not sure of the day? and ask the band instead.', shot: 'shot-rehearsal-wizard', region: [0.1, 0.42], badge: 'One page' },
      { title: 'Offer a few dates', body: 'Pick the days: each one shows how many members are free. Leave out anyone who isn’t needed under Who votes. Add the room, its cost and the songs to work on, set a vote-by time and tap Publish poll.', shot: 'shot-poll-builder', region: [0.42, 0.86], badge: '5 of 5 vote' },
      { title: 'The band votes', body: 'Everyone asked gets a push. The poll sits on Home and at the top of the Calendar. Tap each date you can make, tap it again to take it back, or None of these dates if nothing fits. Votes update live.', shot: 'calendar-month', region: [0.19, 0.56], badge: '3 of 5 answered' },
      { title: 'Lock it in', body: 'In the Calendar, tap Lock in next to the poll: every date with who can make it, and the Top pick. Choose one, check the place, then tap Confirm rehearsal. The rehearsal is created and the poll closes.', shot: 'shot-poll-card', region: [0.52, 0.86], badge: 'Top pick' },
    ],
  },
  demo: {
    kind: 'rehearsals-polls',
    heading: { lines: ['Three dates.', 'One rehearsal.'], em: 'rehearsal.' },
    lead: 'Leo wants an extra rehearsal next week. Tap the dates you can make, then take Leo’s phone and lock in the top pick.',
  },
  roles: {
    heading: { lines: ['Admins schedule.', 'Members answer.'] },
    lead: 'Members propose, vote and answer each rehearsal. A sub who said yes to a gig is asked to the rehearsals made for that gig, and to nothing else.',
    rows: [
      { what: 'Creates, edits and deletes rehearsals', admin: true, member: false, deputy: false },
      { what: 'Proposes a rehearsal to the admins', admin: { dash: 'Creates it' }, member: 'Once a week', deputy: false },
      { what: 'Publishes a poll and locks in a date', admin: true, member: false, deputy: false },
      { what: 'Votes in a poll', admin: true, member: 'When invited', deputy: 'For a gig they said yes to' },
      { what: 'Says if they’re coming, drops out', admin: { dash: 'Marked going' }, member: true, deputy: 'For a gig they said yes to' },
      { what: 'Chooses the songs to work on', admin: true, member: false, deputy: false },
      { what: 'Sees the room cost', admin: 'The total', member: 'Their share, in a poll', deputy: false },
      { what: 'Starts, pauses and ends the rehearsal timer', admin: true, member: 'Sees it', deputy: false },
      { what: 'Writes rehearsal notes', admin: 'For anyone', member: 'For the band or themselves', deputy: false },
    ],
  },
  details: {
    heading: { lines: ['Less back', 'and forth.'] },
    lead: 'Three things to know first. The other six are sorted from the first date to the last song.',
    featured: [
      {
        title: 'One clock for the band',
        tag: 'Admin starts it',
        body: 'Start rehearsal, Pause timer for the break, then End. The Rehearsal summary keeps the time played and every song you went through.',
        ui: { shot: 'music-rehearsal-live', region: [0, 0.3], alt: 'Live at a weekly rehearsal: Start rehearsal, then Mark and Notes' },
      },
      {
        title: 'Songs to practice',
        tag: 'When it ends',
        body: 'Each person gets one push with their songs. Home shows To practice, and at the next rehearsal each open note sits under its song.',
        ui: { shot: 'home-to-practise', region: [0.3, 0.68], alt: 'Your turn on Home: To practice, Paper Boats, one note from the rehearsal, with Open' },
      },
      {
        title: 'A vote-by time',
        tag: 'Admin sets it',
        body: 'Pick a day, up to the first date, and a time. Then the poll shows Voting closed, and an admin locks in a date.',
        ui: { shot: 'shot-poll-card', region: [0.13, 0.47], alt: 'A rehearsal poll: Extra rehearsal next week, 3 of 5 answered, and three dates to pick from' },
      },
    ],
    groups: [
      {
        label: 'Finding the date',
        items: [
          { title: 'Members propose, admins decide', line: 'A member taps Propose rehearsal with the days that suit them. An admin builds the poll, or declines.' },
          { title: 'Free counts, not reasons', line: 'Each day in the builder shows how many members are free. Never who is busy, or why.' },
        ],
      },
      {
        label: 'Setting it up',
        items: [
          { title: 'The room, split', line: 'Enter the room cost and each share is worked out. Members see only their share.' },
          { title: 'Weekly, biweekly, monthly', line: 'One rehearsal with a repeat rule. Later: Delete this date, or Delete the whole series.' },
        ],
      },
      {
        label: 'In the room',
        items: [
          { title: 'Songs and to-dos', line: 'Pick the songs to work on from the repertoire or a setlist. Add to-dos like Bring chord charts, ticked off on the page.' },
          { title: 'Mark now, write later', line: 'Tap Mark when something needs work and keep playing. At the pause, To write lists the marks to finish.' },
        ],
      },
    ],
  },
  learn: [
    { id: 'create-a-rehearsal-poll', title: 'Create a poll', line: 'Offer a few dates and publish them to the band.' },
    { id: 'vote-in-a-rehearsal-poll', title: 'Vote', line: 'Tap the dates that work, or say none of them do.' },
    { id: 'lock-in-a-poll-date', title: 'Lock in a date', line: 'Pick the winner and create the rehearsal.' },
    { id: 'create-a-rehearsal', title: 'Create a rehearsal', line: 'Schedule it directly when you know the date.' },
    { id: 'stage-mode', title: 'Live at a rehearsal', line: 'The timer, the marks, the notes and what to practice.' },
    { id: 'the-rehearsal-page', title: 'The rehearsal page', line: 'Attendance, songs, to-dos and the room.' },
  ],
};
