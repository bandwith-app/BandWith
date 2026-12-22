/**
 * "Share this gig": the card for Instagram, Facebook and the rest. Admins
 * decide what is public (title, venue, the public page); members share what
 * the admins made public.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import type { ShareCardData } from '@/lib/shareCard';
import type { PublicGig, PublicGigRead } from '@/lib/publicGig';

const m = vi.hoisted(() => ({
  render: vi.fn(async (_format: string, _card: unknown) => new Blob(['png'], { type: 'image/png' })),
  paint: vi.fn(async () => true),
  shareFile: vi.fn(async (_blob: Blob, _name: string, _opts: unknown) => 'shared' as const),
  download: vi.fn(),
  save: vi.fn(),
  toast: vi.fn(),
}));
vi.mock('@/lib/shareCardRender', () => ({
  renderShareCard: m.render,
  paintShareCard: m.paint,
  shareCardFileName: (title: string, format: string) => `${title.toLowerCase().replace(/\s+/g, '-')}-${format}.png`,
}));
vi.mock('@/lib/nativeFiles', async (orig) => ({ ...(await orig<typeof import('@/lib/nativeFiles')>()), shareFile: m.shareFile, downloadBlobOnWeb: m.download }));
vi.mock('@/lib/publicGig', async (orig) => ({ ...(await orig<typeof import('@/lib/publicGig')>()), savePublicGig: m.save }));
vi.mock('@/lib/appToast', () => ({ showAppToast: m.toast }));

import { ShareGigSheet } from '../ShareGigSheet';

const EVT = '11111111-2222-4333-8444-555555555555';
const CODE = '0123456789abcdef';
const source = { band: 'Velvet Static', title: 'Rooftop Session', date: '2099-12-12', start: '21:00', venue: 'Aurora Rooftop', city: 'Brooklyn' };
const link = (over: Partial<PublicGig> = {}): PublicGig => ({ eventId: EVT, code: CODE, isPublic: false, title: null, showVenue: true, ...over });
const ready = (l: PublicGig | null): PublicGigRead => ({ state: 'ready', link: l });

const clipboard = { writeText: vi.fn(async (_text: string) => undefined) };
beforeEach(() => {
  Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });
  m.save.mockImplementation(async (_id: string, patch: { isPublic?: boolean; title?: string | null; showVenue?: boolean }) =>
    link({ isPublic: !!patch.isPublic, title: patch.title?.trim() || null, showVenue: patch.showVenue !== false }),
  );
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const Harness: React.FC<{ read: PublicGigRead | null; isAdmin?: boolean; eventType?: string }> = ({ read, isAdmin = true, eventType = 'gig' }) => {
  const [state, setState] = React.useState(read);
  return (
    <ShareGigSheet open onClose={() => {}} eventId={EVT} eventType={eventType} source={source} isAdmin={isAdmin} read={state} onLinkChange={(l) => setState(ready(l))} />
  );
};
const lastCard = () => m.render.mock.calls[m.render.mock.calls.length - 1]?.[1] as ShareCardData;
const lastFormat = () => m.render.mock.calls[m.render.mock.calls.length - 1]?.[0];
const sheet = () => screen.getByRole('dialog', { name: /Share this gig/ });

describe('Share this gig: an admin', () => {
  it('sees the card and what is public about the gig: title, venue, public page', async () => {
    render(<Harness read={ready(null)} />);
    await waitFor(() => expect(m.render).toHaveBeenCalled());
    expect(lastCard()).toMatchObject({ title: 'Rooftop Session', band: 'Velvet Static', venue: 'Aurora Rooftop', city: 'Brooklyn', url: 'bandwith.fun' });
    expect(within(sheet()).getByLabelText('Public title')).toBeTruthy();
    expect(within(sheet()).getByRole('switch', { name: 'Show venue' }).getAttribute('aria-checked')).toBe('true');
    expect(within(sheet()).getByRole('switch', { name: 'Public gig' }).getAttribute('aria-checked')).toBe('false');
    expect(within(sheet()).queryByRole('button', { name: 'Copy link' })).toBeNull();
  });

  it('switching Public gig on brings the new link into view (Copy link joins the buttons under it)', async () => {
    const into = vi.fn();
    const was = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = into;
    try {
      render(<Harness read={ready(null)} />);
      // Nothing moves while the sheet opens.
      await waitFor(() => expect(m.render).toHaveBeenCalled());
      expect(into).not.toHaveBeenCalled();
      fireEvent.click(within(sheet()).getByRole('switch', { name: 'Public gig' }));
      const line = await waitFor(() => within(sheet()).getByTestId('public-gig-link'));
      await waitFor(() => expect(into).toHaveBeenCalled());
      expect(into.mock.instances[into.mock.instances.length - 1]).toBe(line);
      expect(into.mock.calls[into.mock.calls.length - 1][0]).toMatchObject({ block: 'nearest' });
    } finally {
      Element.prototype.scrollIntoView = was;
    }
  });

  it('a gig that is public already opens on its card: nothing scrolls', async () => {
    const into = vi.fn();
    const was = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = into;
    try {
      render(<Harness read={ready(link({ isPublic: true }))} />);
      await waitFor(() => expect(within(sheet()).getByTestId('public-gig-link')).toBeTruthy());
      await new Promise((r) => setTimeout(r, 30));
      expect(into).not.toHaveBeenCalled();
    } finally {
      Element.prototype.scrollIntoView = was;
    }
  });

  it('turning the phone on its side while the sheet is open paints the card again (it was left blank, 12-07)', async () => {
    // A closed Duo or a phone turned from upright to its side: the card moves beside its settings,
    // a new canvas, and the pose (closed / flat) does not change.
    const listeners = new Set<() => void>();
    const side = { matches: false };
    const was = window.matchMedia;
    window.matchMedia = ((query: string) => {
      const short = query.includes('max-height: 520px');
      return {
        get matches() { return short ? side.matches : false; },
        media: query,
        onchange: null,
        addEventListener: (_: string, fn: () => void) => { if (short) listeners.add(fn); },
        removeEventListener: (_: string, fn: () => void) => { listeners.delete(fn); },
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => true,
      } as unknown as MediaQueryList;
    }) as typeof window.matchMedia;
    try {
      render(<Harness read={ready(null)} />);
      await waitFor(() => expect(m.paint).toHaveBeenCalled());
      const upright = sheet().querySelector('canvas');
      expect(m.paint.mock.calls.some((c) => (c as unknown[])[0] === upright)).toBe(true);

      side.matches = true;
      React.act(() => listeners.forEach((fn) => fn()));
      const onItsSide = sheet().querySelector('canvas');
      expect(onItsSide).not.toBe(upright);
      await waitFor(() => expect(m.paint.mock.calls.some((c) => (c as unknown[])[0] === onItsSide)).toBe(true));
    } finally {
      window.matchMedia = was;
    }
  });

  it('Story draws the 9:16 card', async () => {
    render(<Harness read={ready(null)} />);
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Story' }));
    await waitFor(() => expect(lastFormat()).toBe('story'));
    expect(sheet().querySelector('canvas')?.getAttribute('data-format')).toBe('story');
  });

  it('switching Public gig on saves it, and the card and the text get the link', async () => {
    render(<Harness read={ready(null)} />);
    fireEvent.click(within(sheet()).getByRole('switch', { name: 'Public gig' }));
    await waitFor(() => expect(m.save).toHaveBeenCalledWith(EVT, expect.objectContaining({ isPublic: true })));
    await waitFor(() => expect(lastCard().url).toBe(`bandwith.fun/g/${CODE}`));
    expect(within(sheet()).getByTestId('public-gig-link').textContent).toBe(`bandwith.fun/g/${CODE}`);

    fireEvent.click(within(sheet()).getByRole('button', { name: 'Share' }));
    await waitFor(() => expect(m.shareFile).toHaveBeenCalled());
    const [, name, opts] = m.shareFile.mock.calls[0] as [Blob, string, { text: string }];
    expect(name).toBe('rooftop-session-feed.png');
    expect(opts.text).toContain(`https://bandwith.fun/g/${CODE}?utm_source=share&utm_campaign=gig`);
    // Instagram drops the text: the link waits in the clipboard for the link sticker.
    expect(clipboard.writeText).toHaveBeenCalledWith(`https://bandwith.fun/g/${CODE}?utm_source=share&utm_campaign=gig`);
  });

  it('with Public gig off the card is shared without any link', async () => {
    render(<Harness read={ready(link())} />);
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Share' }));
    await waitFor(() => expect(m.shareFile).toHaveBeenCalled());
    const [, , opts] = m.shareFile.mock.calls[0] as [Blob, string, { text: string }];
    expect(opts.text).not.toContain('http');
    expect(opts.text).not.toContain(CODE);
    expect(clipboard.writeText).not.toHaveBeenCalled();
    expect(lastCard().url).toBe('bandwith.fun');
  });

  it('a public title changes the headline and is saved when the field is left', async () => {
    render(<Harness read={ready(link({ isPublic: true }))} />);
    const field = within(sheet()).getByLabelText('Public title');
    fireEvent.change(field, { target: { value: 'Velvet Static on the roof' } });
    await waitFor(() => expect(lastCard().title).toBe('Velvet Static on the roof'));
    fireEvent.blur(field);
    await waitFor(() => expect(m.save).toHaveBeenCalledWith(EVT, expect.objectContaining({ title: 'Velvet Static on the roof' })));
  });

  it('Show venue off: the venue leaves the card, the town stays', async () => {
    render(<Harness read={ready(link({ isPublic: true }))} />);
    fireEvent.click(within(sheet()).getByRole('switch', { name: 'Show venue' }));
    await waitFor(() => expect(lastCard().venue).toBe(''));
    expect(lastCard().city).toBe('Brooklyn');
    expect(m.save).toHaveBeenCalledWith(EVT, expect.objectContaining({ showVenue: false }));
  });

  it('a wedding starts with the venue off', async () => {
    render(<Harness read={ready(null)} eventType="wedding" />);
    await waitFor(() => expect(m.render).toHaveBeenCalled());
    expect(lastCard().venue).toBe('');
    expect(within(sheet()).getByRole('switch', { name: 'Show venue' }).getAttribute('aria-checked')).toBe('false');
  });

  it('what was saved wins over the defaults', async () => {
    render(<Harness read={ready(link({ title: 'Our big night', showVenue: false }))} />);
    await waitFor(() => expect(lastCard().title).toBe('Our big night'));
    expect(lastCard().venue).toBe('');
  });

  it('a save that fails says so and leaves the gig as it was', async () => {
    m.save.mockRejectedValueOnce(new Error('offline'));
    render(<Harness read={ready(null)} />);
    fireEvent.click(within(sheet()).getByRole('switch', { name: 'Public gig' }));
    await waitFor(() => expect(m.toast).toHaveBeenCalledWith('Couldn’t save. Try again.', 'error'));
    expect(within(sheet()).getByRole('switch', { name: 'Public gig' }).getAttribute('aria-checked')).toBe('false');
  });

  it('a database without public gigs: the card is shared, there is no public page to switch on', async () => {
    render(<Harness read={{ state: 'unavailable' }} />);
    expect(within(sheet()).queryByRole('switch', { name: 'Public gig' })).toBeNull();
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Share' }));
    await waitFor(() => expect(m.shareFile).toHaveBeenCalled());
    expect(m.save).not.toHaveBeenCalled();
  });

  it('on the web the image can be downloaded, and the link copied once public', async () => {
    render(<Harness read={ready(link({ isPublic: true }))} />);
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Download image' }));
    await waitFor(() => expect(m.download).toHaveBeenCalledWith(expect.any(Blob), 'rooftop-session-feed.png'));
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Copy link' }));
    await waitFor(() => expect(m.toast).toHaveBeenCalledWith('Link copied', 'success'));
  });
});

describe('Share this gig: a member', () => {
  it('shares what the admins made public and cannot change it', async () => {
    render(<Harness isAdmin={false} read={ready(link({ isPublic: true, title: 'Our big night', showVenue: false }))} />);
    await waitFor(() => expect(lastCard().title).toBe('Our big night'));
    expect(lastCard().venue).toBe('');
    expect(within(sheet()).queryByLabelText('Public title')).toBeNull();
    expect(within(sheet()).queryByRole('switch')).toBeNull();
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Share' }));
    await waitFor(() => expect(m.shareFile).toHaveBeenCalled());
    expect(m.save).not.toHaveBeenCalled();
  });
});

// Dec 20 feedback 108: the public title typed before there is a public link
// is saved with the gig, and is there when the sheet opens again.
describe('Share this gig: the public title stays (108)', () => {
  const Reopen: React.FC = () => {
    const [state, setState] = React.useState<PublicGigRead | null>(ready(null));
    const [open, setOpen] = React.useState(true);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>reopen</button>
        <ShareGigSheet open={open} onClose={() => setOpen(false)} eventId={EVT} eventType="gig" source={source} isAdmin read={state} onLinkChange={(l) => setState(ready(l))} />
      </>
    );
  };

  it('typed with no public link, saved on leaving the field, there again on reopening', async () => {
    render(<Reopen />);
    const field = within(sheet()).getByLabelText('Public title');
    fireEvent.change(field, { target: { value: 'Velvet Static on the roof' } });
    fireEvent.blur(field);
    await waitFor(() => expect(m.save).toHaveBeenCalledWith(EVT, expect.objectContaining({ title: 'Velvet Static on the roof' })));
    // The link it made stays private.
    expect(m.save.mock.calls[0][1]).not.toHaveProperty('isPublic', true);
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Share this gig/ })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'reopen' }));
    await waitFor(() => expect((within(sheet()).getByLabelText('Public title') as HTMLInputElement).value).toBe('Velvet Static on the roof'));
  });

  it('closed with the title still in the field: saved too', async () => {
    render(<Reopen />);
    fireEvent.change(within(sheet()).getByLabelText('Public title'), { target: { value: 'Rooftop night' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(m.save).toHaveBeenCalledWith(EVT, expect.objectContaining({ title: 'Rooftop night' })));
  });

  // Review M6: the field's blur started the save and disabled the switch before the tap landed.
  it.each(['Public gig', 'Show venue'])('the first tap on %s after typing the title counts', async (name) => {
    let finish!: () => void;
    m.save.mockImplementationOnce((_id: string, patch: { title?: string }) => new Promise<PublicGig>((r) => { finish = () => r(link({ title: patch.title ?? null })); }));
    render(<Reopen />);
    const field = within(sheet()).getByLabelText('Public title');
    fireEvent.change(field, { target: { value: 'Rooftop night' } });
    fireEvent.blur(field);
    const toggle = within(sheet()).getByRole('switch', { name }) as HTMLButtonElement;
    expect(toggle.disabled).toBe(false);
    fireEvent.click(toggle);
    // Saved after the title, never alongside it.
    await waitFor(() => expect(m.save).toHaveBeenCalledTimes(1));
    finish();
    await waitFor(() => expect(m.save).toHaveBeenCalledTimes(2));
    expect(m.save.mock.calls[1][1]).toMatchObject({ title: 'Rooftop night', ...(name === 'Public gig' ? { isPublic: true } : { showVenue: false }) });
  });
});
