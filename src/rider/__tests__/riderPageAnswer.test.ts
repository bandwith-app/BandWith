/**
 * Plan R8 on the venue's page (/rider.html): the venue answers "Looks good" or
 * "Needs changes" with a name, a role and a note (required with "Needs
 * changes"), sees its answer afterwards and can change it until the gig.
 * No network: fetch is stubbed.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const TOKEN = 'b'.repeat(64);
const view = {
  title: 'Rider',
  version: 4,
  notes: 'Two 20 A circuits on stage.',
  band_name: 'Velvet Static',
  event_title: 'Hudson Valley Wedding',
  event_date: '2026-12-12',
  start_time: '19:00:00',
  end_time: '23:00:00',
  load_in_time: null,
  soundcheck_time: null,
  venue_name: 'Rhinecliff Barn',
  venue_city: 'Rhinecliff',
  stage: null,
};
const given = { answer: 'changes', name: 'Jane Doyle', role: 'Production manager', note: 'We only have two wedges.', version: 4, at: '2026-12-01T15:00:00Z' };

type Calls = { fn: string; body: Record<string, unknown> }[];
/** Stubs the three RPCs; `answerView` is what bw_rider_answer_view returns (a number: that HTTP status). */
function stub(answerView: unknown, reply: unknown = { version: 4, open: true, answer: given, answered_version: null }, query = '&l=en'): Calls {
  const calls: Calls = [];
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.test');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  window.history.replaceState({}, '', `/rider.html?t=${TOKEN}${query}`);
  document.body.innerHTML = '<main id="app"></main>';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const fn = url.split('/rpc/')[1];
      calls.push({ fn, body: JSON.parse(String(init.body)) });
      const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status });
      if (fn === 'bw_rider_view') return json(view);
      if (fn === 'bw_rider_answer_view') return typeof answerView === 'number' ? json({ code: 'PGRST202' }, answerView) : json(answerView);
      if (fn === 'bw_rider_answer') return typeof reply === 'number' ? json({ code: '54000' }, reply) : json(reply);
      return json(null, 404);
    }),
  );
  return calls;
}
const button = (name: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(name)) as HTMLButtonElement | undefined;
const field = (label: string) =>
  [...document.querySelectorAll('label')].find((l) => l.textContent?.includes(label))?.querySelector('input, textarea') as HTMLInputElement | HTMLTextAreaElement;
const type = (label: string, value: string) => {
  const el = field(label);
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
};
const open = async () => {
  vi.resetModules();
  await import('../../rider');
  await vi.waitFor(() => expect(document.querySelector('h1')).toBeTruthy());
};

