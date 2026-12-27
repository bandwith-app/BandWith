import { describe, expect, it } from 'vitest';
import {
  MUSICIANS, BAND_FEE, initialMoney, setClientPaid, pay, received, payoutOf, locked, due, dueTotal, paidCount, counted, payoutsTotal, bandFund,
  seesList, turnMeta, sentLine, receivedLine, type MoneyState, type Payout,
} from '../src/ui/demos/money';
import { makeTranslator } from '../src/i18n/translate';
import { SAME } from '../src/i18n/same';
import { it as IT } from '../src/i18n/dict/it';
import { es as ES } from '../src/i18n/dict/es';

const open = () => setClientPaid(initialMoney(), true);

describe('money demo: fees and payouts', () => {
  it('matches the home page card: band fee $2,400, five fees $1,900, Sara $400', () => {
    expect(BAND_FEE).toBe(2400);
    expect(MUSICIANS).toHaveLength(5);
    expect(payoutsTotal()).toBe(1900);
    expect(MUSICIANS.find((m) => m.id === 'sara')?.fee).toBe(400);
    expect(bandFund()).toBe(500);
  });

  // Deputies are not paid out in BandWith: the payouts are the band's members' (audit 12-13, finding 4).
  it('pays out members only: no deputy among the five', () => {
    expect(MUSICIANS.map((m) => m.name)).toEqual(['Leo M.', 'Sara', 'Nico', 'Tom', 'Lena P.']);
    expect(JSON.stringify(MUSICIANS)).not.toMatch(/Ivo|[Dd]eputy/);
  });

  // Migration 221: the shares wait for the client's money.
  it('keeps the musicians waiting until the client has paid in full: nobody can be marked as sent', () => {
    const s = initialMoney();
    expect(locked(s)).toBe(true);
    expect(pay(s, 'sara')).toBe(s);
    expect(locked(open())).toBe(false);
    expect(payoutOf(pay(open(), 'sara'), 'sara')).toBe('sent');
  });

  it('Mark as sent is Sent, and Received only when the musician taps Received', () => {
    let s = pay(open(), 'sara');
    expect(payoutOf(s, 'sara')).toBe('sent');
    expect(paidCount(s)).toBe(0); // sent is not received
    expect(counted(s)).toBe('MUSICIANS · 1 SENT · 0 RECEIVED OF 5');
    expect(dueTotal(s)).toBe(1500);
    expect(due(s).map((m) => m.id)).toEqual(['leo', 'nico', 'tom', 'lena']);
    expect(pay(s, 'sara')).toBe(s); // already sent
    expect(received(s, 'nico')).toBe(s); // nothing was sent to Nico
    s = received(s, 'sara');
    expect(payoutOf(s, 'sara')).toBe('paid');
    expect(paidCount(s)).toBe(1);
    expect(counted(s)).toBe('MUSICIANS · 1 RECEIVED OF 5');
    expect(received(s, 'sara')).toBe(s);
  });

  it('never puts the band fee or other fees on Sara’s phone', () => {
    const s = { ...received(pay(open(), 'sara'), 'sara'), role: 'member' as const };
    const shown = seesList(s).filter((x) => x.yes).map((x) => x.v).join(' ');
    expect(shown).toContain('$400');
    expect(shown).toContain('Received');
    expect(shown).not.toMatch(/2,400|1,900|\$500|\$480|\$420|\$180/);
    // Whether the client has paid is the admins' business.
    expect(seesList(s).find((x) => x.what === 'Whether the client has paid')?.yes).toBe(false);
  });

  // Every line the log can write, whatever the order of taps: each of the 3^5 states of the
  // five payouts, and from each one Mark as sent or Received on any musician.
  const lines = () => {
    const out = new Set<string>();
    const states: Payout[] = ['due', 'sent', 'paid'];
    for (let n = 0; n < 3 ** MUSICIANS.length; n++) {
      const s: MoneyState = { role: 'admin', clientPaid: true, pay: Object.fromEntries(MUSICIANS.map((m, i) => [m.id, states[Math.floor(n / 3 ** i) % 3]])) };
      for (const m of MUSICIANS) {
        const sent = pay(s, m.id);
        if (sent !== s) out.add(sentLine(m, dueTotal(sent)));
        if (received(s, m.id) !== s) out.add(receivedLine(m));
      }
    }
    return [...out];
  };

  it('writes one line per tap: Sent and what is still due, then Received', () => {
    const [leo, sara] = MUSICIANS;
    expect(sentLine(leo, 1420)).toBe('Leo M. · Sent · <b>$1,420</b> still due');
    expect(sentLine(sara, 0)).toBe('Sara · Sent · <b>nothing left to pay</b> · the gig leaves Your turn on Home');
    expect(receivedLine(sara)).toBe('Sara · <b>Received</b>');
    expect(lines().length).toBeGreaterThan(50);
  });

  for (const [lang, dict] of [['it', IT], ['es', ES]] as const) {
    it(`${lang}: the line under the admin's turn is translated, before and after the client pays`, () => {
      const t = makeTranslator(lang, dict, SAME);
      for (const s of [initialMoney(), open(), pay(open(), 'leo')]) expect(t.text(turnMeta(s)) ?? turnMeta(s)).not.toMatch(/Wedding|Nov/);
    });
    it(`${lang}: every line of the log is translated, in any order of taps`, () => {
      const t = makeTranslator(lang, dict, SAME);
      const missing = lines().filter((l) => t.html(l) == null);
      expect(missing).toEqual([]);
      // The amount is written the language's way, and no English is left.
      const out = t.html(sentLine(MUSICIANS[0], 1420))!;
      expect(out).toContain(lang === 'it' ? '<b>1.420 $</b>' : '<b>1420 $</b>');
      expect(lines().map((l) => t.html(l)!).join(' ')).not.toMatch(/\bSent\b|still due|Received|nothing left/);
    });
  }
});
