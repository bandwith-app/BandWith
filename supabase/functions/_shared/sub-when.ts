// A day and an hour in an email to a sub without an account, written as the gig
// emails write them (298, in the database: bw_series_date and bw_b8_time):
// "Tue, Jan 12" and "7 PM" in English, the other languages' short day and the
// 24-hour clock.
import type { EmailLang } from "./band-email-words.ts";

const DAYS: Record<EmailLang, string[]> = {
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  it: ["dom", "lun", "mar", "mer", "gio", "ven", "sab"],
  es: ["dom,", "lun,", "mar,", "mié,", "jue,", "vie,", "sáb,"],
  fr: ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."],
  de: ["So.,", "Mo.,", "Di.,", "Mi.,", "Do.,", "Fr.,", "Sa.,"],
  pt: ["dom.,", "seg.,", "ter.,", "qua.,", "qui.,", "sex.,", "sáb.,"],
};

const MONTHS: Record<EmailLang, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  it: ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"],
  es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"],
  fr: ["janv", "févr", "mars", "avr", "mai", "juin", "juil", "août", "sept", "oct", "nov", "déc"],
  de: ["Jan", "Feb", "März", "Apr", "Mai", "Juni", "Juli", "Aug", "Sept", "Okt", "Nov", "Dez"],
  pt: ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"],
};

const dateOf = (iso: string): Date | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  return m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null;
};

/** "Jan 12" in English, "12 gen" and so on: a day without its weekday. */
export function monthDay(iso: string, lang: EmailLang = "en"): string {
  const d = dateOf(iso);
  if (!d) return "";
  const month = MONTHS[lang][d.getUTCMonth()];
  const day = d.getUTCDate();
  if (lang === "en") return `${month} ${day}`;
  return `${day}${lang === "de" ? "." : lang === "pt" ? " de" : ""} ${month}`;
}

/** "Tue, Jan 12" from yyyy-mm-dd (the calendar day, no time zone). */
export function shortDay(iso: string, lang: EmailLang = "en"): string {
  const d = dateOf(iso);
  if (!d) return "";
  return `${DAYS[lang][d.getUTCDay()]}${lang === "en" ? "," : ""} ${monthDay(iso, lang)}`;
}

/** "7 PM", "7:30 PM" in English and "19:00" elsewhere, from "19:00" or "19:00:00". */
export function clock(hhmm: string, lang: EmailLang = "en"): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || "");
  if (!m) return "";
  const h = Number(m[1]);
  if (lang !== "en") return `${String(h).padStart(2, "0")}:${m[2]}`;
  return `${h % 12 === 0 ? 12 : h % 12}${m[2] === "00" ? "" : `:${m[2]}`} ${h < 12 ? "AM" : "PM"}`;
}
