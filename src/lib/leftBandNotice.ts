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
