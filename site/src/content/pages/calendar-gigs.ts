import type { ChannelPage } from './types';

export const page: ChannelPage = {
  slug: 'calendar-gigs',
  title: 'Calendar & gigs',
  seoTitle: 'Gig Management App & Gig Calendar for Bands | BandWith',
  description: 'A gig management app with one gig calendar for the band. Book a gig on one page: every musician gets the date, the call times and their own fee.',
  ogTitle: 'Calendar & gigs · Every date, every call time.',
  hero: {
    heading: { lines: ['Every gig.', 'Every call time.'], em: 'time.' },
    lead: 'Gig management on one calendar: gigs, rehearsals and quotes. Book a gig on one page and the lineup gets the date, the venue, the call times and their own fee. Then the gig’s page keeps track of what’s still to do.',
    chips: [
      { icon: 'calendar', label: 'Week and month' },
      { icon: 'users', label: 'Lineup & fees' },
      { icon: 'clock', label: 'Call times' },
      { icon: 'wifi-off', label: 'Saves offline' },
    ],
  },
  flow: {
    heading: { lines: ['From a free day', 'to a full lineup.'] },
    steps: [
      { title: 'See every date', body: 'Gigs, rehearsals, possible gigs and personal dates share one calendar, each in its own color. It opens on this week, and Full month shows the rest. Filter by type, or by band if you play in more than one. Tap a free day to start a gig on it.', shot: 'calendar-month', region: [0.585, 0.885], badge: '9 events' },
      { title: 'Set the date and venue', body: 'Tap New gig. Only the day is needed, and each one is tinted by how many members are free. Then the times and the place: search it, or pick one you played before. Add load-in and soundcheck if you know them, and they show on the gig as call times.', shot: 'gig-workspace-admin', region: [0.262, 0.507], badge: 'Call times set' },
      { title: 'Pick who plays', body: 'Who plays starts from your usual lineup. Change it by hand, or pick Solo, Duo, Trio or Full band. Each musician’s fee is filled in when you’ve saved their usual fee or the band’s rates; change any of them. Money not agreed yet? Turn on Fee to be discussed (TBD).', shot: 'gig-wizard-step1', region: [0.46, 0.89], badge: 'Who plays' },
      { title: 'Create it, then run it', body: 'Tap Create gig. Each musician gets an invitation with their own fee only. On the gig’s page, Show readiness tells the admins what’s settled and what’s still to do, and the button at the bottom takes them to the next thing.', shot: 'gig-workspace-admin', region: [0.517, 0.97], badge: '5 of 6 ready' },
    ],
  },
  demo: {
    kind: 'calendar-gigs',
    heading: { lines: ['One page.', 'One gig.'] },
    lead: 'You’re Leo. Pick a day the band is free, check who plays, create the gig. Then see what reaches each musician’s phone: their own fee, nobody else’s.',
  },
  roles: {
    heading: { lines: ['Admins book.', 'Everyone sees their part.'] },
    lead: 'Admins create and change gigs. Members see the gigs they’re on, with their own fee. Subs never see the band calendar: they get the request, the times and the fee offered.',
    rows: [
      { what: 'Sees the band calendar', admin: 'Every event', member: 'Gigs they’re on', deputy: false },
      { what: 'Creates, edits and deletes gigs', admin: true, member: false, deputy: false },
      { what: 'Sees quotes and gig drafts', admin: 'Every quote, own gig drafts', member: false, deputy: false },
      { what: 'Sees date, call times and venue', admin: true, member: true, deputy: 'Of their request' },
      { what: 'Sees fees', admin: 'Everyone’s', member: 'Own only', deputy: 'Fee offered' },
      { what: 'Accepts or declines the gig', admin: 'When invited', member: true, deputy: true },
      { what: 'Sees show readiness', admin: 'Every check', member: false, deputy: false },
      { what: 'Syncs events to their own calendar', admin: 'Every band event', member: 'Their own events', deputy: 'Their gigs, by feed' },
    ],
  },
  details: {
    heading: { lines: ['Small things', 'that save a call.'] },
    lead: 'Three things to know first. The other six are sorted by when they matter.',
    featured: [
      {
        title: 'A color per kind',
        tag: 'On every date',
        body: 'Gigs, rehearsals, quotes and personal dates each take their own color. A small number on a day means several events.',
        ui: { shot: 'calendar-month', region: [0.55, 0.895, 0.03, 0.97], alt: 'The month grid: days with a gig in lime, a rehearsal in blue and a personal date in pink' },
      },
      {
        title: 'Venue and forecast',
        tag: 'Clubs and studios too',
        body: 'Search the venue by name and its street and city fill in. For a gig in the next seven days, the new gig shows the forecast and the sunset time.',
        ui: { shot: 'gig-workspace-admin', region: [0.07, 0.407], alt: 'A gig’s header: a wedding at Glenwood Manor, 14 Orchard Rd, with a map link and the forecast' },
      },
      {
        title: 'In your own calendar',
        tag: 'Apple, Google, Outlook',
        body: 'Calendar sync is a private link: the gigs and rehearsals you’re on follow by themselves, never fees or clients. Add to calendar saves just one.',
        ui: { shot: 'gig-workspace-admin', region: [0.407, 0.607], alt: 'A gig’s times: load in 3:00 PM, soundcheck 4:30 PM and show 8:30 PM' },
      },
    ],
    groups: [
      {
        label: 'Picking the date',
        items: [
          { title: 'Who’s free, never why', line: 'The date picker counts the members with nothing else on that day. A personal gig shows as busy, never its title.' },
          { title: 'Shows past midnight', line: '9:00 PM to 2:00 AM is one gig. It stays upcoming until the show really ends.' },
        ],
      },
      {
        label: 'Telling the band',
        items: [
          { title: 'Drafts only you see', line: 'Save a draft and it follows you to your other devices. Nobody is told until you create the gig.' },
          { title: 'One notice per change', line: 'A new date, time or venue sends the lineup one Gig updated. A changed fee reaches only that musician.' },
        ],
      },
      {
        label: 'Day by day',
        items: [
          { title: 'Your turn, on Home', line: 'Home opens with what waits for you: a gig to answer, dates to vote on, a payout to confirm.' },
          { title: 'One next step', line: 'The button at the bottom of a gig is the next thing to do. On the day, it opens Live.' },
        ],
      },
    ],
  },
  learn: [
    { id: 'calendar-overview', title: 'The calendar', line: 'This week, the full month, the filters and the cards.' },
    { id: 'create-a-gig', title: 'Create a gig', line: 'One page: the day, the time, the place and who plays.' },
    { id: 'free-slots-and-conflicts', title: 'Who’s free', line: 'Availability counts and schedule conflicts.' },
    { id: 'gig-workspace', title: 'The gig workspace', line: 'Everything on a gig’s page, top to bottom.' },
    { id: 'show-readiness', title: 'Show readiness', line: 'What’s settled for a gig, and what’s still to do.' },
    { id: 'calendar-sync', title: 'Calendar sync', line: 'Your events in Apple, Google or Outlook.' },
  ],
};
