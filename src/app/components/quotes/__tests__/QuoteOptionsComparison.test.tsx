import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { QuotePackageOption } from '@/app/data/quotes';
import { MAX_QUOTE_OPTIONS, QuoteOptionsComparison } from '../QuoteOptionsComparison';

const opt = (id: string, name: string, musicians: number, total: number, extra: Partial<QuotePackageOption> = {}): QuotePackageOption => ({
  id,
  name,
  label: name,
  lineupLabel: `${musicians} Musicians`,
  musiciansCount: musicians,
  instrumentsSummary: `${musicians} Musicians`,
  instrumentsDetail: `${musicians} Musicians`,
  instrumentsText: `${musicians} Musicians`,
  grossFee: total,
  discountPercent: 0,
  discountAmount: 0,
  netSubtotal: total,
  vatRate: 0,
  vatAmount: 0,
  totalWithVat: total,
  depositPercentage: 30,
  depositAmount: Math.round(total * 0.3),
  ...extra,
});

const three = [
  opt('a', 'Quartet', 4, 2000),
  opt('b', 'Quintet', 5, 2250),
  opt('c', 'Sextet', 6, 1800),
];

const renderIt = (options: QuotePackageOption[], over: Partial<React.ComponentProps<typeof QuoteOptionsComparison>> = {}) => {
  const props = {
    options,
    currencySymbol: '$',
    taxCaption: () => null,
    taxRowLabel: null,
    onUpdate: vi.fn(),
    onRemove: vi.fn(),
    onAdd: vi.fn(),
    ...over,
  };
  render(<QuoteOptionsComparison {...props} />);
  return props;
};

describe('QuoteOptionsComparison', () => {
  it('shows A, B and C side by side, each with its final price and how far it is from A', () => {
    renderIt(three);
    const list = screen.getByRole('list', { name: 'Options side by side' });
    const cards = within(list).getAllByTestId('quote-option-card');
    expect(cards.map(c => c.getAttribute('aria-label'))).toEqual(['Option A', 'Option B', 'Option C']);
    expect(cards.map(c => within(c).getByTestId('quote-option-total').textContent)).toEqual(['$2,000', '$2,250', '$1,800']);
    expect(cards.map(c => within(c).getByTestId('quote-option-diff').textContent)).toEqual([
      'Base option',
      '+$250 vs A',
      '−$200 vs A',
    ]);
    expect(screen.getByRole('textbox', { name: 'Option B name' })).toHaveValue('Quintet');
  });

  it('says when an option costs the same as A', () => {
    renderIt([opt('a', 'Duo', 2, 900), opt('b', 'Duo + sax', 3, 900)]);
    expect(screen.getAllByTestId('quote-option-diff')[1]).toHaveTextContent('Same price as A');
  });

  it('shows the comparison as the client reads it: one column per option, lineup, total and deposit', () => {
    renderIt(three, { taxRowLabel: 'Sales tax 8.875%' });
    const table = screen.getByTestId('quote-options-client-preview');
    const headers = within(table).getAllByRole('columnheader').map(h => h.textContent);
    expect(headers).toEqual(['Package Overview', 'Quartet', 'Quintet', 'Sextet']);
    const row = (name: string) =>
      within(within(table).getByRole('rowheader', { name }).closest('tr') as HTMLElement)
        .getAllByRole('cell')
        .map(c => c.textContent);
    expect(row('Band Lineup')).toEqual(['4-piece band', '5-piece band', '6-piece band']);
    expect(row('Total')).toEqual(['$2,000', '$2,250', '$1,800']);
    expect(row('Advance Deposit (30%)')).toEqual(['$600', '$675', '$540']);
    expect(row('Sales tax 8.875%')).toEqual(['$0', '$0', '$0']);
  });

  it('edits an option by its letter', () => {
    const props = renderIt(three);
    fireEvent.change(screen.getByRole('spinbutton', { name: /Gross fee for option C/ }), { target: { value: '2600' } });
    expect(props.onUpdate).toHaveBeenCalledWith('c', { grossFee: 2600 });
    fireEvent.change(screen.getByRole('textbox', { name: 'Option A name' }), { target: { value: 'Acoustic trio' } });
    expect(props.onUpdate).toHaveBeenCalledWith('a', { name: 'Acoustic trio' });
    fireEvent.click(screen.getByRole('button', { name: 'Remove option B' }));
    expect(props.onRemove).toHaveBeenCalledWith('b');
    fireEvent.click(screen.getByRole('button', { name: 'Add option D' }));
    expect(props.onAdd).toHaveBeenCalled();
  });

  it('offers no new option past what the PDF page can hold, and none to remove when only one is left', () => {
    renderIt(['a', 'b', 'c', 'd'].slice(0, MAX_QUOTE_OPTIONS).map((id, i) => opt(id, `Tier ${i + 1}`, 4 + i, 2000 + i * 100)));
    expect(screen.queryByRole('button', { name: /^Add option/ })).toBeNull();
  });

  it('keeps the last option', () => {
    renderIt([opt('a', 'Quartet', 4, 2000)]);
    expect(screen.queryByRole('button', { name: /^Remove option/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add option B' })).toBeEnabled();
  });
});

// Codex audit 12-17 (02 #7): an option below the quote's extras can't be accepted as shown.
describe('QuoteOptionsComparison: an option below the extras', () => {
  it('says so under that option’s fee, and only there', () => {
    renderIt([opt('a', 'Quartet', 4, 2000), opt('b', 'Duo', 2, 300)], { minGrossFee: 500 });
    const field = screen.getByRole('spinbutton', { name: 'Gross fee for option B' });
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert')).toHaveTextContent('At least $500: every option includes the extras on this quote.');
    expect(screen.getByRole('spinbutton', { name: 'Gross fee for option A' }).getAttribute('aria-invalid')).not.toBe('true');
  });
  it('no extras: nothing to say', () => {
    renderIt([opt('a', 'Duo', 2, 300)]);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
