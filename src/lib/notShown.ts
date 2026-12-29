/**
 * For what a "mine or theirs" question can't say in words. The two values differ, or there would be no question:
 * never "the same", never "either one". Said with who saved theirs and when, as far as the app knows.
 */
type T = (key: string, vars?: Record<string, string | number>) => string;

/** "5m ago", or '' with no time. */
export function savedAgo(at: string | null | undefined, t: T): string {
  const then = at ? Date.parse(at) : NaN;
  if (Number.isNaN(then)) return '';
  const mins = Math.max(1, Math.floor((Date.now() - then) / 60_000));
  if (mins < 60) return t('{count}m ago', { count: mins });
  return mins < 1440 ? t('{count}h ago', { count: Math.floor(mins / 60) }) : t('{count}d ago', { count: Math.floor(mins / 1440) });
}

export function notShownText(
  name: string | null | undefined,
  at: string | null | undefined,
  t: T,
  /** It comes from my own other device or screen: said with the name its column has. */
  other?: 'device' | 'screen',
): string {
  const when = savedAgo(at, t);
  const saved = () => {
    if (other) return !when ? '' : other === 'device' ? t('The other device saved it {when}.', { when }) : t('The other screen saved it {when}.', { when });
    if (name) return when ? t('{name} saved theirs {when}.', { name, when }) : t('{name} saved theirs.', { name });
    return when ? t('Theirs was saved {when}.', { when }) : '';
  };
  return [t('They differ in ways not shown here.'), saved()].filter(Boolean).join(' ');
}
