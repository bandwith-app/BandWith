/**
 * A quote edit saved with a lineup change on a database that saved the quote alone:
 * the typed lineup is not stored. Null when it was saved. Otherwise the quote the editor
 * now compares with (the saved row, the lineup as it was), so the next Save sends only
 * the lineup; the save answers "not saved", so the leave question keeps the typing.
 */
export function quoteAfterLineupNotSaved<Q extends { musicians?: unknown }>(
  opened: Q,
  saved: Partial<Q>,
  result: { lineup: unknown; error: unknown }
): Q | null {
  if (!result.error && result.lineup) return null;
  return { ...opened, ...saved, musicians: opened.musicians };
}
