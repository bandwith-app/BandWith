type DemoDB = Record<string, Record<string, unknown>[]>;

/**
 * Block 7 (cases 180, 186): one gig abroad, saved in euros, for the specs that
 * check money in another currency is never added to the dollar totals. The
 * demo itself stays in the New York area and in dollars, so the gig is added
 * here: a copy of Summer Fest Opening (completed, paid, musicians paid).
 */
export const ABROAD_TITLE = 'Festival Lyon';

export function addGigAbroad(db: DemoDB): void {
  const fest = db.events.find((e) => e.title === 'Summer Fest Opening')!;
  const id = 'e2e00000-0000-4000-8000-0000000a0180';
  const paidOn = String(fest.paid_on ?? fest.event_date);
  db.events.push({
    ...fest, id, title: ABROAD_TITLE, client_name: ABROAD_TITLE, venue_name: 'Riverside Stage', venue_city: 'Lyon', venue_country: 'France',
    currency: 'EUR', fee: 2100, price: 2100, payment_status: 'paid', deposit_paid: false, deposit_paid_on: null,
  });
  db.event_members
    .filter((m) => m.event_id === fest.id)
    .forEach((m, i) => db.event_members.push({
      ...m, id: `e2e00000-0000-4000-8000-0000000b${String(180 + i).padStart(4, '0')}`, event_id: id,
      paid_at: `${paidOn}T15:00:00.000Z`, paid_method: 'zelle', paid_on: paidOn, paid_note: null,
    }));
}
