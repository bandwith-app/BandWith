/**
 * The web app has one address: the browser's Back closes the page or the layer in front, through
 * history entries of its own kept on top while the app is open.
 *
 * Safari (iPhone, iPad, Mac) shows a picture of the page before during the swipe from the edge, and
 * takes it away once the page has drawn. An entry added while it waits makes it miss that moment: the
 * picture, empty because it was taken as the app opened, stayed for its whole limit of 3 seconds on
 * every page. There the entry comes back a moment later, and two are kept: a second Back in that
 * moment still finds one.
 */
const LATER_MS = 400;
const keep = () => (typeof window !== 'undefined' && 'GestureEvent' in window ? 2 : 1);
const kept = () => (window.history.state as { bwBack?: number | boolean } | null)?.bwBack;

/** `back` closes what is in front, false when there is nothing left to close: then the browser leaves as usual. */
export function onWebBack(back: () => boolean): () => void {
  const many = keep();
  let later = 0;
  const arm = () => {
    for (let n = Number(kept() ?? 0); n < many; n++) window.history.pushState({ ...(window.history.state || {}), bwBack: n + 1 }, '');
  };
  const onPop = () => {
    window.clearTimeout(later);
    if (!back()) window.history.back();
    else if (many > 1) later = window.setTimeout(arm, LATER_MS);
    else arm();
  };
  arm();
  window.addEventListener('popstate', onPop);
  return () => {
    window.clearTimeout(later);
    window.removeEventListener('popstate', onPop);
  };
}
