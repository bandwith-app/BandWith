/** A layer back on top: focus never goes to a control scrolled out of a box inside it (the page stays where it was). */
import React, { useRef } from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, screen, waitFor } from '@testing-library/react';
import { useFocusTrap } from '@/lib/focusTrap';

afterEach(cleanup);

const rect = (top: number, height: number) => () => ({ top, bottom: top + height, height, left: 0, right: 300, width: 300, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;

const Layer: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, true);
  return <div ref={ref} aria-label={label}>{children}</div>;
};

/** `at`: where the first button of the inner scroller (100 to 400) is drawn. */
const Page: React.FC<{ above: boolean; at: number }> = ({ above, at }) => (
  <>
    <Layer label="Below">
      <div style={{ overflowY: 'auto' }} ref={(el) => { if (el) el.getBoundingClientRect = rect(100, 300); }}>
        <button type="button" ref={(el) => { if (el) el.getBoundingClientRect = rect(at, 40); }}>First row</button>
      </div>
    </Layer>
    {above && <Layer label="Above"><button type="button">Done</button></Layer>}
  </>
);

const closeAbove = async (at: number) => {
  const view = render(<Page above={false} at={at} />);
  screen.getByLabelText('Below').getBoundingClientRect = rect(0, 700);
  view.rerender(<Page above at={at} />);
  await new Promise((r) => requestAnimationFrame(r));
  screen.getByText('Done').focus();
  view.rerender(<Page above={false} at={at} />);
  return screen.getByLabelText('Below');
};

describe('focus back into a layer', () => {
  it('its first control scrolled out of a box inside it: the layer takes the focus, not the control', async () => {
    const below = await closeAbove(20);
    await waitFor(() => expect(document.activeElement).toBe(below));
  });

  it('in sight in that box: it takes the focus', async () => {
    await closeAbove(120);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByText('First row')));
  });
});
