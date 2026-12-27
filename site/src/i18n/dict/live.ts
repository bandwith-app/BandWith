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
    'Google Analytics cookies, only if you accept. No ads.': 'Cookie di Google Analytics, solo se accetti. Niente pubblicità.',
    'Privacy policy': 'Informativa privacy',
    'Accept': 'Accetta',
    'Reject': 'Rifiuta',
    'Cookie preferences': 'Preferenze cookie',
  },
  es: {
    // Analytics consent (ui/consent.ts) and its footer link.
    'Cookie consent': 'Consentimiento de cookies',
    'Can we count visits?': '¿Podemos contar las visitas?',
    'Google Analytics cookies, only if you accept. No ads.': 'Cookies de Google Analytics, solo si aceptas. Sin publicidad.',
    'Privacy policy': 'Política de privacidad',
    'Accept': 'Aceptar',
    'Reject': 'Rechazar',
    'Cookie preferences': 'Preferencias de cookies',
  },
};
