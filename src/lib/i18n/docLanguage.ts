/**
 * Language of documents sent to a client (quote PDF and message, contract /
 * rider PDF and message). It starts from the app language and can be changed
 * on the share screen; the choice is remembered per client on this device
 * (keyed by email, else name), so the next document for that client opens in
 * the same language. Nothing is stored on the server; it goes with the account
 * that leaves the device (leftBehind).
 */
import { DOC_LANGUAGE_KEY } from '../deviceAccount';
import { getLocale, LANGUAGES, type Locale } from './index';

const KEY = DOC_LANGUAGE_KEY;

const isLocale = (v: unknown): v is Locale => LANGUAGES.some((l) => l.id === v);

const clientKey = (client?: string | null) => (client || '').trim().toLowerCase();

const readAll = (): Record<string, Locale> => {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

/** The language used last with this client on this device; null: none was. */
export const knownDocLanguage = (client?: string | null): Locale | null => {
  const key = clientKey(client);
  const saved = key ? readAll()[key] : undefined;
  return isLocale(saved) ? saved : null;
};

/** The remembered language for this client, else the app language. */
export const docLanguageFor = (client?: string | null): Locale => knownDocLanguage(client) ?? getLocale();

export const rememberDocLanguage = (client: string | null | undefined, l: Locale) => {
  const key = clientKey(client);
  if (!key) return;
  try {
    const all = readAll();
    all[key] = l;
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* best effort */
  }
};
