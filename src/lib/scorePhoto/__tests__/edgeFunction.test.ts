import { describe, expect, it, vi } from 'vitest';
import { handleScorePhoto, readPage, type Deps } from '../../../../supabase/functions/score-photo/handler';
import { MAX_TOKENS, pageRequest, readAnswer } from '../../../../supabase/functions/score-photo/model';
import { fitsModel, MAX_IMAGE_CHARS, READING_SCHEMA } from '../format';
import { bar, plain } from './helpers';

const BAND = '11111111-1111-4111-8111-111111111111';
const JOB = '22222222-2222-4222-8222-222222222222';
const IMAGE = `/9j/${'A'.repeat(4000)}`;
const START = { op: 'start', bandId: BAND, pages: 1, rights: true };
const READ = { op: 'read', jobId: JOB, page: 1, width: 1624, height: 2296, image: IMAGE };
const reading = plain([bar('C5:w')]);

function setup(over: Partial<Deps> = {}, answers: Record<string, unknown> = {}) {
  const work: Promise<unknown>[] = [];
  const deps: Deps = {
    caller: vi.fn(async () => 'anna'),
    rpc: vi.fn(async (fn: string) => answers[fn] ?? { bw_score_photo_start: { job: JOB, left: 20 }, bw_score_photo_claim: { try: 'try-1', left: 19 }, bw_score_photo_save: true }[fn]),
    read: vi.fn(async () => reading),
    background: (w) => void work.push(w),
    json: (body, status = 200) => new Response(JSON.stringify(body), { status }),
    warn: vi.fn(),
    ...over,
  };
  const send = async (body: unknown, method = 'POST') => {
    const res = await handleScorePhoto(new Request('https://x.test/', { method, body: method === 'POST' ? JSON.stringify(body) : undefined }), deps);
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };
  return { deps, send, work };
}

describe('score-photo function', () => {
  it('asks who is calling before anything else', async () => {
    const { deps, send } = setup({ caller: async () => { throw new Error('Not signed in'); } });
    await expect(send(START)).rejects.toThrow('Not signed in');
    expect(deps.rpc).not.toHaveBeenCalled();
  });
  it('without a key says so and touches nothing', async () => {
    const { deps, send } = setup({ read: null });
    expect((await send(START)).body).toEqual({ configured: false });
    expect(deps.rpc).not.toHaveBeenCalled();
  });
  it('without a key the readings can still be let go', async () => {
    const { deps, send } = setup({ read: null });
    expect((await send({ op: 'close', jobId: JOB, accepted: false })).body).toEqual({ closed: true });
    expect(deps.rpc).toHaveBeenCalledWith('bw_score_photo_close', { p_user: 'anna', p_job: JOB });
  });
  it('does not start before the person says they may use the music', async () => {
    const { deps, send } = setup();
    for (const rights of [undefined, false, 'true', 1]) expect((await send({ ...START, rights })).status).toBe(400);
    expect(deps.rpc).not.toHaveBeenCalled();
  });
  it('starts as the caller, whoever the body says', async () => {
    const { deps, send } = setup();
    expect((await send({ ...START, userId: 'ben', p_user: 'ben' })).body).toEqual({ jobId: JOB, left: 20 });
    expect(deps.rpc).toHaveBeenCalledWith('bw_score_photo_start', { p_user: 'anna', p_band: BAND, p_pages: 1 });
  });
  it.each([
    ['off', 403],
    ['member', 403],
    ['allowance', 429],
    ['gone', 404],
    ['busy', 409],
    ['tries', 429],
  ])('a refusal (%s) never reaches the model', async (error, status) => {
    const { deps, send, work } = setup({}, { bw_score_photo_claim: { error } });
    expect(await send(READ)).toMatchObject({ status, body: { code: error } });
    expect(deps.read).not.toHaveBeenCalled();
    expect(work).toHaveLength(0);
  });
  it('says which limit was reached', async () => {
    const { send } = setup({}, { bw_score_photo_claim: { error: 'allowance', left: 0, why: 'person' } });
    expect((await send(READ)).body).toMatchObject({ code: 'allowance', left: 0, why: 'person' });
  });
  it('answers at once, reads the page twice and saves both', async () => {
    const { deps, send, work } = setup();
    expect(await send(READ)).toEqual({ status: 202, body: { reading: true, left: 19 } });
    await Promise.all(work);
    expect(vi.mocked(deps.read!).mock.calls.map((c) => c[0])).toEqual(['a', 'b']);
    expect(deps.rpc).toHaveBeenLastCalledWith('bw_score_photo_save', { p_try: 'try-1', p_first: reading, p_second: reading });
  });
  it('keeps the reading that worked when the other one fails, and logs no music', async () => {
    const { deps, send, work } = setup({ read: vi.fn(async (pass) => { if (pass === 'b') throw Object.assign(new Error(`near ${IMAGE}`), { status: 529 }); return reading; }) });
    await send(READ);
    await Promise.all(work);
    expect(deps.rpc).toHaveBeenLastCalledWith('bw_score_photo_save', { p_try: 'try-1', p_first: reading, p_second: null });
    const logged = JSON.stringify(vi.mocked(deps.warn).mock.calls);
    expect(logged).toContain('529');
    expect(logged).not.toContain('9j');
  });
  it('a save that fails does not break the worker', async () => {
    const { deps } = setup({ rpc: async () => { throw new Error('down'); } });
    await expect(readPage(deps, 'try-1', { image: IMAGE, width: 1, height: 1 })).resolves.toBeUndefined();
  });
  it.each([
    ['another method', null, 'GET'],
    ['no body', null, 'POST'],
    ['no pages', { ...START, pages: 0 }, 'POST'],
    ['too many pages', { ...START, pages: 13 }, 'POST'],
    ['a band that is no id', { ...START, bandId: "x' or 1=1" }, 'POST'],
    ['a picture that is no JPEG', { ...READ, image: `iVBO${'A'.repeat(4000)}` }, 'POST'],
    ['a picture with other text in it', { ...READ, image: `/9j/${'<'.repeat(4000)}` }, 'POST'],
    ['a picture too big', { ...READ, image: `/9j/${'A'.repeat(MAX_IMAGE_CHARS)}` }, 'POST'],
    ['a size the model would shrink', { ...READ, width: 2576, height: 2576 }, 'POST'],
  ])('refuses %s', async (_, body, method) => {
    const { deps, send } = setup();
    expect((await send(body, method)).status).toBeGreaterThanOrEqual(400);
    expect(deps.rpc).not.toHaveBeenCalled();
    expect(deps.read).not.toHaveBeenCalled();
  });
});