describe('venue rider page, the venue answers', () => {
  beforeEach(() => vi.useRealTimers());
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('asks "Looks good" or "Needs changes" and sends the answer with name, role and note', async () => {
    const calls = stub({ version: 4, open: true, answer: null, answered_version: null });
    await open();
    await vi.waitFor(() => expect(button('Looks good')).toBeTruthy());
    expect(document.body.textContent).toContain('Does this work for your venue?');

    button('Needs changes')!.click();
    await vi.waitFor(() => expect(field('Your name')).toBeTruthy());
    // The note is required with "Needs changes": nothing is sent without it.
    type('Your name', 'Jane Doyle');
    type('Your role', 'Production manager');
    button('Send answer')!.click();
    await vi.waitFor(() => expect(document.querySelector('[role="alert"]')?.textContent).toBe('Say what needs to change.'));
    expect(calls.some((c) => c.fn === 'bw_rider_answer')).toBe(false);

    type('What needs to change?', 'We only have two wedges.');
    button('Send answer')!.click();
    await vi.waitFor(() => expect(calls.some((c) => c.fn === 'bw_rider_answer')).toBe(true));
    expect(calls.find((c) => c.fn === 'bw_rider_answer')!.body).toEqual({
      p_token: TOKEN,
      p_answer: 'changes',
      p_name: 'Jane Doyle',
      p_role: 'Production manager',
      p_note: 'We only have two wedges.',
      p_version: 4,
    });

    // The answer stays on the page, and can be changed.
    await vi.waitFor(() => expect(document.querySelector('.answer .said-so')?.textContent).toBe('Needs changes'));
    const text = document.querySelector('.answer')!.textContent ?? '';
    expect(text).toContain('Jane Doyle, Production manager');
    expect(text).toContain('We only have two wedges.');
    expect(button('Change answer')).toBeTruthy();
    expect(field('Your name')).toBeFalsy();
  });

  it('"Looks good" needs a name and a role, the note is optional', async () => {
    const calls = stub({ version: 4, open: true, answer: null, answered_version: null }, { version: 4, open: true, answer: { ...given, answer: 'ok', note: null }, answered_version: null });
    await open();
    await vi.waitFor(() => expect(button('Looks good')).toBeTruthy());
    button('Looks good')!.click();
    await vi.waitFor(() => expect(field('Note (optional)')).toBeTruthy());
    button('Send answer')!.click();
    await vi.waitFor(() => expect(document.querySelector('[role="alert"]')?.textContent).toBe('Type your name.'));
    type('Your name', 'Jane Doyle');
    button('Send answer')!.click();
    await vi.waitFor(() => expect(document.querySelector('[role="alert"]')?.textContent).toBe('Type your role.'));
    type('Your role', 'Production manager');
    button('Send answer')!.click();
    await vi.waitFor(() => expect(document.querySelector('.answer .said-so')?.textContent).toBe('Looks good'));
    expect(calls.find((c) => c.fn === 'bw_rider_answer')!.body).toMatchObject({ p_answer: 'ok', p_note: null, p_version: 4 });
  });

  it('shows an answer already given; "Change answer" opens the form with it filled in', async () => {
    stub({ version: 4, open: true, answer: given, answered_version: null });
    await open();
    await vi.waitFor(() => expect(document.querySelector('.answer .said-so')?.textContent).toBe('Needs changes'));
    expect(button('Looks good')).toBeFalsy();
    // One main action: the PDF while nothing is asked, Send while the answer is being changed.
    const lime = () => [...document.querySelectorAll('.btn.lime')].map((b) => b.textContent);
    expect(lime()).toEqual(['Download PDF']);
    button('Change answer')!.click();
    await vi.waitFor(() => expect(button('Looks good')).toBeTruthy());
    button('Looks good')!.click();
    await vi.waitFor(() => expect(field('Your name')).toBeTruthy());
    expect(field('Your name').value).toBe('Jane Doyle');
    expect(field('Your role').value).toBe('Production manager');
    expect(lime()).toEqual(['Send answer']);
  });

  it('after the gig the answer is read-only, and without one there is nothing to answer', async () => {
    stub({ version: 4, open: false, answer: given, answered_version: null });
    await open();
    await vi.waitFor(() => expect(document.querySelector('.answer .said-so')?.textContent).toBe('Needs changes'));
    expect(button('Change answer')).toBeFalsy();

    stub({ version: 4, open: false, answer: null, answered_version: null });
    await open();
    await vi.waitFor(() => expect(button('Download PDF')).toBeTruthy());
    expect(document.querySelector('.answer')).toBeFalsy();
  });

  it('says when the rider changed since the answer, and asks again', async () => {
    stub({ version: 4, open: true, answer: null, answered_version: 3 });
    await open();
    await vi.waitFor(() => expect(button('Looks good')).toBeTruthy());
    expect(document.querySelector('.answer')!.textContent).toContain('The band updated the rider since your answer to v3.');
  });

  it('too many answers: says so and keeps what was typed', async () => {
    stub({ version: 4, open: true, answer: null, answered_version: null }, 500);
    await open();
    await vi.waitFor(() => expect(button('Looks good')).toBeTruthy());
    button('Looks good')!.click();
    await vi.waitFor(() => expect(field('Your name')).toBeTruthy());
    type('Your name', 'Jane Doyle');
    type('Your role', 'Production manager');
    button('Send answer')!.click();
    await vi.waitFor(() => expect(document.querySelector('[role="alert"]')?.textContent).toBe('Too many answers. Try again in an hour.'));
    expect(field('Your name').value).toBe('Jane Doyle');
  });

  it('a database without the answer functions: the rider shows, no answer card', async () => {
    stub(404);
    await open();
    await vi.waitFor(() => expect(button('Download PDF')).toBeTruthy());
    expect(document.querySelector('.answer')).toBeFalsy();
  });

  it('the band previewing its own link cannot answer for the venue', async () => {
    stub({ version: 4, open: true, answer: null, answered_version: null }, undefined, '&l=en&preview=1');
    await open();
    await vi.waitFor(() => expect(button('Looks good')).toBeTruthy());
    expect(button('Looks good')!.disabled).toBe(true);
    expect(button('Needs changes')!.disabled).toBe(true);
    expect(document.querySelector('.answer')!.textContent).toContain('Preview: the venue answers here.');
  });

  it('the venue reads it in its own language', async () => {
    stub({ version: 4, open: true, answer: null, answered_version: null }, undefined, '&l=it');
    await open();
    await vi.waitFor(() => expect(button('Va bene')).toBeTruthy());
    expect(button('Servono modifiche')).toBeTruthy();
  });
});

