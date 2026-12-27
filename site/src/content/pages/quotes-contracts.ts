import type { ChannelPage } from './types';

export const page: ChannelPage = {
  slug: 'quotes-contracts',
  title: 'Quotes & contracts',
  seoTitle: 'Band Quotes, Contracts & Invoices for Gigs | BandWith',
  description: 'Quotes, contracts and invoices for bands. Price a show on one page and send a link: the client accepts with no account, and the quote becomes the gig.',
  ogTitle: 'Quotes & contracts · Quotes the client confirms with a tap.',
  hero: {
    heading: { lines: ['Send the quote.', 'Get a yes.'], em: 'yes.' },
    lead: 'Price the show on one page, with your logo and terms. The client opens a personal link, no account and no app, and accepts, declines or asks. You get a notification for each answer, and the yes becomes the gig.',
    chips: [
      { icon: 'file-text', label: 'Priced on one page' },
      { icon: 'message-circle', label: 'WhatsApp, text or email' },
      { icon: 'check', label: 'Accept on a link' },
      { icon: 'globe', label: 'Six languages' },
    ],
  },
  flow: {
    heading: { lines: ['From a price', 'to a booked date.'] },
    steps: [
      { title: 'Price it', body: 'Tap Create, then New quote. The client, the date, the place and the lineup from your pricing sheet are on one page, and the total updates as you type. Discount, deposit, travel and terms wait below, only if you need them.', shot: 'quote-wizard-review', region: [0.44, 0.83], badge: 'Priced on one page' },
      { title: 'Send it your way', body: 'Look at every page of the PDF first, as the client will get it. Pick the client language and tap Send, at the bottom: the client gets an email with a personal link and the PDF. WhatsApp, Text message and Copy message & link are under Other ways.', shot: 'quote-share', region: [0.17, 0.66], badge: 'Sent' },
      { title: 'The client answers', body: 'On their page they accept with their name, decline, or write to you. The quote says where it stands: Sent, Viewed, Discussing, then Accepted or Declined. You reply from the quote.', shot: 'quote-client-confirmation', region: [0.1, 0.6], badge: 'Discussing' },
      { title: 'Book it, sign it', body: 'On the accepted quote, tap Create gig and the date lands on the lineup’s calendars, each musician with their own fee. Prepare contract fills in the gig, client and date. Mark as signed when the copy comes back.', shot: 'contracts-list', region: [0.28, 0.6], badge: 'Signed' },
    ],
  },
  demo: {
    kind: 'quotes-contracts',
    heading: { lines: ['Be the client.', 'Tap yes.'] },
    lead: 'This is the page behind Leo’s link for Hudson Valley Wedding. Ask a question, then accept with your name, and watch the quote on Leo’s phone move from Sent to Accepted.',
  },
  roles: {
    heading: { lines: ['Admins make the deal.', 'Members play it.'] },
    lead: 'Quotes and contracts hold the client and the price, so they stay with admins, in the app and in the database. While a gig is still a quote, members get only a hold on its date.',
    rows: [
      { what: 'Creates, edits and sends quotes', admin: true, member: false, deputy: false },
      { what: 'Sees the client, the quote total and every fee', admin: true, member: false, deputy: false },
      { what: 'Gets a hold on the date before the client says yes', admin: { dash: 'Sees who’s free' }, member: 'Day, time and place', deputy: false },
      { what: 'Sees the gig once it’s confirmed', admin: true, member: 'With their own fee', deputy: 'Their request only' },
      { what: 'Creates, sends and signs off contracts and riders', admin: true, member: false, deputy: false },
      { what: 'Asks for the final balance, marks it paid', admin: true, member: false, deputy: false },
    ],
  },
  details: {
    heading: { lines: ['The small print,', 'taken care of.'] },
    lead: 'Three things to know first. The other fourteen are sorted by where the deal stands.',
    featured: [
      {
        title: 'In the client’s language',
        tag: 'PDF, message, page',
        body: 'EN, IT, ES, FR, DE or PT for the PDF, the message and the client’s page. Your app stays in yours.',
        ui: { shot: 'quote-share', region: [0.16, 0.5], alt: 'Sharing a quote: the client language set to EN among six, then WhatsApp and Text message' },
      },
      {
        title: 'The band keeps it free',
        tag: 'Every member',
        body: 'Your turn shows Possible gig, with I’m free and I can’t right on the row. Tap it for the day, the time and the place. No client, no fee.',
        ui: { shot: 'quote-hold-card', region: [0.12, 0.48], alt: 'The card a member opens from Home: Possible gig – keep the date free, the day, 10 PM–1 AM at The Blue Room, New York, with I’m free and I can’t' },
      },
      {
        title: 'A yes, then a signature',
        tag: 'The client, on a link',
        body: 'Accepting records the typed name, the time and the version seen. It isn’t a legal signature: the contract PDF ends with two signature lines.',
        ui: { shot: 'quote-client-confirmation', region: [0, 0.32], alt: 'A quote in the app: where it stands and the conversation with the client' },
      },
    ],
    groups: [
      {
        label: 'Your prices, your plan',
        items: [
          { title: 'Your price list', line: 'Rates or packages, extras, travel, sound and tax, saved once. Every new quote starts from them.' },
          { title: 'Old quotes keep their price', line: 'Change the price list whenever you like: a quote you already saved doesn’t move.' },
          { title: 'On the Free plan', line: 'One new client event a month, from the quote to the receipt. The client sees a small “Made with BandWith”.' },
          { title: 'On Pro', line: 'No limit on client events, and no “Made with BandWith” on what the client sees.' },
        ],
      },
      {
        label: 'While the client decides',
        items: [
          { title: 'The date is held', line: 'Saving a quote puts a tentative event on its date in the admins’ calendar while you wait.' },
          { title: 'Edit after sending', line: 'The client’s page switches to the new version. Tap Send, under The update, to tell them.' },
          { title: 'Whose turn it is', line: 'The list opens with the quotes that wait for you, then the ones that wait for the client. Each row has its next step.' },
          { title: 'A change after the yes', line: 'The quote says what differs from what the client accepted. Keep their version, or ask them about the change.' },
        ],
      },
      {
        label: 'Getting paid',
        items: [
          { title: 'Then the final balance', line: 'FINAL BALANCE works out what’s left: the total, minus the deposit, minus other payments.' },
          { title: 'Deposit, then paid', line: 'Mark received, under Deposit, then Mark as paid: payouts, show readiness and analytics follow.' },
          { title: 'A numbered invoice', line: 'Send the balance and it takes the next number of your band’s own series, such as INV-2027-014, with its PDF.' },
          { title: 'Paid, it’s the receipt', line: 'The same document, with the same number. It isn’t a tax invoice: where the law asks for one, issue your own.' },
        ],
      },
      {
        label: 'What stays with the band',
        items: [
          { title: 'Fees stay inside', line: 'The client sees the lineup as one line, never what each musician earns.' },
          { title: 'Straight to the band', line: 'Bank details, your own Stripe payment link, or cash. BandWith never takes the payment.' },
        ],
      },
    ],
  },
  learn: [
    { id: 'create-a-quote', title: 'Create a quote', line: 'A priced proposal on one page.' },
    { id: 'share-a-quote', title: 'Share a quote', line: 'A personal link or the PDF, by any channel.' },
    { id: 'client-quote-page', title: 'The client’s page', line: 'What the client sees, and how they answer.' },
    { id: 'final-balance', title: 'Final balance', line: 'Ask for what’s left, then mark it paid.' },
    { id: 'invoice-and-receipt', title: 'Invoice and receipt', line: 'The balance as a numbered document, then its receipt.' },
    { id: 'pricing-sheet', title: 'The price list', line: 'The prices every new quote starts from.' },
    { id: 'quote-to-gig', title: 'From quote to gig', line: 'Put the accepted date on everyone’s calendar.' },
    { id: 'create-a-contract', title: 'Create a contract', line: 'A performance agreement, filled in from the gig.' },
  ],
};
