/** Point 10: the step after saving an edited quote (shareStepAfterEdit). */
import { describe, it, expect } from 'vitest';
import { shareStepAfterEdit } from '../quoteUpdateStep';

describe('shareStepAfterEdit', () => {
  it('a new version on a page the client has: the update sheet, sending by itself only on Send to client', () => {
    expect(shareStepAfterEdit(undefined, { data: 3, previous: 2, error: null })).toEqual({ kind: 'updated', autoSend: false });
    expect(shareStepAfterEdit({ share: true, send: true }, { data: 3, previous: 2, error: null })).toEqual({ kind: 'updated', autoSend: true });
  });
  it('nothing new for the client and nothing asked: no sheet; asked: a first-send sheet', () => {
    expect(shareStepAfterEdit({}, { data: 2, previous: 2, error: null })).toBeNull();
    expect(shareStepAfterEdit({ share: true }, { data: 2, previous: 2, error: null })).toEqual({ kind: 'sent', autoSend: false });
  });
  it('a draft (no sent link): the share sheet only when asked, as a first send', () => {
    expect(shareStepAfterEdit({}, { data: null, error: null })).toBeNull();
    expect(shareStepAfterEdit({ share: true, send: true }, { data: null, error: null })).toEqual({ kind: 'sent', autoSend: true });
  });
  it('a new client: a first send to them, when asked', () => {
    expect(shareStepAfterEdit({ share: true }, { data: null, error: null, newRecipient: true })).toEqual({ kind: 'sent', autoSend: false });
    expect(shareStepAfterEdit({}, { data: null, error: null, newRecipient: true })).toBeNull();
  });
  it('the publish failed on a sent link: asked, the sheet publishes it as an update', () => {
    expect(shareStepAfterEdit({ share: true }, { data: null, error: new Error('x'), previous: 2 })).toEqual({ kind: 'updated', autoSend: false });
    expect(shareStepAfterEdit({}, { data: null, error: new Error('x'), previous: 2 })).toBeNull();
  });
});
