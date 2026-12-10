/**
 * Calls back when the page's fonts are in, also the ones that come later.
 * The brand font's stylesheet (Adobe Fonts, index.html) never holds the first
 * screen back, so `document.fonts.ready` may settle before it has arrived:
 * text measured with the system font is measured again on `loadingdone`.
 */
export function onFontsChanged(callback: () => void): () => void {
  const fonts = typeof document === 'undefined' ? undefined : document.fonts;
  if (!fonts) return () => {};
  let alive = true;
  const run = () => {
    if (alive) callback();
  };
  void fonts.ready?.then(run);
  fonts.addEventListener?.('loadingdone', run);
  return () => {
    alive = false;
    fonts.removeEventListener?.('loadingdone', run);
  };
}
