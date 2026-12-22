/**
 * "## Chorus ##" → [the line, "Chorus"], as a match of a pattern; null when it is no heading. What
 * /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/ gives, in one pass: on a line of many "#"
 * (a broken or hostile file) that pattern took seconds, for everyone who
 * opened the song.
 */
export function lyricHeading(line: string): [string, string] | null {
  const start = line.match(/^\s{0,3}#{1,6}(?=\s)/);
  if (!start) return null;
  const rest = line.slice(start[0].length);
  const body = rest.trimStart();
  if (!body) return rest.length > 1 ? [line, rest.slice(-1)] : null;
  let end = body.trimEnd().length;
  while (end > 0 && body[end - 1] === '#') end--;
  end = Math.max(1, body.slice(0, end).trimEnd().length);
  return [line, body.slice(0, end)];
}
