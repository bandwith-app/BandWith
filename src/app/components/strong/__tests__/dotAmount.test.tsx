import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { formatQuoteMoney } from '@/lib/services/quoteMath';
import { currencySymbol } from '@/lib/currency';
import { DotAmount } from '../DotAmount';

afterEach(cleanup);

describe('an amount in dots', () => {
  it('every way the app writes dollars, euros, pounds and francs has its dots', () => {
    for (const code of ['USD', 'EUR', 'GBP', 'CHF'])
      for (const locale of ['en-US', 'it-IT', 'es-ES', 'fr-FR', 'de-DE', 'pt-BR']) {
        const text = formatQuoteMoney(1234567.5, currencySymbol(code), locale);
        render(<DotAmount text={text} size={64} className="plain" />);
        expect(screen.getByRole('img').getAttribute('aria-label'), `${code} ${locale}`).toBe(text);
        cleanup();
      }
  });

  it('a sign with no dots is written in letters, never left as a hole', () => {
    const { container } = render(<DotAmount text="¥10,040" size={64} className="plain" />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(container.querySelector('.plain')!.textContent).toBe('¥10,040');
  });

  it('as wide as its place at most: a long amount shrinks, whole', () => {
    render(<DotAmount text="1.234.567,50 €" size={64} />);
    const svg = screen.getByRole('img');
    expect(svg.style.maxWidth).toBe('100%');
    expect(svg.style.height).toBe('auto');
  });

  it('the thin space of French is narrow, not a missing digit', () => {
    const width = (text: string) => {
      render(<DotAmount text={text} size={64} />);
      const w = Number(screen.getByRole('img').getAttribute('width'));
      cleanup();
      return w;
    };
    expect(width('$10\u202f040')).toBeLessThanOrEqual(width('$10,040'));
  });
});
