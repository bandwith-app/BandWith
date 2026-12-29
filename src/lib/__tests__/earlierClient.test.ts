// Review of join-2-1, 7: any shared word made two clients one person ("Mr. Smith" to "Mr. Jones"), so no warning.
import { describe, it, expect, beforeEach } from 'vitest';
import { earlierClient, rememberEarlierClient } from '../earlierClient';

beforeEach(() => localStorage.clear());
const told = (was: string, now: string) => {
  rememberEarlierClient('q1', 'tok', was, now);
  return earlierClient('q1', 'tok', now);
};

describe('who else has the link', () => {
  it.each([
    ['Mr. Smith', 'Mr. Jones'],
    ['Mrs Carter', 'Mrs Lopez'],
    ['Sig. Rossi', 'Sig. Bianchi'],
    ['Sig.ra Verdi', 'Sig.ra Neri'],
    ['Dr. Kim', 'Dr. Patel'],
    ['The Rusty Nail', 'The Blue Note'],
    ['La Cantina', 'La Terraza'],
    ['El Toro', 'El Faro'],
    ['Le Jardin', 'Le Marais'],
    ['Die Kantine', 'Die Scheune'],
    ['Hotel Aurora', 'Hotel Bellevue'],
    ['Smith wedding', 'Jones wedding'],
    ['The Night Owls band', 'The Lindy band'],
  ])('%s is not %s', (was, now) => {
    expect(told(was, now)).toBe(was);
  });

  it.each([
    ['Emma Cartr', 'Emma Carter'],
    ['Smith', 'Mr. Smith'],
    ['Rusty Nail', 'The Rusty Nail'],
    ['Hotel Aurora', 'Aurora'],
  ])('%s and %s: the same one, fixed', (was, now) => {
    expect(told(was, now)).toBeNull();
  });

  it('a name of nothing but such words is still a name', () => {
    expect(told('The Band', 'Emma Carter')).toBe('The Band');
    localStorage.clear();
    expect(told('Client', 'Emma Carter')).toBeNull();
  });
});
