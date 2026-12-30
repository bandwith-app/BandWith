import type { ChannelPage } from './types';

export const page: ChannelPage = {
  slug: 'devices',
  title: 'Every device',
  seoTitle: 'BandWith on Phone, Tablet & the Web',
  description: 'BandWith runs on phones, tablets, dual-screen phones and the web, with the same data and rules. The phone apps keep your next gigs ready for no signal.',
  ogTitle: 'Every device · Same band. Any screen.',
  hero: {
    heading: { lines: ['Same band.', 'Any screen.'], em: 'screen.' },
    lead: 'BandWith is the same app everywhere, with the same data and the same rules. What changes is the layout: one screen on a phone, two panes on a tablet held sideways, two pages on an open dual-screen phone.',
    chips: [
      { icon: 'smartphone', label: 'Phone apps' },
      { icon: 'monitor', label: 'Tablet sideways, two panes' },
      { icon: 'book-open', label: 'Dual-screen' },
      { icon: 'globe', label: 'Any browser' },
    ],
  },
  flow: {
    heading: { lines: ['One account.', 'Every pocket.'] },
    steps: [
      { title: 'Sign in anywhere', body: 'Use the same account on your phone, a tablet or a browser. Your bands, gigs, setlists and settings are the same everywhere, and so is who sees what.', shot: 'basics-home-admin', region: [0, 0.32], badge: 'Same data' },
      { title: 'One screen at a time', body: 'On a phone you see one screen, with the tab bar at the bottom. Sheets slide up and swipe down. Turn the phone sideways and it keeps the phone layout.', shot: 'calendar-month', region: [0.6, 1], badge: 'Phone layout' },
      { title: 'No signal, still there', body: 'Offline, your gigs, songs and setlists open, and so do the pages you’ve already seen. In the phone apps, say yes once and the setlists of your next 7 days download by themselves. Most changes wait on the device and are sent when you’re back online.', shot: 'live-offline-ready', region: [0.42, 0.9], badge: 'Cached' },
      { title: 'Gig day on the phone', body: 'The phone apps add what the hardware gives: push, Face ID or fingerprint, app lock, and Bluetooth in Live when the venue has no signal. Live keeps the screen awake.', shot: 'live-v2-screen', region: [0, 0.4], badge: 'Screen awake' },
    ],
  },
  demo: {
    kind: 'devices',
    heading: { lines: ['Open it.', 'Fold it.'] },
    lead: 'One calendar, every shape. Pick a phone, a tablet, a browser or a dual-screen phone closed, open like a book or half folded like a laptop, and watch the same screen move.',
  },
  roles: {
    heading: { lines: ['Same rules.', 'Every screen.'] },
    lead: 'Roles don’t change with the device: an admin is an admin on a phone, a tablet or the web. What changes is the hardware, and that is the same for everyone. The one gap: subs can’t open Live anywhere.',
    rows: [
      { what: 'Same bands, gigs and rights on every device', admin: true, member: true, deputy: true },
      { what: 'Shows what it last loaded when offline', admin: true, member: true, deputy: true },
      { what: 'Keeps the setlists of the next 7 days for no signal', admin: 'In the apps', member: 'In the apps', deputy: false },
      { what: 'Push notifications', admin: 'In the apps', member: 'In the apps', deputy: 'In the apps' },
      { what: 'Face ID or fingerprint sign-in, app lock', admin: 'In the apps', member: 'In the apps', deputy: 'In the apps' },
      { what: 'Two panes on a tablet held sideways and on an open dual-screen phone', admin: true, member: true, deputy: true },
      { what: 'Bluetooth sync between phones', admin: 'In the apps', member: 'In the apps', deputy: { dash: 'No Live' } },
    ],
  },
  details: {
    heading: { lines: ['Built for', 'where you are.'] },
    lead: 'Three things to know first. The other four are sorted by how you get in and how it behaves.',
    featured: [
      {
        title: 'Works without a connection',
        tag: 'Phone apps',
        body: 'In Band › You & settings › App settings › Offline & sync, keep every setlist of your next 7 days, on Wi-Fi only if you like. Offline edits wait: 2 changes waiting for signal.',
        ui: { shot: 'settings-offline-live', region: [0.07, 0.68], alt: 'Offline & sync: what is ready with no signal in your next 7 days, Download what’s missing, Automatic download and Wi-Fi only' },
      },
      {
        title: 'Laptop pose',
        tag: 'Dual-screen, half folded',
        body: 'Read on the top half, touch on the bottom. Band desk, Planner, Find a date, Quote desk.',
        ui: { shot: 'calendar-month', device: 'duoLaptop', region: [0.42, 0.98], alt: 'The calendar in Laptop pose: the month on the top half, and the agenda with the Gig and Rehearsal buttons on the bottom half' },
      },
      {
        title: 'One-screen composers',
        tag: 'Tablet',
        body: 'A new gig, rehearsal or quote is one screen, and the live preview stays in sight beside it. For a gig, a date is enough: Create gig is under the preview.',
        ui: { shot: 'ipad-gig-composer', device: 'tablet', region: [0.03, 0.6, 0, 0.5], alt: 'A new gig on a tablet: the day, the times, the place and the name on one page' },
      },
    ],
    groups: [
      {
        label: 'Getting in',
        items: [
          { title: 'Android, from Google Play', line: 'Installed from Google Play, which keeps it up to date.' },
          { title: 'In any browser', line: 'Same account. No push, app lock, Bluetooth or automatic download. A gig you opened stays readable offline.' },
        ],
      },
      {
        label: 'How it behaves',
        items: [
          { title: 'Back does what you expect', line: 'Android’s Back closes the top layer first. On the web, Escape and the browser’s Back do the same.' },
          { title: 'What still needs signal', line: 'Quotes, contracts, invites, payments, polls, song files. A chat message typed offline waits: Waiting for connection.' },
        ],
      },
    ],
  },
  learn: [
    { id: 'device-differences', title: 'On every device', line: 'Layout and features, device by device.' },
    { id: 'ipad-layout', title: 'On a tablet', line: 'Two panes when held sideways, centered sheets, one-screen composers.' },
    { id: 'duo-laptop-pose', title: 'Laptop pose', line: 'Read on the top half, touch on the bottom.' },
    { id: 'using-the-web-app', title: 'In a web browser', line: 'What works on the web, and what needs the app.' },
    { id: 'android-app', title: 'On Android', line: 'Install from Google Play, Back and exit.' },
    { id: 'offline-mode', title: 'Offline', line: 'What works without a connection, and how it syncs.' },
    { id: 'offline-and-live-settings', title: 'Offline & sync', line: 'Automatic download, Wi-Fi only and the space used.' },
    { id: 'changes-without-signal', title: 'Changes without signal', line: 'What waits on the phone, and when it is sent.' },
  ],
};
