/**
 * "Same gig, three views": one gig and what each role's phone receives.
 * Demo gig: Hudson Valley Wedding, Glenwood Manor, on the demo's day (demoDates.ts).
 * Rules follow the Academy article what-members-see-on-a-gig and the deputy
 * articles: a member sees their own fee and the logistics, setlist and rider
 * read-only; a deputy sees only their request (times, venue, role, fee
 * offered), and the street address and the gig's setlist once they say yes.
 * Show readiness is the admins' (EventDetail: the check list is about their work). No role but the admin
 * sees the client, the band fee, the contract or other people's fees.
 * site/test/roles.test.ts holds these rules.
 */

import { dayLabel, DEMO } from './demoDates';

export type Role = 'admin' | 'member' | 'deputy';
export const ROLES: Role[] = ['admin', 'member', 'deputy'];

export type Field = {
  id: string;
  label: string;
  /** What each role sees. A role that is missing never receives the field. */
  value: Partial<Record<Role, string>>;
  /** Shown instead of the value until something happens (the deputy's yes). */
  later?: Partial<Record<Role, string>>;
};

export type Section = { title: string; fields: Field[] };

export const GIG = {
  kicker: 'Gig · Confirmed',
  title: 'Hudson Valley Wedding',
  when: `${dayLabel(DEMO.gig)} · 8:30 PM`,
};

export const SECTIONS: Section[] = [
  {
    title: 'The night',
    fields: [
      { id: 'times', label: 'Call times', value: { admin: 'Load-in 3:00 PM · Soundcheck 4:30 PM', member: 'Load-in 3:00 PM · Soundcheck 4:30 PM', deputy: 'Load-in 3:00 PM · Soundcheck 4:30 PM' } },
      { id: 'venue', label: 'Venue', value: { admin: 'Glenwood Manor, Rhinebeck, NY', member: 'Glenwood Manor, Rhinebeck, NY', deputy: 'Glenwood Manor, Rhinebeck, NY' } },
      { id: 'address', label: 'Address', value: { admin: '14 Orchard Rd', member: '14 Orchard Rd', deputy: '14 Orchard Rd' }, later: { deputy: 'After they say yes' } },
      { id: 'lineup', label: 'Lineup', value: { admin: '5 of 5 confirmed', member: '5 of 5 confirmed' } },
    ],
  },
  {
    title: 'Money',
    fields: [
      { id: 'price', label: 'Band fee', value: { admin: '$2,400' } },
      { id: 'fees', label: 'Fees', value: { admin: 'Five fees · $1,900 to pay out', member: 'Your fee · $400', deputy: 'Fee offered · $180' } },
      { id: 'deposit', label: 'Deposit', value: { admin: '$600 · paid' } },
    ],
  },
  {
    title: 'Client & paperwork',
    fields: [
      { id: 'client', label: 'Client', value: { admin: 'Emma Parker · contact & notes' } },
      { id: 'quote', label: 'Quote', value: { admin: 'Accepted by the client' } },
      { id: 'contract', label: 'Contract', value: { admin: 'Signed' } },
    ],
  },
  {
    title: 'Music & band',
    fields: [
      { id: 'setlist', label: 'Setlist', value: { admin: '8 songs · you edit', member: '8 songs · read-only', deputy: '8 songs · read-only' }, later: { deputy: 'After they say yes' } },
      { id: 'rider', label: 'Rider', value: { admin: 'v3 · sent to the venue', member: 'v3 · read-only' } },
      { id: 'ready', label: 'Readiness', value: { admin: '5 of 6 ready' } },
      { id: 'chat', label: 'Gig chat', value: { admin: '12 messages', member: '12 messages' } },
    ],
  },
];

export const FIELDS = SECTIONS.flatMap((s) => s.fields);

export const WHO: Record<Role, { name: string; person: string; line: string }> = {
  admin: { name: 'Admin', person: 'Leo M., who books the gigs', line: 'Runs the deal: the client, the quote, the contract, the deposit and every fee.' },
  member: { name: 'Member', person: 'Sara, who sings', line: 'Gets what she needs to play: times, the address, setlist and rider to read, and her own fee.' },
  deputy: { name: 'Sub', person: 'Ivo M., covering keys', line: 'Gets only the request: when, where, the role and the fee offered. The street address and the setlist arrive once they say yes.' },
};

/** Why a field isn't on this role's phone. */
export function hiddenWhy(f: Field, r: Role) {
  if (f.value[r]) return '';
  return f.value.member && r === 'deputy' ? 'Band only' : 'Admin only';
}

export const countFor = (r: Role) => FIELDS.filter((f) => f.value[r]).length;
