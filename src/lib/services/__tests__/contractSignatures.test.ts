// The usual terms with a deposit left the two signature lines alone on a second page.
import { expect, it } from 'vitest';
import { quoteContractTerms } from '@/lib/contractForm';
import { buildContractPdfBytes, type Contract } from '../contracts';

const quote = { subtotal: 1234.57, total: 1234.57, depositPercentage: 30, depositAmount: 373, currency: 'USD', eventDate: '2027-01-16', eventTimeStart: '20:30', eventTimeEnd: '00:30', venueName: 'Glenwood Manor', clientName: 'Emma Parker' } as Parameters<typeof quoteContractTerms>[0];
const pdf = (received: number, stageUnits: 'imperial' | 'metric', more = '') => {
  const content = quoteContractTerms(quote, received).notes + more;
  const c = { id: 'c1', band_id: 'b1', title: 'Hudson Valley Wedding', type: 'contract', status: 'draft', client_name: 'Emma Parker', client_email: 'emma@example.com', event_name: 'Hudson Valley Wedding', event_date: '2027-01-16', content } as unknown as Contract;
  const out = new TextDecoder('latin1').decode(buildContractPdfBytes(c, { bandName: 'Velvet Static', stageUnits, now: new Date('2026-12-29T12:00:00Z') }));
  const heights = [...out.matchAll(/([\d.]+) Td/g)].map((m) => Number(m[1]));
  return { pages: (out.match(/\/Type \/Page\b/g) || []).length, heights };
};

it.each([[0, 'imperial'], [373, 'imperial'], [1300, 'imperial'], [0, 'metric'], [373, 'metric'], [1300, 'metric']] as const)('received %s, %s paper: one page, with room to sign and clear of the footer', (received, units) => {
  const { pages, heights } = pdf(received, units);
  expect(pages).toBe(1);
  // The last ones drawn: the terms' last line, the two names, the two footers.
  const [last, name, , foot] = heights.slice(-5);
  expect(last - name).toBeGreaterThanOrEqual(60);
  expect(name - foot).toBeGreaterThanOrEqual(18);
});

it('no room to sign: the next page, with all of it', () => {
  const { pages } = pdf(373, 'imperial', '\n\nOne more line.\n\nAnd another one.\n\nAnd the last one.');
  expect(pages).toBe(2);
});
