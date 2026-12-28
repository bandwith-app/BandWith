// What a client sees of a quote on /quote.html (migration 099).
// The app builds it (src/lib/services/quoteLinks.ts) from the same numbers
// and labels as the PDF, already in the client's language, and publishes
// it with bw_quote_link_publish. Only client-facing data: never the
// musicians, their fees or the band's internal notes.

export interface ClientQuoteItem {
  label: string;
  detail?: string | null;
  /** null = included. */
  amount: number | null;
}

export interface ClientQuoteOption {
  label: string;
  detail?: string | null;
  total: number;
  /**
   * 245 (point 8, "choice = acceptance"): the option's id in quotes.options
   * and what accepting it means, in the client's language. With both on
   * every option the page offers them as cards and the client accepts one.
   */
  id?: string;
  choice?: ClientQuoteChoice;
  /**
   * 261 (Codex audit 12-17 02 #3): the stored numbers (quotes.options) this
   * option was made from. The server accepts the option only while they are
   * still the stored ones; other numbers stored = this page is behind. Not shown.
   */
  src?: { grossFee: number; discountPercent: number; vatRate: number; depositPercentage?: number };
  /** Codex loop r3 #1: the option's money terms, in the content key only (a change is a new version). Not published. */
  terms?: number[];
}

/** 245: one option as the quote it becomes once accepted (the server copies these keys onto the final version). */
export interface ClientQuoteChoice {
  items: ClientQuoteItem[];
  subtotal: number;
  discount: number;
  discountNote?: string | null;
  net: number;
  vatLabel: string;
  vat: number;
  total: number;
  totalLabel: string;
  deposit?: { percent: number; amount: number; dueDate?: string | null } | null;
  lineup?: string | null;
  sets?: string | null;
}

export interface ClientQuoteSnapshot {
  v: 1;
  /** Round 4 (183): the same in every language; the server keeps the version when only the language changed. */
  contentKey?: string;
  /**
   * Round 6: who this summary is for (the quote's client when it was built).
   * The server checks it against the quote at publish and never stores it
   * (the page never gets it).
   */
  client?: { name: string; email: string };
  ref: string;
  title: string;
  eventType?: string | null;
  /** YYYY-MM-DD */
  date?: string | null;
  /** HH:MM, 24h */
  start?: string | null;
  end?: string | null;
  venue?: string | null;
  city?: string | null;
  guests?: number | null;
  lineup?: string | null;
  sets?: string | null;
  items: ClientQuoteItem[];
  currency: string;
  subtotal: number;
  discount: number;
  discountNote?: string | null;
  net: number;
  vatLabel: string;
  vat: number;
  /** Codex r9 #5 (264): the effective tax rate (0 when exempt or reverse charge), compared at acceptance. */
  vatRate?: number;
  total: number;
  /** The total as text, for notifications ("€1,200.00"). */
  totalLabel: string;
  /** dueDate (YYYY-MM-DD) when the quote sets one. */
  deposit?: { percent: number; amount: number; dueDate?: string | null } | null;
  /**
   * 168: how to pay the deposit (the band's bank details as on the PDF, its
   * own payment link). bw_quote_link_view sends it only once accepted.
   */
  pay?: ClientQuotePay | null;
  /**
   * 12-20 #154/#307: whether the page shows how to pay the deposit once
   * accepted (the band has bank details or a payment link). False: the page
   * says the band will send the payment details. Absent on older summaries.
   */
  payOnPage?: boolean;
  validUntil?: string | null;
  notes?: string | null;
  terms?: string | null;
  /** 12-20 #127: cancellation, how to pay and the band's hotel, as the PDF prints them. */
  conditions?: { label: string; value: string }[] | null;
  /** 12-20 #127: the same terms in the content key only (never published). */
  conditionsKey?: string;
  /**
   * 12-20 #127 (review L7), outside the key: the conditions as the key reads
   * them ('' = the usual ones), and the key without them (as before #127).
   * The next publish keeps the version of an unedited quote with them.
   */
  conditionsSig?: string;
  keyBase?: string;
  /** Package options shown side by side in the PDF summary page (245: the client picks one). */
  options?: ClientQuoteOption[];
  /** 245: on the final version, the option the client chose, and how many there were. */
  chosenOption?: { id: string; label: string; detail?: string | null; of: number } | null;
  /** The band's colour (#RRGGBB) and logo (https), when it set them: the page wears them. */
  brand?: { color?: string; logo?: string } | null;
}

/** 168: how to pay the deposit, in the client's language. */
export interface ClientQuotePay {
  bank: ClientBalanceBankRow[] | null;
  /** https only (checked by the app; the page checks again). */
  stripeUrl: string | null;
  /** The reference for the bank transfer ("Q-2026-0014 · Deposit"). */
  reference: string;
  /** 12-20 #154/#307: no bank details nor payment link: the band sends them. */
  later?: boolean;
}

