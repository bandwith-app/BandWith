/**
 * Errors shown to people: never the raw text from Postgres, PostgREST or
 * Storage (English, technical: "new row violates row-level security
 * policy"). Known cases get a translated message, anything else the
 * caller's translated fallback; the raw message goes to the console.
 */
import { t } from './i18n';
import { deletionRefusalMessage } from './deletionRefusal';
import { WRITE_TIMED_OUT } from './writeDeadline';

/** An error whose message is already written (and translated) for people. */
export class UserError extends Error {
  readonly userFacing = true;
  /** What the server said, for a screen that words the failure itself. */
  readonly cause?: unknown;
  constructor(message?: string, options?: { cause?: unknown }) {
    super(message);
    this.cause = options?.cause;
  }
}

const isUserError = (e: unknown): e is UserError => !!e && typeof e === 'object' && (e as { userFacing?: unknown }).userFacing === true;

/** A last sentence that only says "Try again.", in the app's languages. No lookbehind: iOS 15 can't read it. */
const OWN_RETRY = /([.!?…]) (?:Please try again|Try again|Riprova|Inténtalo de nuevo|Réessa(?:ie|yez)|Versuch es noch (?:ein)?mal|Tente (?:de novo|novamente))\.$/;

/** The text of an error with its own Try again button: the button says it, the text doesn't repeat it (198, 211). */
export const withoutRetryWords = (message: string): string => message.replace(OWN_RETRY, '$1');

/** `[known reason]` or the fallback, translated. */
export function userMessage(error: unknown, fallback: string): string {
  if (!error) return fallback;
  if (isUserError(error)) return error.message;
  const e = error as { message?: unknown; code?: unknown; status?: unknown; statusCode?: unknown };
  const msg = typeof e.message === 'string' ? e.message : '';
  const code = String(e.code ?? '');
  const status = Number(e.status ?? e.statusCode ?? 0);
  if (msg) console.warn('[BandWith]', msg);
  // The reason below ends with what to do: a fallback's own "Try again." would say it twice (312).
  fallback = withoutRetryWords(fallback);
  // "Could not delete the song" → "Could not delete the song. <reason>"
  fallback = /[.!?…]$/.test(fallback) ? fallback : `${fallback}.`;
  // Paid plans (161): the band's plan has no room; the plan prompt explains the rest.
  if (/BW_PLAN_LIMIT:/.test(msg)) {
    return `${fallback} ${t('Your band’s plan has no room for this.')}`;
  }
  // Song files (197): no retry helps, the file has to be uploaded again.
  if (code === 'BWF02' || /BW_FILE_REMOVED:/.test(msg)) {
    return `${fallback} ${t('This file is no longer available: upload it again.')}`;
  }
  // One of a song's two files (335) changed from a copy that knew only one.
  if (/BW_SONG_TWO_FILES/.test(msg)) return `${fallback} ${t('Changed elsewhere. Reload to see the latest.')}`;
  if (code === 'BWF01' || /BW_FILE_IN_USE:/.test(msg)) {
    return `${fallback} ${t('This file belongs to another song: upload it again.')}`;
  }
  // The device would not store a change made offline (offline queue, A2):
  // no server fault, nothing to report.
  if (/BW_NOT_STORED_ON_DEVICE/.test(msg)) return `${fallback} ${t('Try again.')}`;
  // "Save draft" on a device that can't store it (formDraft): the form stays open.
  if (/BW_DRAFT_NOT_STORED/.test(msg)) return t('This device couldn’t keep the draft: it may be out of space. Keep this open, or copy your text.');
  // The server answered (an SQL state or an HTTP status): never "your connection".
  const answered = /^[0-9A-Z]{5}$/.test(code) || status > 0;
  if (code === '57014' || code === '55P03' || status === 504 || /statement timeout|canceling statement|lock timeout/i.test(msg)) {
    report(error);
    return `${fallback} ${t('The server took too long to answer. Try again in a moment.')}`;
  }
  // A write given up on (writeDeadline.ts): it may have arrived all the same.
  if (!answered && msg.includes(WRITE_TIMED_OUT)) {
    report(error);
    return `${fallback} ${t('No answer from the server. It may have been saved: check before you try again.')}`;
  }
  if (!answered && /failed to fetch|networkerror|network request failed|load failed|network connection was lost|timed? ?out|offline/i.test(msg)) {
    // Offline is no news, and so is a Wi-Fi with no internet behind it (readDeadline.ts asked the server
    // and said so); "no answer" while the device says it is online is worth a look.
    if ((typeof navigator === 'undefined' || navigator.onLine !== false) && !msg.includes('(no internet)')) report(error);
    return `${fallback} ${t('Check your connection and try again.')}`;
  }
  if (code === '42501' || status === 401 || status === 403 || /row-level security|permission denied|not authori[sz]ed|only band admins/i.test(msg)) {
    return `${fallback} ${t('Only band admins can do this.')}`;
  }
  // An account being deleted holds the band (180).
  const deleting = deletionRefusalMessage(error);
  if (deleting) return `${fallback} ${deleting}`;
  if (status === 413 || /maximum allowed size|payload too large|too large/i.test(msg)) {
    return `${fallback} ${t('This file is too large.')}`;
  }
  if (/mime type|invalid_mime|not supported/i.test(msg)) {
    return `${fallback} ${t('This file type is not supported.')}`;
  }
  report(error);
  return `${fallback} ${t('Try again.')}`;
}

/**
 * An error a screen caught and explained: it never reaches window.onerror,
 * so the crash reports (174) get it here, scrubbed, once per message.
 * Loaded lazily: crash reporting must never break an error message.
 */
function report(error: unknown) {
  void import('./crashReports').then((m) => m.reportHandledError(error)).catch(() => {});
}

/**
 * A plan refusal (161) in words, else what the screen showed before: for
 * screens that print a service's own message (some are written for people).
 * The plan prompt (PlanLimitSheet) opens on its own and explains the rest.
 */
export function planOr(error: unknown, otherwise: string): string {
  const msg = error && typeof error === 'object' ? (error as { message?: unknown }).message : null;
  if (typeof msg === 'string' && /BW_PLAN_LIMIT:/.test(msg)) return t('Your band’s plan has no room for this.');
  return deletionRefusalMessage(error) ?? otherwise;
}

/** A plan refusal (161) as an error written for people, else null: for services that rewrap errors. */
export function planRefusal(error: unknown): UserError | null {
  const msg = error && typeof error === 'object' ? (error as { message?: unknown }).message : null;
  if (typeof msg === 'string' && /BW_PLAN_LIMIT:/.test(msg)) return new UserError(t('Your band’s plan has no room for this.'), { cause: error });
  // An account being deleted holds the band (180): also written for people.
  const deleting = deletionRefusalMessage(error);
  return deleting ? new UserError(deleting) : null;
}
