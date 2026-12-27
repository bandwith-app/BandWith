import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Selector } from '@/app/components/bw/Form';

// Its spoken name says "Spring gala · Mar 3": the words in sight read as "Spring galaMar 3" (axe, label-content-name-mismatch).
it('a chip in whole words: its name and its date are read as two words', () => {
  render(
    <Selector whole end="Mar 3" ariaLabel="Spring gala · Mar 3" onClick={() => {}}>
      Spring gala
    </Selector>,
  );
  expect(screen.getByRole('button', { name: 'Spring gala · Mar 3' }).textContent).toBe('Spring gala Mar 3');
});
