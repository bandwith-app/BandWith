import { describe, it, expect, vi, beforeEach } from 'vitest';

type Call = { table: string; op: string; payload?: any; filters: [string, any][]; selected: boolean };
type Handler = (call: Call) => { data?: any; error?: any };

const calls: Call[] = [];
let handler: Handler = () => ({ data: null, error: null });

/** Minimal chainable stand-in for the PostgREST builder: records each query. */
const builder = (table: string) => {
  const call: Call = { table, op: 'select', filters: [], selected: false };
  const b: any = {
    select: () => ((call.selected = true), b),
    insert: (v: any) => ((call.op = 'insert'), (call.payload = v), b),
    update: (v: any) => ((call.op = 'update'), (call.payload = v), b),
    delete: () => ((call.op = 'delete'), b),
    eq: (c: string, v: any) => (call.filters.push([c, v]), b),
    neq: () => b,
    in: () => b,
    order: () => b,
    single: () => b,
    maybeSingle: () => b,
    then: (res: any, rej: any) => {
      calls.push(call);
      const out = handler(call);
      return Promise.resolve({ data: out.data ?? null, error: out.error ?? null }).then(res, rej);
    },
  };
  return b;
};

vi.mock('@/lib/supabase', () => ({ supabase: { from: (t: string) => builder(t) } }));
vi.mock('../../supabase', () => ({ supabase: { from: (t: string) => builder(t) } }));

import {
  buildContractPdfBytes,
  buildSendMessage,
  contractFileName,
  createContract,
  deleteContract,
  effectiveStatus,
  mailtoUrl,
  markContractSent,
  markContractSigned,
  toWinAnsi,
  wrapText,
  type Contract,
} from '../contracts';
import {
  createTemplate,
  deleteTemplate,
  duplicateTemplate,
  insertStarterTemplates,
  listTemplates,
  updateTemplate,
  STARTER_TEMPLATES,
} from '../taskTemplates';
import {
  canonicalCategory,
  createInventoryItems,
  customCategories,
  deleteInventoryItem,
  INVENTORY_CATEGORIES,
  isCustomCategory,
  sameCategory,
  toInventoryRow,
  updateInventoryItem,
} from '../inventory';
import { setLocalePref } from '@/lib/i18n';
import { asStageData } from '../../stagePlot';

beforeEach(() => {
  calls.length = 0;
  handler = () => ({ data: null, error: null });
});

const contract = (over: Partial<Contract> = {}): Contract => ({
  id: 'c1',
  band_id: 'b1',
  title: 'Wedding (Gala) agreement',
  type: 'contract',
  status: 'draft',
  client_name: 'Giulia Bianchi',
  client_email: 'giulia@example.com',
  event_name: 'Giulia & Marco',
  event_date: '2026-12-01',
  content: 'Load-in 16:00.\nFee: €2.500 — 50% deposit.',
  created_at: '2026-11-01T10:00:00Z',
  ...over,
});

const ascii = (bytes: Uint8Array) => Array.from(bytes, (b) => String.fromCharCode(b)).join('');

// ---------------------------------------------------------------- contracts --

