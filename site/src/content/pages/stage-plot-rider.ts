import type { ChannelPage } from './types';

export const page: ChannelPage = {
  slug: 'stage-plot-rider',
  title: 'Stage plot & rider',
  seoTitle: 'Stage Plot App for Bands, with the Tech Rider | BandWith',
  description: 'A stage plot app for bands: draw with a finger and the input list fills itself in. Share the rider with the venue as a link: no account, no client, no fees.',
  ogTitle: 'Stage plot & rider · The venue knows before you arrive.',
  hero: {
    heading: { lines: ['The venue knows', 'before you arrive.'], em: 'arrive.' },
    lead: 'A stage plot app inside your band’s gigs. Draw the plot with a finger, let the input list fill in, say who brings what. Then send the whole rider to the venue as one link.',
    chips: [
      { icon: 'grip', label: 'Stage plot' },
      { icon: 'sliders', label: 'Input list' },
      { icon: 'users', label: 'Who brings what' },
      { icon: 'globe', label: 'Venue link' },
    ],
  },
  flow: {
    heading: { lines: ['Draw it once.', 'Send it everywhere.'] },
    steps: [
      { title: 'Draw the stage', body: 'Open the gig, tap OPEN next to RIDER & STAGE, then EDIT under Stage plot. Add Vocals, Guitar, Bass, Keys, Drums and the rest, plus wedges, speakers and DI boxes. Hold an item until it lifts, drag it, let go. Save, and the input list fills in.', shot: 'gig-workspace-admin', region: [0, 0.507], badge: 'Plot saved' },
      { title: 'Send it to the venue', body: 'On a phone the button at the bottom is CREATE RIDER first, then Share link. Share rider PDF sends a file instead. The rider shows SENT with the date, and show readiness ticks the rider line.', shot: 'gig-workspace-admin', region: [0.627, 0.887], badge: 'Sent to the venue' },
      { title: 'File it with the contracts', body: 'Riders also live in Contracts & docs. Open Riders, tap New rider and pick the gig: it carries that gig’s stage plot, input list and who brings what.', shot: 'contracts-new-for-gig', region: [0.14, 0.4], badge: 'Rider' },
      { title: 'Changed? Send the next version', body: 'Tap ⋯ and New version. The rider goes back to Draft as the next version. Share it again and the venue sees the new one.', shot: 'contracts-list', region: [0.58, 0.82], badge: 'v3 · Sent' },
    ],
  },
  demo: {
    kind: 'stage-plot-rider',
    heading: { lines: ['Drag a drummer.', 'Get four channels.'], em: 'four' },
    lead: 'Put the band on stage and watch the input list fill in, in desk order. Take someone off and their channels go with them. Then see the page the venue opens.',
  },
  roles: {
    heading: { lines: ['Admins set it up.', 'The band reads it.'] },
    lead: 'Admins build the stage and send it. Members open it read-only and can share the PDF. The venue sees the times, the plot and the lists, never the client or a fee.',
    rows: [
      { what: 'Sees the rider, plot, input list and who brings what', admin: true, member: 'Read only', deputy: false },
      { what: 'Draws the stage plot, on any device', admin: true, member: false, deputy: false },
      { what: 'Edits the input list and who brings what', admin: true, member: false, deputy: false },
      { what: 'Shares the link with the venue', admin: true, member: false, deputy: false },
      { what: 'Shares the rider PDF', admin: true, member: true, deputy: false },
      { what: 'Keeps riders and new versions in Contracts & docs', admin: true, member: false, deputy: false },
    ],
  },
  details: {
    heading: { lines: ['Less to explain', 'at load-in.'] },
    lead: 'Three things to know first. The other four are sorted by plot and by venue.',
    featured: [
      {
        title: 'Who brings what',
        tag: 'Suggested from the lineup',
        body: 'BAND BRINGS and VENUE PROVIDES, one per line. Tick The venue agreed to this when it’s settled.',
        ui: { fragment: 'rider-brings' },
      },
      {
        title: 'Sent means shared',
        tag: 'Show readiness',
        body: 'It reads Rider v3 · sent to the venue once the link or the PDF is shared. Saving the PDF to the phone doesn’t count.',
        ui: { shot: 'gig-workspace-admin', region: [0.667, 0.967], alt: 'The rider as the venue sees it: Hudson Valley Wedding, version 3, the date, the venue, who to call on the day and the times' },
      },
      {
        title: 'A tab on a tablet',
        tag: 'Tablet',
        body: 'On a tablet, Rider & stage is a tab of the gig, next to Overview and Setlist.',
        ui: { shot: 'gig-workspace-admin', device: 'tablet', region: [0.34, 0.74, 0.375, 0.725], alt: 'A gig on a tablet: the Overview, Setlist, Rider & stage and Money tabs above show readiness' },
      },
    ],
    groups: [
      {
        label: 'On the plot',
        items: [
          { title: 'Hold to add, hold to move', line: 'Hold an empty spot to add a musician or gear right there. A quick swipe still scrolls the page.' },
          { title: 'More than one layout', line: 'Name each layout and set the stage width and depth in feet. + NEW LAYOUT adds another.' },
        ],
      },
      {
        label: 'Off to the venue',
        items: [
          { title: 'What the venue sees', line: 'A link, no account: the rider, times, stage plot, input list and who brings what. Never the client or a fee.' },
          { title: 'Your channels stay', line: 'Fine-tune the input list with EDIT LIST. Saving the plot again keeps your changes.' },
        ],
      },
    ],
  },
  learn: [
    { id: 'rider-and-stage', title: 'Rider and stage plot', line: 'Draw the plot, build the input list, share it.' },
    { id: 'contract-riders', title: 'Riders in Contracts & docs', line: 'A web link for the venue, and new versions.' },
    { id: 'show-readiness', title: 'Show readiness', line: 'When the rider counts as sent.' },
    { id: 'contracts-and-docs', title: 'Contracts & docs', line: 'Where contracts and riders are kept.' },
    { id: 'create-a-gig-on-ipad', title: 'Create a gig on a tablet', line: 'Prepare the rider before the gig exists.' },
    { id: 'gig-workspace', title: 'The gig workspace', line: 'Where RIDER & STAGE sits on a gig.' },
  ],
};
