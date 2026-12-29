// The email to us about a payment that went wrong (migration 347): what the
// server wrote next to the event, what it means, what to do, and the ids to
// find it by. No name, no address, no amount. Plain text, one email for all
// that is new, one in the evening for what is still open.
//
// No Deno here, so the app's tests load it as it is
// (src/lib/__tests__/billingAlert.test.ts).

/** One line of billing_alerts.items, as bw_billing_alerts writes it. */
export interface BillingAlertItem {
  /** event: a row of billing_events; not_arrived: a payment with no subscription yet; trouble: a function that keeps failing. */
  what: "event" | "not_arrived" | "trouble";
  at: string;
  provider?: string | null;
  event_id?: string | null;
  type?: string | null;
  error?: string | null;
  plan?: string | null;
  band_id?: string | null;
  payer_id?: string | null;
  subscription_id?: string | null;
  /** not_arrived: Paddle's transaction, once confirmed. */
  transaction_id?: string | null;
  sandbox?: boolean | null;
  /** not_arrived: Paddle confirmed the payment; false = only the app's word (a store purchase, or nobody paid). */
  proved?: boolean | null;
  n?: number | null;
}

export interface BillingAlertRow {
  id: string;
  kind: "new" | "nightly";
  created_at: string;
  items: BillingAlertItem[];
  emailed_at: string | null;
}

export const BILLING_ALERT_COLUMNS = "id, kind, created_at, items, emailed_at";

/** What each note of bw_billing_apply means. `money`: somebody may have paid and not have the plan, or paid twice. */
const TWICE = "Refund it AND cancel its subscription in Paddle (a refund alone leaves it running, and it charges again)";
const NOTES: Record<string, { says: string; money?: true }> = {
  no_subscription: { says: "The event names no subscription: nothing was changed.", money: true },
  status: { says: "A status the server doesn't know: nothing was changed.", money: true },
  unknown_price: { says: "A price that is not in billing_products: somebody paid and has no plan.", money: true },
  unknown_sku: { says: "A store product that is not in billing_products: somebody paid and has no plan.", money: true },
  no_payer: { says: "Nobody here has the payer's id: somebody paid and has no plan.", money: true },
  no_band: { says: "The payment names no band of ours: somebody paid and has no plan.", money: true },
  payer_not_admin: { says: "Who paid isn't an admin of the band: they paid and have no plan.", money: true },
  band_paid_by_other: { says: "The band already had a plan paid by somebody else: this one is paid twice. " + TWICE + ". A store's own is canceled by who bought it. Left alone, it takes the band when the other ends.", money: true },
  band_granted: { says: "The band has a plan offered by BandWith: this payment waits behind it. " + TWICE + ".", money: true },
  payer_not_admin_of_band: { says: "Who pays doesn't run the band any more: the plan stayed where it was.", money: true },
  payer_deleted: { says: "Who paid deleted their account: check that the subscription is cancelled.", money: true },
  customer_of_other_payer: { says: "The web customer belongs to another payer: the plan is on, but this person can't open the page to manage it.", money: true },
  multiple_items: { says: "The subscription has more than one item: check what was bought.", money: true },
  founder_price_without_founder_status: { says: "Paid at the founding price without the right to it. The plan is on." },
  founding_not_moved: { says: "The subscription moved to a band without the founding price." },
  sku_mismatch: { says: "What the checkout said and what was paid are not the same plan: what was paid counts." },
  sandbox_not_listed: { says: "A test purchase for a band that is not a test band: nothing was changed." },
  period_end_backstop: { says: "We ended a subscription by its date: the event that ends it never came." },
  refunded: { says: "A full refund: the plan ended, and the subscription is canceled already." },
  refunded_running: { says: "A full refund: the plan ended, but the subscription still runs in Paddle and charges again at its renewal. Cancel it there: Customers, the subscription, Cancel. This line stays until it is canceled.", money: true },
  refund_no_account: { says: "A refund for a subscription we don't have here: no plan was ended. Look it up in Paddle by its id: if it still runs, cancel it there.", money: true },
  transfer_matched: { says: "The purchase was restored on another account: done." },
  band_moved: { says: "The purchase moved to another band: done." },
};

const PROVIDERS: Record<string, string> = { paddle: "Web (Paddle)", apple: "App Store", google: "Google Play" };

