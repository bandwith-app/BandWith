/**
 * Round 4 (183): one quote email per link per minute, also when two taps
 * (or two admins) send at the same moment. The slot is taken with one
 * conditional update: only the request whose update returns the row sends;
 * the other sends nothing. A failed send gives the slot back, unless a
 * later send took it meanwhile.
 */

// The part of the Supabase client used here (keeps this module testable).
type Filter = {
  eq: (column: string, value: unknown) => Filter;
  or: (filters: string) => Filter;
  select: (columns: string) => PromiseLike<{ data: unknown[] | null; error: unknown }>;
} & PromiseLike<{ error: unknown }>;
export interface ClaimClient {
  from: (table: string) => { update: (values: Record<string, unknown>) => Filter };
}

export interface EmailSlot {
  at: string;
  /** Review 3, L2: true when the slot was given back (or a later send had taken it); false when the database refused. */
  release: () => Promise<boolean>;
}

/** One email per link per minute for the same version (a double tap, two admins). */
export const QUOTE_EMAIL_INTERVAL_MS = 60 * 1000;
/**
 * Point 10 (owner, Dec 15): an edit published after the last email is a new
 * version: its update may go after this floor, not the whole minute.
 */
export const QUOTE_EMAIL_UPDATE_FLOOR_MS = 10 * 1000;

const ms = (iso: string | null | undefined) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : null;
};

/**
 * Point 10: how long until the link may get another email (0 = now). The
 * same version: the rest of the minute after the last email. A version
 * published after it (the edit the client hasn't been emailed about): the
 * short floor only. The app reads the same two columns before it records a
 * send, so it says "in N s" instead of recording a send that won't go.
 */
export function quoteEmailWaitMs(
  link: { lastEmailedAt: string | null | undefined; versionAt: string | null | undefined },
  now = Date.now(),
  intervalMs = QUOTE_EMAIL_INTERVAL_MS,
): number {
  const last = ms(link.lastEmailedAt);
  if (last == null) return 0;
  const version = ms(link.versionAt);
  const window = version != null && version > last ? Math.min(QUOTE_EMAIL_UPDATE_FLOOR_MS, intervalMs) : intervalMs;
  return Math.max(0, last + window - now);
}

/** The wait in whole seconds, for "try again in N s" (at least 1 when there is one). */
export const quoteEmailRetryAfter = (waitMs: number): number => (waitMs > 0 ? Math.max(1, Math.ceil(waitMs / 1000)) : 0);

export async function claimQuoteEmailSlot(
  admin: ClaimClient,
  linkId: string,
  previous: string | null,
  intervalMs: number,
  now = Date.now(),
  /**
   * Point 10: when the link's current version was published (version_at, as
   * read). After the last email: the slot is free once that email is older
   * than both the version and the floor, so the first of two taps takes it
   * (its email is then after the version) and the second gets nothing.
   */
  versionAt?: string | null,
): Promise<EmailSlot | null> {
  const at = new Date(now).toISOString();
  const last = ms(previous);
  const version = ms(versionAt);
  const cutoffMs =
    last != null && version != null && version > last
      ? Math.min(version, now - Math.min(QUOTE_EMAIL_UPDATE_FLOOR_MS, intervalMs))
      : now - intervalMs;
  const cutoff = new Date(cutoffMs).toISOString();
  const { data, error } = await admin
    .from("quote_links")
    .update({ last_emailed_at: at })
    .eq("id", linkId)
    .or(`last_emailed_at.is.null,last_emailed_at.lt.${cutoff}`)
    .select("id");
  if (error || !Array.isArray(data) || data.length === 0) return null;
  return {
    at,
    release: async () => {
      try {
        const res = (await admin.from("quote_links").update({ last_emailed_at: previous }).eq("id", linkId).eq("last_emailed_at", at)) as { error?: unknown };
        return !res?.error;
      } catch {
        return false;
      }
    },
  };
}

/**
 * The balance the admin's screen showed is not the one on the client's
 * page now (another admin published a new one): the email waits. Only when
 * the app says which version it saw (older builds don't).
 */
export const staleBalanceVersion = (asked: unknown, current: unknown): boolean =>
  typeof asked === "number" && Number.isInteger(asked) && Number(current ?? 0) !== asked;

/**
 * Round 5: an error from the mail service that the service raised before it
 * took the email (a 4xx: the request was refused, validation, rate limit):
 * nothing went out, the slot can be given back. Anything else (a timeout,
 * the connection lost, a 5xx, a 409 for a key already used) may have been
 * sent: the slot stays taken, so a second tap doesn't send it twice.
 */
export class MailServiceError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export const sentNothing = (e: unknown): boolean =>
  e instanceof MailServiceError && e.status >= 400 && e.status < 500 && e.status !== 409;

/** Round 5: one key per claimed slot, so a retry of the same send is one email. */
export const quoteEmailIdempotencyKey = (linkId: string, slotAt: string): string => `quote-email/${linkId}/${slotAt}`;
