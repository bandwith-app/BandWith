import type { ChannelPage } from './types';

export const page: ChannelPage = {
  slug: 'privacy',
  title: 'Privacy by role',
  seoTitle: 'Role-Based Privacy for Band Fees & Plans | BandWith',
  description: 'Admins see the whole deal. Members see their own fee and the logistics. Subs see their request; the address and setlist after a yes. The server enforces it.',
  ogTitle: 'Privacy by role · Everyone sees their part.',
  hero: {
    heading: { lines: ['Everyone sees', 'their part.'], em: 'part.' },
    lead: 'Admins run the deal. Members get what they need to play, and their own fee. Subs get only their request. The rules live on the server, so a phone never receives what its owner shouldn’t see.',
    chips: [
      { icon: 'shield', label: 'Enforced by the server' },
      { icon: 'wallet', label: 'Your own fee' },
      { icon: 'map-pin', label: 'Address after a yes' },
      { icon: 'download', label: 'Export your data' },
    ],
  },
  flow: {
    heading: { lines: ['Three views,', 'and your own.'] },
    steps: [
      { title: 'Admins run the deal', body: 'The admin sees the whole gig: the client, the band fee, the deposit, the contract and every musician’s fee. Show readiness counts the contract and the deposit too.', shot: 'gig-workspace-admin', region: [0.517, 0.97], badge: 'Readiness 5/6' },
      { title: 'Members get their part', body: 'A member sees the times, the venue and address, the lineup and its answers, the setlist and rider to read, and their own fee. Never the client, the band fee or anyone else’s fee.', shot: 'gig-workspace-member', region: [0.47, 0.84], badge: 'Your fee' },
      { title: 'Subs get the request', body: 'A sub sees only what they’re asked: date, times, venue, city, role and the fee offered. After they say yes, the street address, that gig’s setlist and its rehearsals. Nothing else of the band.', shot: 'people-deputy-gigs', region: [0.12, 0.47], badge: 'Fee offered' },
      { title: 'Your data, your account', body: 'In Privacy & account, export a JSON copy of your data, read the Terms and Privacy Policy, or delete your account. Your personal gigs stay yours: bands only see that you’re busy.', shot: 'basics-settings-privacy', region: [0.08, 0.5], badge: 'JSON copy' },
    ],
  },
  demo: {
    kind: 'privacy',
    heading: { lines: ['Pick a role.', 'See their phone.'] },
    lead: 'This is Hudson Valley Wedding as each phone receives it. Switch between Leo, Sara and Ivo: rows the role never gets go dark, and Ivo’s address waits for his yes.',
  },
  roles: {
    heading: { lines: ['Row by row.', 'Role by role.'] },
    lead: 'Members and subs see only their own fee and the logistics. They never see other people’s fees, the client, quote totals or the band’s finances.',
    rows: [
      { what: 'Date, call times and venue', admin: true, member: true, deputy: true },
      { what: 'Street address', admin: true, member: true, deputy: 'After a yes' },
      { what: 'Fees', admin: 'Everyone’s', member: 'Their own', deputy: 'Fee offered' },
      { what: 'Client, band fee, deposit, quote and contract', admin: true, member: false, deputy: false },
      { what: 'Lineup and answers', admin: true, member: 'Without fees', deputy: false },
      { what: 'Setlist', admin: 'Edit', member: 'Read-only', deputy: 'After a yes' },
      { what: 'Rider', admin: 'Edit', member: 'Read-only', deputy: false },
      { what: 'Direct messages', admin: 'Anyone in the band', member: 'Admins only', deputy: false },
    ],
  },
  details: {
    heading: { lines: ['Not hidden.', 'Never sent.'], em: 'sent.' },
    lead: 'Three things to know first. The other eight are sorted by who sees what, on which phone.',
    featured: [
      {
        title: 'A hold, not the quote',
        tag: 'What a member sees',
        body: 'While a gig is still a quote, members see only Possible gig – keep the date free, with the day, time and place.',
        ui: { shot: 'quote-hold-card', region: [0.12, 0.48], alt: 'The card a member opens from Home: Possible gig – keep the date free, Tue, Jan 5, 2027, 10 PM–1 AM at The Blue Room, New York, with I’m free and I can’t' },
      },
      {
        title: 'Offline copies stay yours',
        tag: 'On this device only',
        body: 'What you open or download is kept on this device, so it is there with no signal. Sign out and BandWith takes the copies off.',
        ui: { shot: 'settings-offline-live', region: [0.07, 0.44], alt: 'Settings, Offline & live: your next 7 days, two events ready with no signal and one still to download' },
      },
      {
        title: 'Export, or delete',
        tag: 'Your account',
        body: 'Export my data saves a JSON copy of your profile, bands, personal gigs and gig answers. Delete account removes your profile for good.',
        ui: { shot: 'basics-settings-privacy', region: [0.225, 0.59], alt: 'Privacy & account: Export my data as a JSON copy, the terms, the privacy policy, and Delete account' },
      },
    ],
    groups: [
      {
        label: 'Between roles',
        items: [
          { title: 'Enforced by the server', line: 'Money, quote prices and contracts are protected by the database. A member’s phone never receives them.' },
          { title: 'Who can message whom', line: 'Admins write to anyone. Members write directly only to admins. Subs are in no chat.' },
        ],
      },
      {
        label: 'Only you see it',
        items: [
          { title: 'My songs', line: 'Your own songs, setlists and versions. No band sees one until you suggest it or add it, and neither do the admins.' },
          { title: 'Your marks and notes', line: 'What you write on a song with My pencil, your notes and your files stay in your account.' },
        ],
      },
      {
        label: 'On your phone',
        items: [
          { title: 'New role, fresh copy', line: 'When a role changes, the phone drops what it kept of the band and loads it again.' },
          { title: 'App lock', line: 'Your face, fingerprint or the passcode when BandWith starts again. On by default in the phone and tablet apps.' },
        ],
      },
      {
        label: 'What the app reports',
        items: [
          { title: 'Error reports you can switch off', line: 'On by default: the error, no name, email or account id, deleted after 14 days. Off with Send crash reports.' },
          { title: 'Statistics only with a yes', line: 'Anonymous usage statistics stays off until you say yes. Crash details go to Firebase Crashlytics only with that yes.' },
        ],
      },
    ],
  },
  learn: [
    { id: 'who-sees-what', title: 'Who sees what', line: 'Every kind of band data, role by role.' },
    { id: 'what-members-see-on-a-gig', title: 'On a gig', line: 'The privacy rules of a gig, field by field.' },
    { id: 'what-members-see-of-money', title: 'Money', line: 'Your own fee, and nothing else of the band’s money.' },
    { id: 'deputies-on-a-gig', title: 'What a sub sees', line: 'The request, the fee offered, and what a yes adds.' },
    { id: 'who-can-message-whom', title: 'Who can message whom', line: 'The chat rules for each role.' },
    { id: 'privacy-and-account-settings', title: 'Privacy & account', line: 'App lock, export your data, delete your account.' },
  ],
};
