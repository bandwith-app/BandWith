import { describe, expect, it } from 'vitest';
import { editOnTop, editedFieldsOf, putEditBack } from '../quoteEditCopy';

// An edit put back over the quote as it is saved now. Made-up client (New York).
const opened = { status: 'SENT' as const, clientName: 'Maya Chen', clientPhone: '2125550134', baseFee: 2400, guestCount: 120, venueName: 'The Loft, Brooklyn' };
const copy = (...changed: string[]) => ({ changed, opened: editedFieldsOf(opened as never) });

describe('text is compared as text, only numbers as numbers', () => {
  it('a phone corrected by a leading zero is a change', () => {
    const typed = { ...opened, clientPhone: '02125550134' };
    expect(editOnTop(opened as never, typed as never, opened as never, copy('clientPhone')).quote.clientPhone).toBe('02125550134');
    // Corrected by someone else meanwhile: theirs stays, and what was typed here is shown.
    const back = putEditBack({ ...opened, clientPhone: '02125550134' } as never, { ...opened, clientPhone: '12125550134' } as never, copy('clientPhone'));
    expect(back.theirs).toEqual(['client']);
    expect(back.shown).toEqual([{ part: 'client', typed: { clientPhone: '12125550134' } }]);
  });

  it('an amount written another way is the same amount', () => {
    const back = putEditBack({ ...opened, baseFee: '2400.00', guestCount: '120' } as never, opened as never, copy());
    expect(back.theirs).toEqual([]);
  });
});

describe('the client answered since the editor opened', () => {
  const typed = { ...opened, baseFee: 2600 };
  it('accepted or declined: asked, though no part of the quote moved', () => {
    for (const status of ['ACCEPTED', 'DECLINED'] as const) {
      expect(editOnTop({ ...opened, status } as never, typed as never, opened as never, copy('baseFee'))).toMatchObject({ ask: true, parts: false, answered: status, quote: { baseFee: 2600, status } });
    }
  });
  it('seen already, opened so, or only opened by the client: not asked', () => {
    const accepted = { ...opened, status: 'ACCEPTED' as const };
    expect(editOnTop(accepted as never, typed as never, opened as never, copy('baseFee'), accepted as never).ask).toBe(false);
    expect(editOnTop(accepted as never, typed as never, accepted as never, copy('baseFee')).ask).toBe(false);
    expect(editOnTop({ ...opened, status: 'VIEWED' } as never, typed as never, opened as never, copy('baseFee')).ask).toBe(false);
  });
  it('only the band’s own notes changed: nothing the client accepted moves, so nothing is asked', () => {
    const notes = editOnTop({ ...opened, status: 'ACCEPTED' } as never, { ...opened, internalNotes: 'Load in from Water Street' } as never, opened as never, copy('internalNotes'));
    expect(notes).toMatchObject({ ask: false, quote: { internalNotes: 'Load in from Water Street' } });
  });
});
