/**
 * The words of a pasted list that are not songs, and keys as people write
 * them, in the app's six languages (fourth walk, W2-W4). Whole lines only:
 * a title with one of these words in it is a title.
 */

// ── Set names ──

const UNIT = 'set|part|parte|partie|teil|block|blocco|bloc|bloque|bloco|pase|entrada|tanda|passage|durchgang|runde';
const HALF = 'half|tempo|hälfte|halbzeit|mi-temps|tiempo';
const ORD = 'first|second|third|fourth|last|quarto|quarta|cuarto|cuarta|quatrième|quatrieme|viertes|vierter|vierte|1st|2nd|3rd|4th|primo|secondo|terzo|prima|seconda|terza|ultimo|primer|primero|segundo|tercer|tercero|primera|segunda|premier|première|deuxième|seconde|troisième|1er|1re|2e|2ème|erstes|erster|erste|zweites|zweiter|zweite|drittes|dritter|dritte|letztes|primeiro|primeira|terceiro|[1-4][°º.ª]';
const NUM = '\\d{1,2}|one|two|three|four|uno|due|tre|quattro|dos|tres|cuatro|un|deux|trois|eins|zwei|drei|vier|um|dois|três|iii|ii|iv|i';
const DAY = 'monday|tuesday|wednesday|thursday|friday|saturday|sunday|lunedì|martedì|mercoledì|giovedì|venerdì|sabato|domenica|lunes|martes|miércoles|jueves|viernes|sábado|domingo|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|segunda-feira|terça|quarta|quinta|sexta';

