// Silent pushes (migration 170): the live pack's background refresh. No alert,
// sound or badge and nothing in the notification list; the phone only wakes
// the app so it can download the changed setlist. Best effort by design: iOS
// may hold background pushes back, so app open/resume stays the sure path.

export type PushData = Record<string, unknown>;

/** Only the database (dispatch secret) or a server key may send one. */
export function isSilentRequest(body: { silent?: unknown }, callerKind: 'service' | 'user' | string): boolean {
  return body?.silent === true && callerKind === 'service';
}

/** The number on the app icon, going down by itself (migration 309). */
export const isIconNumber = (data: PushData | undefined): boolean =>
  data?.kind === 'icon_number' && Number.isInteger(data.icon_number) && (data.icon_number as number) >= 0;

/** A person's number, counted `at`; per phone when it is the phone that shows too much. */
export interface IconCount { token_id?: string; user_id?: string; n: number; at: string }

/**
 * Which phones the lowering is for: the iPhones that still show more than there is, as counted
 * right now, and the Androids when some notice is gone (whatever the number).
 */
export function iconNumberTokens<T extends { id: string; platform: string }>(tokens: readonly T[], due: readonly IconCount[], data: PushData | undefined): T[] {
  const high = new Set(due.map((d) => d.token_id));
  const gone = [data?.gone, data?.gone_messages, data?.gone_chats].some((ids) => typeof ids === 'string' && ids !== '');
  return tokens.filter((t) => (t.platform === 'ios' ? high.has(t.id) : t.platform === 'android' && gone && isIconNumber(data)));
}

/** What to write down once Apple took them: the number now on each iPhone. */
export function iconNumbersTaken(
  tokens: readonly { id: string; user_id: unknown; platform: string }[],
  took: readonly boolean[],
  countFor: (token: { id: string; user_id: unknown }) => IconCount | undefined,
): { token_id: string; n: number; at: string }[] {
  return tokens.flatMap((t, i) => {
    const count = t.platform === 'ios' && took[i] ? countFor(t) : undefined;
    return count ? [{ token_id: t.id, n: count.n, at: count.at }] : [];
  });
}

/**
 * APNs: background push type, priority 5 (Apple requires both).
 * The icon's number is no background push: iOS sets it by itself, with the app
 * closed too, and wakes nothing. No sound, no banner. Never kept for a phone
 * that is off: it could take the place of a real notification waiting there.
 */
export function silentApns(data: PushData, badge?: number) {
  if (data.kind === 'icon_number' && Number.isInteger(badge) && (badge as number) >= 0) {
    return {
      headers: { 'apns-push-type': 'alert', 'apns-priority': '10', 'apns-expiration': '0', 'apns-collapse-id': 'bw-icon-number' } as Record<string, string>,
      payload: { type: data.type, kind: data.kind, aps: { badge } } as Record<string, unknown>,
    };
  }
  return {
    headers: {
      'apns-push-type': 'background',
      'apns-priority': '5',
    } as Record<string, string>,
    payload: { aps: { 'content-available': 1 }, ...data } as Record<string, unknown>,
  };
}

/** FCM v1: a data-only message (no notification block), normal priority. */
export function silentFcmMessage(token: string, data: PushData) {
  return {
    token,
    // The notices to take off the shade: an hour later they are old news.
    android: { priority: 'normal' as const, ...(isIconNumber(data) ? { ttl: '3600s' } : {}) },
    data: {
      ...Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v)])),
      silent: '1',
    },
  };
}
