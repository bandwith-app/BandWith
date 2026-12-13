/**
 * Network / connectivity error detection shared by the offline layer.
 * Kept free of React and queue imports so syncQueue and useNetworkStatus can
 * both depend on it without a circular import.
 */
export const isOfflineError = (err: any): boolean => {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (!err) return false;
  const msg = String(err?.message || err?.error_description || err || '').toLowerCase();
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
 * PostgREST could not reach its database: PGRST000 (connect), 001 (connection
 * error), 002 (schema cache loading), 003 (pool timeout). The server's outage,
 * not a refusal of the request (every other PGRST code is about the request),
 * and it often comes without an HTTP status.
 */
export const isServerUnreachable = (err: any): boolean => /^PGRST00[0-3]$/.test(String(err?.code ?? ''));
