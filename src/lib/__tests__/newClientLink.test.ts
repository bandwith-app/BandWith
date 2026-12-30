import { describe, expect, it } from 'vitest';
import { newClientNeedsNewLink } from '../newClientLink';

/** 367: the same rule the server keeps, said in the form before the save. */
describe('another client name on a quote already sent', () => {
  const sent = { clientName: 'Northwind Conferences', status: 'SENT' };
  it('is said for another name, also an emptied one', () => {
    expect(newClientNeedsNewLink(sent, 'Harbor Events')).toBe(true);
    expect(newClientNeedsNewLink(sent, '')).toBe(true);
    for (const status of ['viewed', 'negotiating', 'declined', 'expired']) expect(newClientNeedsNewLink({ ...sent, status }, 'Harbor Events')).toBe(true);
  });
  it('not for spaces and capitals, the name put back, or a quote that keeps its link', () => {
    expect(newClientNeedsNewLink(sent, ' northwind  CONFERENCES ')).toBe(false);
    expect(newClientNeedsNewLink({ ...sent, status: 'draft' }, 'Harbor Events')).toBe(false);
    expect(newClientNeedsNewLink({ ...sent, status: 'accepted' }, 'Harbor Events')).toBe(false);
    expect(newClientNeedsNewLink({ ...sent, clientName: 'Client' }, 'Harbor Events')).toBe(false);
    expect(newClientNeedsNewLink(undefined, 'Harbor Events')).toBe(false);
  });
});
