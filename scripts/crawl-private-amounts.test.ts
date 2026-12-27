/**
 * The crawler reads every screen as a member and calls it critical when a private amount is on it
 * (e2e/crawl/lib/classify.ts). It looked for euros only, and the demo band has been in dollars since
 * 12-10: a leaked "$3,200" passed. Written here with the app's own formatters.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { PRIVATE_AMOUNTS, privacyLeaks } from '../e2e/crawl/lib/classify';
import { money, moneyShort, setActiveCurrency } from '../src/lib/currency';
import { buildSeed } from '../src/lib/demo/seed';

const db = buildSeed();
/** Two past shows whose price is also what four or five of Leo's own fees make. */
const HIS_TOO = [1200, 1500];

describe('the crawler’s private amounts', () => {
  afterEach(() => setActiveCurrency('EUR'));

  it.each(['USD', 'EUR'])('a member’s screen with a private amount in %s is a leak, however the app writes it', (code) => {
    setActiveCurrency(code);
    for (const [n, what] of PRIVATE_AMOUNTS) {
      for (const said of [money(n), money(n, 2), moneyShort(n), moneyShort(n, 'K')]) {
        expect(said).toMatch(code === 'USD' ? /^\$/ : /^€/);
        expect(privacyLeaks(`Hudson Valley Wedding Sat, Jan 2 Band fee ${said} Lineup 5 of 5`), said).toEqual([`${what}: "${said}"`]);
        expect(privacyLeaks(`Paid ${said}.`), said).toHaveLength(1);
      }
    }
  });

  it('what a member may see is not one: their own fee, what their fees add up to, and longer amounts', () => {
    for (const code of ['USD', 'EUR']) {
      setActiveCurrency(code);
      for (const n of [300, 600, 900, 1200, 1500]) for (const said of [money(n), money(n, 2), moneyShort(n)]) expect(privacyLeaks(`Your fee ${said}`), said).toEqual([]);
    }
    expect(privacyLeaks('$2,250 $250.50 $250,000 $13,200 $32,000 $1.35k 250 people, 3,200 plays, ¥250')).toEqual([]);
  });

  it('every price, quote and deposit in the demo is on the list', () => {
    const inDemo = [
      ...db.events.flatMap((e) => [e.fee, e.deposit_amount]),
      ...db.quotes.flatMap((q) => [q.total, q.base_fee]),
      ...db.band_members.map((m) => m.default_fee),
      db.band_members.reduce((sum, m) => sum + Number(m.default_fee), 0),
    ].map(Number).filter((n) => n > 0 && n !== 300 && !HIS_TOO.includes(n));
    const listed = PRIVATE_AMOUNTS.map(([n]) => n);
    expect([...new Set(inDemo)].filter((n) => !listed.includes(n))).toEqual([]);
    expect(listed.filter((n) => !inDemo.includes(n))).toEqual([]);
  });
});
