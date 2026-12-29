const known = (v: string | null | undefined): string => {
  const s = (v ?? '').trim();
  return /^(tbd|tba)$/i.test(s) ? '' : s;
};

/** What to ask the route for; '' for a name alone: "The Blue Room" is in a hundred cities. */
export function placeToReach(p: { venue?: string | null; address?: string | null; city?: string | null }): string {
  const venue = known(p.venue);
  const address = known(p.address);
  const city = known(p.city);
  if (!address && !city) return '';
  const parts: string[] = [];
  for (const x of [venue, address, city]) if (x && !parts.some((y) => y.toLocaleLowerCase().includes(x.toLocaleLowerCase()))) parts.push(x);
  return parts.join(', ');
}
