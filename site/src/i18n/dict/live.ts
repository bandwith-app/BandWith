/**
 * Live text: the analytics consent banner (ui/consent.ts) and its footer link,
 * written by a script, so no page holds the words for site/test/i18n.test.ts.
 */
import type { Dict } from '../translate';

export const LIVE: { it: Dict; es: Dict } = {
  it: {
    // Analytics consent (ui/consent.ts) and its footer link.
    'Cookie consent': 'Consenso ai cookie',
    'Google Analytics cookies to count visits?': 'Cookie di Google Analytics per contare le visite?',
    'No ads.': 'Niente pubblicità.',
    'Privacy': 'Privacy',
    'Accept': 'Accetta',
    'Reject': 'Rifiuta',
    'Cookie preferences': 'Preferenze cookie',
  },
  es: {
    // Analytics consent (ui/consent.ts) and its footer link.
    'Cookie consent': 'Consentimiento de cookies',
    'Google Analytics cookies to count visits?': '¿Cookies de Google Analytics para contar visitas?',
    'No ads.': 'Sin anuncios.',
    'Privacy': 'Privacidad',
    'Accept': 'Aceptar',
    'Reject': 'Rechazar',
    'Cookie preferences': 'Preferencias de cookies',
  },
};
