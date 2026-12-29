// Ninth walk F3: a gig confirmed from a sent quote was born without the client's email,
// and its contract did not find it. The accepted quote still says it.
import { describe, expect, it } from 'vitest';
import { gigFill, gigWithClient, quoteContractTerms } from '@/lib/contractForm';

const terms = quoteContractTerms({ clientName: 'Dana Reed', clientEmail: 'dana@example.com', clientCompany: 'Reed Events', total: 2000, currency: 'USD' });
const gig = { title: 'Spring party', event_date: '2027-05-01', client_name: 'Dana Reed', client_email: null as string | null, venue_name: null };

describe('the contract of a gig born without the client’s email', () => {
  it('takes it from the accepted quote', () => expect(gigFill(gigWithClient(gig, terms), 'Performance agreement').clientEmail).toBe('dana@example.com'));
  it('never over the gig’s own', () => expect(gigWithClient({ ...gig, client_email: 'events@example.com' }, terms).client_email).toBe('events@example.com'));
  it('never another person’s', () => expect(gigWithClient({ ...gig, client_name: 'Chris Park' }, terms).client_email).toBeNull());
  it('with a company of its own too', () => expect(gigWithClient({ ...gig, client_company: 'Reed Events' }, terms).client_email).toBe('dana@example.com'));
});
