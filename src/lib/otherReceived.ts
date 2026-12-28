/** What a client paid besides the deposit is written only on the balance they were sent. No imports: the demo reads it too. */
import type { ClientBalance } from '@/quote/types';

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const roundCents = (n: number) => Math.round(n * 100) / 100;

/**
 * The other payments a balance already on the client's page counted (not
 * the deposit), to start the next request from. Balances from 185 on keep
 * them as `other`; older ones only have the "Already paid" line, in the
 * page's language. The deposit received since then is not one of them.
 */
export function previousOtherReceived(prev: Partial<Pick<ClientBalance, 'other' | 'received'>> | null | undefined, _lang?: string): number {
  if (!prev) return 0;
  if (typeof prev.other === 'number' && Number.isFinite(prev.other)) return roundCents(Math.max(0, prev.other));
  const lines = Array.isArray(prev.received) ? prev.received : [];
  // Read in every language, not through the dictionary: reopened before the
  // page's language has loaded, "Acconto ricevuto" was not the deposit and
  // was counted again as another payment (review of #293).
  const line =
    lines.find((r) => LEGACY_ALREADY_PAID.has(String(r?.label ?? ''))) ??
    (lines.length === 2 ? lines[1] : lines.length === 1 && !LEGACY_DEPOSIT_RECEIVED.has(String(lines[0]?.label ?? '')) ? lines[0] : null);
  return line ? roundCents(Math.max(0, num(line.amount))) : 0;
}

/**
 * The two lines balances before 185 wrote, in each of the page's languages
 * (frozen: those balances don't change; the i18n test checks them against
 * the dictionaries).
 */
export const LEGACY_DEPOSIT_RECEIVED = new Set([
  'Deposit received',
  'Acconto ricevuto',
  'Anticipo recibido',
  'Acompte reçu',
  'Anzahlung erhalten',
  'Sinal recebido',
]);
export const LEGACY_ALREADY_PAID = new Set(['Already paid', 'Già pagato', 'Ya pagado', 'Déjà payé', 'Bereits bezahlt', 'Já pago']);
