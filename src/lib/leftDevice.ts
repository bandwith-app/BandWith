/**
 * What an account that left must not leave on this device: the files that came down with its
 * setlists (livePackFiles) and the copies kept for no signal (`bw:<account>:…`). Its changes not
 * sent yet stay, for its next sign-in (offline/storage). The recordings have their own cleanup
 * (regiaAudio), the Bluetooth keys theirs (clearStageCache).
 *
 * Marked before the session ends, unmarked once all of it is surely gone: the app closed halfway, or
 * a folder that would not go, and the next opening ends it, whoever signs in. With no mark, a
 * start that finds no session removes nothing: the session may just not be readable yet, and
 * these copies are what the person has at a venue with no signal. Whoever signs in next has
 * the others' removed either way.
 */
import { deviceAccount } from './deviceAccount';
import { clearOfflineCache, clearOtherAccounts } from './offline/storage';

/** Kept by every local clear (signOutWipe). */
export const LEFT_MARK = 'bw-left-account';

const files = () => import('./livePackFiles');
const markHere = (on: boolean) => {
  try {
    if (on) localStorage.setItem(LEFT_MARK, '1');
    else localStorage.removeItem(LEFT_MARK);
  } catch {
    /* storage blocked: the file below, and the next sign-in removes it all the same */
  }
};
/** A file too: what localStorage took in the last seconds is lost when the phone closes the app (seen on Android). */
const mark = async (on: boolean) => {
  markHere(on);
  await files()
    .then((m) => m.setLeftMark(on))
    .catch(() => undefined);
};
const marked = async () => {
  try {
    if (localStorage.getItem(LEFT_MARK) !== null) return true;
  } catch {
    /* the file */
  }
  return files()
    .then((m) => m.hasLeftMark())
    .catch(() => false);
};

let running: Promise<void> = Promise.resolve();
/** One at a time, in the order asked: a mark never lands inside a removal, which would take it off. */
const inTurn = (job: () => Promise<void>): Promise<void> => {
  running = running.then(job, job);
  return running;
};

/** An account is about to leave. Resolves once the mark is kept (a second at most: a sign-out never waits on it). */
export function markLeaving(): Promise<void> {
  markHere(true);
  return Promise.race([inTurn(() => mark(true)), new Promise<void>((r) => setTimeout(r, 1000))]);
}
/** The sign-out failed: it is still in. */
export const unmarkLeaving = (): Promise<void> => inTurn(() => mark(false));

/**
 * Ends what is left to remove, one at a time. Whoever is signed in keeps theirs (asked before each
 * folder). `copiesGone`: the sign-out just cleared the copies itself, only the files are left.
 */
export function finishLeaving(copiesGone = false): Promise<void> {
  return inTurn(() => finish(copiesGone));
}

async function finish(copiesGone: boolean): Promise<void> {
  if (!deviceAccount() && !(await marked())) return;
  try {
    const gone = await files()
      .then((m) => m.removePackFilesExcept(deviceAccount))
      .catch(() => false);
    const me = deviceAccount();
    if (copiesGone) {
      /* nothing more */
    } else if (me) await clearOtherAccounts(me);
    else await clearOfflineCache('bw:', { keepPendingWrites: true, exceptOf: deviceAccount });
    // Kept through a sign-out's own removal: a download the phone was ending by itself lands after
    // it, and the opening that follows (the page is left right away) takes it off. Not kept with
    // somebody in: the others' things go at each of their starts, mark or not.
    if (me || (gone && !copiesGone)) await mark(false);
  } catch {
    /* still marked: the next opening */
  }
}
