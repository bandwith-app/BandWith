import { test, expect } from '../fixtures';
import { openEvent, eventDetail, systemBack, SEED } from '../support/flows';
import type { App } from '../fixtures';

/** Temporary: what the emulator flows look for, where it is on screen (covered or not, as Maestro reads it). */
const seen = (app: App, re: string) =>
  app.page.evaluate((src) => {
    const rx = new RegExp(`^(?:${src})$`, 'is');
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent ?? '').join('').trim();
      const value = (el as HTMLInputElement).value;
      const words = [own, el.getAttribute('aria-label'), typeof value === 'string' ? value : '', el.getAttribute('placeholder'), el.tagName === 'BUTTON' ? el.textContent?.trim() : ''].filter(Boolean) as string[];
      const hit = words.find((w) => rx.test(w));
      if (!hit) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue;
      const at = document.elementFromPoint(r.left + r.width / 2, Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)));
      out.push(`${el.tagName} "${hit.slice(0, 40)}" ${Math.round(r.top)}-${Math.round(r.bottom)}${at && (at === el || el.contains(at) || at.contains(el)) ? '' : ' COVERED'}`);
    }
    return out;
  }, re);

for (const [name, w, h] of [['as is', 0, 0], ['iPhone Pro Max', 440, 956]] as const) {
  test(`@smoke words of the flows, ${name}`, async ({ app }, info) => {
    test.skip(w > 0 && info.project.name !== 'phone-portrait');
    if (w) await app.page.setViewportSize({ width: w, height: h });
    const say = async (what: string, re: string, some = true) => {
      const list = await seen(app, re);
      console.log(`WORDS ${info.project.name}${w ? ' max' : ''} | ${what} | ${re} | ${list.length ? list.slice(0, 6).join(' ; ') : 'NONE'}`);
      expect.soft(list.length > 0, `${what}: ${re}`).toBe(some);
    };
    for (const re of ['next up', 'ADMIN', 'Notifications, [1-9]\\d* unread', 'Create', 'Calendar', 'Chat.*', 'Settings']) await say('home', re);
    await openEvent(app, SEED.gigToday);
    for (const re of ['show readiness.*', 'rooftop session', 'Back', 'Options', 'Edit venue']) await say('gig', re);
    const row = eventDetail(app).getByRole('button', { name: new RegExp(app.t('No contract yet')) });
    await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await say('gig', 'No contract yet.*');
    await row.click();
    await app.settle();
    for (const re of ["read it, then send it", '.*aurora events.*', 'Back', 'edit the text']) await say('contract', re);
    await say('contract', 'create contract', false);
    const details = app.page.getByTestId('contract-form').getByRole('button', { name: new RegExp(`^${app.t('Details')}`) });
    await details.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await say('contract, scrolled', 'details.*');
    await details.click();
    await app.settle();
    const email = app.page.getByLabel(app.t('Client email'));
    await email.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await say('details open', 'client email');
    await say('details open', 'events@aurora\\.example.*');
    await systemBack(app);
    await app.settle();
    await say('after Back', 'read it, then send it', false);
    for (const re of ['contracts & docs', 'Go back']) await say('after Back', re);
  });
}
