// "Stop these emails" (b45-H2-GATE.md, 7): every sub email carries the
// one-click List-Unsubscribe headers, answered by send-email at ?stop=<token>
// before its auth. POST stops; GET and HEAD only open the page (mail scanners
// follow links).
import { describe, expect, it, vi } from 'vitest';
import { answerSubStop, subEmailIdempotencyKey, subStopPageUrl, subUnsubscribeHeaders } from '../../../supabase/functions/_shared/sub-email';

const RAW = import.meta.glob('../../../supabase/functions/send-email/index.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const sendEmail = Object.values(RAW)[0];

const TOKEN = '22222222-2222-4222-8222-222222222222';
const APP = 'https://app.bandwith.fun';
const FN = 'https://proj.supabase.co/functions/v1/send-email';
const req = (method: string, query = `?stop=${TOKEN}`) => new Request(`${FN}${query}`, { method });

describe('sub email unsubscribe', () => {
  it('builds the page link, the headers and the key in one place', () => {
    expect(subStopPageUrl(`${APP}/`, TOKEN)).toBe(`${APP}/deputy.html?stop=${TOKEN}`);
    expect(subUnsubscribeHeaders('https://proj.supabase.co/', TOKEN)).toEqual({
      'List-Unsubscribe': `<${FN}?stop=${TOKEN}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });
    expect(subEmailIdempotencyKey('abc')).toBe('sub-email-abc');
  });

  it('a GET or HEAD changes nothing: it redirects to the page', async () => {
    const stop = vi.fn(async () => ({ error: null }));
    for (const method of ['GET', 'HEAD']) {
      const res = await answerSubStop(req(method), APP, stop);
      expect(res?.status).toBe(302);
      expect(res?.headers.get('Location')).toBe(`${APP}/deputy.html?stop=${TOKEN}`);
    }
    expect(stop).not.toHaveBeenCalled();
  });

  it('a POST stops, with 200 whether or not the token exists', async () => {
    const stop = vi.fn(async () => ({ error: null }));
    const res = await answerSubStop(req('POST'), APP, stop);
    expect(res?.status).toBe(200);
    expect(stop).toHaveBeenCalledWith(TOKEN);
  });

  it('a bad token or another method stops nothing; a failed stop is not a 200', async () => {
    const stop = vi.fn(async () => ({ error: null }));
    expect((await answerSubStop(req('POST', '?stop=nope'), APP, stop))?.status).toBe(400);
    expect((await answerSubStop(req('DELETE'), APP, stop))?.status).toBe(405);
    expect(stop).not.toHaveBeenCalled();
    expect((await answerSubStop(req('POST'), APP, async () => ({ error: new Error('down') })))?.status).toBe(500);
  });

  it('every other request is not its business', async () => {
    expect(await answerSubStop(req('POST', ''), APP, vi.fn())).toBeNull();
    expect(await answerSubStop(req('OPTIONS'), APP, vi.fn())).toBeNull();
  });

  it('send-email answers it before its auth and before reading a JSON body', () => {
    const serve = sendEmail.slice(sendEmail.indexOf('\nserve('));
    const at = serve.indexOf('answerSubStop(');
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(serve.indexOf('x-bw-dispatch-secret'));
    expect(at).toBeLessThan(serve.indexOf('req.json()'));
  });
});
