import { describe, expect, it } from 'vitest';
import { contactsLeft, newClientNeedsNewLink } from '../newClientLink';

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

describe('the old client’s address left in the form', () => {
  const sent = { clientName: 'Northwind Conferences', status: 'SENT', clientEmail: 'ops@northwind.example', clientPhone: '+1 646 555 0199' };
  it('is named while it is still the one saved', () => {
    expect(contactsLeft(sent, 'OPS@northwind.example ', '+16465550199')).toEqual({ email: 'OPS@northwind.example', phone: '+16465550199' });
  });
  it('not once changed or emptied', () => {
    expect(contactsLeft(sent, 'hello@harbor.example', '')).toEqual({ email: null, phone: null });
    expect(contactsLeft({ ...sent, clientEmail: '', clientPhone: undefined }, '', '')).toEqual({ email: null, phone: null });
  });
});