const SET_NAME = [
  // Digits may stick ("Set2"); a numeral or a word needs a space ("Parti" is not "part i").
  `(?:${UNIT})(?:\\s*\\d{1,2}|\\s+(?:${NUM}))`,
  `(?:(?:${ORD})\\s+|[1-4][°º.ª]\\s*)(?:${UNIT}|${HALF})`,
  '(?:encores?|bis|bises|zugaben?|rappels?|propinas?)(?:\\s*\\d)?',
  `(?:set ?list|setliste|scaletta)(?:\\s+(?:${DAY}|\\d[\\d./ -]*))?`,
  'repertoire|repertorio|songs?',
].map((p) => new RegExp(`^(?:${p})$`, 'u'));
const BREAK = /^(?:break|pause|pausa|intermission|interval|intervallo|intervalo|descanso|entracte|entr['’]acte)(?:\s*\d{1,2}\s*(?:min(?:ute[ns]?|uti|utos)?\.?)?)?$/u;

/** "--- Set 3 ---", "2) First Set", "ENCORE!" name a set; "break": also a song's possible name. */
export function sectionKind(line: string): 'set' | 'break' | null {
  // A set's name is short; a very long line is not searched for one.
  if (line.length > 80) return null;
  let text = line.replace(/\(\s*\d+\s*min[^()]*\)\s*$/i, '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  const numbered = /^\d{1,3}\s*[.)\-:]\s*(?=\S)/.test(text);
  text = text.replace(/^\d{1,3}\s*[.)\-:]\s*/, '').replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s+/g, ' ').toLowerCase();
  // "1. Set", "1. Block": the number was the set's.
  if (SET_NAME.some((r) => r.test(text)) || (numbered && /^(?:set|block|teil|durchgang|pase)$/.test(text))) return 'set';
  return BREAK.test(text) ? 'break' : null;
}

/** A break's word set out like a heading ("--- Pause ---"), not like a song of the list. */
export const isDecorated = (line: string) => /^\s*[^\p{L}\p{N}\s"'“”¡¿(]|[^\p{L}\p{N}\s"'“”.!?)]\s*$/u.test(line.replace(/^\s*\d{1,3}\s*[.)\-:]\s*/, ''));

// ── Greetings and thanks around a message ──

/** "Hi all", "Thanks!": left unticked at the top or the foot wherever they are. "Hello", "Hey Jude" are songs. */
export const GREETING = /^(?:(?:hi|hey|hello|ciao|salve|buongiorno|hola|buenas|salut|bonjour|coucou|hallo|moin|olá|oi)[\s,]+(?:all|every(?:one|body)|guys|folks|team|band|ragazzi|a tutti|tutti|chicos|a todos|todos|à tous|tous|les gars|zusammen|leute|pessoal|galera)(?![\p{L}]).*|(?:hi|hey|hello|ciao|thanks|thank you|cheers|grazie|gracias|merci|danke|obrigad[oa])\s*!+|(?:see you|a presto|ci vediamo|nos vemos|à bientôt|bis bald|até)(?![\p{L}]).*!)\s*\W*$/iu;

/** How such a line starts; used only on lines a blank line sets apart, where "Thanks" alone is no song. */
export const SET_APART_GREETING = /^[¡!\s*_~]*(?:thanks|thank you|cheers|best|see you|hi|hey|hello|let me know|that['’]s all|grazie|ciao|a presto|a dopo|a domani|a (?:lunedì|martedì|mercoledì|giovedì|venerdì|sabato|domenica)|un abbraccio|saluti|fatemi sapere|gracias|saludos|un abrazo|hola|hasta|nos vemos|merci|salut|bonjour|à (?:bientôt|demain|plus|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)|bisous|danke|lg|vg|gruß|gruss|grüße|viele grüße|liebe grüße|bis (?:bald|dann|morgen|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)|hallo|obrigad[oa]|abraço|abs|até|olá|beijos)(?![\p{L}])/iu;

// ── Keys ──

const LETTER = /^([A-G])(#|b|[ -]?[Ss]harp|[ -]?[Ff]lat)?[ -]?(m|min|[Mm]inor|M|maj|[Mm]ajor)?$/;
const LATIN = /^(do|dó|re|ré|mi|mí|fa|fá|sol|la|lá|si|sí)(?:\s*(#|b|diesis|bemolle|sostenido|bemol|bémol|dièse|diese|sustenido))?(?:\s*(m|min|minore|menor|mineur|maj|maggiore|mayor|majeur|maior))?$/i;
const GERMAN = /^([A-Ha-h])(is|es|s)?[- ]?([Dd]ur|[Mm]oll)$/;
/** Names only German has: read in a list that is German about its keys. */
const GERMAN_PLAIN = /^(H|Cis|Des|Dis|Es|Fis|Ges|Gis|As|Ais)(m)?$/;
const PITCH: Record<string, string> = { do: 'C', dó: 'C', re: 'D', ré: 'D', mi: 'E', mí: 'E', fa: 'F', fá: 'F', sol: 'G', la: 'A', lá: 'A', si: 'B', sí: 'B' };

/** The list writes its keys the German way: an H, "-Dur", "-Moll" or "Tonart". */
export const isGermanAboutKeys = (text: string) =>
  /(?:[([;\t][^\S\n]*|[^\S\n]{2})Hm?(?=[^\S\n]*(?:[)\];\t]|$))/m.test(text) || /(?:^|[\s([;])[A-Ha-h](?:is|es|s)?-(?:[Dd]ur|[Mm]oll)(?![\p{L}])|\bTonart\b/mu.test(text);

/**
 * A key however it is written, as the app writes it ("Am", "Bb"); null: not surely one.
 * `latin`: Do, Re, Mi… too, only for brackets and after a key word (a title may be "Mi").
 */
export function readKey(raw: string, { german, latin }: { german: boolean; latin: boolean }): string | null {
  const text = raw.trim().replace('♯', '#').replace('♭', 'b');
  const flatB = (key: string) => (german && key === 'B' ? 'Bb' : key);
  let m = text.match(LETTER);
  if (m) {
    const acc = !m[2] ? '' : /#|sharp/i.test(m[2]) ? '#' : 'b';
    const root = acc ? m[1] + acc : flatB(m[1]);
    return root + (/^(?:m|min|minor)$/i.test(m[3] ?? '') && m[3] !== 'M' ? 'm' : '');
  }
  const g = text.match(GERMAN) ?? (german ? text.match(GERMAN_PLAIN) : null);
  if (g) {
    const plain = g.length === 3;
    const name = plain ? g[1] : g[1] + (g[2] ?? '');
    const letter = name[0].toUpperCase();
    const rest = name.slice(1);
    const root = letter === 'H' ? 'B' + (rest === 'is' ? '#' : '') : rest ? letter + (rest === 'is' ? '#' : 'b') : letter === 'B' ? 'Bb' : letter;
    const minor = plain ? !!g[2] : /moll/i.test(g[3]);
    return root + (minor ? 'm' : '');
  }
  const l = latin ? text.match(LATIN) : null;
  // "Do", "Do maggiore", "la mineur"; a small "do" alone is a word.
  if (!l || (l[1][0] === l[1][0].toLowerCase() && !l[3])) return null;
  const acc = !l[2] ? '' : /#|diesis|sosten|sustenido|di[eè]se/i.test(l[2]) ? '#' : 'b';
  return PITCH[l[1].toLowerCase()] + acc + (/^(?:m|min|minore|menor|mineur)$/i.test(l[3] ?? '') ? 'm' : '');
}

/** "Si", "La", "Do" with no sharp, flat or mode: also a word of a title. */
export const isBareNote = (text: string) => /^(?:do|dó|re|ré|mi|mí|fa|fá|sol|la|lá|si|sí)$/i.test(text.trim());

/**
 * The list writes keys with Do, Re, Mi: a line with one that can't be a word ("Lam", "Sib", "Do maggiore"),
 * or most lines with a note in brackets. Only then is "(Si)" a key and not part of the title.
 */
export function writesLatinKeys(lines: string[]): boolean {
  const songs = lines.filter((l) => l.trim() && !sectionKind(l) && !GREETING.test(l.trim()));
  const clear = (part: string) => !isBareNote(part) && !!readKey(part, { german: false, latin: true }) && !LETTER.test(part.trim());
  let noted = 0;
  for (const line of songs) {
    const parts = [...line.matchAll(/[([]([^()[\]]*)[)\]]/g)]
      .flatMap((m) => m[1].split(/[,;·|/]/))
      .map((p) => p.trim().replace(new RegExp(`^(?:${KEY_WORD})(?![\\p{L}])\\s*:?\\s*`, 'iu'), ''));
    const said = line.match(/(?:tonalità|tonalita|tonalidad|tonalité|tonalidade)\s*:?\s*([^()[\],;]+)/i);
    if (parts.some(clear) || (said && clear(said[1]))) return true;
    if (parts.some((p) => readKey(p, { german: false, latin: true }) && !LETTER.test(p))) noted++;
  }
  return noted >= 2 && noted * 2 > songs.length;
}

/** The words that say "what follows is the key". */
export const KEY_WORD = 'key(?:\\s+of)?|tonalità|tonalita|tonalidad|tonalité|tonalidade|tonart|tono|tom|ton|in|en';

// ── Lengths, tempos and decoration (sixth walk) ──

/** What may follow a length: the end, a bracket, a separator, a tempo. Never more of a title's words. */
const AFTER = String.raw`(?=\s*(?:$|[\])(\[,|;·/♩♪\t]|\s[-–—]\s|\d{2,3}\s*bpm|bpm))`;
/** 3'40", 3′40″, 3'40. */
const PRIMES = new RegExp(String.raw`(^|[^\p{L}\p{N}'’.,:])(\d{1,2})['’′](?:\s?)([0-5]\d)(?:["”″]|''|’’)?${AFTER}`, 'gu');
/** "3 min 40", "3 Min. 40 s", "3 minuti e 40". */
const MINUTES = new RegExp(String.raw`(^|[^\p{L}\p{N}.,:])(\d{1,2})\s*(?:min(?:ute[ns]?|uti|utos)?\.?)\s*(?:and\s+|und\s+|et\s+|e\s+|y\s+)?([0-5]\d)(?:\s*(?:s|sec|sek|seg)(?![\p{L}])\.?)?${AFTER}`, 'giu');
/** "♩=120", "♩ 120". */
const NOTE_TEMPO = /[♩♪]\s*=?\s*(\d{2,3})(?!\d)/g;

/** Lengths and tempos written the other ways, as the readers know them: "3:40", "120 bpm". */
export function usualNumbers(line: string): string {
  return line.replace(PRIMES, '$1$2:$3').replace(MINUTES, '$1$2:$3').replace(NOTE_TEMPO, '$1 bpm');
}

// A heart or a star is a picture too; ©, ® and ™ are part of a name.
const PICTURE = String.raw`(?:(?![©®™\u203C\u2049])\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}])[\u{FE0F}\u{1F3FB}-\u{1F3FF}]*(?:\u200D\p{Extended_Pictographic}[\u{FE0F}\u{1F3FB}-\u{1F3FF}]*)*`;
const LEADING = new RegExp(String.raw`^(\s*(?:\d{1,4}[.)]\s*|[-•*]\s+)?)(?:${PICTURE}\s*)+`, 'u');
const LAST = new RegExp(String.raw`${PICTURE}\s*$`, 'u');

const ONLY_PICTURES = new RegExp(String.raw`^(?:\s*${PICTURE})+\s*$`, 'u');
export const onlyPictures = (title: string) => ONLY_PICTURES.test(title);

/** Pictures around a line are decoration; a title made of them stays. */
export function undecorated(line: string): string {
  let bare = line.replace(LEADING, '$1');
  // One at a time from the end: a search for the whole run is slow on a very long line.
  for (let m = bare.slice(-24).match(LAST); m; m = bare.slice(-24).match(LAST)) bare = bare.slice(0, -m[0].length).trimEnd();
  return /[\p{L}\p{N}]/u.test(bare.replace(/^\s*\d{1,4}[.)]\s*/, '')) ? bare : line;
}
