import { intlLocale } from '@/lib/i18n';

/** "Rooftop Session, Winter Ball and Jazz Brunch", in the app's language. */
export function listWords(items: readonly string[]): string {
  try {
    const { ListFormat } = Intl as unknown as { ListFormat: new (l: string, o: object) => { format: (i: readonly string[]) => string } };
    return new ListFormat(intlLocale(), { style: 'long', type: 'conjunction' }).format(items);
  } catch {
    return items.join(', ');
  }
}
