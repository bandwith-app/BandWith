/**
 * Clock times in the demos are written the US way: minutes since midnight →
 * "2:30 PM". Italian and Spanish pages show the same time as 14:30: the
 * translator turns any 12-hour time into 24-hour (i18n/translate.ts).
 */
export const clock12 = (t: number) => {
  const h = Math.floor(t / 60) % 24;
  return `${h % 12 || 12}:${String(t % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
