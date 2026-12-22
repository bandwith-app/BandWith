/**
 * Urgent 12-20, cases 70, 71 and 73 (the gig's fee, lineup and title edits).
 * #70: a musician added in Edit lineup changed what the client pays
 *      ($1,500 → $1,800), even after the client accepted a price. The price
 *      stays; the band's share changes (Edit fee changes the price).
 * #71: a total of $0 said "Event updated!" and brought the old fee back.
 * #73: a gig with no start time: a title edit saved 20:00 (and the server
 *      asked every yes again); 8 PM picked by hand could not be saved.
 * Made-up band (New York).
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('@/app/components/ui/DatePicker', async (orig) => ({
  ...(await orig<typeof import('@/app/components/ui/DatePicker')>()),
  DatePicker: ({ id, value, onChange }: { id?: string; value?: string; onChange: (d: string) => void }) => (
    <input id={id} data-testid={id} value={value || ''} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock('@/app/components/ui/TimePicker', () => ({
  TimePicker: ({ id, value, onChange }: { id?: string; value?: string; onChange: (d: string) => void }) => (
    <input id={id} data-testid={id} value={value || ''} onChange={(e) => onChange(e.target.value)} />
  ),
}));
const roster = [
  { user_id: 'u1', role: 'admin', profile: { full_name: 'Leo M.' } },
  { user_id: 'u2', role: 'member', profile: { full_name: 'Marta C.' } },
  { user_id: 'u5', role: 'member', default_fee: 300, profile: { full_name: 'Sam O.' } },
];
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ bands: [], selectedBand: { id: 'b1', members: roster }, isAdmin: true }) }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(async () => ({ data: null, error: null })),
}));

import { OverviewEditSheets } from '../OverviewEditSheets';
import fr from '@/lib/i18n/locales/fr';
import it_ from '@/lib/i18n/locales/it';
import es from '@/lib/i18n/locales/es';
import de from '@/lib/i18n/locales/de';
import pt from '@/lib/i18n/locales/pt';

const gig = {
  id: 'g1', eventId: 'g1', band_id: 'b1', title: 'Hudson Valley Wedding', status: 'CONFIRMED', eventType: 'wedding',
  date: '2099-06-06', time: '17:00', timeSet: true, location: 'Glenwood Manor', price: '1500', members: [], color: '',
  paymentStatus: 'pending',
} as any;
// Two musicians at $250: the band keeps $1,000 of the $1,500.
const lineup = [
  { userId: 'u1', name: 'Leo M.', initials: 'LM', role: 'Lead vocals', status: 'confirmed', fee: 250 },
  { userId: 'u2', name: 'Marta C.', initials: 'MC', role: 'Drums', status: 'confirmed', fee: 250 },
] as any;

const api = () => ({ saveFields: vi.fn(async () => null), saveFees: vi.fn(async () => null), saveLineup: vi.fn(async () => null), saveTasks: vi.fn(), moveDateOnly: vi.fn() });
/** The amount on the row of a label in the lineup sheet's footer. */
const row = (label: string) => screen.getAllByText(label).slice(-1)[0].parentElement?.textContent ?? '';
const save = () => screen.getAllByRole('button', { name: 'Save' }).slice(-1)[0] as HTMLButtonElement;
const open = (card: 'lineup' | 'fee' | 'event', event = gig, extra: Record<string, unknown> = {}) => {
  const a = api();
  render(<OverviewEditSheets card={card} onClose={() => {}} event={event} kind="gig" api={a as any} lineup={lineup} tasks={[]} currentUserId="u1" {...extra} />);
  return a;
};

