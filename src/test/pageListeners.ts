/**
 * The client's page (src/quote.ts) is made to be left by closing it: its listeners on the document stay for good.
 * In a test file every page opened before would answer the next "back on the screen" too, also once its server is gone.
 * Call it before the page is loaded; what it gives back takes off all that was added since.
 */
export function pageListeners(): () => void {
  const real = document.addEventListener;
  const added: Parameters<Document['removeEventListener']>[] = [];
  document.addEventListener = function (this: Document, ...args: Parameters<Document['addEventListener']>) {
    added.push(args);
    return real.apply(this, args);
  } as Document['addEventListener'];
  return () => {
    document.addEventListener = real;
    added.forEach((args) => document.removeEventListener(...args));
  };
}
