/**
 * The day of the demo's "Spring gala": in spring whatever day the demo is opened. The next mid-April
 * Saturday, never sooner than 45 days from now (after the 40th birthday party, the other open quote).
 */
export const springGalaDay = (now = new Date()): string => {
  const ahead = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 45);
  for (let year = now.getFullYear(); ; year++) {
    const d = new Date(year, 3, 15);
    d.setDate(15 + (6 - d.getDay()));
    if (d >= ahead) return `${year}-04-${d.getDate()}`;
  }
};
