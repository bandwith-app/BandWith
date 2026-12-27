/**
 * One way to write a short day, in the app, in the bell and in a push: "Tue, Sep 1", "mar 1 set", "mar, 1 sept",
 * "mar. 1 sept", "Di., 1. Sept", "ter., 1 de set". It is Intl's, without the dot an abbreviated month ends with: a
 * sentence goes on after it, or ends with its own ("ter., 1 de set.."). The server's bw_i18n_short_date writes the same (341).
 */
export const dayIn = (tag: string, d: Date, opts: Intl.DateTimeFormatOptions): string => {
  const said = d.toLocaleDateString(tag, opts);
  return tag.startsWith('en') ? said : said.replace(/(\p{L})\.$/u, '$1');
};
