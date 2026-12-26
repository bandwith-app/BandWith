/**
 * The language to write to a client in: their quote's, then the last one used with them (on this
 * device, or in the band's other quotes). Null: nobody has said, so the admin picks it, never the app.
 */
import { supabase } from '@/lib/supabase';
import { LANGUAGES, type Locale } from '@/lib/i18n';
import { knownDocLanguage } from '@/lib/i18n/docLanguage';

const asLocale = (v: unknown): Locale | null => LANGUAGES.find((l) => l.id === v)?.id ?? null;
const word = (v: unknown) => String(v ?? '').trim().toLowerCase();

interface SentPage {
  lang: string | null;
  recipient_name: string | null;
  recipient_email: string | null;
}

export async function clientLanguage(who: { quoteId?: string | null; bandId?: string | null; email?: string | null; name?: string | null }): Promise<Locale | null> {
  const { quoteId, bandId, email, name } = who;
  try {
    if (quoteId) {
      const own = await supabase.from('quote_links').select('lang').eq('quote_id', quoteId).maybeSingle();
      const lang = asLocale((own.data as { lang?: string } | null)?.lang);
      if (lang) return lang;
    }
    const here = knownDocLanguage(email) ?? knownDocLanguage(name);
    if (here || !bandId || !(word(email) || word(name))) return here;
    const { data } = await supabase
      .from('quote_links')
      .select('lang, recipient_name, recipient_email')
      .eq('band_id', bandId)
      .neq('status', 'draft')
      .order('version_at', { ascending: false })
      .limit(200);
    const pages = (Array.isArray(data) ? data : []) as unknown as SentPage[];
    // Two clients can have one name: with another email it is somebody else.
    const byName = (p: SentPage) => !!word(name) && word(p.recipient_name) === word(name) && !(word(email) && word(p.recipient_email));
    const last = pages.find((p) => !!word(email) && word(p.recipient_email) === word(email)) ?? pages.find(byName);
    return asLocale(last?.lang);
  } catch {
    return knownDocLanguage(email) ?? knownDocLanguage(name);
  }
}