describe('venue rider page, a send with no reply', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const stage = { mixer: 'X32', band_brings: ['Backline'], venue_provides: ['Power'], venue_agreed: false };
  const ok = { ...given, answer: 'ok', note: null, at: '2026-12-02T15:00:00Z' };
  const none = { version: 4, open: true, answer: null, answered_version: null };
  let answers: string[] = [];
  /** The first send gets no reply; `now` is what the database holds from then on. */
  function server(now: { view?: object; answer?: object }, before: object = none) {
    const sent: number[] = [];
    answers = [];
    let lost = false;
    stub(null);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        const fn = url.split('/rpc/')[1];
        const json = (x: unknown) => new Response(JSON.stringify(x), { status: 200 });
        if (fn === 'bw_rider_view') return json({ ...view, stage, ...(lost ? now.view : {}) });
        if (fn === 'bw_rider_answer_view') return json(lost ? now.answer ?? before : before);
        sent.push(JSON.parse(String(init.body)).p_version);
        answers.push(JSON.parse(String(init.body)).p_answer);
        if (!lost) {
          lost = true;
          throw new TypeError('Failed to fetch');
        }
        return json({ ...none, version: sent[sent.length - 1], answer: { ...ok, version: sent[sent.length - 1] } });
      }),
    );
    return sent;
  }
  const alertText = () => document.querySelector('[role="alert"]')?.textContent;
  /** "Looks good", sent once with no reply. */
  const sendAndLose = async () => {
    await open();
    await vi.waitFor(() => expect(button('Looks good')).toBeTruthy());
    button('Looks good')!.click();
    type('Your name', 'Jane  Doyle');
    type('Your role', 'Production manager');
    button('Send answer')!.click();
    await vi.waitFor(() => expect(alertText()).toContain('Your answer wasn’t sent.'));
  };
  const shownAsSent = () => vi.waitFor(() => expect(document.querySelector('.answer .said-so')?.textContent).toBe('Looks good'));
  const card = () => document.querySelector('.answer')?.textContent ?? '';

  it('the stage changed meanwhile: the new one is shown first, and sent only on the next press', async () => {
    const sent = server({ view: { stage: { ...stage, band_brings: ['Backline', 'Lights'] } }, answer: { ...none, answer: ok } });
    await sendAndLose();
    button('Send answer')!.click();
    await vi.waitFor(() => expect(card()).toContain('The band just updated the rider. Take a look, then send your answer again.'));
    expect(document.body.textContent).toContain('Lights');
    expect(sent).toEqual([4]);
    expect(field('Your name').value).toBe('Jane  Doyle');
    button('Send answer')!.click();
    await shownAsSent();
    expect(sent).toEqual([4, 4]);
  });

  it('the notes changed meanwhile: shown first too', async () => {
    const sent = server({ view: { notes: 'Three 20 A circuits on stage.' } });
    await sendAndLose();
    button('Send answer')!.click();
    await vi.waitFor(() => expect(card()).toContain('The band just updated the rider.'));
    expect(document.body.textContent).toContain('Three 20 A circuits');
    expect(sent).toEqual([4]);
  });

  it('while it looks again, the other choice and Cancel wait: what was pressed is what is sent', async () => {
    const sent = server({});
    await sendAndLose();
    button('Send answer')!.click();
    button('Needs changes')!.click();
    button('Cancel')?.click();
    await shownAsSent();
    expect(sent).toEqual([4, 4]);
    expect(answers).toEqual(['ok', 'ok']);
  });

  it('a new version meanwhile: shown first, and the next press answers it', async () => {
    const sent = server({ view: { version: 5 }, answer: { ...none, version: 5, answered_version: 4 } });
    await sendAndLose();
    button('Send answer')!.click();
    await vi.waitFor(() => expect(card()).toContain('This is the new version'));
    expect(sent).toEqual([4]);
    button('Send answer')!.click();
    await shownAsSent();
    expect(sent).toEqual([4, 5]);
  });

  it('the answer had landed: shown as sent, not sent twice', async () => {
    // Its own "Venue agreed" tick is not a change of the stage.
    const sent = server({ view: { stage: { ...stage, venue_agreed: true } }, answer: { ...none, answer: ok } });
    await sendAndLose();
    button('Send answer')!.click();
    await shownAsSent();
    expect(sent).toEqual([4]);
  });

  it('it had not landed and nothing changed: sent again, even over an identical older answer', async () => {
    const before = { ...none, answer: ok };
    const sent = server({}, before);
    await open();
    await vi.waitFor(() => expect(button('Change answer')).toBeTruthy());
    button('Change answer')!.click();
    button('Looks good')!.click();
    button('Send answer')!.click();
    await vi.waitFor(() => expect(alertText()).toContain('Your answer wasn’t sent.'));
    button('Send answer')!.click();
    await vi.waitFor(() => expect(sent).toEqual([4, 4]));
  });

  // Audit 12-21 (1): not only after a send that got lost.
  it('the stage changed while the page was open: the first press shows it, the next one answers it', async () => {
    const calls = stub(none, { ...none, answer: ok });
    let now: object = { ...view, stage };
    const answer = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit) =>
      url.endsWith('/bw_rider_view') ? Promise.resolve(new Response(JSON.stringify(now), { status: 200 })) : answer(url, init)));
    const sends = () => calls.filter((c) => c.fn === 'bw_rider_answer').length;
    await open();
    await vi.waitFor(() => expect(button('Looks good')).toBeTruthy());
    now = { ...view, stage: { ...stage, band_brings: ['Backline', 'Lights'] } };
    button('Looks good')!.click();
    type('Your name', 'Jane Doyle');
    type('Your role', 'Production manager');
    button('Send answer')!.click();
    await vi.waitFor(() => expect(card()).toContain('The band just updated the rider. Take a look, then send your answer again.'));
    expect(document.body.textContent).toContain('Lights');
    expect(sends()).toBe(0);
    expect(field('Your name').value).toBe('Jane Doyle');
    button('Send answer')!.click();
    await shownAsSent();
    expect(sends()).toBe(1);
  });

  it('sends the key of the rider it shows; refused as stale, it shows the rider again and keeps what was typed', async () => {
    const calls = stub({ ...none, seen: 'k1' }, { ...none, stale: true });
    await open();
    await vi.waitFor(() => expect(button('Looks good')).toBeTruthy());
    button('Looks good')!.click();
    type('Your name', 'Jane Doyle');
    type('Your role', 'Production manager');
    const before = calls.length;
    button('Send answer')!.click();
    await vi.waitFor(() => expect(card()).toContain('The band just updated the rider. Take a look, then send your answer again.'));
    // The key first, then the rider: a change in between shows on the page or is refused.
    expect(calls.slice(before, before + 3).map((c) => c.fn)).toEqual(['bw_rider_answer_view', 'bw_rider_view', 'bw_rider_answer']);
    expect(calls.find((c) => c.fn === 'bw_rider_answer')!.body.p_seen).toBe('k1');
    expect(field('Your name').value).toBe('Jane Doyle');
  });

  it('it can’t look: nothing is sent, and it says so', async () => {
    const calls = stub(none);
    await open();
    await vi.waitFor(() => expect(button('Looks good')).toBeTruthy());
    const rest = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit) =>
      url.endsWith('/bw_rider_view') ? Promise.reject(new TypeError('Failed to fetch')) : rest(url, init)));
    button('Looks good')!.click();
    type('Your name', 'Jane Doyle');
    type('Your role', 'Production manager');
    button('Send answer')!.click();
    await vi.waitFor(() => expect(alertText()).toContain('Your answer wasn’t sent.'));
    expect(calls.some((c) => c.fn === 'bw_rider_answer')).toBe(false);
  });
});