describe('contract PDF', () => {
  it('builds a valid PDF with correct xref offsets and the document text', () => {
    const bytes = buildContractPdfBytes(contract(), { bandName: 'The Band', now: new Date(2026, 10, 10) });
    const s = ascii(bytes);
    expect(s.startsWith('%PDF-1.4')).toBe(true);
    expect(s.trimEnd().endsWith('%%EOF')).toBe(true);
    const startxref = Number(/startxref\n(\d+)/.exec(s)![1]);
    expect(s.slice(startxref, startxref + 4)).toBe('xref');
    const entries = s.slice(startxref).split('\n').slice(3).filter((l) => / 00000 n $/.test(l));
    entries.forEach((line, i) => {
      const off = Number(line.slice(0, 10));
      expect(s.slice(off, off + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`);
    });
    // Parentheses escaped, WinAnsi euro / em dash, notes included.
    expect(s).toContain('Wedding \\(Gala\\) agreement');
    expect(s).toContain('Fee: \x802.500 \x97 50% deposit.');
    expect(s).toContain('(Giulia Bianchi)');
    expect(s).toContain('CONTRACT');
    // Stream lengths match their content.
    for (const m of s.matchAll(/<< \/Length (\d+) >>\nstream\n/g)) {
      const start = m.index! + m[0].length;
      expect(s.slice(start + Number(m[1]), start + Number(m[1]) + 10)).toBe('\nendstream');
    }
  });

  it('flows long notes onto more pages', () => {
    const long = Array.from({ length: 200 }, (_, i) => `Clause ${i + 1}: the band performs as agreed.`).join('\n');
    const s = ascii(buildContractPdfBytes(contract({ content: long, type: 'rider' })));
    const count = Number(/\/Count (\d+)/.exec(s)![1]);
    expect(count).toBeGreaterThan(1);
    expect(s).toContain(`Page ${count} of ${count}`);
    expect(s).toContain('TECHNICAL RIDER');
  });

  it('a rider PDF heads with the gig, tags DI channels and keeps table rows whole', () => {
    const inputs = Array.from({ length: 60 }, (_, i) =>
      i % 3 === 0 ? { source: `Keys ${i}`, mic: 'DI · Radial J48', kind: 'di' } : { source: `Vox ${i}`, mic: 'SM58', kind: 'mic', who: 'Leo' },
    );
    const stage = asStageData({
      plots: [{ id: 'p', name: 'Full band', width_m: 6, depth_m: 4, items: [
        { id: 'a', kind: 'player', code: 'VX', x: 0.5, y: 0.6, lead: true },
        { id: 'b', kind: 'player', code: 'DR', x: 0.5, y: 0.2 },
        { id: 'd', kind: 'di', x: 0.3, y: 0.5, label: 'Playback' },
      ] }],
      inputs,
      band_brings: ['PA'],
      venue_provides: ['Power'],
    } as any);
    const r = contract({ type: 'rider', status: 'sent', title: 'Rider', client_name: 'Villa Aurora', version: 3, event_name: 'Gala', event_date: '2026-11-21' } as any);
    const s = ascii(buildContractPdfBytes(r, { bandName: 'The Band', stage, now: new Date(2026, 10, 10) }));
    // Header: the gig at a glance, no document status for the venue.
    expect(s).not.toContain('Status:');
    for (const label of ['(EVENT)', '(DATE)', '(VENUE)', '(VERSION)', '(Villa Aurora)', '(v3 \xB7 replaces v2)']) expect(s).toContain(label);
    // DI boxes and channels say DI; a model after "DI" stays as text.
    expect(s).toContain('(DI) Tj');
    expect(s).toContain('(RADIAL J48)');
    expect(s).toContain('(DI box)');
    expect(s).toContain('(Lead vox)');
    // A long list flows onto more pages, each repeating the running header and the column titles.
    const pages = Number(/\/Count (\d+)/.exec(s)![1]);
    expect(pages).toBeGreaterThan(2);
    expect(s.split('(MIC / DI)').length - 1).toBeGreaterThanOrEqual(pages - 1);
    expect(s.split('(THE BAND \xB7 GALA \xB7 NOV 21, 2026)').length - 1).toBe(pages - 1);
    // Translated for the venue.
    const it = ascii(buildContractPdfBytes(r, { bandName: 'The Band', stage, lang: 'it', now: new Date(2026, 10, 10) }));
    expect(it).toContain('(SCHEDA TECNICA)');
    expect(it).toContain('(SORGENTE)');
  });

  it('a rider PDF lists stand, 48 V and the engineer notes per channel (plan R2)', () => {
    const stage = asStageData({
      plots: [],
      inputs: [
        { id: 'k', source: 'Kick', mic: 'Beta 52', kind: 'mic', who: 'Marta' },
        { id: 'o', source: 'OH L', mic: 'C414', kind: 'mic', who: 'Marta' },
        { id: 'b', source: 'Bass', mic: 'DI', kind: 'di', who: 'Jonah' },
      ],
      input_details: { k: { notes: 'Inside, port side' } },
      band_brings: [],
      venue_provides: [],
    } as any);
    const r = contract({ type: 'rider', status: 'sent', title: 'Rider', event_name: 'Gala', event_date: '2026-11-21' } as any);
    const s = ascii(buildContractPdfBytes(r, { bandName: 'The Band', stage, now: new Date(2026, 10, 10) }));
    for (const label of ['(STAND)', '(48V)', '(Short)', '(Tall)', '(Inside, port side)']) expect(s).toContain(label);
    // One 48V per condenser plus the column title; the DI gets no stand.
    expect(s.split('(48V)').length - 1).toBe(2);
    const it = ascii(buildContractPdfBytes(r, { bandName: 'The Band', stage, lang: 'it', now: new Date(2026, 10, 10) }));
    expect(it).toContain('(ASTA)');
  });

  it('wraps and hard-splits text to the width', () => {
    const lines = wrapText(toWinAnsi('a '.repeat(200) + 'x'.repeat(300)), 12, 200);
    expect(lines.length).toBeGreaterThan(3);
    expect(toWinAnsi('ok 漢')).toBe('ok ?');
    expect(toWinAnsi('a\nb')).toBe('a\nb');
  });

  it('derives Expired for display only', () => {
    expect(effectiveStatus({ status: 'sent', event_date: '2026-01-01' }, '2026-11-10')).toBe('expired');
    expect(effectiveStatus({ status: 'draft', expires_at: '2026-11-09T00:00:00Z', event_date: '2027-01-01' }, '2026-11-10')).toBe('expired');
    expect(effectiveStatus({ status: 'signed', event_date: '2026-01-01' }, '2026-11-10')).toBe('signed');
    expect(effectiveStatus({ status: 'draft', event_date: '2026-12-01' }, '2026-11-10')).toBe('draft');
    // A rider's gig was played: it did its job (walk 11, L4). One past its own "valid until" before the gig is expired.
    expect(effectiveStatus({ type: 'rider', status: 'sent', event_date: '2026-01-01', expires_at: '2025-12-20' }, '2026-11-10')).toBe('sent');
    expect(effectiveStatus({ type: 'rider', status: 'sent', event_date: '2026-12-01', expires_at: '2026-11-01' }, '2026-11-10')).toBe('expired');
  });

  it('builds file name, message and mailto', () => {
    expect(contractFileName(contract())).toBe('Wedding_Gala_agreement.pdf');
    const { subject, body } = buildSendMessage(contract(), 'The Band');
    expect(subject).toBe('Wedding (Gala) agreement — The Band');
    expect(body).toContain('Hi Giulia Bianchi,');
    expect(body).toContain('signed');
    expect(mailtoUrl('a@b.co', 'S 1', 'x&y')).toBe('mailto:a%40b.co?subject=S%201&body=x%26y');
  });
});

describe('contract writes', () => {
  it('saves notes into content and blank optional fields as null', async () => {
    handler = () => ({ data: { id: 'new' } });
    const { data, error } = await createContract({
      bandId: 'b1', type: 'rider', title: ' Rider ', clientName: 'Venue', content: 'Two DI boxes', eventName: ' ', eventDate: '',
    });
    expect(error).toBeNull();
    expect(data).toEqual({ id: 'new' });
    expect(calls[0].payload).toMatchObject({
      band_id: 'b1', type: 'rider', status: 'draft', title: 'Rider', client_name: 'Venue',
      content: 'Two DI boxes', event_name: null, event_date: null, expires_at: null, client_email: null,
    });
  });

  it('returns insert errors instead of a local row, in words the user can read', async () => {
    handler = () => ({ error: { message: 'new row violates row-level security policy' } });
    const { data, error } = await createContract({ bandId: 'b1', type: 'contract', title: 'T', clientName: 'C' });
    expect(data).toBeNull();
    expect(error?.message).toBe('Could not create the document. Only band admins can do this.');
    expect(error?.message).not.toMatch(/row-level security/);
  });

  it('rejects an invalid client email before writing', async () => {
    const { error } = await createContract({ bandId: 'b1', type: 'contract', title: 'T', clientName: 'C', clientEmail: 'nope' });
    expect(error).not.toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('marks sent with sent_at + email, and signed with signed_at', async () => {
    handler = (c) => ({ data: [{ id: 'c1', ...c.payload }] });
    const now = new Date('2026-11-10T12:00:00Z');
    const sent = await markContractSent('c1', ' a@b.co ', now);
    expect(sent.data).toMatchObject({ status: 'sent', sent_at: now.toISOString(), client_email: 'a@b.co' });
    const signed = await markContractSigned('c1', now);
    expect(signed.data).toMatchObject({ status: 'signed', signed_at: now.toISOString() });
    expect(calls.every((c) => c.selected && c.filters[0][1] === 'c1')).toBe(true);
  });

  it('treats 0 updated / deleted rows (RLS) as errors', async () => {
    handler = () => ({ data: [] });
    expect((await markContractSigned('c1')).error).not.toBeNull();
    expect((await deleteContract('c1')).error).not.toBeNull();
    handler = () => ({ data: [{ id: 'c1' }] });
    expect((await deleteContract('c1')).error).toBeNull();
  });
});

// ----------------------------------------------------------- task templates --

describe('task templates', () => {
  it('updates the existing row on edit (no insert)', async () => {
    handler = (c) => ({ data: [{ id: 't1', band_id: 'b1', ...c.payload }] });
    const { data, error } = await updateTemplate('t1', {
      name: ' Festival ', description: '', category: 'festival', tasks: [{ id: 'x', title: 'Pack', dueOffset: -1, required: true }],
    });
    expect(error).toBeNull();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ table: 'task_templates', op: 'update', filters: [['id', 't1']] });
    expect(calls[0].payload).toEqual({
      name: 'Festival', description: null, category: 'festival', tasks: [{ id: 'x', title: 'Pack', dueOffset: -1, required: true }],
    });
    expect(data?.name).toBe('Festival');
  });

  it('duplicates by inserting a non-default copy', async () => {
    handler = (c) => ({ data: { id: 'copy', ...c.payload } });
    const { data } = await duplicateTemplate({
      id: 't1', band_id: 'b1', name: 'Wedding', description: 'd', category: 'wedding', tasks: [], is_default: true, created_at: '',
    });
    expect(calls[0].op).toBe('insert');
    expect(calls[0].payload).toMatchObject({ band_id: 'b1', name: 'Wedding (Copy)', is_default: false });
    expect(data?.id).toBe('copy');
  });

  it('surfaces create, delete and load errors', async () => {
    handler = () => ({ error: { message: 'boom' } });
    // Dec 20 feedback 316: the app's words, never the server's text.
    expect((await createTemplate('b1', { name: 'A', category: 'other', tasks: [] })).error?.message).toMatch(/^Could not save the template\./);
    expect((await listTemplates('b1')).error?.message).toMatch(/^Could not load templates\./);
    handler = () => ({ data: [] });
    expect((await deleteTemplate('t1')).error).not.toBeNull();
  });

  it('inserts the starter templates for real, tagged default', async () => {
    handler = (c) => ({ data: c.payload.map((r: any, i: number) => ({ id: `s${i}`, ...r })) });
    const { data } = await insertStarterTemplates('b1');
    expect(calls[0].payload).toHaveLength(STARTER_TEMPLATES.length);
    expect(calls[0].payload.every((r: any) => r.is_default === true && r.band_id === 'b1')).toBe(true);
    expect(data?.every((t) => t.is_default && t.tasks.length > 0)).toBe(true);
  });

  it('normalises task JSON from older rows', async () => {
    handler = () => ({ data: [{ id: 't9', band_id: 'b1', name: 'Old', category: 'weird', tasks: [{ title: 'A', due_offset: -3 }] }] });
    const { data } = await listTemplates('b1');
    expect(data?.[0]).toMatchObject({ category: 'other', description: '', tasks: [{ id: 't9-0', title: 'A', dueOffset: -3, required: false }] });
  });
});

// ---------------------------------------------------------------- inventory --

describe('inventory', () => {
  it('keeps the Figma category order, then the extra categories', () => {
    expect(INVENTORY_CATEGORIES).toEqual(['Instruments', 'Cables', 'Microphones', 'Speakers', 'Stands', 'Lighting', 'Cases', 'Other']);
    expect(canonicalCategory('microphones')).toBe('Microphones');
    expect(canonicalCategory(' speakers ')).toBe('Speakers');
  });

  it("keeps a band's own category as typed; blank files under Other", () => {
    expect(canonicalCategory('  In-ear monitors ')).toBe('In-ear monitors');
    expect(canonicalCategory('')).toBe('Other');
    expect(canonicalCategory(null)).toBe('Other');
    expect(isCustomCategory('Keys')).toBe(true);
    expect(isCustomCategory('lighting')).toBe(false);
    expect(sameCategory('keys', 'Keys')).toBe(true);
    expect(sameCategory('Keys', 'Other')).toBe(false);
    expect(customCategories([{ category: 'keys' }, { category: 'Brass' }, { category: 'Keys' }, { category: 'Cables' }, { category: '' }])).toEqual([
      'Brass',
      'keys',
    ]);
  });

  it('writes the canonical spelling and checks a custom category', () => {
    const base = { name: 'Sub', quantity: 1, status: 'available' };
    expect(toInventoryRow({ ...base, category: 'speakers' }).row).toMatchObject({ category: 'Speakers' });
    expect(toInventoryRow({ ...base, category: ' Keys ' }).row).toMatchObject({ category: 'Keys' });
    expect(toInventoryRow({ ...base, category: '   ' }).error).not.toBeNull();
    expect(toInventoryRow({ ...base, category: 'x'.repeat(41) }).error).not.toBeNull();
    expect(toInventoryRow({ ...base, category: 'x'.repeat(40) }).error).toBeNull();
  });

  it('files a built-in category typed in the app language under the built-in one', () => {
    setLocalePref('es');
    try {
      expect(toInventoryRow({ name: 'Sub', quantity: 1, status: 'available', category: 'altavoces' }).row).toMatchObject({ category: 'Speakers' });
      expect(toInventoryRow({ name: 'Sub', quantity: 1, status: 'available', category: 'Vientos' }).row).toMatchObject({ category: 'Vientos' });
    } finally {
      setLocalePref('en');
    }
  });

  it('explains a category the database does not accept yet (before 127)', async () => {
    handler = () => ({ data: null, error: { code: '23514', message: 'new row for relation "inventory" violates check constraint "inventory_category_check"' } });
    const { error } = await createInventoryItems('b1', [{ id: 'i1', name: 'Sub', category: 'Speakers', quantity: 1, status: 'available' }]);
    expect(error?.message).toMatch(/can't be saved yet/);
  });

  it('writes status and the optional fields (no unknown columns)', async () => {
    handler = (c) => ({ data: c.payload });
    const { data } = await createInventoryItems('b1', [{
      id: 'i1', name: ' SM58 ', category: 'Microphones', quantity: 4, status: 'in_use', purchasePrice: '99,5', location: ' ', serialNumber: 'X1',
    }]);
    expect(data?.map((i) => i.id)).toEqual(['i1']);
    expect(calls[0].payload).toEqual([{
      id: 'i1', band_id: 'b1', name: 'SM58', category: 'Microphones', quantity: 4, status: 'in_use', location: null, notes: null,
      serial_number: 'X1', purchase_date: null, purchase_price: 99.5,
    }]);
  });

  it('sent again after an answer that got lost: the items already there come back, none is made twice', async () => {
    handler = (c) => (c.op === 'insert' ? { data: null, error: { code: '23505', message: 'duplicate key' } } : { data: [{ id: 'i1', name: 'SM58' }] });
    const { data, error } = await createInventoryItems('b1', [{ id: 'i1', name: 'SM58', category: 'Microphones', quantity: 1, status: 'available' }]);
    expect(error).toBeNull();
    expect(data?.map((i) => i.name)).toEqual(['SM58']);
  });

  it('validates before writing', () => {
    expect(toInventoryRow({ name: '', category: 'Other', quantity: 1, status: 'available' }).error).not.toBeNull();
    expect(toInventoryRow({ name: 'A', category: 'Other', quantity: 1, status: 'available', purchasePrice: 'abc' }).error).not.toBeNull();
  });

  it('updates by id and reports RLS-filtered writes', async () => {
    handler = (c) => (c.op === 'update' ? { data: [{ id: 'i1', ...c.payload }] } : { data: [] });
    const { data } = await updateInventoryItem('i1', { name: 'Amp', category: 'Other', quantity: 0, status: 'maintenance' });
    expect(data).toMatchObject({ id: 'i1', status: 'maintenance', quantity: 0 });
    expect(calls[0].filters).toEqual([['id', 'i1']]);
    expect((await deleteInventoryItem('i1')).error).not.toBeNull();
  });
});
