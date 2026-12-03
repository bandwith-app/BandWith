/**
 * The HTTP status of a failed @capacitor/file-transfer download.
 *
 * The plugin puts it in `data.httpStatus` (measured on the iPad, release
 * gate 12-03: `{ code: 'OS-PLUG-FLTR-0010', data: { httpStatus: 404 } }`).
 * Reading `e.httpStatus` found nothing, so a private or deleted Drive file
 * said "Can't play this recording here." instead of how to share it. The top
 * level is still read, for a plugin build that puts it there.
 */
export function transferHttpStatus(e: unknown): number | undefined {
  if (!e || typeof e !== 'object') return undefined;
  const err = e as { httpStatus?: unknown; data?: { httpStatus?: unknown } | null };
  const status = Number(err.data?.httpStatus ?? err.httpStatus);
  return Number.isFinite(status) && status > 0 ? status : undefined;
}
