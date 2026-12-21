/**
 * 12-20 block 6 review M1 (case #167): a contract goes to the client as a
 * link to its page (/contract.html, migration 297), like a quote:
 * - the app asks the server for the contract's link (bw_contract_share_link)
 *   and builds the page's address in the client's language;
 * - BandWith emails it (send-email, type `contract`): admins of the
 *   contract's band only, one email a minute per contract (the quote
 *   emails' rule), a link and never an attachment, replies to the admin;
 * - WhatsApp and Copy link carry the same link in the message.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { loadLocale } from '@/lib/i18n';

const db = vi.hoisted(() => ({
  rpc: [] as { fn: string; args: unknown }[],
  rpcResult: { data: 'e'.repeat(64) as unknown, error: null as unknown },
  invoke: [] as { fn: string; body: unknown }[],
  invokeResult: { data: { success: true } as unknown, error: null as unknown },
}));
vi.mock('@/lib/supabase', () => ({
  getSafeUser: vi.fn(),
  supabase: {
    rpc: async (fn: string, args: unknown) => {
      db.rpc.push({ fn, args });
      return db.rpcResult;
    },
    functions: {
      invoke: async (fn: string, opts: { body: unknown }) => {
        db.invoke.push({ fn, body: opts.body });
        return db.invokeResult;
      },
    },
  },
}));

import * as contracts from '@/lib/services/contracts';
import {
  CONTRACT_EMAIL_STRINGS,
  claimContractEmailSlot,
  contractEmailIdempotencyKey,
  contractEmailVars,
  contractEmailWaitMs,
  contractPageUrl,
  pickContractEmailLang,
} from '../../../supabase/functions/_shared/contract-email';
import { renderEmail } from '../../../supabase/functions/_shared/email-templates';

const RAW = import.meta.glob('../../../supabase/functions/send-email/index.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const SEND_EMAIL = Object.values(RAW)[0];
const TOKEN = 'e'.repeat(64);

const gala: contracts.Contract = {
  id: 'c-1',
  band_id: 'b-1',
  type: 'contract',
  title: 'Year-end gala agreement',
  status: 'sent',
  client_name: 'Northwind Conferences',
  event_name: 'Year-End Gala',
  event_date: '2026-12-12',
  created_at: '2026-11-01T10:00:00Z',
};

beforeEach(() => {
  db.rpc = [];
  db.invoke = [];
  db.rpcResult = { data: TOKEN, error: null };
  db.invokeResult = { data: { success: true }, error: null };
});

describe('the app: the contract\'s link and its email', () => {
  it('asks the server for the link and builds the page address, with the language unless English', async () => {
    expect(await contracts.contractShareLink('c-1')).toEqual({ data: `https://app.bandwith.fun/contract.html?t=${TOKEN}`, error: null });
    expect(db.rpc).toEqual([{ fn: 'bw_contract_share_link', args: { p_contract_id: 'c-1' } }]);
    expect((await contracts.contractShareLink('c-1', 'it')).data).toBe(`https://app.bandwith.fun/contract.html?t=${TOKEN}&l=it`);
  });

  it('no link when the server refuses (not an admin) or answers something else', async () => {
    db.rpcResult = { data: null, error: { message: 'Not allowed', code: '42501' } };
    const refused = await contracts.contractShareLink('c-1');
    expect(refused.data).toBeNull();
    expect(refused.error).toBeInstanceOf(Error);
    db.rpcResult = { data: 'not-a-token', error: null };
    expect((await contracts.contractShareLink('c-1')).data).toBeNull();
  });

  it('BandWith emails it: send-email, type contract, with the contract and the language', async () => {
    expect(await contracts.sendContractEmail('c-1', 'fr')).toEqual({ ok: true });
    expect(db.invoke).toEqual([{ fn: 'send-email', body: { type: 'contract', data: { contractId: 'c-1', lang: 'fr' } } }]);
  });

  it('says why an email did not go (one a minute: how long to wait)', async () => {
    const context = new Response(JSON.stringify({ success: false, code: 'too_soon', retry_after: 42 }), { status: 429 });
    db.invokeResult = { data: null, error: Object.assign(new Error('Edge Function returned a non-2xx status code'), { context }) };
    expect(await contracts.sendContractEmail('c-1', 'en')).toMatchObject({ ok: false, code: 'too_soon', retryAfter: 42 });
  });

  it('the WhatsApp / Copy link message carries the link, in the client\'s language', async () => {
    const url = `https://app.bandwith.fun/contract.html?t=${TOKEN}`;
    const en = contracts.buildLinkMessage(gala, 'Velvet Static', 'en', url);
    expect(en.body).toBe(
      [
        'Hi Northwind Conferences,',
        '',
        'Here is the contract "Year-end gala agreement" for Year-End Gala on Dec 12, 2026.',
        `Read it and download the PDF here: ${url}`,
        'Please review it and send it back signed.',
        '',
        'Best regards,',
        'Velvet Static',
      ].join('\n'),
    );
    await loadLocale('it');
    const it_ = contracts.buildLinkMessage({ ...gala, event_date: null }, 'Velvet Static', 'it', `${url}&l=it`);
    expect(it_.body).toContain('ecco il contratto "Year-end gala agreement" per Year-End Gala.');
    expect(it_.body).toContain(`Potete leggerlo e scaricare il PDF qui: ${url}&l=it`);
  });
});

describe('send-email: the contract email (review M1)', () => {
  const vars = (lang: Parameters<typeof contractEmailVars>[0]['lang'] = 'en') =>
    contractEmailVars({
      lang,
      band: 'Velvet Static',
      title: 'Year-end gala agreement',
      event: 'Year-End Gala',
      date: 'December 12, 2026',
      clientName: 'Northwind Conferences',
      to: 'events@northwind.example',
      url: contractPageUrl('https://app.bandwith.fun', TOKEN, lang),
    });

  it('a link to the contract page, never an attachment; replies go to the band', () => {
    const v = vars();
    expect(v.Subject).toBe('Velvet Static — Contract: Year-end gala agreement');
    expect(v.QuoteURL).toBe(`https://app.bandwith.fun/contract.html?t=${TOKEN}`);
    const { subject, html } = renderEmail('contract-link', v);
    expect(subject).toBe(v.Subject);
    expect(html).toContain(`href="https://app.bandwith.fun/contract.html?t=${TOKEN}"`);
    expect(html).toContain('Open the contract');
    expect(html).toContain('Year-End Gala');
    expect(html).toContain('You can download the PDF from the contract page.');
    expect(html).toContain('Replies to this email go to Velvet Static.');
    expect(html).not.toMatch(/\{\{\w+\}\}/);
  });

  it('every language: every word, the same placeholders, the page in that language', () => {
    const holes = (x: string) => (x.match(/\{\w+\}/g) ?? []).sort().join();
    const en = CONTRACT_EMAIL_STRINGS.en as unknown as Record<string, string>;
    for (const [lang, s] of Object.entries(CONTRACT_EMAIL_STRINGS) as unknown as [string, Record<string, string>][]) {
      expect(Object.keys(s).sort(), lang).toEqual(Object.keys(en).sort());
      for (const k of Object.keys(en)) {
        expect(s[k], `${lang}.${k}`).toBeTruthy();
        expect(holes(s[k]), `${lang}.${k}`).toBe(holes(en[k]));
      }
      const v = vars(lang as 'en');
      expect(v.Subject, lang).not.toMatch(/\{\w+\}/);
      expect(v.QuoteURL, lang).toBe(`https://app.bandwith.fun/contract.html?t=${TOKEN}${lang === 'en' ? '' : `&l=${lang}`}`);
    }
    expect(pickContractEmailLang('de')).toBe('de');
    expect(pickContractEmailLang('xx')).toBe('en');
  });

  it('one email a minute per contract: of two taps only one takes the slot; a refused send gives it back', async () => {
    let emailedAt: string | null = null;
    const updates: Record<string, unknown>[] = [];
    const client = {
      from: (table: string) => ({
        update: (values: Record<string, unknown>) => {
          expect(table).toBe('contracts');
          updates.push(values);
          const filters: string[] = [];
          const q: any = {
            eq: (c: string, v: unknown) => {
              filters.push(`${c}=${v}`);
              return q;
            },
            or: (f: string) => {
              filters.push(f);
              return q;
            },
            select: async () => {
              const free = emailedAt == null || Date.parse(emailedAt) < Date.parse(String(filters.find((f) => f.startsWith('emailed_at.is.null'))?.split('lt.')[1]));
              if (!free) return { data: [], error: null };
              emailedAt = String(values.emailed_at);
              return { data: [{ id: 'c-1' }], error: null };
            },
            then: (resolve: (v: { error: null }) => void) => {
              if (filters.includes(`emailed_at=${emailedAt}`)) emailedAt = (values.emailed_at as string | null) ?? null;
              resolve({ error: null });
            },
          };
          return q;
        },
      }),
    };
    const now = Date.parse('2026-12-21T15:00:00Z');
    const first = await claimContractEmailSlot(client, 'c-1', null, now);
    expect(first?.at).toBe('2026-12-21T15:00:00.000Z');
    expect(await claimContractEmailSlot(client, 'c-1', null, now + 1000)).toBeNull();
    expect(contractEmailWaitMs(emailedAt, now + 1000)).toBe(59_000);
    await first!.release();
    expect(emailedAt).toBeNull();
    expect(await claimContractEmailSlot(client, 'c-1', null, now + 2000)).not.toBeNull();
    expect(contractEmailIdempotencyKey('c-1', first!.at)).toBe('contract-email/c-1/2026-12-21T15:00:00.000Z');
  });

  it('send-email: from the app only, an admin of the contract\'s band, never a rider, no attachment', () => {
    expect(SEND_EMAIL).toMatch(/\(type as string\) === "contract"\) \{\n\s+return await sendContractEmail\(/);
    const fn = SEND_EMAIL.slice(SEND_EMAIL.indexOf('async function sendContractEmail'), SEND_EMAIL.indexOf('async function sendQuoteFinalEmail'));
    expect(fn).toMatch(/caller\.kind !== "user"/);
    expect(fn).toMatch(/requireBandAdmin\(admin, caller\.id, c\.band_id\)/);
    expect(fn).toMatch(/c\.type === "rider"/);
    expect(fn).toMatch(/contractEmailWaitMs\(c\.emailed_at\)/);
    expect(fn).toMatch(/claimContractEmailSlot\(/);
    expect(fn).toMatch(/contractEmailIdempotencyKey\(c\.id, slot\.at\)/);
    expect(fn).toMatch(/replyTo\(\{ configured: REPLY_TO, person: caller\.email \}\)/);
    expect(fn).toMatch(/sentNothing\(e\)\) \{\n\s+await slot\.release\(\)/);
    expect(fn).toMatch(/renderEmail\("contract-link"/);
    expect(fn).not.toMatch(/attachments/);
    // The admin check comes before anything about the contract is said.
    expect(fn.indexOf('requireBandAdmin')).toBeLessThan(fn.indexOf('no_link'));
    expect(fn.indexOf('requireBandAdmin')).toBeLessThan(fn.indexOf('no_client_email'));
  });
});
