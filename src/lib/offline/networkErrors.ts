/**
 * Network / connectivity error detection shared by the offline layer.
 * Kept free of React and queue imports so syncQueue and useNetworkStatus can
 * both depend on it without a circular import.
 */

/**
 * What the network or the server said, under the words a service gave it for people (`cause`). A
 * service on the way of the queue that rewords an error must keep it there: the queue took "Could not
 * save the tasks" for a refusal and gave the to-dos up after five tries with no signal.
 */
export const causeOf = (err: any): any => {
  let e = err;
  for (let i = 0; i < 5 && e?.code == null && e?.status == null && e?.cause && typeof e.cause === 'object'; i++) e = e.cause;
  return e;
};

/** An error with the words of `from` (or `message`), that keeps it as its cause. */
export const errorFrom = (from: { message?: string }, message = from.message): Error => Object.assign(new Error(message), { cause: from });

export const isOfflineError = (err: any): boolean => {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (!err) return false;
  const saidBy = (e: any) => String(e?.message || e?.error_description || e || '');
  const msg = `${saidBy(err)}\n${saidBy(causeOf(err))}`.toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('offline') ||
    msg.includes('fetch error') ||
    msg.includes('err_internet_disconnected') ||
    msg.includes('err_network')
  );
};

/**
 * The other ways a request ends with no answer, as Safari and the app on iPhone say them. Only for what
 * waits by itself (the queue, the Live and rehearsal notes outboxes): the screens word these their own way. The iPhone says them in its own
 * language ("La connessione di rete è stata persa."), so by their shape too: supabase-js gives a request
 * that never got an answer as "TypeError: …" with an empty code (PostgrestBuilder). A service may have put
 * its own words before it ("Failed to add event members: TypeError: …").
 */
export const isNoAnswer = (err: any): boolean => {
  const e = causeOf(err);
  const said = String(e?.message ?? '');
  return (
    (e?.code === '' && /(^|: )typeerror: /i.test(said)) ||
    /network connection was lost|could not connect to the server|request timed out|network error|^aborterror/i.test(said)
  );
};

/**
 * The server did answer: this change took too long (57014), or met another one (40xxx: deadlock,
 * serialization). Or a gateway on the way answered for it with its own page (502, 503, 504, Cloudflare's
 * 52x): supabase-js gives that as the page's text alone, no code and no status, so its title tells.
 * Worth trying again, but not for ever, unlike no signal or a server that can't reach its database.
 */
export const isAnsweredLate = (err: any): boolean => {
  const e = causeOf(err);
  if (e?.code) return /^(57014|40[0-9A-Z]{3})$/.test(String(e.code));
  return /<title>[^<]*\b5(0[234]|2\d)\b|(^|: )error code: 5(0[234]|2\d)\b/i.test(String(e?.message ?? ''));
};

/**
 * PostgREST could not reach its database: PGRST000 (connect), 001 (connection
 * error), 002 (schema cache loading), 003 (pool timeout). The server's outage,
 * not a refusal of the request (every other PGRST code is about the request),
 * and it often comes without an HTTP status.
 */
export const isServerUnreachable = (err: any): boolean => /^PGRST00[0-3]$/.test(String(causeOf(err)?.code ?? ''));
