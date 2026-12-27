// Local development only: /contract.html?t=demo (`&state=signed|updating|called_off`) shows the page without a
// database. The demo band's own contract (src/lib/demo/seed.ts): same client, same day, same amounts.
import type { ContractView } from '../contract';
import { springGalaDay } from '../lib/demo/springGala';

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

export function demoContract(state: string): ContractView {
  const view: ContractView = {
    title: 'Spring gala agreement',
    status: 'viewed',
    band_name: 'Velvet Static',
    client_name: 'Northwind Conferences',
    event_name: 'Spring gala',
    event_date: springGalaDay(),
    expires_at: ago(-14).slice(0, 10),
    content: 'Fee & payment: the fee is $4,700. A $1,410 deposit confirms the date; the balance is due on the night.\nVenue: Liberty Hall, Jersey City, NJ.',
    sent_at: ago(3),
    signed_at: null,
    updated_at: ago(3),
    stage_units: 'imperial',
  };
  if (state === 'updating') return { updating: true, title: view.title, band_name: view.band_name };
  if (state === 'called_off') return { ...view, called_off: true };
  return state === 'signed' ? { ...view, status: 'signed', signed_at: ago(1) } : view;
}
