import type { AreaModule, AreaText } from './types';

/**
 * The translated texts for the reader's language, set by src/main.tsx before
 * the guide (and so ./index.ts) loads. null = English.
 */
let texts: AreaText[] | null = null;

export const setTexts = (t: AreaText[] | null) => {
  texts = t;
};

export const getTexts = () => texts;

/**
 * What the app that opened the guide leaves out or says differently (the
 * iPhone and iPad app: ./ios.ts). Set by src/main.tsx with the texts.
 * null = the full guide (the website, Android).
 */
let fit: ((m: AreaModule) => AreaModule) | null = null;

export const setFit = (f: ((m: AreaModule) => AreaModule) | null) => {
  fit = f;
};

export const getFit = () => fit;
