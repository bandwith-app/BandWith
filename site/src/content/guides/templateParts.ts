/** What the pages of the free templates (/templates/…) share: the tool in its section, numbered lines, the way to the app. */
import { paperHtml } from '../../ui/paper/view';
import type { Paper } from '../../ui/paper/form';
import { esc } from './parts';

/** The form and its sheet. The build writes it again in the page's language (tools/i18n.ts). */
export const tool = (id: Paper['id'], heading: string, before = '') =>
  `<section class="gs gs-k pm-s" id="template"><div class="in"><h2 class="vh">${esc(heading)}</h2>${before}<div class="pm pp" id="try-demo" data-paper="${id}" data-i18n-skip>${paperHtml(id, (s) => s, 'en')}</div><p class="pm-priv">What you type isn’t sent to us. It’s saved in this browser, on this device, and there’s no link to share. On a computer other people use, empty the form when you’re done, then tap Delete the old copy.</p></div></section>`;
export const steps = (list: [title: string, text: string][], cls = 'gst') => `<ol class="${cls}">${list.map(([t, x]) => `<li><h3>${esc(t)}</h3><p>${x}</p></li>`).join('')}</ol>`;
export const more = (href: string, name: string) => `<a class="allq" href="${href}">${esc(name)}<i data-i="right"></i></a>`;

/** The same three answers on each of them. */
export const SAVED: [string, string] = ['Where is what I type saved?', 'In this browser, on this device: another browser doesn’t see it, and we don’t receive it. When you empty the form, what you had stays for Undo until you delete it. All of it goes if you clear the site’s data, and Safari clears it after about seven days of use without a visit here. Keep the PDF.'];
export const WORD: [string, string] = ['Can I open it in Word or Google Docs?', 'Yes. Tap Copy and paste it into a new document: headings and tables come along, and you can change every word there.'];
