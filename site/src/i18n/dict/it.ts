/**
 * Italian: English site text → Italian. it.json holds the page text (keys = the
 * English exactly as the page shows it, whitespace collapsed; see
 * i18n/translate.ts for units and placeholders); live.ts the counter and the
 * waitlist. site/test/i18n.test.ts fails on any English left on a page, and
 * e2e/site/i18n-runtime.spec.ts on any the scripts write.
 */
import type { Dict } from '../translate';
import strings from './it.json';
// Community and Agencies (the previews of what comes next) keep their own file.
import preview from './preview.it.json';
// So do the pages that answer a search (content/guides/).
import guides from './guides.it.json';
import { LIVE } from './live';

export const it: Dict = { ...(preview as Dict), ...(guides as Dict), ...(strings as Dict), ...LIVE.it };
