/**
 * "Open mail" (the sign-up code page): the inbox, never a new message. It opens something or the
 * button isn't there:
 *
 * - In the apps, the mail apps this phone has, as its own system says (MailPlugin, Android and
 *   iOS). None, or an install from before the plugin: nothing.
 * - In a browser, the web page of a mail service known for sure by the address. Any other domain
 *   (a company's, a school's) could be anywhere: nothing.
 *
 * The address decides here, on the device; it is never put in a link.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';

export interface MailApp {
  id: string;
  /** As it is called on the phone ("Gmail"). */
  name: string;
}
export type OpenMail = { kind: 'apps'; apps: MailApp[] } | { kind: 'web'; href: string };

const native = registerPlugin<{
  apps: () => Promise<{ apps: MailApp[] }>;
  open: (options: { id: string }) => Promise<{ opened: boolean }>;
}>('BwMail');
const inApp = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('BwMail');

const GMAIL = 'https://mail.google.com/mail/';
const OUTLOOK = 'https://outlook.live.com/mail/';
const YAHOO = 'https://mail.yahoo.com/';
const ICLOUD = 'https://www.icloud.com/mail';
const each = (href: string, domains: string) => domains.split(' ').map((domain) => [domain, href] as const);
const WEBMAIL = new Map<string, string>([
  ...each(GMAIL, 'gmail.com googlemail.com'),
  ...each(OUTLOOK, 'outlook.com outlook.it outlook.es outlook.fr outlook.de outlook.com.br hotmail.com hotmail.it hotmail.es hotmail.fr hotmail.de hotmail.co.uk hotmail.com.br live.com live.it live.fr msn.com'),
  ...each(YAHOO, 'yahoo.com yahoo.it yahoo.es yahoo.fr yahoo.de yahoo.co.uk yahoo.com.br yahoo.ca ymail.com rocketmail.com'),
  ...each(ICLOUD, 'icloud.com me.com mac.com'),
]);

export function webmailFor(email: string): string | null {
  return WEBMAIL.get(email.trim().toLowerCase().split('@')[1] ?? '') ?? null;
}

/** The demo has no mail apps: `bw-demo-mail-apps` = "Mail,Gmail" plays a phone that has them (e2e, pictures). */
const demoApps = (): MailApp[] | null => {
  if (import.meta.env.VITE_DEMO_MODE !== 'true') return null;
  const names = localStorage.getItem('bw-demo-mail-apps');
  return names ? names.split(',').map((name) => ({ id: name.toLowerCase(), name })) : null;
};

export async function mailFor(email: string): Promise<OpenMail | null> {
  const demo = demoApps();
  if (demo) return { kind: 'apps', apps: demo };
  if (!Capacitor.isNativePlatform()) {
    const href = webmailFor(email);
    return href ? { kind: 'web', href } : null;
  }
  if (!inApp()) return null;
  try {
    const { apps } = await native.apps();
    return apps.length ? { kind: 'apps', apps } : null;
  } catch {
    return null;
  }
}

/** False when it didn't open. */
export async function openMailApp(id: string): Promise<boolean> {
  if (demoApps()) return true;
  try {
    return (await native.open({ id })).opened;
  } catch {
    return false;
  }
}