describe('#70 Edit lineup keeps what the client pays', () => {
  it('a $300 musician added: the gig stays $1,500, the band’s share goes down', () => {
    const a = open('lineup', gig, { agreed: { total: 1500, currency: 'USD', ref: 'BW-2026-0042' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sam O.' }));
    expect(row('Gig fee')).toMatch(/1,500/);
    expect(row('Extra band fee / services')).toMatch(/700/);
    fireEvent.click(save());
    expect(a.saveLineup).toHaveBeenCalledTimes(1);
    const [wanted, eventPatch] = a.saveLineup.mock.calls[0] as unknown as [Array<{ user_id: string; fee: number }>, Record<string, unknown> | null];
    expect(wanted.find((r) => r.user_id === 'u5')?.fee).toBe(300);
    expect(eventPatch).toBeNull();
  });

  it('a musician taken off: the gig stays $1,500', () => {
    const a = open('lineup');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marta C.' }));
    expect(row('Gig fee')).toMatch(/1,500/);
    fireEvent.click(save());
    expect((a.saveLineup.mock.calls[0] as unknown[])[1]).toBeNull();
  });

  it('the musicians cost more than the gig: says so, and the price still stays', () => {
    const a = open('lineup', { ...gig, price: '600' });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sam O.' }));
    expect(screen.getByText('The musicians cost more than the gig fee. To change what the client pays, use Edit fee.')).toBeTruthy();
    fireEvent.click(save());
    expect((a.saveLineup.mock.calls[0] as unknown[])[1]).toBeNull();
  });
});

describe('#71 a total of $0 is saved as $0', () => {
  it('Edit fee: every fee and the extra at 0', () => {
    const a = open('fee');
    fireEvent.change(screen.getByLabelText('Fee for Leo M.'), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('Fee for Marta C.'), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('Extra band fee / services'), { target: { value: '0' } });
    fireEvent.click(save());
    expect(a.saveFees).toHaveBeenCalledTimes(1);
    expect(a.saveFees).toHaveBeenCalledWith({ fee: 0 }, expect.objectContaining({ members: [expect.objectContaining({ expected: 250, fee: 0 }), expect.objectContaining({ expected: 250, fee: 0 })] }));
  });

  it('Edit fee: the extra alone back to 0 on a gig with no musicians’ fees', () => {
    const a = open('fee', { ...gig, price: '900' }, { lineup: lineup.map((m: object) => ({ ...m, fee: 0 })) });
    fireEvent.change(screen.getByLabelText('Extra band fee / services'), { target: { value: '' } });
    fireEvent.click(save());
    expect(a.saveFees).toHaveBeenCalledWith({ fee: 0 }, expect.objectContaining({ expectedFee: 900 }));
  });
});

describe('#73 a gig with no start time: a title edit changes only the title', () => {
  const noTime = { ...gig, time: '19:00', timeSet: false };

  it('the start time stays empty and only the title is written', () => {
    const a = open('event', noTime);
    expect((screen.getByTestId('ovw-start') as HTMLInputElement).value).toBe('');
    fireEvent.change(screen.getByLabelText('Event title'), { target: { value: 'Hudson Valley Wedding (Saturday)' } });
    expect(screen.queryByText(/asked again/i)).toBeNull();
    fireEvent.click(save());
    expect(a.saveFields).toHaveBeenCalledWith({ title: 'Hudson Valley Wedding (Saturday)' }, expect.anything());
  });

  it('8 PM picked by hand can be saved', () => {
    const a = open('event', noTime);
    fireEvent.change(screen.getByTestId('ovw-start'), { target: { value: '20:00' } });
    expect(save().disabled).toBe(false);
    fireEvent.click(save());
    expect(a.saveFields).toHaveBeenCalledWith({ start_time: '20:00' }, expect.anything());
  });
});

// Review of 15f6cebd9 (HIGH): the lineup can cost more than the gig fee (#70
// keeps the fee). Edit fee then opened on the musicians' total ($1,300), dirty,
// and Save wrote it: the client price went up by itself.
describe('#70 Edit fee opens on the saved fee when the musicians cost more', () => {
  const over = [
    { userId: 'u1', name: 'Leo M.', initials: 'LM', role: 'Lead vocals', status: 'confirmed', fee: 650 },
    { userId: 'u2', name: 'Marta C.', initials: 'MC', role: 'Drums', status: 'confirmed', fee: 650 },
  ] as any;

  it('shows $1,000, is not dirty, and writes nothing', () => {
    const a = open('fee', { ...gig, price: '1000' }, { lineup: over, agreed: { total: 1000, currency: 'USD', ref: 'BW-2026-0042' } });
    expect(row('Total estimate')).toMatch(/1,000/);
    expect(screen.queryByLabelText('Why it differs (required)')).toBeNull();
    expect(save().disabled).toBe(true);
    fireEvent.click(save());
    expect(a.saveFees).not.toHaveBeenCalled();
    expect(a.saveLineup).not.toHaveBeenCalled();
  });

  // Second review of 25417754a (MEDIUM 1): an edit moves the price only by
  // what changed; the shortfall the lineup already had stays (it was reset to
  // musicians + extra: $1,250 for Leo $50 lower).
  it('Leo $50 lower: the gig goes from $1,000 to $950', () => {
    const a = open('fee', { ...gig, price: '1000' }, { lineup: over });
    fireEvent.change(screen.getByLabelText('Fee for Leo M.'), { target: { value: '600' } });
    expect(row('Total estimate')).toMatch(/950/);
    fireEvent.click(save());
    expect((a.saveFees.mock.calls[0] as unknown[])[0]).toEqual({ fee: 950 });
  });

  it('$200 of extra: the gig goes from $1,000 to $1,200', () => {
    const a = open('fee', { ...gig, price: '1000' }, { lineup: over });
    fireEvent.change(screen.getByLabelText('Extra band fee / services'), { target: { value: '200' } });
    expect(row('Total estimate')).toMatch(/1,200/);
    fireEvent.click(save());
    // The fee the sheet loaded goes along: the save is refused if it changed (12-20 #118(b)).
    expect(a.saveFees).toHaveBeenCalledWith({ fee: 1200 }, expect.objectContaining({ expectedFee: 1000 }));
  });

  // Third review of 5363f52c3 (LOW 3): inside Edit fee, its own line (not
  // "use Edit fee").
  it('says the musicians cost more than the gig fee, and stops saying it once they don’t', () => {
    open('fee', { ...gig, price: '1000' }, { lineup: over });
    const line = 'The musicians cost more than the gig fee. The client’s price moves only by what you change.';
    expect(screen.getByText(line)).toBeTruthy();
    expect(screen.queryByText(/use Edit fee/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Extra band fee / services'), { target: { value: '300' } });
    expect(screen.queryByText(line)).toBeNull();
  });

  it('a gig whose musicians fit keeps the old sum: Leo $50 lower, $50 less', () => {
    const a = open('fee', { ...gig, price: '1600' }, { lineup: over });
    fireEvent.change(screen.getByLabelText('Fee for Leo M.'), { target: { value: '600' } });
    fireEvent.click(save());
    expect((a.saveFees.mock.calls[0] as unknown[])[0]).toEqual({ fee: 1550 });
  });
});

// Review of 15f6cebd9 (LOW 3): French speaks "tu" to the user, as its "Edit fee" key does.
it('the new French line uses the tu form', () => {
  const line = (fr as Record<string, string>)['The musicians cost more than the gig fee. To change what the client pays, use Edit fee.'];
  expect(line).toContain(`utilise ${(fr as Record<string, string>)['Edit fee']}`);
  expect(line).not.toMatch(/utilisez/);
});

// Third review of 5363f52c3 (LOW 3): Edit fee's own line, in every language, French with tu.
it('Edit fee’s shortfall line is translated, French with tu', () => {
  const key = 'The musicians cost more than the gig fee. The client’s price moves only by what you change.';
  for (const [lang, dict] of Object.entries({ it: it_, es, fr, de, pt })) expect((dict as Record<string, string>)[key], lang).toBeTruthy();
  const line = (fr as Record<string, string>)[key];
  expect(line).toMatch(/\b(tu|ce que tu)\b/);
  expect(line).not.toMatch(/\bvous\b|changez|modifiez/);
});

// Fifth review: Italian says "gig", never "concerto".
it('the Italian shortfall lines say gig', () => {
  for (const key of [
    'The musicians cost more than the gig fee. To change what the client pays, use Edit fee.',
    'The musicians cost more than the gig fee. The client’s price moves only by what you change.',
  ]) {
    expect((it_ as Record<string, string>)[key]).toMatch(/\bgig\b/);
    expect((it_ as Record<string, string>)[key]).not.toMatch(/concert/i);
  }
});
