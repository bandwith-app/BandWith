/**
 * The words of a page's first screen: what its share card (og-cards.mjs) shows. The tool writes them in
 * og-cards.json with every card it takes, and site/test/seo.test.ts compares them with the page: a page
 * that says something else needs its card taken again.
 * @param {Document} doc
 * @returns {string}
 */
export function cardWords(doc) {
  const h1 = doc.querySelector('main h1');
  const first = h1?.closest('section') ?? h1?.parentElement;
  if (!first) return '';
  return [...first.querySelectorAll('.back, .soon, .label, h1, p, .cta .btn')]
    .filter((e) => !e.parentElement.closest('.back, .soon, .label, h1, p, .cta .btn'))
    .map((e) => e.textContent.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' / ');
}