describe('the model', () => {
  it('gets the picture and a closed form to fill in, with a ceiling on the cost', () => {
    const r = pageRequest('b', { image: IMAGE, width: 1624, height: 2296 });
    expect(r.max_tokens).toBe(MAX_TOKENS);
    expect(r.output_config.format.schema).toBe(READING_SCHEMA);
    expect(r.messages[0].content[0]).toMatchObject({ type: 'image', source: { data: IMAGE } });
    expect(r.system).not.toBe(pageRequest('a', { image: IMAGE, width: 1, height: 1 }).system);
    // Every object closed, every property required: what structured outputs ask for.
    const walk = (s: Record<string, unknown>) => {
      if (s.type === 'object') {
        expect(s.additionalProperties).toBe(false);
        expect(s.required).toEqual(Object.keys(s.properties as object));
        Object.values(s.properties as Record<string, Record<string, unknown>>).forEach(walk);
      }
      if (s.type === 'array') walk(s.items as Record<string, unknown>);
    };
    walk(READING_SCHEMA as unknown as Record<string, unknown>);
  });
  it('takes only a finished answer in the right shape', () => {
    const text = JSON.stringify(reading);
    const say = (stop_reason: string, t = text) => readAnswer({ stop_reason, content: [{ type: 'thinking' }, { type: 'text', text: t }] });
    expect(say('end_turn')).toEqual(reading);
    for (const s of ['max_tokens', 'refusal', 'schema_enforcement_failed']) expect(say(s)).toBeNull();
    expect(say('end_turn', text.slice(0, -5))).toBeNull();
    expect(say('end_turn', '[]')).toBeNull();
  });
  it('knows which sizes the model takes as they are', () => {
    expect(fitsModel(1624, 2296)).toBe(true);
    expect(fitsModel(2576, 1428)).toBe(true);
    expect(fitsModel(2600, 1000)).toBe(false);
    expect(fitsModel(2000, 2400)).toBe(false);
  });
});
