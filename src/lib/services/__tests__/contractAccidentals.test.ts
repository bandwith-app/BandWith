// The contract writes its own text (no canvas): a ♭ typed in the terms came out as "?".
import { expect, it } from 'vitest';
import { buildContractPdfBytes, textWidth, toWinAnsi } from '../contracts';
import type { Contract } from '../contracts';

const contract = (content: string) =>
  ({ id: 'c1', band_id: 'b1', title: 'Rooftop Session', type: 'contract', status: 'draft', client_name: 'Harbor Hall', event_name: 'Rooftop Session', event_date: '2027-02-06', content }) as unknown as Contract;
const pdf = (content: string) => new TextDecoder('latin1').decode(buildContractPdfBytes(contract(content), { now: new Date('2026-12-26T12:00:00Z') }));

it('draws a flat and a sharp, and keeps them readable for a search', () => {
  const out = pdf('First dance in E♭ (then F♯m).');
  expect(out).not.toContain('E?');
  expect(out).toContain('(First dance in E) Tj');
  // Not seen, but copied and found: "Eb".
  expect(out).toContain('3 Tr');
  expect(out.match(/ J 1 j/g)).toHaveLength(2);
  expect(pdf('First dance in E.')).not.toContain('3 Tr');
});

it('gives them their own room on the line', () => {
  expect(textWidth(toWinAnsi('E♭'), 10)).toBeCloseTo(6.67 + 4.84, 1);
});
