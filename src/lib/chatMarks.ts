/**
 * What a chat adds to text copied out of it (walk D6): the date, time and name
 * before each message ("[12/27/26, 9:14 PM] Marco:", "27/12/26, 21:14 - Marco:"),
 * and the stars, underscores or tildes around a whole line ("*RIT x2*").
 * Both readers, the words' and the song list's, take them off and say so.
 */

const DATE = String.raw`\d{1,4}[/.\-]\d{1,2}[/.\-]\d{1,4}`;
const TIME = String.raw`\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:\s?[ap]\.?\s?m\.?)?`;
/** In square brackets (copied messages): the date and the time, either first. */
const BRACKETS = new RegExp(String.raw`^\[(?:${DATE},?\s+${TIME}|${TIME},?\s+${DATE})\]\s*[^:\n]{1,40}:(?:\s+|$)`, 'i');
/** Without them (a chat saved as a file): "12/27/26, 9:14 PM - Marco:". */
const DASHED = new RegExp(String.raw`^${DATE},?\s+${TIME}\s+[-–]\s+[^:\n]{1,40}:(?:\s+|$)`, 'i');
/** One mark on each side of the whole line; doubled ones are the app's own bold. */
const WRAPPED = /^([*_~])(?![*_~\s])(.*[^\s*_~])\1$/;

/** One line without the chat's additions; `found`: there was one. */
export function unchatLine(line: string): { line: string; found: boolean } {
  // Direction marks a chat puts around names and stamps.
  let out = line.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\u202f/g, ' ');
  let found = false;
  const stamp = out.trimStart().match(BRACKETS) ?? out.trimStart().match(DASHED);
  if (stamp) {
    out = out.trimStart().slice(stamp[0].length);
    found = true;
  }
  for (let m = out.trim().match(WRAPPED); m; m = out.trim().match(WRAPPED)) {
    out = m[2];
    found = true;
  }
  return { line: out, found };
}

export function unchat(text: string): { text: string; found: boolean } {
  let found = false;
  const lines = text.split(/\r\n|\r|\n|\u2028|\u2029/).map((l) => {
    const r = unchatLine(l);
    found ||= r.found;
    return r.line;
  });
  return { text: lines.join('\n'), found };
}
