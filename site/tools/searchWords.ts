/**
 * One page per intent. The words a person types, per language, and the page of the site that answers them: the same
 * words as the stores' name, subtitle and first lines (App Store and Google Play, 2.0) and the measured searches of
 * December 2026. test/search-words.test.ts keeps them in the page's title, description and first screen, and refuses
 * a second page that goes after the same words. A new page for a search adds its line here first.
 */
import type { Lang } from '../src/i18n/langs';

export const SEARCH_WORDS: Record<string, Record<Lang, string>> = {
  // The stores' own name for the app: "BandWith: Band Manager" · "gestione band" · "gestión de bandas".
  'index.html': { en: 'band manager app', it: 'gestione band', es: 'gestión de bandas' },
  'band-management-app/index.html': { en: 'band management app', it: 'app gestire band', es: 'app gestionar grupo' },
  'features/songs/index.html': { en: 'setlist app', it: 'app scaletta', es: 'app setlists' },
  'features/rehearsals-polls/index.html': { en: 'band rehearsal', it: 'organizzare prove', es: 'organizar ensayos' },
  'features/calendar-gigs/index.html': { en: 'gig management', it: 'calendario concerti', es: 'calendario conciertos' },
  'features/quotes-contracts/index.html': { en: 'quotes contracts invoices', it: 'preventivi contratti', es: 'presupuestos contratos' },
  'features/stage/index.html': { en: 'lyrics chords', it: 'testi accordi', es: 'letras acordes' },
  'features/stage-plot-rider/index.html': { en: 'stage plot app', it: 'app stage plot', es: 'app stage plot' },
  'sheet-music-app/index.html': { en: 'sheet music app', it: 'app spartiti', es: 'app partituras' },
  'setlist-maker/index.html': { en: 'setlist maker', it: 'crea scaletta', es: 'lista canciones' },
  'stage-plot-maker/index.html': { en: 'stage plot maker', it: 'stage plot online', es: 'stage plot online' },
  'compare/bandhelper/index.html': { en: 'bandhelper alternative', it: 'alternativa bandhelper', es: 'alternativa bandhelper' },
  'compare/onsong/index.html': { en: 'onsong alternative', it: 'alternativa onsong', es: 'alternativa onsong' },
  'get/index.html': { en: 'iphone ipad android', it: 'iphone ipad android', es: 'iphone ipad android' },
  'compare/index.html': { en: 'best band management apps', it: 'migliori app per band', es: 'mejores apps para grupos' },
};
