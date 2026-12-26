import { getIsNetworkOnline, noteServerAnswer, probeServer, reportNetworkStatus } from './offline/networkState';

/**
 * A venue's Wi-Fi with no internet behind it: the phone says it is online, a read never answers, and
 * every page kept its spinner while the copy on the phone was never used (offline study, Dec 24). A
 * read with no answer after a few seconds now asks the server one small question. No answer to that
 * either: the app is offline, says so, and the read ends as with no signal, so the kept copies show.
 * A slow answer from a server that is there is waited for.
 *
 * Only `/rest/v1/`. Reads (and the functions that only read) are given up; anything else (a save, a function that writes) is only asked
 * about: its own limit is in writeDeadline.ts. Coming back: any answer (networkState.ts).
 */
export const READ_SLOW_MS = 3_500;
/** After a question with no answer, the next reads don't ask again for this long: they end at once. */
export const ASK_AGAIN_MS = 5_000;

/**
 * A read given up is left open this long, for the answer that says the server is there, only far. Then it
 * is closed: left open for good on a dead Wi-Fi, they took every connection the browser allows, the
 * question itself never left, and the app said offline until it was opened again (Dec 24).
 */
export const LATE_ANSWER_MS = 25_000;

const urlOf = (input: RequestInfo | URL): string => (typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
/** Functions of the server that write nothing (STABLE in the migrations; checked by the test): asked as a POST, but a read. */
export const READ_FUNCTIONS: ReadonlySet<string> = new Set([
  'bw_band_entitlements', 'bw_band_features', 'bw_band_free_slots', 'bw_band_invitations', 'bw_band_member_fees', 'bw_band_private',
  'bw_date_hold_answers', 'bw_deputy_polls', 'bw_deputy_request_rehearsal', 'bw_deputy_request_view', 'bw_event_booked_subs',
  'bw_event_member_money', 'bw_event_member_payouts', 'bw_event_payout_prefs', 'bw_event_private', 'bw_event_quote_hidden', 'bw_event_rider', 'bw_event_rider_answer',
  'bw_gear_packed', 'bw_gig_hidden_from_subs', 'bw_gig_series_defaults', 'bw_gig_series_fees', 'bw_gig_subs_for_rehearsal',
  'bw_inventory_private', 'bw_lineup_names', 'bw_member_statement', 'bw_member_stats', 'bw_money_overview', 'bw_my_blocks',
  'bw_my_date_holds', 'bw_my_deputy_gigs', 'bw_my_pending_invitations', 'bw_my_quote_reminders', 'bw_payout_notes', 'bw_payout_receipts',
  'bw_poll_sub_answers', 'bw_poll_vote_deadlines', 'bw_rehearsal_new_date_subs', 'bw_rehearsal_poll_costs', 'bw_sub_email_results',
]);
const readFunction = (url: string): boolean => READ_FUNCTIONS.has(/\/rpc\/(\w+)/.exec(url)?.[1] ?? '');
const deviceOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;

/**
 * A signal so weak that answers come, but later than the waits above: once one is seen, everything waits
 * longer for a while. Else each read would be given up just before its answer, for ever.
 */
export const PATIENT_FOR_MS = 5 * 60_000;
let patientUntil = 0;
export const patience = (): number => (Date.now() < patientUntil ? 4 : 1);
/** An answer came after the app had stopped waiting for it: the server is there. */
export const noteLateAnswer = () => {
  patientUntil = Date.now() + PATIENT_FOR_MS;
  noteServerAnswer();
};

let asking: Promise<boolean> | null = null;
let failedAt = 0;

/** Can the server be reached? One question at a time, whoever asks. Reports "offline" when it can't. */
export const serverReachable = (): Promise<boolean> => {
  if (!getIsNetworkOnline() && Date.now() - failedAt < ASK_AGAIN_MS) return Promise.resolve(false);
  asking ??= probeServer()
    .then((ok) => {
      if (!ok) {
        failedAt = Date.now();
        if (deviceOnline() && getIsNetworkOnline()) reportNetworkStatus(false);
      }
      return ok;
    })
    .finally(() => {
      asking = null;
    });
  return asking;
};

/** Reads as "no signal" (isOfflineError); the code stops the library's own retries after 1, 2 and 4 s. */
const noInternet = () => Object.assign(new TypeError('Failed to fetch (no internet)'), { code: 'ABORT_ERR' });

export const readDeadlineFetch =
  (inner: typeof fetch, slowMs = READ_SLOW_MS): typeof fetch =>
  async (input, init) => {
    if (!urlOf(input).includes('/rest/v1/') || !deviceOnline()) return inner(input, init);
    const method = String(init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET')).toUpperCase();
    const read = method === 'GET' || method === 'HEAD' || readFunction(urlOf(input));
    if (!read) {
      const timer = setTimeout(() => void serverReachable(), slowMs);
      try {
        return await inner(input, init);
      } finally {
        clearTimeout(timer);
      }
    }
    // Offline already: asked now and then, else over at once.
    if (!getIsNetworkOnline() && !(await serverReachable())) throw noInternet();

    const own = init?.signal;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const passOn = () => ctrl?.abort(own?.reason);
    if (own?.aborted) passOn();
    own?.addEventListener('abort', passOn, { once: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    let over = false;
    let givenUp = false;
    let close: ReturnType<typeof setTimeout> | undefined;
    const wait = slowMs * patience();
    const unreachable = new Promise<never>((_, reject) => {
      const check = () => {
        void serverReachable().then((ok) => {
          if (over) return;
          if (ok) {
            // It is there, only slow: looked at again later (the signal may go meanwhile).
            timer = setTimeout(check, wait * 2);
            return;
          }
          givenUp = true;
          close = setTimeout(() => ctrl?.abort(), LATE_ANSWER_MS);
          reject(noInternet());
        });
      };
      timer = setTimeout(check, wait);
    });
    unreachable.catch(() => undefined);
    try {
      // Not cut off at once when given up: an answer that comes after all says the server is there, only far.
      const answer = inner(input, ctrl ? { ...init, signal: ctrl.signal } : init).then((res) => {
        clearTimeout(close);
        if (givenUp) {
          noteLateAnswer();
          // Nobody reads it any more.
          ctrl?.abort();
        }
        return res;
      });
      return await Promise.race([answer, unreachable]);
    } catch (e) {
      // Refused at once (a sign-in page in front of the Wi-Fi): the same question, before the library tries three more times.
      if (own?.aborted || (e as { code?: string })?.code === 'ABORT_ERR' || (e as { name?: string })?.name === 'AbortError') throw e;
      if (deviceOnline() && !(await serverReachable())) throw noInternet();
      throw e;
    } finally {
      over = true;
      clearTimeout(timer);
    }
  };

/** Tests only. */
export const resetReadDeadlineForTests = () => {
  asking = null;
  failedAt = 0;
  patientUntil = 0;
};
