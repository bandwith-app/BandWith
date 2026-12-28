/** "Whitfield Anniversary (copy)" as the app writes a copy's title, in its six languages (the words: quoteCopyTitle.test.ts; the database's: 352's bw_352_title). */
const COPY = /(\s*\((copy|copia|copie|kopie|cópia)\))+\s*$/i;
export const withoutCopy = (title: string): string => title.replace(COPY, '');
