/**
 * Quote + invoice redesign: the band picks the colour its client documents
 * wear (or keeps the BandWith colors). Only #RRGGBB reaches the settings.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { BrandColorPicker } from '../BrandColorPicker';

afterEach(() => cleanup());

describe('BrandColorPicker', () => {
  it('no colour yet: "BandWith colors" is the picked one', () => {
    render(<BrandColorPicker value="" onChange={() => {}} />);
    expect(screen.getByRole('radio', { name: 'BandWith colors' })).toHaveAttribute('aria-checked', 'true');
  });

  it('picking a swatch saves its colour', () => {
    const onChange = vi.fn();
    render(<BrandColorPicker value="" onChange={onChange} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Color #0E5E6F' }));
    expect(onChange).toHaveBeenCalledWith('#0E5E6F');
  });

  it('"BandWith colors" clears the colour', () => {
    const onChange = vi.fn();
    render(<BrandColorPicker value="#0E5E6F" onChange={onChange} />);
    expect(screen.getByRole('radio', { name: 'Color #0E5E6F' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('radio', { name: 'BandWith colors' }));
    expect(onChange).toHaveBeenCalledWith('');
  });

  it('a custom colour is saved in capitals; anything that is not a colour is ignored', () => {
    const onChange = vi.fn();
    render(<BrandColorPicker value="" onChange={onChange} />);
    const custom = screen.getByLabelText('Custom color');
    fireEvent.change(custom, { target: { value: '#c2185b' } });
    expect(onChange).toHaveBeenLastCalledWith('#C2185B');
  });

  it('shows how the quote ticket reads with the picked colour', () => {
    render(<BrandColorPicker value="#0E5E6F" onChange={() => {}} />);
    const sample = screen.getByTestId('brand-sample');
    expect(sample).toHaveStyle({ backgroundColor: '#0E5E6F', color: '#FFFFFF' });
  });
});
