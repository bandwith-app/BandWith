/**
 * Walk H10: 353 marks a person's notices of a band they are no longer in
 * (data.band_left = its name). The band's name when that is still so (not back
 * in it since); null otherwise.
 */
export function leftBandOf(
  n: { band_id?: string | null; data?: unknown } | null | undefined,
  myBands: ReadonlyArray<{ id: string }> | null | undefined,
): string | null {
  const name = (n?.data as { band_left?: unknown } | null | undefined)?.band_left;
  if (typeof name !== 'string' || !name) return null;
  return myBands?.some((b) => b.id === n?.band_id) ? null : name;
}

/**
 * Second walk H3: what a notice of a band I'm no longer in is. `own`: the notice that I left or was removed
 * (046, 353): it stays readable, and opens no page of that band. Otherwise `band`: the band a closed
 * question was about. Null: an ordinary notice.
 */
export function goneNotice(
  n: { type?: string; band_id?: string | null; data?: unknown } | null | undefined,
  myBands: ReadonlyArray<{ id: string }> | null | undefined,
): { own: true } | { own: false; band: string } | null {
  if (!n || myBands?.some((b) => b.id === n.band_id)) return null;
  const data = (n.data ?? {}) as { removed?: unknown; left_self?: unknown; member_user_id?: unknown };
  if (n.type === 'member_left' && !data.member_user_id && (String(data.removed) === 'true' || String(data.left_self) === 'true')) return { own: true };
  const band = leftBandOf(n, myBands);
  return band ? { own: false, band } : null;
}
