/**
 * Tenth walk I2: a new email or phone gives the client a new link (183). A new name alone keeps it, so whoever
 * had it reads the other person's quote. The server keeps no old name: this device does, from the save.
 */
const key = (quoteId: string) => `bw:quote-link-was:${quoteId}`;
/** Titles, articles and kinds of client, in the app's six languages: shared, they don't make two clients one. */
const COMMON = new Set(
  ('mr mrs ms miss dr prof sir the a an and of sr sra srta dra doña el la los las y de del sig ra signor signora dott ssa il lo le gli i e di ' +
    'herr frau der die das und von m mme mlle monsieur madame les et du o os as da do dona ' +
    'band banda groupe gruppo wedding boda matrimonio nozze hochzeit mariage casamento hotel hôtel bar club restaurant ristorante restaurante cafe café party event events').split(' '),
);
const words = (name: string) => {
  const all = name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w && w !== 'client');
  const own = all.filter((w) => !COMMON.has(w));
  return own.length > 0 ? own : all;
};
/** Both named, with no word of their own in common: a name fixed ("Emma Cartr" to "Emma Carter") keeps one. */
const another = (a: string, b: string) => {
  const [x, y] = [words(a), words(b)];
  return x.length > 0 && y.length > 0 && !x.some((w) => y.includes(w));
};

const read = (quoteId: string): { token: string; name: string } | null => {
  try {
    return JSON.parse(localStorage.getItem(key(quoteId)) || 'null');
  } catch {
    return null;
  }
};

export function rememberEarlierClient(quoteId: string, token: string, was: string, now: string): void {
  const kept = read(quoteId);
  const name = kept?.token === token ? kept.name : was.trim();
  try {
    if (another(name, now)) localStorage.setItem(key(quoteId), JSON.stringify({ token, name }));
    else localStorage.removeItem(key(quoteId));
  } catch {
    /* storage unavailable: nothing to say it with */
  }
}

/** Who else was given this link, or null. A new link (another token) is nobody's yet. */
export function earlierClient(quoteId: string, token: string | null | undefined, now: string): string | null {
  const kept = read(quoteId);
  return kept && kept.token === token && another(kept.name, now) ? kept.name : null;
}
