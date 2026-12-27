/**
 * 12-20 feedback, block 6 (Contracts): the rules behind the screen.
 * #162 another gig replaces what the previous one filled; #163 the client's
 * PDF has no internal status; #165 a contract from a quote carries the
 * quote's terms; #168 an edit after sending goes back to Draft; #169 the
 * gig's own contract; #170 the gig moved.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';

const updates = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock('@/lib/supabase', () => ({
  getSafeUser: vi.fn(),
  supabase: {
    from: () => ({
      update: (patch: Record<string, unknown>) => {
        updates.push(patch);
        return { eq: () => ({ select: async () => ({ data: [{ id: 'c-1', ...patch }], error: null }) }) };
      },
    }),
  },
}));

import * as contracts from '@/lib/services/contracts';
import * as form from '@/lib/contractForm';

const pdfText = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes);

const sent: contracts.Contract = {
  id: 'c-1',
  band_id: 'b-1',
  event_id: 'e-1',
  type: 'contract',
  title: 'Wedding agreement',
  status: 'sent',
  client_name: 'Emma Parker',
  client_email: 'emma@example.com',
  event_name: 'Hudson Valley Wedding',
  event_date: '2026-11-21',
  content: 'Two sets.',
  sent_at: '2026-11-01T10:00:00Z',
  created_at: '2026-10-30T10:00:00Z',
};

beforeEach(() => {
  updates.length = 0;
});

describe('#163 the client gets a final document', () => {
  it('the PDF of a draft has no "Status: Draft", only the document date', () => {
    const text = pdfText(contracts.buildContractPdfBytes({ ...sent, status: 'draft', sent_at: null }, { now: new Date(2026, 11, 20, 12) }));
    expect(text).not.toContain('Status:');
    expect(text).not.toContain('Draft');
    expect(text).toContain('(Dec 20, 2026)');
  });
});

describe('#162 another gig replaces what the previous one filled', () => {
  const rooftop = { title: 'Rooftop Session', event_date: '2026-11-16', client_name: 'Aurora Events', client_email: 'events@aurora.example', venue_name: null };
  const summit = { title: 'Tech Summit Afterparty', event_date: '2026-12-04', client_name: 'Northwind', client_email: null, venue_name: null };

  it('the previous email and title go; what the band typed stays', () => {
    const kind = 'Performance agreement';
    const first = form.gigFill(rooftop, kind);
    const filled = form.relinkGig({ eventName: '', eventDate: '', clientName: '', clientEmail: '', title: '' }, null, first);
    expect(filled.clientEmail).toBe('events@aurora.example');
    const next = form.relinkGig(filled, first, form.gigFill(summit, kind));
    expect(next).toEqual({
      eventName: 'Tech Summit Afterparty',
      eventDate: '2026-12-04',
      clientName: 'Northwind',
      clientEmail: '',
      title: 'Performance agreement · Tech Summit Afterparty',
    });
    // The band typed its own title: it stays.
    const own = form.relinkGig({ ...filled, title: 'Our agreement' }, first, form.gigFill(summit, kind));
    expect(own.title).toBe('Our agreement');
  });

  it('None empties every field the gig filled', () => {
    const kind = 'Performance agreement';
    const first = form.gigFill(rooftop, kind);
    expect(form.relinkGig(first, first, form.gigFill(null, kind))).toEqual({ eventName: '', eventDate: '', clientName: '', clientEmail: '', title: kind });
  });
});

describe('#165 a contract from a quote carries its terms', () => {
  const quote = {
    currency: 'USD',
    total: 3600,
    depositRequired: true,
    depositPercentage: 30,
    eventDate: '2026-11-21',
    eventTimeStart: '18:00',
    eventTimeEnd: '23:00',
    venueName: 'Glenwood Manor',
    cancellationPolicy: 'flexible' as const,
  };

  it('fee, deposit, when and where, and the quote\'s own cancellation', () => {
    const terms = form.quoteContractTerms(quote);
    expect(terms.fee).toBe('$3,600');
    expect(terms.deposit).toBe('30% · $1,080');
    expect(terms.whenWhere).toBe('Nov 21, 2026 · 6 PM–11 PM · Glenwood Manor');
    // A contract says its date in full, and that date still moves with the gig.
    expect(form.moveDateInText(terms.notes, '2026-11-21', '2026-11-28')).toContain('When and where: Nov 28, 2026 · 6 PM–11 PM · Glenwood Manor.');
    expect(terms.cancellation).toBe('Flexible, as in the quote');
    expect(terms.notes).toContain('$3,600');
    expect(terms.notes).toContain('$1,080');
    expect(terms.notes).toContain('$2,520');
    // Never the standard clauses that contradict a flexible quote.
    expect(terms.notes).not.toMatch(/non-refundable/);
    expect(terms.notes).not.toMatch(/full fee is due/);
  });

  it('no deposit asked: the fee alone', () => {
    const terms = form.quoteContractTerms({ ...quote, depositRequired: false });
    expect(terms.deposit).toBe('No deposit');
    expect(terms.notes).toContain('the fee is $3,600, due on the event date');
  });
});

describe('#168 changed after sending', () => {
  it('an edit of a sent contract that changes its text goes back to Draft', async () => {
    const { data } = await contracts.saveContractEdits(
      'c-1',
      { type: 'contract', title: sent.title, clientName: 'Emma Parker', clientEmail: 'emma@example.com', eventName: 'Hudson Valley Wedding', eventDate: '2026-11-21', content: 'Three sets.', eventId: 'e-1' },
      sent,
    );
    expect(updates[0].status).toBe('draft');
    expect(form.changedAfterSending({ ...sent, ...(data as object), status: 'draft' })).toBe(true);
  });

  it('saving without a change keeps it Sent; a draft never sent is not "changed"', async () => {
    await contracts.saveContractEdits(
      'c-1',
      { type: 'contract', title: sent.title, clientName: 'Emma Parker', clientEmail: 'emma@example.com', eventName: 'Hudson Valley Wedding', eventDate: '2026-11-21', content: 'Two sets.', eventId: 'e-1' },
      sent,
    );
    expect(updates[0].status).toBeUndefined();
    expect(form.changedAfterSending({ ...sent, status: 'draft', sent_at: null })).toBe(false);
  });
});

describe('#169 #170 the gig and its contract', () => {
  it('the gig\'s contract: the signed one first, never its rider', () => {
    const list = [
      { ...sent, id: 'r', type: 'rider', created_at: '2026-12-01' },
      { ...sent, id: 'a', status: 'draft' as const, created_at: '2026-11-01' },
      { ...sent, id: 'b', status: 'signed' as const, created_at: '2026-10-01' },
    ];
    expect(form.contractOfGig(list, 'e-1')?.id).toBe('b');
    expect(form.contractOfGig(list.slice(0, 2), 'e-1')?.id).toBe('a');
    expect(form.contractOfGig(list, 'e-9')).toBeNull();
  });

  it('a month cut short is found as it is written now, without a dot, and as in a document of before', () => {
    expect(form.moveDateInText('Le 5 sept: deux sets.', '2027-09-05', '2027-09-12')).toBe('Le 12 sept: deux sets.');
    expect(form.moveDateInText('Le 5 sept. à Paris.', '2027-09-05', '2027-09-12')).toMatch(/^Le 12 sept\.? à Paris\.$/);
  });

  it('a gig moved to another day is told, with its new date', () => {
    expect(form.gigMovedTo(sent, { 'e-1': '2026-11-28' })).toBe('2026-11-28');
    expect(form.gigMovedTo(sent, { 'e-1': '2026-11-21' })).toBeNull();
    expect(form.gigMovedTo({ ...sent, event_id: null }, { 'e-1': '2026-11-28' })).toBeNull();
    expect(form.moveDateInText('When and where: Nov 21 · Glenwood Manor. Signed by Nov 21, 2026.', '2026-11-21', '2026-11-28')).toBe(
      'When and where: Nov 28 · Glenwood Manor. Signed by Nov 28, 2026.',
    );
  });
});