/** One "label: value" row of the band's bank details (the page shows a Copy button). */
export interface ClientBalanceBankRow {
  label: string;
  value: string;
}

/**
 * The final balance (saldo) request, migration 168: published by an admin
 * after the client accepted, shown on the same page. Built by the app in
 * the client's language (src/lib/quoteBalance.ts). Only the ways the band
 * picked: bank details, its own Stripe payment link, a cash note.
 */
export interface ClientBalance {
  v: 1;
  currency: string;
  /** The agreed total. */
  total: number;
  /** Already received: "Deposit received", "Already paid". */
  received: { label: string; amount: number }[];
  /** Of that, the other payments the admin typed (not the deposit), so the next request starts from them. */
  other?: number;
  /** What is still due. */
  amount: number;
  amountLabel: string;
  /** YYYY-MM-DD */
  dueDate: string | null;
  /** 352, written when the gig moves: what the day was picked as (balanceDayMoved). */
  dueRule?: string;
  /** The reference for the bank transfer ("Q-2026-0014 · Balance"). */
  reference: string;
  bank: ClientBalanceBankRow[] | null;
  /** https only (checked by the app and by bw_quote_balance_publish). */
  stripeUrl: string | null;
  cash: string | null;
  /** A short note from the band. */
  note: string | null;
  /** The balance PDF (same document, marked as a balance request). */
  pdfUrl?: string | null;
  /** 211: the balance as a numbered invoice (absent on balances sent before it). */
  invoice?: ClientInvoice | null;
}

/**
 * 211 (plan F5): the invoice side of a balance request. The number is the
 * band's own series per year, given by the server once per quote
 * (bw_quote_invoice_assign) and stamped by it on the stored balance; the
 * receipt, once paid, has the same number.
 */
export interface ClientInvoice {
  /** The series: absent until a number was given (the admin's preview). */
  year?: number;
  seq?: number;
  /** YYYY-MM-DD */
  issuedOn?: string;
  /** Who pays: the quote's client. */
  payer?: { name: string; company?: string; email?: string };
  /** The band invoices where a fiscal invoice exists (Italy): the document says it is not one. */
  notFiscal?: boolean;
}

export type QuoteLinkStatus = 'draft' | 'sent' | 'viewed' | 'discussing' | 'accepted' | 'declined';

export interface QuoteLinkMessage {
  from: 'client' | 'band';
  body: string;
  at: string;
}

/** bw_quote_link_view / _seen / _respond / _message */
export interface QuoteLinkView {
  status: QuoteLinkStatus;
  lang: string;
  band_name: string;
  client_name: string | null;
  quote: ClientQuoteSnapshot;
  version: number;
  updated_at: string | null;
  pdf_url: string | null;
  accepted_name: string | null;
  accepted_at: string | null;
  declined_at: string | null;
  decline_reason: string | null;
  expired: boolean;
  messages: QuoteLinkMessage[];
  /** 163: the band's plan shows the "Made with BandWith" mark (absent before 163 = no mark). */
  made_with?: boolean;
  /** 168: the balance request (accepted quotes only), absent before 168. */
  balance?: ClientBalance | null;
  /** 168: when the balance was published or last changed. */
  balance_at?: string | null;
  /** 168: the band recorded the balance as received. */
  balance_paid?: boolean;
  balance_paid_at?: string | null;
  /** 168: the band recorded the deposit as received (accepted quotes only). */
  deposit_paid?: boolean;
  /** 183: the amount the band recorded as received (absent before 183 or when not recorded). */
  deposit_paid_amount?: number | null;
  /** 183: its currency (the gig's), when it differs from the quote's it is shown in it. */
  deposit_paid_currency?: string | null;
  /** 352: the gig is marked paid: all that they accepted, or less. Absent before 352. */
  gig_paid?: 'full' | 'part' | null;
  /** 352: what they paid besides the deposit, while no balance on the page says it. Absent: none. */
  other_paid?: number | null;
  /**
   * 344: accepted, then the band cancelled the gig. The page then says no sum received: deposit_paid_amount can be older
   * than what an admin said. Absent before 344.
   */
  called_off?: boolean;
  /** 352: who in the band recorded the client's yes (by phone, in person); null or absent: the client's own, or not known. */
  accepted_by_band?: string | null;
  /** 352: a change of the accepted quote the client is asked about, or said no to. Absent: none. */
  change?: { status: 'asked'; version: number; at: string; quote: ClientQuoteSnapshot; gig_date?: string | null } | { status: 'declined'; version: number; at: string } | null;
  /** respond: the quote changed since the client loaded it; nothing was recorded. */
  stale?: boolean;
  /** 187 round 10: the quote's event was cancelled or deleted: no accept (absent before 187). */
  unavailable?: boolean;
}