/** "Dec 23, 2026, 3:05 PM ET" */
const when = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).replace(/\u202f/g, " ")} ET`;
};

/** 347: delete-account couldn't cancel this subscription: `PADDLE CANCEL FAILED <id>` (billing.ts, CANCEL_FAILED), or `… payer <id>` when their subscriptions could not be read. */
const uncanceled = (i: BillingAlertItem) => i.what === "trouble" && !!i.error?.startsWith("PADDLE CANCEL FAILED");

const notesOf = (i: BillingAlertItem) => (i.error ?? "").split(",").filter(Boolean);

/** Somebody's money is in it: first in the email, and in its subject. */
export const isMoney = (i: BillingAlertItem): boolean =>
  !i.sandbox && (uncanceled(i) || (i.what === "not_arrived" && i.proved !== false) || (i.what === "event" && notesOf(i).some((n) => NOTES[n]?.money ?? !NOTES[n])));

function lines(i: BillingAlertItem): string[] {
  const ids = [
    i.band_id ? `band ${i.band_id}` : null,
    i.payer_id ? `payer ${i.payer_id}` : null,
    i.subscription_id ? `subscription ${i.subscription_id}` : null,
    i.transaction_id ? `transaction ${i.transaction_id}` : null,
    i.event_id ? `event ${i.event_id}` : null,
  ].filter((l): l is string => !!l);
  if (uncanceled(i)) {
    const id = i.error!.slice("PADDLE CANCEL FAILED".length).trim();
    if (id.startsWith("payer ")) {
      return [
        `The ${id} deleted their account on ${when(i.at)}, and we could not read what they pay on the web.`,
        "Look for them in Paddle and cancel what still runs: it charges them again, and they have no way to stop it from the app.",
      ];
    }
    return [
      `Who pays the web subscription ${id} deleted their account on ${when(i.at)}, and Paddle did not cancel it.`,
      "It charges them again at its renewal, and they have no way to stop it from the app. Cancel it in Paddle: Subscriptions, this id, Cancel.",
    ];
  }
  if (i.what === "trouble" && i.error?.startsWith("PADDLE_ENV")) {
    return [`${i.error} (since ${when(i.at)}).`, "Web payments don't work until it is right: in Supabase, Edge Functions, Secrets, set PADDLE_ENV to production, with the three live secrets there."];
  }
  if (i.what === "trouble") {
    return [`${i.error}: ${i.n ?? 3} times today, since ${when(i.at)}.`, "A payment function keeps answering with an error. Payments may not be arriving: look at its log and its secrets."];
  }
  if (i.what === "not_arrived" && i.proved === false) {
    return [
      `The app said on ${when(i.at)} that ${i.plan === "bandleader" ? "Bandleader" : "Pro"} was paid, and nothing came. Nobody confirmed it: it can be a store purchase that is late, or no payment at all.`,
      "Look in RevenueCat and Paddle for this payer before you write to anybody. If there is nothing, leave it: it goes away in a day.",
      ...ids,
    ];
  }
  if (i.what === "not_arrived") {
    return [
      `Paid on ${when(i.at)}, and the ${i.plan === "bandleader" ? "Bandleader" : "Pro"} plan never came.${i.proved ? " Paddle confirmed the payment." : ""}`,
      "Look for the payment in Paddle or RevenueCat, and send its event again from there.",
      ...(i.proved ? ["Until it arrives or you close it, no other admin can buy a plan for this band."] : []),
      ...ids,
    ];
  }
  const says = notesOf(i).map((n) => (NOTES[n] ? `${NOTES[n].says} (${n})` : n));
  return [`${i.sandbox ? "TEST PURCHASE. " : ""}${PROVIDERS[i.provider ?? ""] ?? i.provider ?? "?"}, ${i.type ?? "event"}, ${when(i.at)}`, ...says, ...ids];
}

export function billingAlertEmail(row: BillingAlertRow): { subject: string; text: string } {
  const items = [...row.items].sort((a, b) => Number(isMoney(b)) - Number(isMoney(a)));
  const money = items.filter(isMoney).length;
  const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);
  const nightly = row.kind === "nightly";
  const onlyTests = items.length > 0 && items.every((i) => i.sandbox);
  const subject = nightly
    ? `Payments: ${count(items.length, "thing", "things")} still open tonight`
    : onlyTests
      ? "Payments: a test purchase left a note"
      : money
        ? `Payments: look now, ${count(money, "payment", "payments")} went wrong`
        : "Payments: something to know";
  const intro = nightly
    ? "You were told of these already, and nobody has closed them."
    : money
      ? items.filter(isMoney).every(uncanceled)
        ? "Somebody who left keeps paying."
        : "Somebody paid and something didn't work. They see \"Payment received\" or no plan: the sooner, the better."
      : "Nobody's money is stuck, but the server wrote a note.";
  const close = [
    "When one is dealt with, close it in the SQL editor:",
    "SELECT public.bw_billing_settle('paddle', 'event id', 'what you did');",
    ...(items.some((i) => i.what === "not_arrived") ? ["For a payment that never came: SELECT public.bw_billing_settle('wait', 'transaction id, or payer id');"] : []),
  ];
  return { subject, text: [intro, ...items.map((i) => lines(i).join("\n")), close.join("\n"), `Alert ${row.id}`].join("\n\n") };
}
