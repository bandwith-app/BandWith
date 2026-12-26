import type { ChannelPage } from './types';

export const page: ChannelPage = {
  slug: 'money',
  title: 'Fees & payouts',
  seoTitle: 'Band Fee & Payout Tracker | BandWith',
  description: 'Set each musician’s fee on the gig, or Fee TBD until it’s agreed. After the show, Home lists who is still owed. Members see only their own fee.',
  ogTitle: 'Fees & payouts · Everyone knows what they’re owed.',
  hero: {
    heading: { lines: ['Everyone knows', 'what they’re owed.'], em: 'owed.' },
    lead: 'Set each musician’s fee on the gig. After the show, Home lists who the band still owes. You tap Pay, and each musician confirms with Received. Members see their own fee and whether it was paid. Nothing else.',
    chips: [
      { icon: 'wallet', label: 'A fee per musician' },
      { icon: 'clock', label: 'Payouts after the show' },
      { icon: 'check', label: 'Pay, Sent, Received' },
      { icon: 'eye-off', label: 'Only your own fee' },
    ],
  },
  flow: {
    heading: { lines: ['From the fee', 'to paid.'] },
    steps: [
      { title: 'Set each fee', body: 'On a new gig, under Who plays, each musician’s fee comes from their own default or the rates the band has saved; with neither, it stays empty. Type any amount, or tap Fee to be discussed (TBD): the date is confirmed now, the money later.', shot: 'gig-wizard-step1', region: [0.46, 0.89], badge: 'Musicians · 5 of 5' },
      { title: 'Pay after the show', body: 'Once the gig is over, Your turn on Home shows Payouts due. Pay opens Fee & payouts: tap Pay next to each musician. The payout reads Sent until the musician taps Received, then Paid. The shares stay locked until the client has paid in full.', shot: 'basics-home-admin', region: [0.64, 0.88], badge: '5 musicians due' },
      { title: 'Follow the money', body: 'BOOKED on Home adds up this year’s gig fees, paid or not. Tap it for Analytics, then open Money flow: money in, money out and what is left, by the day it moved.', shot: 'basics-home-admin', region: [0.14, 0.5], badge: 'Admins only' },
      { title: 'See the year', body: 'Analytics, at the bottom of Home, opens Data insights: the Money overview with Booked, Collected and Expected profit, the change on the previous period, the months, revenue by event type and each member’s year.', shot: 'analytics', region: [0.07, 0.49], badge: 'Data insights' },
    ],
  },
  demo: {
    kind: 'money',
    heading: { lines: ['Play the gig.', 'Pay the band.'] },
    lead: 'Hudson Valley Wedding is over. Mark the client as paid in full, then pay Leo, Sara, Nico, Tom and Lena, one by one. Then switch to Sara’s phone, see what she sees and tap Received.',
  },
  roles: {
    heading: { lines: ['Admins see it all.', 'You see yours.'] },
    lead: 'Members see their own fee and whether it was paid; a sub sees the fee offered. Never the band fee, other people’s fees, the client or the band’s finances. The database enforces it, not only the app.',
    rows: [
      { what: 'Sets and changes fees', admin: true, member: false, deputy: false },
      { what: 'Sees a fee on the gig', admin: 'Everyone’s', member: 'Their own', deputy: 'Fee offered' },
      { what: 'Sees the band fee, band fund and deposit', admin: true, member: false, deputy: false },
      { what: 'Sees payouts due after the show', admin: 'Everyone owed', member: 'Their own', deputy: false },
      { what: 'Taps Pay when the money is sent', admin: true, member: false, deputy: false },
      { what: 'Confirms a payout with Received', admin: 'Their own', member: 'Their own', deputy: false },
      { what: 'Sees revenue and the band ledger', admin: true, member: false, deputy: false },
      { what: 'Opens Analytics', admin: true, member: false, deputy: false },
    ],
  },
  details: {
    heading: { lines: ['The fine print', 'on money.'] },
    lead: 'Three things to know first. The other four are sorted by gig and by year.',
    featured: [
      {
        title: 'Booked is not money in',
        tag: 'On Home',
        body: 'BOOKED on Home adds up this year’s gig fees, paid or not; Money in is what has already arrived. The two are never mixed.',
        ui: { shot: 'basics-home-admin', region: [0.15, 0.5], alt: 'The Money overview for an admin: Booked, Collected, To collect, Musicians, Expenses and Expected profit' },
      },
      {
        title: 'Members see their own',
        tag: 'A member’s Home',
        body: 'Your turn on Home says You’re owed and the amount, with Open. Never the band fee, never anyone else’s.',
        ui: { shot: 'quote-hold-card', region: [0.5, 0.82], alt: 'My money for a member: gigs played this year, what is paid, what is due and what is coming up' },
      },
      {
        title: 'The band fund',
        tag: 'Musicians plus band',
        body: 'The band fee is the musicians’ fees plus any extra band fee. What isn’t paid out stays with the band.',
        ui: { shot: 'gig-wizard-step1', region: [0.566, 0.886], alt: 'Fee & payouts on a gig: the band fee of $3,200, the payouts due and the musicians with their fees' },
      },
    ],
    groups: [
      {
        label: 'Gig by gig',
        items: [
          { title: 'Fee to be discussed', line: 'Confirm the date now and the money later: the gig shows To be discussed until you set it.' },
          { title: 'A fee change reaches one person', line: 'Change a musician’s fee and only that musician is notified.' },
        ],
      },
      {
        label: 'Across the year',
        items: [
          { title: 'Member stats', line: 'Each musician’s year: gigs played and coming up, rehearsals, earnings and what’s not paid yet.' },
          { title: 'Your currency', line: 'EUR, USD, GBP or CHF, with your country’s VAT rate. Each quote keeps the currency it was made in.' },
        ],
      },
    ],
  },
  learn: [
    { id: 'fee-and-payouts-on-a-gig', title: 'Fee and payouts on a gig', line: 'The band fee, each musician’s fee, and who’s paid.' },
    { id: 'payouts-due', title: 'Payouts due', line: 'Who the band still owes, and paying them.' },
    { id: 'gig-lineup-and-fees', title: 'Lineup and fees', line: 'Fees on a new gig, Fee TBD and the band fee.' },
    { id: 'money-on-home', title: 'Money on Home', line: 'What is booked, your pay and Money flow.' },
    { id: 'analytics', title: 'Analytics', line: 'The band’s year in numbers.' },
    { id: 'what-members-see-of-money', title: 'What members see', line: 'Their own fee and whether it was paid.' },
  ],
};
