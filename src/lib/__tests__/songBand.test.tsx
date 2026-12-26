/** A song open while another band is: its page asks its own band, never the open one. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';

const open = vi.hoisted(() => ({
  bands: [
    { id: 'a', user_role: 'member', members: [{ user_id: 'me', instrument: 'Bass' }] },
    { id: 'b', user_role: 'admin', members: [{ user_id: 'me', instrument: 'Vocals' }] },
  ],
  selectedBand: { id: 'a', user_role: 'member', members: [{ user_id: 'me', instrument: 'Bass' }] },
  isAdmin: false,
}));
const me = vi.hoisted(() => ({ user: { id: 'me' }, profile: { instrument: null as string | null } }));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => open }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => me }));
import { SongBandScope, useBandOf, useMyInstrument, useOnlyMine, useSongBand } from '../songBand';

const Seen: React.FC = () => {
  const b = useSongBand();
  return <p>{`${b?.selectedBand?.members[0]?.instrument ?? 'nobody'} ${b?.isAdmin ? 'admin' : 'member'}`}</p>;
};
const Page: React.FC<{ band?: string; isAdmin?: boolean }> = ({ band, isAdmin = false }) => (
  <SongBandScope band={useBandOf(band, isAdmin)}>
    <Seen />
  </SongBandScope>
);
afterEach(cleanup);

describe('the band of the song on screen', () => {
  it.each([
    ['the open one', <Page key="a" band="a" />, 'Bass member'],
    ['another band of mine', <Page key="b" band="b" />, 'Vocals admin'],
    ['another band, whatever the caller thinks', <Page key="b2" band="b" isAdmin={false} />, 'Vocals admin'],
    ['one with no membership (my own songs): the caller’s word, and nobody of the open band', <Page key="p" band="mine" isAdmin />, 'nobody admin'],
    ['a song that doesn’t say', <Page key="n" />, 'Bass member'],
    ['outside a song’s page', <Seen key="o" />, 'Bass member'],
  ])('%s', (_what, ui, expected) => {
    expect(render(ui).container.textContent).toBe(expected);
  });

  it('a private song is all mine: nobody else in it, no band named, also over the open band', () => {
    const Mine: React.FC = () => <p>{`${useOnlyMine()} ${useSongBand()?.selectedBand?.members.length ?? 0} ${useSongBand()?.isAdmin}`}</p>;
    const Private: React.FC<{ mine?: boolean }> = ({ mine }) => (
      <SongBandScope band={useBandOf('a', false, mine)}>
        <Mine />
      </SongBandScope>
    );
    expect(render(<Private mine />).container.textContent).toBe('true 0 true');
    expect(render(<Private />).container.textContent).toBe('false 1 false');
  });
});

describe('what I play in the song on screen (it opens on my view, and my pencil has my signs)', () => {
  const Plays: React.FC = () => <p>{useMyInstrument() ?? 'nobody knows'}</p>;
  const Song: React.FC<{ band?: string; mine?: boolean }> = ({ band, mine }) => (
    <SongBandScope band={useBandOf(band, false, mine)}>
      <Plays />
    </SongBandScope>
  );
  const plays = (ui: React.ReactElement) => render(ui).container.textContent;
  afterEach(() => {
    me.profile.instrument = null;
    open.selectedBand.members[0].instrument = 'Bass';
  });
  it('my instrument in its band, whatever my profile says', () => {
    me.profile.instrument = 'Drums';
    expect(plays(<Song band="b" />)).toBe('Vocals');
  });
  it('joined by invitation, with no instrument in the band: my profile’s, as my page there shows', () => {
    open.selectedBand.members[0].instrument = '';
    expect(plays(<Song band="a" />)).toBe('nobody knows');
    me.profile.instrument = 'Vocals';
    expect(plays(<Song band="a" key="p" />)).toBe('Vocals');
  });
  it('in My songs: my profile’s, else the open band’s', () => {
    expect(plays(<Song mine />)).toBe('Bass');
    me.profile.instrument = 'Vocals';
    expect(plays(<Song mine key="p" />)).toBe('Vocals');
  });
});
