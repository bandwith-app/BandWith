// What every email to a sub with no BandWith account shares (sub_withdrawn,
// and 298's sub_notice and 291's sub_rehearsal): the "Stop these emails" page
// link, the one-click List-Unsubscribe headers, the Resend idempotency key and
// the answer to the header's URL. No Deno here, so the app's tests run it.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const trim = (url: string): string => url.replace(/\/+$/, "");

/** The link in the email: a page with one button. Opening it changes nothing. */
export const subStopPageUrl = (appUrl: string, token: string): string =>
  `${trim(appUrl)}/deputy.html?stop=${encodeURIComponent(token)}`;

/** RFC 8058 one-click: the mail app POSTs to send-email. */
export const subUnsubscribeHeaders = (supabaseUrl: string, token: string): Record<string, string> => ({
  "List-Unsubscribe": `<${trim(supabaseUrl)}/functions/v1/send-email?stop=${encodeURIComponent(token)}>`,
  "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
});

/** One row, one email, however often it is retried. */
export const subEmailIdempotencyKey = (outboxId: string): string => `sub-email-${outboxId}`;

/**
 * send-email's answer to ?stop=<token>, given before its auth and before any
 * body is read; null: not this kind of request. POST stops (200 whether or not
 * the token exists); GET and HEAD only open the page, never stop.
 */
export async function answerSubStop(
  req: Request,
  appUrl: string,
  stop: (token: string) => PromiseLike<{ error: unknown }>,
): Promise<Response | null> {
  const token = new URL(req.url).searchParams.get("stop");
  if (token === null || req.method === "OPTIONS") return null;
  if (req.method === "GET" || req.method === "HEAD") {
    return new Response(null, { status: 302, headers: { Location: subStopPageUrl(appUrl, token) } });
  }
  if (req.method !== "POST") return new Response(null, { status: 405 });
  if (!UUID.test(token)) return new Response(null, { status: 400 });
  const { error } = await stop(token);
  return new Response(null, { status: error ? 500 : 200 });
}
