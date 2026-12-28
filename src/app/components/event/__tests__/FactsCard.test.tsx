import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FactsCard } from '../ForBand';

describe('FactsCard', () => {
  // On a phone "Parking and entrance" was cut beside a 20-character value.
  it('puts a value under its label when the two don’t fit one line', () => {
    render(<FactsCard rows={[{ key: 'a', label: 'Parking and entrance', value: 'Stage door on 3rd St' }, { key: 'b', label: 'You play', value: '3 sets · 45 min each' }]} />);
    expect(screen.getByText('Parking and entrance').parentElement).toHaveClass('flex-col');
    expect(screen.getByText('You play').parentElement).not.toHaveClass('flex-col');
  });
});
