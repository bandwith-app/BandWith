/**
 * 12-20 review M1 (case #167): the client's contract page (/contract.html,
 * migration 297). It opens with the link's token only, shows the contract's
 * printable fields in the reader's language, offers the PDF (made on the
 * page from the same fields: nothing private is stored on the server), says
 * so when the band is updating it, and never marks a preview as viewed.
 * No network: fetch is stubbed.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.setConfig({ testTimeout: 60000 });

const TOKEN = 'd'.repeat(64);
const view = {
  title: 'Year-end gala agreement',
  type: 'contract',
  status: 'viewed',
  band_name: 'Velvet Static',
  client_name: 'Northwind Conferences',
  event_name: 'Year-End Gala',
  event_date: '2026-12-12',
  expires_at: '2026-11-30',
  content: 'Fee & payment: the fee is $3,600.\nA $1,080 deposit confirms the date.',
  sent_at: '2026-11-20T15:00:00Z',
  signed_at: null,
  updated_at: '2026-11-20T15:00:00Z',
  stage_units: 'imperial',
};

const built: { contract: Record<string, unknown>; opts: Record<string, unknown> }[] = [];
vi.mock('../../lib/services/contracts', () => ({
  buildContractPdfReady: vi.fn(async (contract: Record<string, unknown>, opts: Record<string, unknown>) => {
    built.push({ contract, opts });
    return new Blob(['%PDF'], { type: 'application/pdf' });
  }),
}));

type Calls = { fn: string; body: Record<string, unknown> }[];
function stub(answer: unknown, query = '&l=en', token = TOKEN): Calls {
  const calls: Calls = [];
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.test');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  window.history.replaceState({}, '', `/contract.html?t=${token}${query}`);
  document.body.innerHTML = '<main id="app"></main>';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const fn = url.split('/rpc/')[1];
      calls.push({ fn, body: JSON.parse(String(init.body)) });
      if (typeof answer === 'number') return new Response('{}', { status: answer });
      return new Response(JSON.stringify(answer), { status: 200 });
    }),
  );
  return calls;
}
const open = async (until: () => unknown = () => document.querySelector('h1, h2:not(:empty)')) => {
  vi.resetModules();
  await import('../../contract');
  await vi.waitFor(() => expect(until()).toBeTruthy());
};
const text = () => document.getElementById('app')?.textContent ?? '';

beforeEach(() => {
  built.length = 0;
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('/contract.html sends the band member\'s session (review 2 L1)', () => {
  const KEY = 'sb-example-auth-token';
  const headersOf = (init: RequestInit) => (init.headers ?? {}) as Record<string, string>;
  const watch = (answers: number[] = [200]) => {
    const seen: Record<string, string>[] = [];
    stub(view);
    let n = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        seen.push(headersOf(init));
        const status = answers[Math.min(n++, answers.length - 1)];
        return new Response(status === 200 ? JSON.stringify(view) : '{}', { status });
      }),
    );
    return seen;
  };
  afterEach(() => window.localStorage.removeItem(KEY));
  const session = (over: Record<string, unknown> = {}) =>
    window.localStorage.setItem(KEY, JSON.stringify({ access_token: 'member.jwt.token', expires_at: Math.floor(Date.now() / 1000) + 3600, ...over }));

  it('a signed-in member: the Bearer token goes with the call (so the server knows it is the band)', async () => {
    session();
    const seen = watch();
    await open(() => document.querySelector('h1'));
    expect(seen).toHaveLength(1);
    expect(seen[0].Authorization).toBe('Bearer member.jwt.token');
    expect(seen[0].apikey).toBe('sb_publishable_test');
  });

  it('the client (no session): no Authorization header', async () => {
    const seen = watch();
    await open(() => document.querySelector('h1'));
    expect(seen[0].Authorization).toBeUndefined();
  });

  it('an expired session is not sent', async () => {
    session({ expires_at: Math.floor(Date.now() / 1000) - 60 });
    const seen = watch();
    await open(() => document.querySelector('h1'));
    expect(seen[0].Authorization).toBeUndefined();
  });

  it('a revoked token never costs the page: asked again without it', async () => {
    session();
    const seen = watch([401, 200]);
    await open(() => document.querySelector('h1'));
    expect(seen).toHaveLength(2);
    expect(seen[0].Authorization).toBe('Bearer member.jwt.token');
    expect(seen[1].Authorization).toBeUndefined();
  });
});

describe('/contract.html (12-20 review M1)', () => {
  it('reads the contract with the token only, and shows its printable fields', async () => {
    const calls = stub(view);
    await open(() => document.querySelector('h1'));
    expect(calls).toEqual([{ fn: 'bw_contract_view', body: { p_token: TOKEN } }]);
    expect(document.querySelector('h1')?.textContent).toBe('Year-end gala agreement');
    expect(text()).toContain('From Velvet Static');
    expect(text()).toContain('Northwind Conferences');
    expect(text()).toContain('Saturday, December 12, 2026');
    expect(document.querySelector('[data-testid="terms"]')?.textContent).toContain('A $1,080 deposit confirms the date.');
    expect(text()).toContain('Then send the signed copy to Velvet Static: reply to the message that brought you this link.');
  });

  it('the band checking its own link (&preview=1) asks for a preview: not marked viewed', async () => {
    const calls = stub(view, '&l=en&preview=1');
    await open(() => document.querySelector('h1'));
    expect(calls[0]).toEqual({ fn: 'bw_contract_view', body: { p_token: TOKEN, p_preview: true } });
  });

  it('makes the PDF on the page from the same fields, in the reader\'s language, on Letter for a US band', async () => {
    stub(view, '&l=it');
    await open(() => document.querySelector('[data-testid="download"]'));
    expect(text()).toContain('Cliente');
    (document.querySelector('[data-testid="download"]') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(built).toHaveLength(1));
    expect(built[0].contract).toMatchObject({ title: 'Year-end gala agreement', type: 'contract', client_name: 'Northwind Conferences', event_date: '2026-12-12', content: view.content });
    expect(built[0].contract.client_email).toBeUndefined();
    expect(built[0].opts).toMatchObject({ bandName: 'Velvet Static', lang: 'it', stageUnits: 'imperial' });
  });

  it('a contract the band is updating shows only that', async () => {
    stub({ updating: true, title: 'Year-end gala agreement', band_name: 'Velvet Static' });
    await open(() => document.querySelector('h1'));
    expect(text()).toContain('Velvet Static is updating this contract');
    expect(document.querySelector('[data-testid="download"]')).toBeNull();
  });

  it('a bad or unknown token: "This link doesn\'t work", and no call for a malformed one', async () => {
    const calls = stub(null, '&l=en', 'nope');
    await open(() => document.querySelector('h1'));
    expect(calls).toHaveLength(0);
    expect(text()).toContain('This link doesn’t work');
    stub(null);
    await open(() => document.querySelector('h1'));
    expect(text()).toContain('This link doesn’t work');
  });

  it('no connection is not a bad link: it offers to try again', async () => {
    stub(503);
    await open(() => document.querySelector('h1'));
    expect(text()).toContain('No connection');
    expect([...document.querySelectorAll('button')].some((b) => b.textContent?.includes('Try again'))).toBe(true);
  });

  it('a signed contract says when it was signed', async () => {
    stub({ ...view, status: 'signed', signed_at: '2026-11-25T12:00:00Z' });
    await open(() => document.querySelector('[data-testid="signed"]'));
    expect(document.querySelector('[data-testid="signed"]')?.textContent).toBe('Signed on Wednesday, November 25, 2026');
  });

  it('every language has every word, with the same placeholders', async () => {
    const { CONTRACT_STRINGS } = await import('../strings');
    const en = CONTRACT_STRINGS.en as Record<string, string>;
    const holes = (x: string) => (x.match(/\{\w+\}/g) ?? []).sort().join();
    for (const [lang, s] of Object.entries(CONTRACT_STRINGS) as [string, Record<string, string>][]) {
      expect(Object.keys(s).sort(), lang).toEqual(Object.keys(en).sort());
      for (const k of Object.keys(en)) {
        expect(s[k], `${lang}.${k}`).toBeTruthy();
        expect(holes(s[k]), `${lang}.${k}`).toBe(holes(en[k]));
      }
    }
  });
});

describe('/contract.html, the one thing to do', () => {
  it('the lime button sits on a white card: on a lime one it had no edge', async () => {
    stub(view);
    await open(() => document.querySelector('[data-testid="download"]'));
    const card = document.querySelector('[data-testid="next-step"]')!;
    expect(card.classList.contains('lime')).toBe(false);
    expect(card.querySelector('[data-testid="download"]')!.classList.contains('lime')).toBe(true);
  });
});

/** F4: "sign it and send it back" with no way to reach the band from the page. */
describe('/contract.html: writing to the band (352)', () => {
  const write = async (body: string) => {
    await open(() => document.querySelector('[data-testid="write"]'));
    const card = document.querySelector('[data-testid="write"]')!;
    const box = card.querySelector('textarea')!;
    box.value = body;
    card.querySelector('button')!.click();
    return { box, said: () => card.querySelector('[data-testid="message-status"]')!.textContent };
  };
  const answer = (message: () => Response) => {
    const calls = stub(view);
    const page = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => (url.endsWith('bw_contract_message') ? (calls.push({ fn: 'bw_contract_message', body: JSON.parse(String(init.body)) }), message()) : page(url, init))));
    return calls;
  };
  it('goes with the contract’s own link, and says it was sent', async () => {
    const calls = answer(() => new Response('{"sent":true}', { status: 200 }));
    const { box, said } = await write('  Can we move the load-in to 5 PM? ');
    await vi.waitFor(() => expect(said()).toBe('It’s sent. Velvet Static will get back to you.'));
    expect(calls.slice(-1)[0]).toEqual({ fn: 'bw_contract_message', body: { p_token: TOKEN, p_body: 'Can we move the load-in to 5 PM?' } });
    expect(box.value).toBe('');
  });
  it.each([
    ['too many', () => new Response('{"code":"54000"}', { status: 400 }), 'Too many messages for now. Please try again later.'],
    ['a link that no longer opens it', () => new Response('null', { status: 200 }), 'Something went wrong. Please try again in a moment.'],
  ])('%s: said, and the words stay', async (_n, res, words) => {
    answer(res);
    const { box, said } = await write('Hello');
    await vi.waitFor(() => expect(said()).toBe(words));
    expect(box.value).toBe('Hello');
  });
  it('the band checking its own link can’t write to itself', async () => {
    stub(view, '&l=en&preview=1');
    await open(() => document.querySelector('[data-testid="write"]'));
    expect(document.querySelector<HTMLButtonElement>('[data-testid="write"] button')!.disabled).toBe(true);
  });
});
