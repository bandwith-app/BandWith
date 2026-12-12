/**
 * Live text: the analytics consent banner (ui/consent.ts) and its footer link,
 * written by a script, so no page holds the words for site/test/i18n.test.ts.
 */
import type { Dict } from '../translate';

export const LIVE: { it: Dict; es: Dict } = {
  it: {
    // Analytics consent (ui/consent.ts) and its footer link.
    'Cookie consent': 'Consenso ai cookie',
    'Can we count visits?': 'Possiamo contare le visite?',
    'We’d like to use Google Analytics to see which pages help musicians. It sets cookies only if you accept. No ads, and we never sell data.': 'Vorremmo usare Google Analytics per capire quali pagine sono utili a chi suona. Imposta cookie solo se accetti. Niente pubblicità, e non vendiamo mai i dati.',
    'Google Analytics cookies, only if you accept.': 'Cookie di Google Analytics, solo se accetti.',
    'Privacy policy': 'Informativa privacy',
    'Accept': 'Accetta',
    'Reject': 'Rifiuta',
    'Cookie preferences': 'Preferenze cookie',
  },
  es: {
    // Analytics consent (ui/consent.ts) and its footer link.
    'Cookie consent': 'Consentimiento de cookies',
    'Can we count visits?': '¿Podemos contar las visitas?',
    'We’d like to use Google Analytics to see which pages help musicians. It sets cookies only if you accept. No ads, and we never sell data.': 'Nos gustaría usar Google Analytics para ver qué páginas les sirven a los músicos. Solo usa cookies si aceptas. Sin anuncios, y nunca vendemos datos.',
    'Google Analytics cookies, only if you accept.': 'Cookies de Google Analytics, solo si aceptas.',
    'Privacy policy': 'Política de privacidad',
    'Accept': 'Aceptar',
    'Reject': 'Rechazar',
    'Cookie preferences': 'Preferencias de cookies',
  },
};
